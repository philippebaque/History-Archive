import {
  buildMonthlyArchive,
  parseAndValidateImportJson,
  utf8ToDataUrl
} from './archive-format.js';
import {
  extractDomain,
  getCutoffMonthKey,
  parseMonthKey,
  shiftMonthKey,
  toMonthKey
} from './date-utils.js';
import { getMonthArchive, upsertMonthArchive } from './db.js';
import { setActiveLanguage, t } from './i18n.js';

export const DEFAULT_SETTINGS = {
  autoArchiveEnabled: false,
  keepMonths: 6,
  autoExportJson: false,
  language: 'auto',
  lastAutoRunAt: null,
  lastAutoStatus: null
};

const STORAGE_SETTINGS_KEY = 'settings';

/**
 * Loads extension settings merged with defaults.
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
export async function getSettings() {
  const data = await chrome.storage.local.get(STORAGE_SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(data[STORAGE_SETTINGS_KEY] || {}) };
}

/**
 * Persists partial settings updates.
 * @param {Partial<typeof DEFAULT_SETTINGS>} patch
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [STORAGE_SETTINGS_KEY]: next });
  return next;
}

/**
 * Runs an async mapper with bounded concurrency.
 * @template T, R
 * @param {Array<T>} items
 * @param {number} concurrency
 * @param {(item: T, index: number) => Promise<R>} fn
 * @returns {Promise<Array<R>>}
 */
async function mapConcurrent(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Scans Vivaldi's active history month by month backwards from the current month.
 * Uses a fast 1-result check before `cursorStart` to stop immediately when no older history exists.
 * @param {(progress: { scannedMonths: number, currentMonth: string, foundMonths: number }) => void} [onProgress]
 * @returns {Promise<Array<{ month: string, urlCount: number }>>}
 */
export async function scanActiveHistoryByMonth(onProgress) {
  const currentMonth = toMonthKey(new Date());
  let cursorMonth = currentMonth;
  const found = [];
  let scannedMonths = 0;
  let emptyStreak = 0;

  // Hard safety ceiling of 30 years (360 months)
  for (let i = 0; i < 360; i++) {
    const { startTime, nextMonthStart } = parseMonthKey(cursorMonth);
    const items = await chrome.history.search({
      text: '',
      startTime,
      endTime: nextMonthStart,
      maxResults: 0
    });

    scannedMonths += 1;

    if (items.length > 0) {
      emptyStreak = 0;
      found.push({
        month: cursorMonth,
        urlCount: items.length
      });
    } else {
      emptyStreak += 1;
    }

    if (onProgress) {
      onProgress({ scannedMonths, currentMonth: cursorMonth, foundMonths: found.length });
    }

    // Check every few empty months whether any older visits exist at all
    if (emptyStreak >= 3) {
      const older = await chrome.history.search({
        text: '',
        startTime: 0,
        endTime: startTime,
        maxResults: 1
      });
      if (older.length === 0) {
        break;
      }
      emptyStreak = 0;
    }

    cursorMonth = shiftMonthKey(cursorMonth, -1);
  }

  return found;
}

/**
 * Collects all URLs and exact visits strictly inside the given month [startTime, nextMonthStart).
 * @param {string} monthKey
 * @returns {Promise<Array<object>>}
 */
export async function collectMonthEntriesFromBrowser(monthKey) {
  const { startTime, nextMonthStart } = parseMonthKey(monthKey);
  const items = await chrome.history.search({
    text: '',
    startTime,
    endTime: nextMonthStart,
    maxResults: 0
  });

  if (items.length === 0) return [];

  const collected = await mapConcurrent(items, 24, async (item) => {
    if (!item.url) return null;
    const rawVisits = await chrome.history.getVisits({ url: item.url });
    const monthVisits = [];
    for (const v of rawVisits) {
      if (typeof v.visitTime === 'number' && v.visitTime >= startTime && v.visitTime < nextMonthStart) {
        monthVisits.push({
          visitTime: v.visitTime,
          transition: v.transition || ''
        });
      }
    }

    if (monthVisits.length === 0) return null;
    monthVisits.sort((a, b) => a.visitTime - b.visitTime);

    return {
      url: item.url,
      title: item.title || '',
      domain: extractDomain(item.url),
      visitCount: monthVisits.length,
      firstVisitTime: monthVisits[0].visitTime,
      lastVisitTime: monthVisits[monthVisits.length - 1].visitTime,
      visits: monthVisits
    };
  });

  return collected.filter(Boolean);
}

/**
 * Triggers a JSON download via chrome.downloads.
 * Uses Blob URLs in window contexts (handles arbitrary file sizes) and
 * falls back to compact base64 data URLs inside MV3 Service Workers.
 * @param {object} payload
 * @param {string} filename
 * @returns {Promise<number>}
 */
export async function downloadJsonPayload(payload, filename) {
  const canUseBlobUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  if (canUseBlobUrl) {
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    try {
      return await chrome.downloads.download({
        url: blobUrl,
        filename,
        saveAs: false,
        conflictAction: 'uniquify'
      });
    } finally {
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    }
  }

  const compactJson = JSON.stringify(payload);
  const url = utf8ToDataUrl(compactJson, 'application/json');
  return chrome.downloads.download({
    url,
    filename,
    saveAs: false,
    conflictAction: 'uniquify'
  });
}

/**
 * Archives a single month into IndexedDB (and optionally downloads JSON), verifies storage,
 * and then deletes that month's range from Vivaldi's active history unless deleteFromBrowser is false.
 * @param {string} monthKey
 * @param {{ deleteFromBrowser?: boolean, exportJson?: boolean }} [options]
 * @returns {Promise<{ month: string, urlCount: number, visitCount: number, deleted: boolean, exportedFilename: string|null }>}
 */
export async function archiveSingleMonth(monthKey, options = {}) {
  const deleteFromBrowser = options.deleteFromBrowser !== false;
  const exportJson = Boolean(options.exportJson);
  const { startTime, nextMonthStart } = parseMonthKey(monthKey);

  const entries = await collectMonthEntriesFromBrowser(monthKey);
  if (entries.length === 0) {
    return {
      month: monthKey,
      urlCount: 0,
      visitCount: 0,
      deleted: false,
      exportedFilename: null
    };
  }

  const { archive, meta } = await upsertMonthArchive(monthKey, entries, { mode: 'merge' });

  // Safety verification: read back from IndexedDB before deleting anything from Vivaldi
  const verified = await getMonthArchive(monthKey);
  if (!verified || verified.stats.urlCount < meta.urlCount || verified.stats.visitCount === 0) {
    throw new Error(t('errVerifyIndexedDb', { month: monthKey }));
  }

  let exportedFilename = null;
  if (exportJson) {
    const filename = `history-archive-${monthKey}.json`;
    await downloadJsonPayload(archive, filename);
    exportedFilename = filename;
  }

  let deleted = false;
  if (deleteFromBrowser) {
    await chrome.history.deleteRange({
      startTime,
      endTime: nextMonthStart
    });
    deleted = true;
  }

  const monthVisitCount = entries.reduce((sum, e) => sum + e.visitCount, 0);
  return {
    month: monthKey,
    urlCount: entries.length,
    visitCount: monthVisitCount,
    deleted,
    exportedFilename
  };
}

/**
 * Imports one or more JSON files into IndexedDB, merging without duplicating visits.
 * @param {Array<{ name: string, text: string }>} files
 * @returns {Promise<{ importedMonths: Array<{ month: string, urlCount: number, visitCount: number }>, errors: Array<string> }>}
 */
export async function importJsonFiles(files) {
  const importedMonths = [];
  const errors = [];

  for (const file of files) {
    try {
      const archives = parseAndValidateImportJson(file.text);
      for (const item of archives) {
        const { meta } = await upsertMonthArchive(item.month, item.entries, { mode: 'merge' });
        importedMonths.push({
          month: meta.month,
          urlCount: meta.urlCount,
          visitCount: meta.visitCount
        });
      }
    } catch (err) {
      errors.push(`${file.name} : ${err.message}`);
    }
  }

  return { importedMonths, errors };
}

/**
 * Exports a single month or a list of months as either separate JSON files or one bundle JSON.
 * @param {Array<string>} monthKeys
 * @param {{ bundle?: boolean, bundleName?: string }} [options]
 * @returns {Promise<number>} Number of files downloaded
 */
export async function exportMonthsToJson(monthKeys, options = {}) {
  const loaded = [];
  for (const key of monthKeys) {
    const archive = await getMonthArchive(key);
    if (archive) {
      loaded.push(buildMonthlyArchive(archive.month, archive.entries, archive.exportedAt));
    }
  }

  if (loaded.length === 0) return 0;

  if (options.bundle && loaded.length > 1) {
    const filename =
      options.bundleName || `history-archive-bundle-${loaded[loaded.length - 1].month}_to_${loaded[0].month}.json`;
    await downloadJsonPayload(
      {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        source: 'vivaldi-history-archive',
        archives: loaded
      },
      filename
    );
    return 1;
  }

  for (const archive of loaded) {
    await downloadJsonPayload(archive, `history-archive-${archive.month}.json`);
  }
  return loaded.length;
}

/**
 * Runs automatic monthly archiving for all completed months strictly before the retention cutoff.
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<{ skipped?: boolean, reason?: string, cutoffMonth?: string, archived: Array<object> }>}
 */
export async function runAutoArchiveCycle(options = {}) {
  const settings = await getSettings();
  setActiveLanguage(settings.language);
  if (!settings.autoArchiveEnabled && !options.force) {
    return { skipped: true, reason: 'disabled', archived: [] };
  }

  const cutoffMonth = getCutoffMonthKey(settings.keepMonths, new Date());
  const activeMonths = await scanActiveHistoryByMonth();
  const eligible = activeMonths
    .map((m) => m.month)
    .filter((monthKey) => monthKey < cutoffMonth)
    .sort(); // Oldest first

  const archived = [];
  for (const monthKey of eligible) {
    const res = await archiveSingleMonth(monthKey, {
      deleteFromBrowser: true,
      exportJson: settings.autoExportJson
    });
    if (res.visitCount > 0) {
      archived.push(res);
    }
  }

  const totalVisits = archived.reduce((s, r) => s + r.visitCount, 0);
  await saveSettings({
    lastAutoRunAt: new Date().toISOString(),
    lastAutoStatus: {
      ok: true,
      cutoffMonth,
      monthsArchived: archived.length,
      visitsArchived: totalVisits
    }
  });

  return { skipped: false, cutoffMonth, archived };
}
