import { formatMonthLabel, getCutoffMonthKey } from './lib/date-utils.js';
import { getGlobalArchiveStats } from './lib/db.js';
import { getSettings } from './lib/history-service.js';
import { applyDomTranslations, getIntlLocale, setActiveLanguage, t } from './lib/i18n.js';

const autoBadge = document.getElementById('autoBadge');
const statMonths = document.getElementById('statMonths');
const statUrls = document.getElementById('statUrls');
const statVisits = document.getElementById('statVisits');
const autoSummary = document.getElementById('autoSummary');
const lastRunInfo = document.getElementById('lastRunInfo');
const statusMsg = document.getElementById('statusMsg');
const openAppBtn = document.getElementById('openAppBtn');
const runAutoNowBtn = document.getElementById('runAutoNowBtn');

async function refresh() {
  const [stats, settings] = await Promise.all([getGlobalArchiveStats(), getSettings()]);
  setActiveLanguage(settings.language);
  applyDomTranslations();

  const locale = getIntlLocale();
  const numberFmt = new Intl.NumberFormat(locale);

  statMonths.textContent = numberFmt.format(stats.monthCount);
  statUrls.textContent = numberFmt.format(stats.urlCount);
  statVisits.textContent = numberFmt.format(stats.visitCount);

  if (settings.autoArchiveEnabled) {
    autoBadge.textContent = t('popupAutoOn');
    autoBadge.className = 'badge badge-ok';
    const cutoff = getCutoffMonthKey(settings.keepMonths, new Date());
    autoSummary.textContent = t('popupAutoSummaryOn', {
      months: settings.keepMonths,
      cutoff: formatMonthLabel(cutoff, locale)
    });
  } else {
    autoBadge.textContent = t('popupAutoOff');
    autoBadge.className = 'badge badge-muted';
    autoSummary.textContent = t('popupAutoSummaryOff');
  }

  if (settings.lastAutoRunAt) {
    const dt = new Date(settings.lastAutoRunAt).toLocaleString(locale);
    if (settings.lastAutoStatus?.ok) {
      lastRunInfo.textContent = t('popupLastRunOk', {
        date: dt,
        count: settings.lastAutoStatus.monthsArchived
      });
    } else if (settings.lastAutoStatus?.error) {
      lastRunInfo.textContent = t('popupLastRunErr', {
        date: dt,
        error: settings.lastAutoStatus.error
      });
    }
  } else {
    lastRunInfo.textContent = t('popupLastRunNone');
  }
}

openAppBtn.addEventListener('click', async () => {
  const url = chrome.runtime.getURL('src/app.html');
  const tabs = await chrome.tabs.query({ url });
  if (tabs.length > 0 && tabs[0].id !== undefined) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    if (tabs[0].windowId !== undefined) {
      await chrome.windows.update(tabs[0].windowId, { focused: true });
    }
  } else {
    await chrome.tabs.create({ url });
  }
  window.close();
});

runAutoNowBtn.addEventListener('click', async () => {
  runAutoNowBtn.disabled = true;
  statusMsg.classList.remove('hidden', 'notice-ok');
  statusMsg.textContent = t('popupRunning');

  try {
    const response = await chrome.runtime.sendMessage({ type: 'RUN_AUTO_ARCHIVE_NOW' });
    if (!response?.ok) {
      throw new Error(response?.error || t('errUnknown'));
    }
    const count = response.result?.archived?.length || 0;
    statusMsg.classList.add('notice-ok');
    statusMsg.textContent =
      count > 0
        ? t('popupDoneArchived', { count })
        : t('popupDoneNone', { cutoff: formatMonthLabel(response.result.cutoffMonth) });
    await refresh();
  } catch (err) {
    statusMsg.textContent = t('popupErrorPrefix', { error: err.message });
  } finally {
    runAutoNowBtn.disabled = false;
  }
});

refresh().catch((err) => {
  applyDomTranslations();
  statusMsg.classList.remove('hidden');
  statusMsg.textContent = t('popupLoadError', { error: err.message });
});
