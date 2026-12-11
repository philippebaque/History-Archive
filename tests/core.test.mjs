import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
  buildMonthMeta,
  buildMonthlyArchive,
  mergeArchiveEntries,
  parseAndValidateImportJson,
  utf8ToDataUrl
} from '../src/lib/archive-format.js';
import {
  areEntryListsEqual,
  buildCreatePrivateRepoUrl,
  buildRemoteArchivePath,
  bytesToBase64,
  createGithubClient,
  decodeArchivePayload,
  encodeArchivePayload,
  normalizeFolder,
  parseArchiveFilename,
  syncWithGithub
} from '../src/lib/github-sync.js';
import {
  extractDomain,
  getCutoffMonthKey,
  isValidMonthKey,
  parseMonthKey,
  shiftMonthKey,
  toMonthKey
} from '../src/lib/date-utils.js';
import { setActiveLanguage, TRANSLATIONS, t } from '../src/lib/i18n.js';

test('date-utils: month parsing, shifting and boundaries', () => {
  assert.equal(isValidMonthKey('2024-05'), true);
  assert.equal(isValidMonthKey('2024-13'), false);
  assert.equal(isValidMonthKey('24-05'), false);

  const bounds = parseMonthKey('2024-02'); // leap year
  assert.equal(bounds.year, 2024);
  assert.equal(bounds.monthIndex, 1);
  const days = (bounds.nextMonthStart - bounds.startTime) / (24 * 60 * 60 * 1000);
  // 29 days (allow DST variance if any, Feb has no DST in Europe/Paris)
  assert.equal(days, 29);

  assert.equal(shiftMonthKey('2024-01', -1), '2023-12');
  assert.equal(shiftMonthKey('2024-12', 1), '2025-01');
  assert.equal(toMonthKey(bounds.startTime), '2024-02');
});

test('date-utils: getCutoffMonthKey protects current month', () => {
  const dec2026 = new Date(2026, 11, 8, 12, 0, 0);
  assert.equal(getCutoffMonthKey(6, dec2026), '2026-07');
  assert.equal(getCutoffMonthKey(1, dec2026), '2026-12');
  assert.equal(getCutoffMonthKey(0, dec2026), '2026-12');
});

test('date-utils: extractDomain handles http and special schemes', () => {
  assert.equal(extractDomain('https://vivaldi.com/blog/'), 'vivaldi.com');
  assert.equal(extractDomain('vivaldi://history/'), 'history');
  setActiveLanguage('en');
  assert.equal(extractDomain('not-a-url'), 'unknown');
  setActiveLanguage('fr');
  assert.equal(extractDomain('not-a-url'), 'inconnu');
});

test('archive-format: mergeArchiveEntries deduplicates visits and updates title', () => {
  const existing = [
    {
      url: 'https://example.com/a',
      title: 'Ancien titre',
      visits: [
        { visitTime: 1700000000000, transition: 'link' },
        { visitTime: 1700000010000, transition: 'typed' }
      ]
    }
  ];
  const incoming = [
    {
      url: 'https://example.com/a',
      title: 'Nouveau titre',
      visits: [
        { visitTime: 1700000010000, transition: 'typed' }, // duplicate
        { visitTime: 1700000020000, transition: 'link' } // new
      ]
    },
    {
      url: 'https://example.org/b',
      title: 'Site B',
      visits: [{ visitTime: 1700000005000, transition: 'link' }]
    }
  ];

  const merged = mergeArchiveEntries(existing, incoming);
  assert.equal(merged.length, 2);
  const siteA = merged.find((e) => e.url === 'https://example.com/a');
  assert.equal(siteA.visitCount, 3);
  assert.equal(siteA.title, 'Nouveau titre');
  assert.equal(siteA.firstVisitTime, 1700000000000);
  assert.equal(siteA.lastVisitTime, 1700000020000);

  const archive = buildMonthlyArchive('2023-11', merged, '2026-12-08T00:00:00.000Z');
  assert.equal(archive.stats.urlCount, 2);
  assert.equal(archive.stats.visitCount, 4);
  const meta = buildMonthMeta(archive);
  assert.equal(meta.year, 2023);
  assert.ok(meta.jsonByteEstimate > 100);
});

test('archive-format: parseAndValidateImportJson supports single, bundle and rejects bad input', () => {
  const single = buildMonthlyArchive('2024-04', [
    { url: 'https://test.fr', title: 'Été', visits: [{ visitTime: 1712000000000, transition: 'typed' }] }
  ]);

  const parsedSingle = parseAndValidateImportJson(JSON.stringify(single));
  assert.equal(parsedSingle.length, 1);
  assert.equal(parsedSingle[0].month, '2024-04');
  assert.equal(parsedSingle[0].entries[0].title, 'Été');

  const bundle = { schemaVersion: 1, archives: [single] };
  const parsedBundle = parseAndValidateImportJson(JSON.stringify(bundle));
  assert.equal(parsedBundle.length, 1);

  setActiveLanguage('fr');
  assert.throws(() => parseAndValidateImportJson('{invalid'), /JSON invalide/);
  assert.throws(() => parseAndValidateImportJson('{"foo": 1}'), /Format JSON non reconnu/);

  setActiveLanguage('en');
  assert.throws(() => parseAndValidateImportJson('{invalid'), /Invalid JSON/);
  assert.throws(() => parseAndValidateImportJson('{"foo": 1}'), /Unrecognized JSON format/);
});

test('i18n: EN and FR dictionaries have identical keys and cover all HTML data-i18n attributes', () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  const frKeys = Object.keys(TRANSLATIONS.fr).sort();
  assert.deepEqual(enKeys, frKeys);

  for (const htmlFile of ['src/app.html', 'src/popup.html']) {
    const html = fs.readFileSync(new URL(`../${htmlFile}`, import.meta.url), 'utf8');
    const matches = html.matchAll(/data-i18n(?:-placeholder)?="([^"]+)"/g);
    for (const m of matches) {
      const key = m[1];
      assert.ok(key in TRANSLATIONS.en, `Missing EN key in ${htmlFile}: ${key}`);
      assert.ok(key in TRANSLATIONS.fr, `Missing FR key in ${htmlFile}: ${key}`);
    }
  }

  setActiveLanguage('en');
  assert.equal(t('tabArchive'), 'Scan & Archive');
  setActiveLanguage('fr');
  assert.equal(t('tabArchive'), 'Scanner & Archiver');
});

test('archive-format: utf8ToDataUrl preserves accents and unicode', () => {
  const payload = '{"titre":"Historique archivé — café ✓"}';
  const dataUrl = utf8ToDataUrl(payload);
  assert.ok(dataUrl.startsWith('data:application/json;charset=utf-8;base64,'));
  const base64 = dataUrl.split(',')[1];
  const decoded = Buffer.from(base64, 'base64').toString('utf8');
  assert.equal(decoded, payload);
});

test('github-sync: path normalization, filename parsing, gzip round-trip and entry equality', async () => {
  assert.equal(normalizeFolder('/archives//2025/'), 'archives/2025');
  assert.equal(normalizeFolder('///'), '');

  assert.deepEqual(parseArchiveFilename('2024-05.json'), { month: '2024-05', isGzip: false });
  assert.deepEqual(parseArchiveFilename('history-archive-2024-05.json.gz'), {
    month: '2024-05',
    isGzip: true
  });
  assert.equal(parseArchiveFilename('README.md'), null);
  assert.equal(parseArchiveFilename('2024-13.json'), null);

  assert.equal(buildRemoteArchivePath('/archives/', '2024-05', false), 'archives/2024-05.json');
  assert.equal(buildRemoteArchivePath('', '2024-05', true), '2024-05.json.gz');

  const url = buildCreatePrivateRepoUrl('my-archives');
  assert.ok(url.includes('visibility=private'));
  assert.ok(url.includes('name=my-archives'));

  const entries = [
    {
      url: 'https://example.com',
      title: 'Café',
      domain: 'example.com',
      visitCount: 1,
      firstVisitTime: 1714550400000,
      lastVisitTime: 1714550400000,
      visits: [{ visitTime: 1714550400000, transition: 'typed' }]
    }
  ];
  const archive = buildMonthlyArchive('2024-05', entries, '2026-12-11T00:00:00.000Z');
  const gzBytes = await encodeArchivePayload(archive, true);
  assert.equal(gzBytes[0], 0x1f);
  assert.equal(gzBytes[1], 0x8b);
  const decoded = await decodeArchivePayload(gzBytes, true, '2024-05');
  assert.equal(areEntryListsEqual(decoded, archive.entries), true);
  assert.equal(
    areEntryListsEqual(decoded, [{ ...archive.entries[0], title: 'Changed' }]),
    false
  );
});

test('github-sync: refuses public repository and supports >1MB Git Blobs fallback', async () => {
  setActiveLanguage('en');

  const publicFetch = async () =>
    new Response(JSON.stringify({ full_name: 'u/public-repo', private: false }), { status: 200 });
  const publicClient = createGithubClient({
    owner: 'u',
    repo: 'public-repo',
    token: 'tok',
    fetchFn: publicFetch
  });
  await assert.rejects(() => publicClient.verifyPrivateRepository(), /PUBLIC/);

  const bigArchive = buildMonthlyArchive('2024-06', [
    { url: 'https://big.test/', title: 'Big', visits: [{ visitTime: 1717200000000, transition: 'link' }] }
  ]);
  const bigBase64 = bytesToBase64(new TextEncoder().encode(JSON.stringify(bigArchive)));

  const blobFetch = async (url) => {
    if (url.includes('/contents/')) {
      return new Response(
        JSON.stringify({ sha: 'blob123', content: '', size: 1500000 }),
        { status: 200 }
      );
    }
    if (url.includes('/git/blobs/blob123')) {
      return new Response(JSON.stringify({ sha: 'blob123', content: bigBase64 }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const blobClient = createGithubClient({
    owner: 'u',
    repo: 'priv',
    token: 'tok',
    fetchFn: blobFetch
  });
  const fetched = await blobClient.fetchRemoteFileBytes({ path: 'archives/2024-06.json', sha: 'blob123' });
  const decoded = await decodeArchivePayload(fetched.bytes, false, '2024-06');
  assert.equal(decoded.length, 1);
  assert.equal(decoded[0].url, 'https://big.test/');
});

test('github-sync: bidirectional sync merges, fast-skips, and retries on 409 conflict', async () => {
  const localDb = new Map();
  let syncState = { remoteShas: {} };

  const putArchiveInLocal = (month, entries) => {
    const archive = buildMonthlyArchive(month, entries);
    const meta = buildMonthMeta(archive);
    localDb.set(month, { archive, meta });
    return { archive, meta };
  };

  // Local has 2024-01 (local-only) and 2024-03 (shared with extra local visit)
  putArchiveInLocal('2024-01', [
    { url: 'https://local.test/', title: 'Local', visits: [{ visitTime: 1704100000000, transition: 'typed' }] }
  ]);
  putArchiveInLocal('2024-03', [
    { url: 'https://shared.test/', title: 'Shared', visits: [{ visitTime: 1709300000000, transition: 'link' }] }
  ]);

  // Remote has 2024-02 (remote-only) and 2024-03 (with a different visit)
  const remoteFiles = new Map();
  let shaSeq = 1;
  const setRemote = (path, archiveObj) => {
    const content = bytesToBase64(new TextEncoder().encode(JSON.stringify(archiveObj)));
    const sha = `sha-${shaSeq++}`;
    remoteFiles.set(path, { path, name: path.split('/').pop(), sha, content, size: content.length });
    return sha;
  };
  setRemote(
    'archives/2024-02.json',
    buildMonthlyArchive('2024-02', [
      { url: 'https://remote.test/', title: 'Remote', visits: [{ visitTime: 1706800000000, transition: 'typed' }] }
    ])
  );
  setRemote(
    'archives/2024-03.json',
    buildMonthlyArchive('2024-03', [
      { url: 'https://shared.test/', title: 'Shared', visits: [{ visitTime: 1709400000000, transition: 'typed' }] }
    ])
  );

  let conflictInjected = false;
  let apiCalls = 0;

  const mockFetch = async (url, init = {}) => {
    apiCalls += 1;
    const method = init.method || 'GET';

    if (url.endsWith('/repos/alice/hist-priv')) {
      return new Response(
        JSON.stringify({
          full_name: 'alice/hist-priv',
          private: true,
          default_branch: 'main',
          html_url: 'https://github.com/alice/hist-priv'
        }),
        { status: 200 }
      );
    }

    if (url.includes('/contents/archives?ref=main') && method === 'GET') {
      const list = Array.from(remoteFiles.values()).map((f) => ({
        type: 'file',
        name: f.name,
        path: f.path,
        sha: f.sha,
        size: f.size
      }));
      return new Response(JSON.stringify(list), { status: 200 });
    }

    const fileMatch = /\/contents\/(archives\/[^?]+)/.exec(url);
    if (fileMatch) {
      const path = decodeURIComponent(fileMatch[1]);
      if (method === 'GET') {
        const file = remoteFiles.get(path);
        if (!file) return new Response('{}', { status: 404 });
        return new Response(JSON.stringify({ sha: file.sha, content: file.content }), { status: 200 });
      }
      if (method === 'PUT') {
        const body = JSON.parse(init.body);
        if (path === 'archives/2024-03.json' && !conflictInjected) {
          conflictInjected = true;
          // Simulate another Mac pushing a third visit right before us
          setRemote(
            'archives/2024-03.json',
            buildMonthlyArchive('2024-03', [
              {
                url: 'https://shared.test/',
                title: 'Shared',
                visits: [
                  { visitTime: 1709400000000, transition: 'typed' },
                  { visitTime: 1709500000000, transition: 'link' }
                ]
              }
            ])
          );
          return new Response(JSON.stringify({ message: 'sha mismatch' }), { status: 409 });
        }
        const sha = `sha-${shaSeq++}`;
        remoteFiles.set(path, {
          path,
          name: path.split('/').pop(),
          sha,
          content: body.content,
          size: body.content.length
        });
        return new Response(JSON.stringify({ content: { sha } }), { status: 200 });
      }
    }

    return new Response('{}', { status: 404 });
  };

  const mockStore = {
    async listMonthMeta() {
      return Array.from(localDb.values()).map((v) => v.meta);
    },
    async getMonthArchive(month) {
      return localDb.get(month)?.archive || null;
    },
    async upsertMonthArchive(month, entries) {
      return putArchiveInLocal(month, entries);
    },
    async getSyncState() {
      return syncState;
    },
    async saveSyncState(next) {
      syncState = next;
    },
    async saveConfig() {}
  };

  const config = {
    enabled: true,
    owner: 'alice',
    repo: 'hist-priv',
    branch: 'main',
    folder: 'archives',
    token: 'pat-test',
    compressGzip: false
  };

  const firstRes = await syncWithGithub(config, { fetchFn: mockFetch, store: mockStore });
  assert.equal(firstRes.pulled, 2); // 2024-02 + 2024-03
  assert.equal(firstRes.pushed, 2); // 2024-01 + 2024-03
  assert.equal(conflictInjected, true);

  // Verify 2024-03 has all 3 visits locally and remotely after 409 conflict resolution
  const localMar = localDb.get('2024-03').archive;
  assert.equal(localMar.stats.visitCount, 3);
  assert.ok(remoteFiles.has('archives/2024-01.json'));
  assert.ok(localDb.has('2024-02'));

  // Second run should fast-skip all 3 months with minimal API calls (repo check + folder list only)
  apiCalls = 0;
  const secondRes = await syncWithGithub(config, { fetchFn: mockFetch, store: mockStore });
  assert.equal(secondRes.skipped, 3);
  assert.equal(secondRes.pulled, 0);
  assert.equal(secondRes.pushed, 0);
  assert.equal(apiCalls, 2);
});
