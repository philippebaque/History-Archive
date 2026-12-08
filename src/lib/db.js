import {
  buildMonthMeta,
  buildMonthlyArchive,
  mergeArchiveEntries
} from './archive-format.js';
import { isValidMonthKey } from './date-utils.js';
import { t } from './i18n.js';

const DB_NAME = 'HistoryArchiveDB';
const DB_VERSION = 1;
const STORE_MONTHS = 'months';
const STORE_META = 'monthMeta';

let dbPromise = null;

/**
 * Opens (and initializes if needed) the IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
export function openDb() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MONTHS)) {
        db.createObjectStore(STORE_MONTHS, { keyPath: 'month' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        const metaStore = db.createObjectStore(STORE_META, { keyPath: 'month' });
        metaStore.createIndex('year', 'year', { unique: false });
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error(t('errOpenIndexedDb')));
    };
  });

  return dbPromise;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error(t('errTxIndexedDb')));
    tx.onabort = () => reject(tx.error || new Error(t('errTxAbortIndexedDb')));
  });
}

/**
 * Lists metadata for all archived months, sorted newest first.
 * @returns {Promise<Array<object>>}
 */
export async function listMonthMeta() {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const items = await requestToPromise(tx.objectStore(STORE_META).getAll());
  return items.sort((a, b) => b.month.localeCompare(a.month));
}

/**
 * Computes global archive totals from metadata.
 * @returns {Promise<{ monthCount: number, urlCount: number, visitCount: number, totalBytes: number }>}
 */
export async function getGlobalArchiveStats() {
  const metas = await listMonthMeta();
  let urlCount = 0;
  let visitCount = 0;
  let totalBytes = 0;
  for (const m of metas) {
    urlCount += m.urlCount || 0;
    visitCount += m.visitCount || 0;
    totalBytes += m.jsonByteEstimate || 0;
  }
  return {
    monthCount: metas.length,
    urlCount,
    visitCount,
    totalBytes
  };
}

/**
 * Fetches one complete monthly archive record from IndexedDB.
 * @param {string} monthKey
 * @returns {Promise<object|null>}
 */
export async function getMonthArchive(monthKey) {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(t('errInvalidMonthKey', { value: String(monthKey) }));
  }
  const db = await openDb();
  const tx = db.transaction(STORE_MONTHS, 'readonly');
  const record = await requestToPromise(tx.objectStore(STORE_MONTHS).get(monthKey));
  return record || null;
}

/**
 * Stores or merges entries for a given month in a single atomic transaction.
 * @param {string} monthKey
 * @param {Array<object>} incomingEntries
 * @param {{ mode?: 'merge'|'replace' }} [options]
 * @returns {Promise<{ archive: object, meta: object }>}
 */
export async function upsertMonthArchive(monthKey, incomingEntries, options = {}) {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(t('errInvalidMonthKey', { value: String(monthKey) }));
  }
  const mode = options.mode === 'replace' ? 'replace' : 'merge';
  const db = await openDb();
  const tx = db.transaction([STORE_MONTHS, STORE_META], 'readwrite');
  const monthsStore = tx.objectStore(STORE_MONTHS);
  const metaStore = tx.objectStore(STORE_META);

  let finalEntries = incomingEntries;
  if (mode === 'merge') {
    const existing = await requestToPromise(monthsStore.get(monthKey));
    if (existing && Array.isArray(existing.entries)) {
      finalEntries = mergeArchiveEntries(existing.entries, incomingEntries);
    }
  }

  const archive = buildMonthlyArchive(monthKey, finalEntries);
  const meta = buildMonthMeta(archive);

  monthsStore.put(archive);
  metaStore.put(meta);
  await transactionDone(tx);

  return { archive, meta };
}

/**
 * Deletes a month's archive and metadata from IndexedDB.
 * @param {string} monthKey
 * @returns {Promise<void>}
 */
export async function deleteMonthArchive(monthKey) {
  if (!isValidMonthKey(monthKey)) return;
  const db = await openDb();
  const tx = db.transaction([STORE_MONTHS, STORE_META], 'readwrite');
  tx.objectStore(STORE_MONTHS).delete(monthKey);
  tx.objectStore(STORE_META).delete(monthKey);
  await transactionDone(tx);
}

/**
 * Searches entries across archived months with lazy cursor iteration to keep memory low.
 * @param {{
 *   query?: string,
 *   monthKey?: string,
 *   year?: number|null,
 *   sortBy?: 'recent'|'oldest'|'visits',
 *   limit?: number,
 *   offset?: number
 * }} params
 * @returns {Promise<{ items: Array<object>, totalMatches: number, hasMore: boolean }>}
 */
export async function searchArchives({
  query = '',
  monthKey = '',
  year = null,
  sortBy = 'recent',
  limit = 100,
  offset = 0
} = {}) {
  const needle = query.trim().toLowerCase();
  const matches = [];

  const matchesFilter = (entry) => {
    if (!needle) return true;
    return (
      (entry.title && entry.title.toLowerCase().includes(needle)) ||
      entry.url.toLowerCase().includes(needle) ||
      (entry.domain && entry.domain.toLowerCase().includes(needle))
    );
  };

  if (monthKey && monthKey !== 'ALL') {
    const archive = await getMonthArchive(monthKey);
    if (archive) {
      for (const entry of archive.entries) {
        if (matchesFilter(entry)) {
          matches.push({ ...entry, month: archive.month });
        }
      }
    }
  } else {
    const db = await openDb();
    const tx = db.transaction(STORE_MONTHS, 'readonly');
    const store = tx.objectStore(STORE_MONTHS);
    const direction = sortBy === 'oldest' ? 'next' : 'prev';

    await new Promise((resolve, reject) => {
      const req = store.openCursor(null, direction);
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const archive = cursor.value;
        if (!year || Number(archive.month.slice(0, 4)) === Number(year)) {
          for (const entry of archive.entries) {
            if (matchesFilter(entry)) {
              matches.push({ ...entry, month: archive.month });
            }
          }
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  if (sortBy === 'oldest') {
    matches.sort((a, b) => a.firstVisitTime - b.firstVisitTime);
  } else if (sortBy === 'visits') {
    matches.sort((a, b) => b.visitCount - a.visitCount || b.lastVisitTime - a.lastVisitTime);
  } else {
    matches.sort((a, b) => b.lastVisitTime - a.lastVisitTime);
  }

  const totalMatches = matches.length;
  const sliced = matches.slice(offset, offset + limit);
  return {
    items: sliced,
    totalMatches,
    hasMore: offset + sliced.length < totalMatches
  };
}
