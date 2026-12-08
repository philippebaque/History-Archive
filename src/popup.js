import { formatMonthLabel, getCutoffMonthKey } from './lib/date-utils.js';
import { getGlobalArchiveStats } from './lib/db.js';
import { getSettings } from './lib/history-service.js';

const numberFmt = new Intl.NumberFormat('fr-FR');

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

  statMonths.textContent = numberFmt.format(stats.monthCount);
  statUrls.textContent = numberFmt.format(stats.urlCount);
  statVisits.textContent = numberFmt.format(stats.visitCount);

  if (settings.autoArchiveEnabled) {
    autoBadge.textContent = 'Auto : Actif';
    autoBadge.className = 'badge badge-ok';
    const cutoff = getCutoffMonthKey(settings.keepMonths, new Date());
    autoSummary.textContent = `Conservation : ${settings.keepMonths} mois récents (archivage avant ${formatMonthLabel(cutoff)}).`;
  } else {
    autoBadge.textContent = 'Auto : Inactif';
    autoBadge.className = 'badge badge-muted';
    autoSummary.textContent = 'L’archivage automatique mensuel est désactivé.';
  }

  if (settings.lastAutoRunAt) {
    const dt = new Date(settings.lastAutoRunAt).toLocaleString('fr-FR');
    if (settings.lastAutoStatus?.ok) {
      lastRunInfo.textContent = `Dernier cycle (${dt}) : ${settings.lastAutoStatus.monthsArchived} mois archivé(s).`;
    } else if (settings.lastAutoStatus?.error) {
      lastRunInfo.textContent = `Dernier cycle (${dt}) en erreur : ${settings.lastAutoStatus.error}`;
    }
  } else {
    lastRunInfo.textContent = 'Aucun cycle automatique exécuté pour le moment.';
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
  statusMsg.textContent = 'Archivage en cours…';

  try {
    const response = await chrome.runtime.sendMessage({ type: 'RUN_AUTO_ARCHIVE_NOW' });
    if (!response?.ok) {
      throw new Error(response?.error || 'Erreur inconnue');
    }
    const count = response.result?.archived?.length || 0;
    statusMsg.classList.add('notice-ok');
    statusMsg.textContent =
      count > 0
        ? `Terminé : ${count} mois archivé(s).`
        : `Aucun mois antérieur à ${formatMonthLabel(response.result.cutoffMonth)} à archiver.`;
    await refresh();
  } catch (err) {
    statusMsg.textContent = `Erreur : ${err.message}`;
  } finally {
    runAutoNowBtn.disabled = false;
  }
});

refresh().catch((err) => {
  statusMsg.classList.remove('hidden');
  statusMsg.textContent = `Erreur de chargement : ${err.message}`;
});
