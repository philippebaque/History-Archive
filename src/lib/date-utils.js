/**
 * Utilities for YYYY-MM month keys, local time boundaries, and retention cutoffs.
 */

import { getIntlLocale, t } from './i18n.js';

const MONTH_KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/**
 * Formats a Date or epoch millisecond timestamp into a local "YYYY-MM" month key.
 * @param {number|Date} input
 * @returns {string}
 */
export function toMonthKey(input) {
  const date = input instanceof Date ? input : new Date(input);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Checks whether a string is a valid "YYYY-MM" month key.
 * @param {unknown} monthKey
 * @returns {boolean}
 */
export function isValidMonthKey(monthKey) {
  return typeof monthKey === 'string' && MONTH_KEY_RE.test(monthKey);
}

/**
 * Parses a "YYYY-MM" key into year, 0-based monthIndex, and local [startTime, nextMonthStart) bounds.
 * @param {string} monthKey
 * @returns {{ monthKey: string, year: number, monthIndex: number, startTime: number, nextMonthStart: number, endTime: number }}
 */
export function parseMonthKey(monthKey) {
  const match = typeof monthKey === 'string' ? MONTH_KEY_RE.exec(monthKey) : null;
  if (!match) {
    throw new Error(t('errInvalidMonthKey', { value: String(monthKey) }));
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const startTime = new Date(year, monthIndex, 1, 0, 0, 0, 0).getTime();
  const nextMonthStart = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0).getTime();
  return {
    monthKey,
    year,
    monthIndex,
    startTime,
    nextMonthStart,
    endTime: nextMonthStart - 1
  };
}

/**
 * Shifts a "YYYY-MM" key by deltaMonths (positive or negative).
 * @param {string} monthKey
 * @param {number} deltaMonths
 * @returns {string}
 */
export function shiftMonthKey(monthKey, deltaMonths) {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const shifted = new Date(year, monthIndex + deltaMonths, 1, 0, 0, 0, 0);
  return toMonthKey(shifted);
}

/**
 * Computes the exclusive cutoff month key for keeping the last `keepMonths` months
 * (always keeping at least the current month so auto-archive never purges in-progress month).
 * Any month strictly less than the returned key is eligible for archiving.
 * @param {number} keepMonths
 * @param {Date|number} [now]
 * @returns {string}
 */
export function getCutoffMonthKey(keepMonths, now = new Date()) {
  const safeKeep = Math.max(1, Math.floor(Number(keepMonths) || 1));
  const currentMonthKey = toMonthKey(now);
  return shiftMonthKey(currentMonthKey, -(safeKeep - 1));
}

/**
 * Formats "YYYY-MM" into a readable localized label (e.g. "mai 2024").
 * @param {string} monthKey
 * @param {string} [locale]
 * @returns {string}
 */
export function formatMonthLabel(monthKey, locale = getIntlLocale()) {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    new Date(year, monthIndex, 1)
  );
}

/**
 * Extracts a clean hostname or scheme label from a URL.
 * @param {string} url
 * @returns {string}
 */
export function extractDomain(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname || parsed.protocol.replace(/:$/, '') || t('unknownDomain');
  } catch {
    return t('unknownDomain');
  }
}
