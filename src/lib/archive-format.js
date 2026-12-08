import { extractDomain, isValidMonthKey } from './date-utils.js';

export const ARCHIVE_SCHEMA_VERSION = 1;
export const ARCHIVE_SOURCE = 'vivaldi-history-archive';

/**
 * Normalizes a raw entry and its visits array into the canonical v1 structure.
 * @param {object} raw
 * @returns {object}
 */
export function normalizeEntry(raw) {
  if (!raw || typeof raw.url !== 'string' || !raw.url) {
    throw new Error('Entrée invalide : URL manquante.');
  }

  const rawVisits = Array.isArray(raw.visits) ? raw.visits : [];
  const visitMap = new Map();

  for (const v of rawVisits) {
    const vt = Number(v?.visitTime);
    if (!Number.isFinite(vt) || vt < 0) continue;
    const transition = typeof v?.transition === 'string' ? v.transition : '';
    const key = `${vt}|${transition}`;
    if (!visitMap.has(key)) {
      visitMap.set(key, { visitTime: vt, transition });
    }
  }

  if (visitMap.size === 0 && Number.isFinite(Number(raw.lastVisitTime))) {
    const vt = Number(raw.lastVisitTime);
    visitMap.set(`${vt}|`, { visitTime: vt, transition: '' });
  }

  const visits = Array.from(visitMap.values()).sort((a, b) => a.visitTime - b.visitTime);
  const firstVisitTime = visits.length > 0 ? visits[0].visitTime : 0;
  const lastVisitTime = visits.length > 0 ? visits[visits.length - 1].visitTime : 0;

  return {
    url: raw.url,
    title: typeof raw.title === 'string' ? raw.title : '',
    domain: typeof raw.domain === 'string' && raw.domain ? raw.domain : extractDomain(raw.url),
    visitCount: visits.length || Math.max(0, Number(raw.visitCount) || 0),
    firstVisitTime,
    lastVisitTime,
    visits
  };
}

/**
 * Merges incoming entries into existing entries for the same month without duplicating visits.
 * @param {Array<object>} existingEntries
 * @param {Array<object>} incomingEntries
 * @returns {Array<object>}
 */
export function mergeArchiveEntries(existingEntries, incomingEntries) {
  const byUrl = new Map();

  const ingest = (list) => {
    for (const raw of list || []) {
      if (!raw || typeof raw.url !== 'string' || !raw.url) continue;
      const entry = normalizeEntry(raw);
      const current = byUrl.get(entry.url);
      if (!current) {
        byUrl.set(entry.url, entry);
        continue;
      }

      const mergedTitle =
        entry.lastVisitTime >= current.lastVisitTime
          ? entry.title || current.title
          : current.title || entry.title;

      const combinedVisits = [...current.visits, ...entry.visits];
      byUrl.set(
        entry.url,
        normalizeEntry({
          url: entry.url,
          title: mergedTitle,
          domain: entry.domain || current.domain,
          visits: combinedVisits
        })
      );
    }
  };

  ingest(existingEntries);
  ingest(incomingEntries);

  return Array.from(byUrl.values()).sort((a, b) => b.lastVisitTime - a.lastVisitTime);
}

/**
 * Builds a canonical monthly archive payload.
 * @param {string} monthKey
 * @param {Array<object>} entries
 * @param {string} [exportedAt]
 * @returns {object}
 */
export function buildMonthlyArchive(monthKey, entries, exportedAt = new Date().toISOString()) {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(`Mois invalide : ${String(monthKey)}`);
  }

  const normalized = mergeArchiveEntries([], entries);
  let visitCount = 0;
  for (const entry of normalized) {
    visitCount += entry.visitCount;
  }

  return {
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    month: monthKey,
    exportedAt,
    source: ARCHIVE_SOURCE,
    stats: {
      urlCount: normalized.length,
      visitCount
    },
    entries: normalized
  };
}

/**
 * Builds lightweight metadata for fast month-list rendering.
 * @param {object} archive
 * @returns {object}
 */
export function buildMonthMeta(archive) {
  const jsonByteEstimate = new TextEncoder().encode(JSON.stringify(archive)).byteLength;
  return {
    month: archive.month,
    year: Number(archive.month.slice(0, 4)),
    urlCount: archive.stats.urlCount,
    visitCount: archive.stats.visitCount,
    updatedAt: archive.exportedAt,
    jsonByteEstimate
  };
}

/**
 * Parses and validates imported JSON text. Supports:
 * - Single monthly archive: { month: "YYYY-MM", entries: [...] }
 * - Bundle object: { archives: [ { month, entries }, ... ] }
 * - Array of monthly archives: [ { month, entries }, ... ]
 * @param {string} jsonText
 * @returns {Array<{ month: string, entries: Array<object> }>}
 */
export function parseAndValidateImportJson(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`JSON invalide : ${err.message}`);
  }

  let candidates;
  if (Array.isArray(parsed)) {
    candidates = parsed;
  } else if (parsed && Array.isArray(parsed.archives)) {
    candidates = parsed.archives;
  } else if (parsed && typeof parsed === 'object' && isValidMonthKey(parsed.month)) {
    candidates = [parsed];
  } else {
    throw new Error('Format JSON non reconnu (attendu : archive mensuelle ou lot d’archives).');
  }

  if (candidates.length === 0) {
    throw new Error('Le fichier JSON ne contient aucune archive mensuelle.');
  }

  const results = [];
  for (const item of candidates) {
    if (!item || !isValidMonthKey(item.month) || !Array.isArray(item.entries)) {
      throw new Error(`Archive mensuelle invalide pour le mois : ${String(item?.month)}`);
    }
    const validEntries = [];
    for (const rawEntry of item.entries) {
      if (rawEntry && typeof rawEntry.url === 'string' && rawEntry.url) {
        validEntries.push(normalizeEntry(rawEntry));
      }
    }
    results.push({ month: item.month, entries: validEntries });
  }

  return results;
}

/**
 * Encodes a UTF-8 string into a base64 data URL safely in both Service Workers and DOM pages.
 * @param {string} text
 * @param {string} [mimeType]
 * @returns {string}
 */
export function utf8ToDataUrl(text, mimeType = 'application/json') {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  const base64 = btoa(parts.join(''));
  return `data:${mimeType};charset=utf-8;base64,${base64}`;
}
