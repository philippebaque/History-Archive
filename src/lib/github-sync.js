import {
  buildMonthlyArchive,
  mergeArchiveEntries,
  parseAndValidateImportJson
} from './archive-format.js';
import { isValidMonthKey } from './date-utils.js';
import { getMonthArchive, listMonthMeta, upsertMonthArchive } from './db.js';
import { t } from './i18n.js';

export const GITHUB_API_ORIGIN = 'https://api.github.com/*';
const GITHUB_API_BASE = 'https://api.github.com';
const STORAGE_GITHUB_CONFIG_KEY = 'githubConfig';
const STORAGE_GITHUB_SYNC_STATE_KEY = 'githubSyncState';
const ARCHIVE_FILENAME_RE = /^(?:history-archive-)?(\d{4}-\d{2})\.json(\.gz)?$/;

export const DEFAULT_GITHUB_CONFIG = {
  enabled: false,
  owner: '',
  repo: '',
  branch: 'main',
  folder: 'archives',
  token: '',
  compressGzip: false,
  autoSyncAfterArchive: true,
  lastSyncAt: null,
  lastSyncStatus: null
};

/**
 * Loads GitHub sync configuration from chrome.storage.local.
 * @returns {Promise<typeof DEFAULT_GITHUB_CONFIG>}
 */
export async function getGithubConfig() {
  const data = await chrome.storage.local.get(STORAGE_GITHUB_CONFIG_KEY);
  return { ...DEFAULT_GITHUB_CONFIG, ...(data[STORAGE_GITHUB_CONFIG_KEY] || {}) };
}

/**
 * Persists partial updates to GitHub sync configuration.
 * @param {Partial<typeof DEFAULT_GITHUB_CONFIG>} patch
 * @returns {Promise<typeof DEFAULT_GITHUB_CONFIG>}
 */
export async function saveGithubConfig(patch) {
  const current = await getGithubConfig();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [STORAGE_GITHUB_CONFIG_KEY]: next });
  return next;
}

/**
 * Loads the persisted remote SHA / local snapshot sync cache.
 * @returns {Promise<{ remoteShas: Record<string, { sha: string, path: string, localUrlCount: number, localVisitCount: number }> }>}
 */
export async function getGithubSyncState() {
  const data = await chrome.storage.local.get(STORAGE_GITHUB_SYNC_STATE_KEY);
  const raw = data[STORAGE_GITHUB_SYNC_STATE_KEY];
  return {
    remoteShas: raw && typeof raw.remoteShas === 'object' && raw.remoteShas ? raw.remoteShas : {}
  };
}

/**
 * Saves the remote SHA / local snapshot sync cache.
 * @param {{ remoteShas: Record<string, object> }} state
 */
export async function saveGithubSyncState(state) {
  await chrome.storage.local.set({ [STORAGE_GITHUB_SYNC_STATE_KEY]: state });
}

/**
 * Checks if optional host permission for api.github.com has been granted.
 * @returns {Promise<boolean>}
 */
export async function hasGithubOriginPermission() {
  if (typeof chrome === 'undefined' || !chrome.permissions?.contains) return false;
  return chrome.permissions.contains({ origins: [GITHUB_API_ORIGIN] });
}

/**
 * Requests optional host permission for api.github.com (must be called from a user gesture).
 * @returns {Promise<boolean>}
 */
export async function requestGithubOriginPermission() {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return false;
  return chrome.permissions.request({ origins: [GITHUB_API_ORIGIN] });
}

/**
 * Normalizes a repository subfolder path (e.g. "/archives/" -> "archives").
 * @param {string} folder
 * @returns {string}
 */
export function normalizeFolder(folder) {
  return String(folder || '')
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');
}

/**
 * Parses a remote archive filename into `{ month, isGzip }` or null.
 * Supports `YYYY-MM.json`, `YYYY-MM.json.gz`, and `history-archive-YYYY-MM.json(.gz)`.
 * @param {string} filename
 * @returns {{ month: string, isGzip: boolean } | null}
 */
export function parseArchiveFilename(filename) {
  if (typeof filename !== 'string') return null;
  const match = ARCHIVE_FILENAME_RE.exec(filename);
  if (!match || !isValidMonthKey(match[1])) return null;
  return {
    month: match[1],
    isGzip: Boolean(match[2])
  };
}

/**
 * Builds the canonical remote path for a monthly archive.
 * @param {string} folder
 * @param {string} monthKey
 * @param {boolean} compressGzip
 * @returns {string}
 */
export function buildRemoteArchivePath(folder, monthKey, compressGzip = false) {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(t('errInvalidMonthKey', { value: String(monthKey) }));
  }
  const cleanFolder = normalizeFolder(folder);
  const ext = compressGzip ? '.json.gz' : '.json';
  return cleanFolder ? `${cleanFolder}/${monthKey}${ext}` : `${monthKey}${ext}`;
}

/**
 * Encodes a Uint8Array to base64 safely in both Service Workers and DOM contexts.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(''));
}

/**
 * Decodes a base64 string (possibly containing newlines from GitHub API) to Uint8Array.
 * @param {string} base64
 * @returns {Uint8Array}
 */
export function base64ToBytes(base64) {
  const cleaned = String(base64 || '').replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function readAllStreamBytes(readable) {
  const reader = readable.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/**
 * Compresses a UTF-8 string using gzip via the Web Compression Streams API.
 * @param {string} text
 * @returns {Promise<Uint8Array>}
 */
export async function gzipText(text) {
  const raw = new TextEncoder().encode(text);
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
  return readAllStreamBytes(stream);
}

/**
 * Decompresses gzip bytes into a UTF-8 string.
 * @param {Uint8Array} bytes
 * @returns {Promise<string>}
 */
export async function gunzipBytes(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const out = await readAllStreamBytes(stream);
  return new TextDecoder().decode(out);
}

/**
 * Serializes a monthly archive into bytes (UTF-8 JSON or gzip).
 * @param {object} archive
 * @param {boolean} [compressGzip]
 * @returns {Promise<Uint8Array>}
 */
export async function encodeArchivePayload(archive, compressGzip = false) {
  const jsonText = JSON.stringify(archive);
  if (compressGzip) {
    return gzipText(jsonText);
  }
  return new TextEncoder().encode(jsonText);
}

/**
 * Decodes remote archive bytes (JSON or gzip) and extracts entries for the given month.
 * @param {Uint8Array} bytes
 * @param {boolean} isGzip
 * @param {string} expectedMonth
 * @returns {Promise<Array<object>>}
 */
export async function decodeArchivePayload(bytes, isGzip, expectedMonth) {
  const looksGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = isGzip || looksGzip ? await gunzipBytes(bytes) : new TextDecoder().decode(bytes);
  const parsed = parseAndValidateImportJson(text);
  const matching = parsed.filter((item) => item.month === expectedMonth);
  if (matching.length === 0) {
    throw new Error(t('errInvalidMonthlyArchive', { month: expectedMonth }));
  }
  return matching.reduce((acc, item) => mergeArchiveEntries(acc, item.entries), []);
}

/**
 * Order-independent exact equality check between two normalized archive entry arrays.
 * @param {Array<object>} listA
 * @param {Array<object>} listB
 * @returns {boolean}
 */
export function areEntryListsEqual(listA, listB) {
  if (!Array.isArray(listA) || !Array.isArray(listB)) return false;
  if (listA.length !== listB.length) return false;

  const mapA = new Map();
  for (const e of listA) {
    mapA.set(e.url, e);
  }
  if (mapA.size !== listB.length) return false;

  for (const b of listB) {
    const a = mapA.get(b.url);
    if (!a) return false;
    if ((a.title || '') !== (b.title || '')) return false;
    if ((a.domain || '') !== (b.domain || '')) return false;
    const visitsA = Array.isArray(a.visits) ? a.visits : [];
    const visitsB = Array.isArray(b.visits) ? b.visits : [];
    if (visitsA.length !== visitsB.length) return false;
    for (let i = 0; i < visitsA.length; i++) {
      if (
        visitsA[i].visitTime !== visitsB[i].visitTime ||
        (visitsA[i].transition || '') !== (visitsB[i].transition || '')
      ) {
        return false;
      }
    }
  }
  return true;
}

function encodeRepoPath(path) {
  return String(path)
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Builds a prefilled GitHub new-repository URL for creating a dedicated private repo in 1 click.
 * @param {string} [repoName]
 * @returns {string}
 */
export function buildCreatePrivateRepoUrl(repoName = 'vivaldi-history-archives') {
  const params = new URLSearchParams({
    name: repoName || 'vivaldi-history-archives',
    visibility: 'private',
    description: 'Private browsing history archives for Vivaldi History Archive'
  });
  return `https://github.com/new?${params.toString()}`;
}

/**
 * Builds a prefilled GitHub Fine-grained PAT creation URL.
 * @returns {string}
 */
export function buildCreateTokenUrl() {
  return 'https://github.com/settings/personal-access-tokens/new';
}

/**
 * Creates a lightweight GitHub REST API client with injectable fetch for testing.
 * @param {{ owner?: string, repo?: string, branch?: string, token: string, fetchFn?: typeof fetch }} opts
 */
export function createGithubClient({ owner = '', repo = '', branch = 'main', token, fetchFn = fetch }) {
  const cleanOwner = String(owner || '').trim();
  const cleanRepo = String(repo || '').trim();
  const cleanBranch = String(branch || 'main').trim() || 'main';
  const cleanToken = String(token || '').trim();

  async function request(path, init = {}) {
    if (!cleanToken) {
      throw new Error(t('errGithubMissingConfig'));
    }
    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cleanToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {})
    };
    const res = await fetchFn(`${GITHUB_API_BASE}${path}`, {
      ...init,
      headers
    });
    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { ok: res.ok, status: res.status, json, text };
  }

  async function assertOk(res, contextMsg) {
    if (res.ok) return res.json;
    const apiMsg = res.json?.message || res.text || `HTTP ${res.status}`;
    if (res.status === 401) {
      throw new Error(t('errGithubAuthFailed', { message: apiMsg }));
    }
    if (res.status === 403) {
      throw new Error(t('errGithubForbidden', { message: apiMsg }));
    }
    throw new Error(`${contextMsg}: ${apiMsg} (${res.status})`);
  }

  return {
    async getAuthenticatedUser() {
      const res = await request('/user');
      return assertOk(res, 'GitHub /user');
    },

    async createPrivateRepository(name, description = 'Private browsing history archives for Vivaldi History Archive') {
      const cleanName = String(name || '').trim();
      if (!cleanName) {
        throw new Error(t('errGithubMissingRepoName'));
      }
      const res = await request('/user/repos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          private: true,
          auto_init: true,
          description
        })
      });
      const data = await assertOk(res, t('errGithubCreateRepoFailed'));
      if (data?.private !== true) {
        throw new Error(t('errGithubRepoPublic'));
      }
      return {
        owner: data.owner?.login || cleanOwner,
        repo: data.name || cleanName,
        branch: data.default_branch || 'main',
        htmlUrl: data.html_url,
        private: true
      };
    },

    async verifyPrivateRepository() {
      if (!cleanOwner || !cleanRepo) {
        throw new Error(t('errGithubMissingConfig'));
      }
      const res = await request(
        `/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}`
      );
      if (res.status === 404) {
        throw new Error(t('errGithubRepoNotFound', { repo: `${cleanOwner}/${cleanRepo}` }));
      }
      const data = await assertOk(res, t('errGithubVerifyRepoFailed'));
      if (data?.private !== true) {
        throw new Error(t('errGithubRepoPublic'));
      }
      return {
        fullName: data.full_name,
        private: true,
        defaultBranch: data.default_branch || 'main',
        htmlUrl: data.html_url
      };
    },

    async listRemoteArchiveFiles(folder) {
      const encodedFolder = encodeRepoPath(normalizeFolder(folder));
      const basePath = `/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}/contents`;
      const pathPart = encodedFolder ? `${basePath}/${encodedFolder}` : basePath;
      const res = await request(`${pathPart}?ref=${encodeURIComponent(cleanBranch)}`);

      if (res.status === 404) {
        return [];
      }
      const items = await assertOk(res, t('errGithubListFailed'));
      if (!Array.isArray(items)) {
        return [];
      }
      const results = [];
      for (const item of items) {
        if (!item || item.type !== 'file') continue;
        const parsed = parseArchiveFilename(item.name);
        if (!parsed) continue;
        results.push({
          month: parsed.month,
          isGzip: parsed.isGzip,
          name: item.name,
          path: item.path,
          sha: item.sha,
          size: item.size || 0
        });
      }
      return results;
    },

    async fetchRemoteFileBytes(fileItem) {
      const encodedPath = encodeRepoPath(fileItem.path);
      const res = await request(
        `/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}/contents/${encodedPath}?ref=${encodeURIComponent(cleanBranch)}`
      );
      if (res.status === 404) {
        return null;
      }
      const data = await assertOk(res, t('errGithubFetchFileFailed', { path: fileItem.path }));
      if (data && typeof data.content === 'string' && data.content.length > 0) {
        return {
          bytes: base64ToBytes(data.content),
          sha: data.sha || fileItem.sha
        };
      }

      // Files > 1 MB return empty `content` in Contents API; fetch via Git Blobs API.
      const blobSha = data?.sha || fileItem.sha;
      if (!blobSha) {
        throw new Error(t('errGithubFetchFileFailed', { path: fileItem.path }));
      }
      const blobRes = await request(
        `/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}/git/blobs/${encodeURIComponent(blobSha)}`
      );
      const blobData = await assertOk(blobRes, t('errGithubFetchFileFailed', { path: fileItem.path }));
      return {
        bytes: base64ToBytes(blobData.content || ''),
        sha: data?.sha || blobSha
      };
    },

    async putRemoteFile({ path, bytes, message, sha = null }) {
      const encodedPath = encodeRepoPath(path);
      const body = {
        message,
        content: bytesToBase64(bytes),
        branch: cleanBranch
      };
      if (sha) {
        body.sha = sha;
      }
      const res = await request(
        `/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}/contents/${encodedPath}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }
      );
      if (res.status === 409 || (res.status === 422 && /sha/i.test(res.json?.message || ''))) {
        const err = new Error(res.json?.message || `Conflict (${res.status})`);
        err.isConflict = true;
        throw err;
      }
      const data = await assertOk(res, t('errGithubPushFailed', { path }));
      return {
        sha: data?.content?.sha || sha,
        path
      };
    }
  };
}

/**
 * Tests connection to the configured GitHub repository and verifies it is private.
 * @param {Partial<typeof DEFAULT_GITHUB_CONFIG>} config
 * @param {{ fetchFn?: typeof fetch }} [deps]
 */
export async function testGithubConnection(config, deps = {}) {
  const client = createGithubClient({
    owner: config.owner,
    repo: config.repo,
    branch: config.branch,
    token: config.token,
    fetchFn: deps.fetchFn
  });
  const repoInfo = await client.verifyPrivateRepository();
  const remoteFiles = await client.listRemoteArchiveFiles(config.folder || '');
  return {
    ...repoInfo,
    remoteMonthsCount: new Set(remoteFiles.map((f) => f.month)).size
  };
}

/**
 * Runs bidirectional synchronization between local IndexedDB and the private GitHub repository.
 * @param {typeof DEFAULT_GITHUB_CONFIG} config
 * @param {{
 *   fetchFn?: typeof fetch,
 *   forceFullCheck?: boolean,
 *   onProgress?: (info: { current: number, total: number, month: string }) => void,
 *   store?: {
 *     listMonthMeta: typeof listMonthMeta,
 *     getMonthArchive: typeof getMonthArchive,
 *     upsertMonthArchive: typeof upsertMonthArchive,
 *     getSyncState: typeof getGithubSyncState,
 *     saveSyncState: typeof saveGithubSyncState,
 *     saveConfig: typeof saveGithubConfig
 *   }
 * }} [options]
 */
export async function syncWithGithub(config, options = {}) {
  const store = options.store || {
    listMonthMeta,
    getMonthArchive,
    upsertMonthArchive,
    getSyncState: getGithubSyncState,
    saveSyncState: saveGithubSyncState,
    saveConfig: saveGithubConfig
  };

  if (!config?.owner || !config?.repo || !config?.token) {
    throw new Error(t('errGithubMissingConfig'));
  }

  const client = createGithubClient({
    owner: config.owner,
    repo: config.repo,
    branch: config.branch,
    token: config.token,
    fetchFn: options.fetchFn
  });

  const repoInfo = await client.verifyPrivateRepository();
  const folder = normalizeFolder(config.folder || '');
  const compressGzip = Boolean(config.compressGzip);

  const [localMetas, remoteFiles, syncState] = await Promise.all([
    store.listMonthMeta(),
    client.listRemoteArchiveFiles(folder),
    store.getSyncState()
  ]);

  const localMetaByMonth = new Map(localMetas.map((m) => [m.month, m]));
  const remoteByMonth = new Map();
  for (const rf of remoteFiles) {
    if (!remoteByMonth.has(rf.month)) remoteByMonth.set(rf.month, []);
    remoteByMonth.get(rf.month).push(rf);
  }

  const allMonths = Array.from(
    new Set([...localMetaByMonth.keys(), ...remoteByMonth.keys()])
  ).sort();

  const nextRemoteShas = { ...(syncState.remoteShas || {}) };
  let pulled = 0;
  let pushed = 0;
  let skipped = 0;

  async function pushMonthWithRetry(monthKey, initialEntries, existingRemoteFile) {
    const targetPath = buildRemoteArchivePath(folder, monthKey, compressGzip);
    let currentEntries = initialEntries;
    let currentRemoteFile =
      existingRemoteFile && existingRemoteFile.path === targetPath ? existingRemoteFile : null;

    for (let attempt = 0; attempt < 3; attempt++) {
      const archive = buildMonthlyArchive(monthKey, currentEntries);
      const bytes = await encodeArchivePayload(archive, compressGzip);
      try {
        const putRes = await client.putRemoteFile({
          path: targetPath,
          bytes,
          message: `chore(history-archive): sync ${monthKey} (${archive.stats.visitCount} visits)`,
          sha: currentRemoteFile?.sha || null
        });
        return {
          sha: putRes.sha,
          path: targetPath,
          entries: archive.entries,
          urlCount: archive.stats.urlCount,
          visitCount: archive.stats.visitCount
        };
      } catch (err) {
        if (!err?.isConflict || attempt === 2) {
          throw err;
        }
        const latestFiles = await client.listRemoteArchiveFiles(folder);
        const latestForPath = latestFiles.find((f) => f.path === targetPath);
        if (latestForPath) {
          const fetched = await client.fetchRemoteFileBytes(latestForPath);
          if (fetched) {
            const remoteEntries = await decodeArchivePayload(
              fetched.bytes,
              latestForPath.isGzip,
              monthKey
            );
            currentEntries = mergeArchiveEntries(remoteEntries, currentEntries);
            currentRemoteFile = { ...latestForPath, sha: fetched.sha };
          }
        }
      }
    }
    throw new Error(t('errGithubPushFailed', { path: targetPath }));
  }

  for (let i = 0; i < allMonths.length; i++) {
    const monthKey = allMonths[i];
    if (options.onProgress) {
      options.onProgress({ current: i + 1, total: allMonths.length, month: monthKey });
    }

    const localMeta = localMetaByMonth.get(monthKey) || null;
    const monthRemoteFiles = remoteByMonth.get(monthKey) || [];
    const targetPath = buildRemoteArchivePath(folder, monthKey, compressGzip);
    const prevSync = nextRemoteShas[monthKey];

    // Fast skip when both sides match our last synced snapshot and target format matches.
    if (
      !options.forceFullCheck &&
      localMeta &&
      monthRemoteFiles.length === 1 &&
      monthRemoteFiles[0].path === targetPath &&
      prevSync &&
      prevSync.sha === monthRemoteFiles[0].sha &&
      prevSync.path === targetPath &&
      prevSync.localUrlCount === localMeta.urlCount &&
      prevSync.localVisitCount === localMeta.visitCount
    ) {
      skipped += 1;
      continue;
    }

    const localArchive = localMeta ? await store.getMonthArchive(monthKey) : null;
    const localEntries = localArchive?.entries || [];

    let remoteEntries = [];
    let targetRemoteFile = monthRemoteFiles.find((f) => f.path === targetPath) || null;

    if (monthRemoteFiles.length > 0) {
      for (const rf of monthRemoteFiles) {
        const fetched = await client.fetchRemoteFileBytes(rf);
        if (!fetched) continue;
        const decoded = await decodeArchivePayload(fetched.bytes, rf.isGzip, monthKey);
        remoteEntries = mergeArchiveEntries(remoteEntries, decoded);
        if (rf.path === targetPath) {
          targetRemoteFile = { ...rf, sha: fetched.sha };
        }
      }
    }

    const mergedEntries = mergeArchiveEntries(remoteEntries, localEntries);
    const needLocalWrite = !localMeta || !areEntryListsEqual(mergedEntries, localEntries);
    const needRemotePush =
      !targetRemoteFile || !areEntryListsEqual(mergedEntries, remoteEntries);

    let finalUrlCount = localMeta?.urlCount || 0;
    let finalVisitCount = localMeta?.visitCount || 0;
    let finalSha = targetRemoteFile?.sha || '';

    if (needLocalWrite && mergedEntries.length > 0) {
      const { meta } = await store.upsertMonthArchive(monthKey, mergedEntries, {
        mode: 'replace'
      });
      finalUrlCount = meta.urlCount;
      finalVisitCount = meta.visitCount;
      pulled += 1;
    }

    if (needRemotePush && mergedEntries.length > 0) {
      const pushedInfo = await pushMonthWithRetry(monthKey, mergedEntries, targetRemoteFile);
      finalSha = pushedInfo.sha;
      finalUrlCount = pushedInfo.urlCount;
      finalVisitCount = pushedInfo.visitCount;
      // Ensure local reflects merged entries if conflict resolution added remote visits.
      if (!areEntryListsEqual(pushedInfo.entries, mergedEntries)) {
        const { meta } = await store.upsertMonthArchive(monthKey, pushedInfo.entries, {
          mode: 'replace'
        });
        finalUrlCount = meta.urlCount;
        finalVisitCount = meta.visitCount;
      }
      pushed += 1;
    }

    if (finalSha) {
      nextRemoteShas[monthKey] = {
        sha: finalSha,
        path: targetPath,
        localUrlCount: finalUrlCount,
        localVisitCount: finalVisitCount
      };
    }
  }

  // Clean stale entries for months that no longer exist anywhere
  for (const key of Object.keys(nextRemoteShas)) {
    if (!allMonths.includes(key)) {
      delete nextRemoteShas[key];
    }
  }

  await store.saveSyncState({ remoteShas: nextRemoteShas });

  const result = {
    ok: true,
    pulled,
    pushed,
    skipped,
    totalMonths: allMonths.length,
    repoUrl: repoInfo.htmlUrl
  };

  if (store.saveConfig) {
    await store.saveConfig({
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: result
    });
  }

  return result;
}
