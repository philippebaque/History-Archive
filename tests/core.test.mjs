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
  const payload = '{"titre":"Historique archivé — café 🚀"}';
  const dataUrl = utf8ToDataUrl(payload);
  assert.ok(dataUrl.startsWith('data:application/json;charset=utf-8;base64,'));
  const base64 = dataUrl.split(',')[1];
  const decoded = Buffer.from(base64, 'base64').toString('utf8');
  assert.equal(decoded, payload);
});
