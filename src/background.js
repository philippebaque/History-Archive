import {
  getGithubConfig,
  hasGithubOriginPermission,
  syncWithGithub
} from './lib/github-sync.js';
import { getSettings, runAutoArchiveCycle, saveSettings } from './lib/history-service.js';

const AUTO_ARCHIVE_ALARM = 'monthly-history-archive-check';
let isRunning = false;

/**
 * Ensures the periodic alarm matches the current autoArchiveEnabled setting.
 */
async function syncAlarmSchedule() {
  const settings = await getSettings();
  if (!settings.autoArchiveEnabled) {
    await chrome.alarms.clear(AUTO_ARCHIVE_ALARM);
    return;
  }

  const existing = await chrome.alarms.get(AUTO_ARCHIVE_ALARM);
  if (!existing) {
    // Check 1 minute after activation/startup, then every 12 hours so monthly rollovers
    // are caught promptly even if the Mac was asleep at midnight on the 1st.
    chrome.alarms.create(AUTO_ARCHIVE_ALARM, {
      delayInMinutes: 1,
      periodInMinutes: 720
    });
  }
}

/**
 * Executes an auto-archive cycle guarded by an in-memory lock.
 * @param {{ force?: boolean }} [options]
 */
async function executeAutoArchive(options = {}) {
  if (isRunning) {
    return { skipped: true, reason: 'already_running', archived: [] };
  }
  isRunning = true;
  try {
    const result = await runAutoArchiveCycle(options);
    if (!result.skipped) {
      const ghConfig = await getGithubConfig();
      if (ghConfig.enabled && ghConfig.autoSyncAfterArchive && (await hasGithubOriginPermission())) {
        try {
          result.githubSync = await syncWithGithub(ghConfig);
        } catch (syncErr) {
          result.githubSyncError = syncErr?.message || String(syncErr);
          console.error('Auto GitHub sync failed:', syncErr);
        }
      }
    }
    return result;
  } catch (err) {
    await saveSettings({
      lastAutoRunAt: new Date().toISOString(),
      lastAutoStatus: {
        ok: false,
        error: err?.message || String(err)
      }
    });
    throw err;
  } finally {
    isRunning = false;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  syncAlarmSchedule().catch(console.error);
});

chrome.runtime.onStartup.addListener(() => {
  syncAlarmSchedule().catch(console.error);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.settings) {
    syncAlarmSchedule().catch(console.error);
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === AUTO_ARCHIVE_ALARM) {
    executeAutoArchive({ force: false }).catch(console.error);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === 'RUN_AUTO_ARCHIVE_NOW') {
    executeAutoArchive({ force: true })
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === 'SYNC_ALARM') {
    syncAlarmSchedule()
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === 'GET_RUNTIME_STATUS') {
    sendResponse({ ok: true, isRunning });
    return false;
  }

  return false;
});
