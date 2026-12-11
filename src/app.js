import { formatMonthLabel, getCutoffMonthKey, toMonthKey } from './lib/date-utils.js';
import {
  deleteMonthArchive,
  getGlobalArchiveStats,
  listMonthMeta,
  searchArchives
} from './lib/db.js';
import {
  buildCreatePrivateRepoUrl,
  buildCreateTokenUrl,
  createGithubClient,
  getGithubConfig,
  hasGithubOriginPermission,
  requestGithubOriginPermission,
  saveGithubConfig,
  syncWithGithub,
  testGithubConnection
} from './lib/github-sync.js';
import {
  archiveSingleMonth,
  exportMonthsToJson,
  getSettings,
  importJsonFiles,
  saveSettings,
  scanActiveHistoryByMonth
} from './lib/history-service.js';
import { applyDomTranslations, getIntlLocale, setActiveLanguage, t } from './lib/i18n.js';

function getNumFmt() {
  return new Intl.NumberFormat(getIntlLocale());
}

function formatBytes(bytes) {
  const units = t('byteUnits').split(',');
  if (!bytes) return `0 ${units[0]}`;
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function isSafeHttpUrl(url) {
  return /^https?:\/\//i.test(url);
}

// State
let activeMonths = [];
let hasScanned = false;
let selectedMonths = new Set();
let archivedMetaMap = new Map();
let currentViewerScope = 'ALL';
let viewerOffset = 0;
const VIEWER_PAGE_SIZE = 100;

// Header & language elements
const hdrMonths = document.getElementById('hdrMonths');
const hdrUrls = document.getElementById('hdrUrls');
const hdrVisits = document.getElementById('hdrVisits');
const hdrBytes = document.getElementById('hdrBytes');
const langSelect = document.getElementById('langSelect');

// Modal elements
const confirmModal = document.getElementById('confirmModal');
const modalTitle = document.getElementById('modalTitle');
const modalBody = document.getElementById('modalBody');
const modalCancelBtn = document.getElementById('modalCancelBtn');
const modalConfirmBtn = document.getElementById('modalConfirmBtn');

function askConfirmation(title, message, confirmLabel = t('confirmDefaultBtn'), danger = false) {
  return new Promise((resolve) => {
    modalTitle.textContent = title;
    modalBody.textContent = message;
    modalConfirmBtn.textContent = confirmLabel;
    modalConfirmBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';

    const cleanup = (answer) => {
      modalCancelBtn.removeEventListener('click', onCancel);
      modalConfirmBtn.removeEventListener('click', onConfirm);
      confirmModal.removeEventListener('cancel', onCancel);
      if (confirmModal.open) confirmModal.close();
      resolve(answer);
    };
    const onCancel = () => cleanup(false);
    const onConfirm = () => cleanup(true);

    modalCancelBtn.addEventListener('click', onCancel);
    modalConfirmBtn.addEventListener('click', onConfirm);
    confirmModal.addEventListener('cancel', onCancel);
    confirmModal.showModal();
  });
}

// Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
  });
});

function applyStaticAndPresetTranslations() {
  document.title = t('appTitle');
  applyDomTranslations();
  document.querySelectorAll('.keep-preset').forEach((btn) => {
    btn.textContent = t('autoKeepPreset', { count: btn.dataset.months });
  });
  updateSelectionControls();
}

async function refreshGlobalState() {
  const numFmt = getNumFmt();
  const [stats, metas] = await Promise.all([getGlobalArchiveStats(), listMonthMeta()]);
  archivedMetaMap = new Map(metas.map((m) => [m.month, m]));

  hdrMonths.textContent = numFmt.format(stats.monthCount);
  hdrUrls.textContent = numFmt.format(stats.urlCount);
  hdrVisits.textContent = numFmt.format(stats.visitCount);
  hdrBytes.textContent = formatBytes(stats.totalBytes);

  renderSidebarMonths(metas);
  renderExportScopes(metas);
  renderActiveMonthsTable();
}

// ---------------- TAB 1: SCAN & ARCHIVE ----------------
const scanBtn = document.getElementById('scanBtn');
const presetBeforeYearBtn = document.getElementById('presetBeforeYearBtn');
const presetOlder6Btn = document.getElementById('presetOlder6Btn');
const presetOlder12Btn = document.getElementById('presetOlder12Btn');
const presetClearBtn = document.getElementById('presetClearBtn');
const scanProgressWrap = document.getElementById('scanProgressWrap');
const scanProgressLabel = document.getElementById('scanProgressLabel');
const scanProgressFill = document.getElementById('scanProgressFill');
const archiveOptionsBar = document.getElementById('archiveOptionsBar');
const optExportJson = document.getElementById('optExportJson');
const optBackupOnly = document.getElementById('optBackupOnly');
const runArchiveBtn = document.getElementById('runArchiveBtn');
const archiveResultNotice = document.getElementById('archiveResultNotice');
const selectAllMonths = document.getElementById('selectAllMonths');
const activeMonthsBody = document.getElementById('activeMonthsBody');

function updateSelectionControls() {
  runArchiveBtn.textContent = t('archiveSelectedBtn', { count: selectedMonths.size });
  runArchiveBtn.disabled = selectedMonths.size === 0;
  selectAllMonths.checked =
    activeMonths.length > 0 && activeMonths.every((m) => selectedMonths.has(m.month));
}

function renderActiveMonthsTable() {
  const numFmt = getNumFmt();
  const locale = getIntlLocale();
  const currentMonth = toMonthKey(new Date());
  activeMonthsBody.textContent = '';

  if (!hasScanned) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'muted';
    td.textContent = t('tableScanPrompt');
    tr.appendChild(td);
    activeMonthsBody.appendChild(tr);
    return;
  }

  if (activeMonths.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'muted';
    td.textContent = t('tableEmptyHistory');
    tr.appendChild(td);
    activeMonthsBody.appendChild(tr);
    return;
  }

  for (const item of activeMonths) {
    const tr = document.createElement('tr');

    const tdCb = document.createElement('td');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = selectedMonths.has(item.month);
    cb.addEventListener('change', () => {
      if (cb.checked) selectedMonths.add(item.month);
      else selectedMonths.delete(item.month);
      updateSelectionControls();
    });
    tdCb.appendChild(cb);

    const tdMonth = document.createElement('td');
    const strong = document.createElement('strong');
    strong.textContent = `${item.month} — ${formatMonthLabel(item.month, locale)}`;
    tdMonth.appendChild(strong);
    if (item.month === currentMonth) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-warn';
      badge.style.marginLeft = '8px';
      badge.textContent = t('badgeCurrentMonth');
      tdMonth.appendChild(badge);
    }

    const tdUrls = document.createElement('td');
    tdUrls.textContent = t('urlCountUnit', { count: numFmt.format(item.urlCount) });

    const tdStatus = document.createElement('td');
    const meta = archivedMetaMap.get(item.month);
    const statusBadge = document.createElement('span');
    if (meta) {
      statusBadge.className = 'badge badge-ok';
      statusBadge.textContent = t('badgeArchivedVisits', {
        count: numFmt.format(meta.visitCount)
      });
    } else {
      statusBadge.className = 'badge badge-muted';
      statusBadge.textContent = t('badgeNotArchived');
    }
    tdStatus.appendChild(statusBadge);

    tr.append(tdCb, tdMonth, tdUrls, tdStatus);
    activeMonthsBody.appendChild(tr);
  }

  updateSelectionControls();
}

scanBtn.addEventListener('click', async () => {
  scanBtn.disabled = true;
  archiveResultNotice.classList.add('hidden');
  scanProgressWrap.classList.remove('hidden');
  scanProgressFill.style.width = '15%';
  scanProgressLabel.textContent = t('scanStarting');

  try {
    activeMonths = await scanActiveHistoryByMonth(({ scannedMonths, currentMonth, foundMonths }) => {
      scanProgressLabel.textContent = t('scanProgress', {
        month: currentMonth,
        scanned: scannedMonths,
        found: foundMonths
      });
      scanProgressFill.style.width = `${Math.min(95, 10 + scannedMonths * 1.2)}%`;
    });

    hasScanned = true;
    scanProgressFill.style.width = '100%';
    scanProgressLabel.textContent = t('scanDone', { count: activeMonths.length });

    selectedMonths.clear();
    const hasMonths = activeMonths.length > 0;
    [presetBeforeYearBtn, presetOlder6Btn, presetOlder12Btn, presetClearBtn, selectAllMonths].forEach(
      (el) => {
        el.disabled = !hasMonths;
      }
    );
    archiveOptionsBar.classList.toggle('hidden', !hasMonths);
    renderActiveMonthsTable();
  } catch (err) {
    scanProgressLabel.textContent = t('scanError', { error: err.message });
  } finally {
    scanBtn.disabled = false;
  }
});

function selectMonthsWhere(predicate) {
  selectedMonths.clear();
  for (const item of activeMonths) {
    if (predicate(item.month)) {
      selectedMonths.add(item.month);
    }
  }
  renderActiveMonthsTable();
}

presetBeforeYearBtn.addEventListener('click', () => {
  const yearPrefix = `${new Date().getFullYear()}-01`;
  selectMonthsWhere((m) => m < yearPrefix);
});

presetOlder6Btn.addEventListener('click', () => {
  const cutoff = getCutoffMonthKey(6, new Date());
  selectMonthsWhere((m) => m < cutoff);
});

presetOlder12Btn.addEventListener('click', () => {
  const cutoff = getCutoffMonthKey(12, new Date());
  selectMonthsWhere((m) => m < cutoff);
});

presetClearBtn.addEventListener('click', () => {
  selectedMonths.clear();
  renderActiveMonthsTable();
});

selectAllMonths.addEventListener('change', () => {
  if (selectAllMonths.checked) {
    activeMonths.forEach((m) => selectedMonths.add(m.month));
  } else {
    selectedMonths.clear();
  }
  renderActiveMonthsTable();
});

runArchiveBtn.addEventListener('click', async () => {
  const numFmt = getNumFmt();
  const monthsToRun = Array.from(selectedMonths).sort();
  if (monthsToRun.length === 0) return;

  const backupOnly = optBackupOnly.checked;
  const exportJson = optExportJson.checked;
  const currentMonth = toMonthKey(new Date());
  const includesCurrent = monthsToRun.includes(currentMonth);

  const actionText = backupOnly
    ? t('confirmArchiveBodyBackup', { count: monthsToRun.length })
    : t('confirmArchiveBodyPurge', { count: monthsToRun.length });
  const extraWarning = includesCurrent ? t('confirmArchiveCurrentWarn') : '';

  const confirmed = await askConfirmation(
    t('confirmArchiveTitle'),
    `${actionText} (${monthsToRun[0]} → ${monthsToRun[monthsToRun.length - 1]}).${extraWarning}`,
    backupOnly ? t('confirmBtnBackup') : t('confirmBtnPurge'),
    !backupOnly
  );
  if (!confirmed) return;

  runArchiveBtn.disabled = true;
  scanBtn.disabled = true;
  scanProgressWrap.classList.remove('hidden');
  archiveResultNotice.classList.add('hidden');

  let totalUrls = 0;
  let totalVisits = 0;
  let processed = 0;

  try {
    for (const monthKey of monthsToRun) {
      scanProgressLabel.textContent = t('archivingProgress', {
        month: monthKey,
        current: processed + 1,
        total: monthsToRun.length
      });
      scanProgressFill.style.width = `${Math.round((processed / monthsToRun.length) * 100)}%`;

      const res = await archiveSingleMonth(monthKey, {
        deleteFromBrowser: !backupOnly,
        exportJson
      });
      totalUrls += res.urlCount;
      totalVisits += res.visitCount;
      processed += 1;

      if (!backupOnly && res.deleted) {
        activeMonths = activeMonths.filter((m) => m.month !== monthKey);
        selectedMonths.delete(monthKey);
      }
    }

    scanProgressFill.style.width = '100%';
    scanProgressLabel.textContent = t('archivingDoneLabel', { count: processed });

    let summaryText = backupOnly
      ? t('archivingSuccessBackup', { months: processed, visits: numFmt.format(totalVisits) })
      : t('archivingSuccessPurge', {
          months: processed,
          visits: numFmt.format(totalVisits),
          urls: numFmt.format(totalUrls)
        });

    const ghCfg = await getGithubConfig();
    if (ghCfg.enabled && ghCfg.autoSyncAfterArchive && (await hasGithubOriginPermission())) {
      try {
        const syncRes = await syncWithGithub(ghCfg);
        summaryText += t('archivingSuccessGithubSuffix', {
          pulled: syncRes.pulled,
          pushed: syncRes.pushed
        });
        await loadGithubUi();
      } catch (syncErr) {
        summaryText += t('archivingErrorGithubSuffix', { error: syncErr.message });
      }
    }

    archiveResultNotice.classList.remove('hidden');
    archiveResultNotice.classList.add('notice-ok');
    archiveResultNotice.textContent = summaryText;

    await refreshGlobalState();
  } catch (err) {
    archiveResultNotice.classList.remove('hidden', 'notice-ok');
    archiveResultNotice.textContent = t('archivingError', { error: err.message });
  } finally {
    scanBtn.disabled = false;
    updateSelectionControls();
  }
});

// ---------------- TAB 2: VIEWER ----------------
const monthSidebarList = document.getElementById('monthSidebarList');
const searchInput = document.getElementById('searchInput');
const sortSelect = document.getElementById('sortSelect');
const exportSelectedMonthBtn = document.getElementById('exportSelectedMonthBtn');
const deleteSelectedMonthBtn = document.getElementById('deleteSelectedMonthBtn');
const viewerSummary = document.getElementById('viewerSummary');
const viewerEntries = document.getElementById('viewerEntries');
const loadMoreBtn = document.getElementById('loadMoreBtn');

function renderSidebarMonths(metas) {
  const numFmt = getNumFmt();
  const locale = getIntlLocale();
  monthSidebarList.textContent = '';

  if (metas.length === 0) {
    monthSidebarList.textContent = t('viewerSidebarEmpty');
    return;
  }

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = `month-nav-btn ${currentViewerScope === 'ALL' ? 'active' : ''}`;
  const allLabel = document.createElement('span');
  allLabel.textContent = t('viewerAllArchives');
  const allCount = document.createElement('span');
  allCount.className = 'muted small';
  allCount.textContent = numFmt.format(metas.reduce((s, m) => s + m.visitCount, 0));
  allBtn.append(allLabel, allCount);
  allBtn.addEventListener('click', () => selectViewerScope('ALL'));
  monthSidebarList.appendChild(allBtn);

  const byYear = new Map();
  for (const m of metas) {
    if (!byYear.has(m.year)) byYear.set(m.year, []);
    byYear.get(m.year).push(m);
  }

  for (const [year, items] of byYear.entries()) {
    const yrHeader = document.createElement('div');
    yrHeader.className = 'year-group-title';
    yrHeader.textContent = t('viewerYearGroup', { year, count: items.length });
    monthSidebarList.appendChild(yrHeader);

    for (const m of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `month-nav-btn ${currentViewerScope === m.month ? 'active' : ''}`;

      const lbl = document.createElement('span');
      lbl.textContent = formatMonthLabel(m.month, locale);

      const cnt = document.createElement('span');
      cnt.className = 'muted small';
      cnt.textContent = numFmt.format(m.visitCount);

      btn.append(lbl, cnt);
      btn.addEventListener('click', () => selectViewerScope(m.month));
      monthSidebarList.appendChild(btn);
    }
  }
}

async function selectViewerScope(scope) {
  currentViewerScope = scope;
  viewerOffset = 0;
  renderSidebarMonths(Array.from(archivedMetaMap.values()).sort((a, b) => b.month.localeCompare(a.month)));

  const isSingleMonth = scope !== 'ALL';
  exportSelectedMonthBtn.classList.toggle('hidden', !isSingleMonth);
  deleteSelectedMonthBtn.classList.toggle('hidden', !isSingleMonth);

  await loadViewerResults(false);
}

function renderEntryNode(entry) {
  const locale = getIntlLocale();
  const item = document.createElement('div');
  item.className = 'entry-item';

  const top = document.createElement('div');
  top.className = 'entry-top';

  const left = document.createElement('div');
  left.style.flex = '1';

  const titleEl = document.createElement('div');
  titleEl.className = 'entry-title';
  titleEl.textContent = entry.title || entry.url;
  left.appendChild(titleEl);

  if (isSafeHttpUrl(entry.url)) {
    const link = document.createElement('a');
    link.className = 'entry-url';
    link.href = entry.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = entry.url;
    left.appendChild(link);
  } else {
    const plain = document.createElement('span');
    plain.className = 'entry-url';
    plain.textContent = entry.url;
    left.appendChild(plain);
  }

  const meta = document.createElement('div');
  meta.className = 'entry-meta';

  const domainSpan = document.createElement('span');
  domainSpan.textContent = entry.domain || t('unknownDomain');

  const dateSpan = document.createElement('span');
  dateSpan.textContent = t('entryLastVisit', {
    date: new Date(entry.lastVisitTime).toLocaleString(locale)
  });

  const visitsBadge = document.createElement('span');
  visitsBadge.className = 'badge badge-muted';
  visitsBadge.textContent = t('entryVisitCount', { count: entry.visitCount });

  meta.append(domainSpan, dateSpan, visitsBadge);
  if (currentViewerScope === 'ALL' && entry.month) {
    const mSpan = document.createElement('span');
    mSpan.className = 'badge badge-muted';
    mSpan.textContent = entry.month;
    meta.appendChild(mSpan);
  }
  left.appendChild(meta);

  const detailsBtn = document.createElement('button');
  detailsBtn.type = 'button';
  detailsBtn.className = 'btn btn-sm';
  detailsBtn.textContent = t('entryTimesBtn');

  const detailsBox = document.createElement('div');
  detailsBox.className = 'visit-details hidden';

  detailsBtn.addEventListener('click', () => {
    const isHidden = detailsBox.classList.toggle('hidden');
    if (!isHidden && detailsBox.childElementCount === 0) {
      const list = [...(entry.visits || [])].sort((a, b) => b.visitTime - a.visitTime);
      for (const v of list) {
        const line = document.createElement('div');
        const ts = new Date(v.visitTime).toLocaleString(locale);
        line.textContent = v.transition ? `${ts} (${v.transition})` : ts;
        detailsBox.appendChild(line);
      }
    }
  });

  top.append(left, detailsBtn);
  item.append(top, detailsBox);
  return item;
}

async function loadViewerResults(append) {
  const numFmt = getNumFmt();
  const locale = getIntlLocale();

  if (!append) {
    viewerOffset = 0;
    viewerEntries.textContent = '';
  }

  const res = await searchArchives({
    query: searchInput.value,
    monthKey: currentViewerScope,
    sortBy: sortSelect.value,
    limit: VIEWER_PAGE_SIZE,
    offset: viewerOffset
  });

  if (!append) {
    const scopeLabel =
      currentViewerScope === 'ALL'
        ? t('viewerAllArchives').toLowerCase()
        : formatMonthLabel(currentViewerScope, locale);
    viewerSummary.textContent = t('viewerSummary', {
      count: numFmt.format(res.totalMatches),
      scope: scopeLabel
    });
  }

  if (res.items.length === 0 && !append) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = t('viewerNoResults');
    viewerEntries.appendChild(empty);
  } else {
    const frag = document.createDocumentFragment();
    for (const entry of res.items) {
      frag.appendChild(renderEntryNode(entry));
    }
    viewerEntries.appendChild(frag);
  }

  viewerOffset += res.items.length;
  loadMoreBtn.classList.toggle('hidden', !res.hasMore);
}

let searchDebounceTimer = null;
searchInput.addEventListener('input', () => {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    loadViewerResults(false).catch(console.error);
  }, 180);
});

sortSelect.addEventListener('change', () => {
  loadViewerResults(false).catch(console.error);
});

loadMoreBtn.addEventListener('click', () => {
  loadViewerResults(true).catch(console.error);
});

exportSelectedMonthBtn.addEventListener('click', async () => {
  if (currentViewerScope === 'ALL') return;
  await exportMonthsToJson([currentViewerScope], { bundle: false });
});

deleteSelectedMonthBtn.addEventListener('click', async () => {
  if (currentViewerScope === 'ALL') return;
  const ghCfg = await getGithubConfig();
  const bodyKey = ghCfg.enabled ? 'confirmDeleteBodyGithub' : 'confirmDeleteBody';
  const ok = await askConfirmation(
    t('confirmDeleteTitle'),
    t(bodyKey, {
      label: formatMonthLabel(currentViewerScope),
      month: currentViewerScope
    }),
    t('deleteBtn'),
    true
  );
  if (!ok) return;

  await deleteMonthArchive(currentViewerScope);
  currentViewerScope = 'ALL';
  await refreshGlobalState();
  await selectViewerScope('ALL');
});

// ---------------- TAB 3: IMPORT / EXPORT ----------------
const importDropzone = document.getElementById('importDropzone');
const importFileInput = document.getElementById('importFileInput');
const importResultNotice = document.getElementById('importResultNotice');
const exportScopeSelect = document.getElementById('exportScopeSelect');
const runExportBtn = document.getElementById('runExportBtn');
const exportResultNotice = document.getElementById('exportResultNotice');

function renderExportScopes(metas) {
  const locale = getIntlLocale();
  const prev = exportScopeSelect.value;
  exportScopeSelect.textContent = '';

  const optAll = document.createElement('option');
  optAll.value = 'ALL';
  optAll.textContent = t('exportAllOption', { count: metas.length });
  exportScopeSelect.appendChild(optAll);

  const years = Array.from(new Set(metas.map((m) => m.year))).sort((a, b) => b - a);
  for (const yr of years) {
    const count = metas.filter((m) => m.year === yr).length;
    const opt = document.createElement('option');
    opt.value = `YEAR:${yr}`;
    opt.textContent = t('exportYearOption', { year: yr, count });
    exportScopeSelect.appendChild(opt);
  }

  for (const m of metas) {
    const opt = document.createElement('option');
    opt.value = m.month;
    opt.textContent = `${m.month} — ${formatMonthLabel(m.month, locale)}`;
    exportScopeSelect.appendChild(opt);
  }

  if (Array.from(exportScopeSelect.options).some((o) => o.value === prev)) {
    exportScopeSelect.value = prev;
  }
}

async function handleImportFileList(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;

  importResultNotice.classList.remove('hidden', 'notice-ok');
  importResultNotice.textContent = t('importingCount', { count: files.length });

  const payloads = await Promise.all(
    files.map(async (f) => ({ name: f.name, text: await f.text() }))
  );

  const { importedMonths, errors } = await importJsonFiles(payloads);
  await refreshGlobalState();
  await loadViewerResults(false);

  if (errors.length === 0) {
    importResultNotice.classList.add('notice-ok');
    importResultNotice.textContent = t('importSuccess', { count: importedMonths.length });
  } else {
    importResultNotice.textContent = t('importPartialError', {
      errors: errors.length,
      ok: importedMonths.length,
      details: errors.join(' | ')
    });
  }
}

importFileInput.addEventListener('change', () => {
  handleImportFileList(importFileInput.files).catch(console.error);
  importFileInput.value = '';
});

importDropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  importDropzone.classList.add('dragover');
});

importDropzone.addEventListener('dragleave', () => {
  importDropzone.classList.remove('dragover');
});

importDropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  importDropzone.classList.remove('dragover');
  handleImportFileList(e.dataTransfer?.files).catch(console.error);
});

runExportBtn.addEventListener('click', async () => {
  const metas = await listMonthMeta();
  const scope = exportScopeSelect.value;
  let monthKeys = [];
  let bundleName;

  if (scope === 'ALL') {
    monthKeys = metas.map((m) => m.month);
    bundleName = 'history-archive-all.json';
  } else if (scope.startsWith('YEAR:')) {
    const yr = Number(scope.slice(5));
    monthKeys = metas.filter((m) => m.year === yr).map((m) => m.month);
    bundleName = `history-archive-${yr}.json`;
  } else {
    monthKeys = [scope];
  }

  exportResultNotice.classList.remove('hidden', 'notice-ok');
  if (monthKeys.length === 0) {
    exportResultNotice.textContent = t('exportEmptyNotice');
    return;
  }

  const mode = document.querySelector('input[name="exportMode"]:checked')?.value || 'separate';
  const count = await exportMonthsToJson(monthKeys, {
    bundle: mode === 'bundle',
    bundleName
  });

  exportResultNotice.classList.add('notice-ok');
  exportResultNotice.textContent = t('exportDoneNotice', { count });
});

// ---------------- TAB 4: AUTO-ARCHIVE ----------------
const autoEnabledInput = document.getElementById('autoEnabledInput');
const autoKeepMonthsInput = document.getElementById('autoKeepMonthsInput');
const autoCutoffPreview = document.getElementById('autoCutoffPreview');
const autoExportJsonInput = document.getElementById('autoExportJsonInput');
const saveAutoSettingsBtn = document.getElementById('saveAutoSettingsBtn');
const triggerAutoCycleBtn = document.getElementById('triggerAutoCycleBtn');
const autoSaveNotice = document.getElementById('autoSaveNotice');
const autoLastRunBox = document.getElementById('autoLastRunBox');

function updateCutoffPreview() {
  const locale = getIntlLocale();
  const keep = Math.max(1, Number(autoKeepMonthsInput.value) || 6);
  const cutoff = getCutoffMonthKey(keep, new Date());
  autoCutoffPreview.textContent = t('autoCutoffPreview', {
    label: formatMonthLabel(cutoff, locale),
    month: cutoff
  });
}

async function loadAutoSettingsUi() {
  const numFmt = getNumFmt();
  const locale = getIntlLocale();
  const s = await getSettings();

  autoEnabledInput.checked = Boolean(s.autoArchiveEnabled);
  autoKeepMonthsInput.value = String(s.keepMonths || 6);
  autoExportJsonInput.checked = Boolean(s.autoExportJson);
  updateCutoffPreview();

  if (s.lastAutoRunAt) {
    const dt = new Date(s.lastAutoRunAt).toLocaleString(locale);
    if (s.lastAutoStatus?.ok) {
      autoLastRunBox.textContent = t('autoLastRunBoxOk', {
        date: dt,
        months: s.lastAutoStatus.monthsArchived,
        visits: numFmt.format(s.lastAutoStatus.visitsArchived || 0),
        cutoff: s.lastAutoStatus.cutoffMonth
      });
    } else if (s.lastAutoStatus?.error) {
      autoLastRunBox.textContent = t('autoLastRunBoxErr', {
        date: dt,
        error: s.lastAutoStatus.error
      });
    }
  } else {
    autoLastRunBox.textContent = t('autoLastRunBoxNone');
  }
}

autoKeepMonthsInput.addEventListener('input', updateCutoffPreview);
document.querySelectorAll('.keep-preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    autoKeepMonthsInput.value = btn.dataset.months;
    updateCutoffPreview();
  });
});

saveAutoSettingsBtn.addEventListener('click', async () => {
  const keepMonths = Math.max(1, Math.min(120, Number(autoKeepMonthsInput.value) || 6));
  autoKeepMonthsInput.value = String(keepMonths);
  await saveSettings({
    autoArchiveEnabled: autoEnabledInput.checked,
    keepMonths,
    autoExportJson: autoExportJsonInput.checked
  });
  await chrome.runtime.sendMessage({ type: 'SYNC_ALARM' });

  autoSaveNotice.classList.remove('hidden');
  autoSaveNotice.classList.add('notice-ok');
  autoSaveNotice.textContent = t('settingsSavedNotice');
  await loadAutoSettingsUi();
});

triggerAutoCycleBtn.addEventListener('click', async () => {
  triggerAutoCycleBtn.disabled = true;
  autoSaveNotice.classList.remove('hidden', 'notice-ok');
  autoSaveNotice.textContent = t('autoCycleRunning');

  try {
    await saveSettings({
      autoArchiveEnabled: autoEnabledInput.checked,
      keepMonths: Math.max(1, Math.min(120, Number(autoKeepMonthsInput.value) || 6)),
      autoExportJson: autoExportJsonInput.checked
    });
    const resp = await chrome.runtime.sendMessage({ type: 'RUN_AUTO_ARCHIVE_NOW' });
    if (!resp?.ok) throw new Error(resp?.error || t('errUnknown'));

    const n = resp.result?.archived?.length || 0;
    autoSaveNotice.classList.add('notice-ok');
    autoSaveNotice.textContent =
      n > 0
        ? t('autoCycleDoneArchived', { count: n })
        : t('autoCycleDoneNone', { cutoff: formatMonthLabel(resp.result.cutoffMonth) });
    await refreshGlobalState();
    await loadAutoSettingsUi();
  } catch (err) {
    autoSaveNotice.textContent = t('popupErrorPrefix', { error: err.message });
  } finally {
    triggerAutoCycleBtn.disabled = false;
  }
});

langSelect.addEventListener('change', async () => {
  const pref = langSelect.value;
  await saveSettings({ language: pref });
  setActiveLanguage(pref);
  applyStaticAndPresetTranslations();
  await refreshGlobalState();
  await loadViewerResults(false);
  await loadAutoSettingsUi();
  await loadGithubUi();
});

// ---------------- TAB 5: GITHUB SYNC ----------------
const ghOpenNewRepoLink = document.getElementById('ghOpenNewRepoLink');
const ghOpenNewTokenLink = document.getElementById('ghOpenNewTokenLink');
const ghCreateRepoApiBtn = document.getElementById('ghCreateRepoApiBtn');
const ghSetupNotice = document.getElementById('ghSetupNotice');
const ghEnabledInput = document.getElementById('ghEnabledInput');
const ghOwnerInput = document.getElementById('ghOwnerInput');
const ghRepoInput = document.getElementById('ghRepoInput');
const ghBranchInput = document.getElementById('ghBranchInput');
const ghFolderInput = document.getElementById('ghFolderInput');
const ghTokenInput = document.getElementById('ghTokenInput');
const ghToggleTokenBtn = document.getElementById('ghToggleTokenBtn');
const ghAutoSyncInput = document.getElementById('ghAutoSyncInput');
const ghCompressGzipInput = document.getElementById('ghCompressGzipInput');
const ghSaveTestBtn = document.getElementById('ghSaveTestBtn');
const ghSyncNowBtn = document.getElementById('ghSyncNowBtn');
const ghSyncProgress = document.getElementById('ghSyncProgress');
const ghSyncNotice = document.getElementById('ghSyncNotice');
const ghLastSyncBox = document.getElementById('ghLastSyncBox');

function readGithubFormValues() {
  return {
    enabled: ghEnabledInput.checked,
    owner: ghOwnerInput.value.trim(),
    repo: ghRepoInput.value.trim(),
    branch: ghBranchInput.value.trim() || 'main',
    folder: ghFolderInput.value.trim(),
    token: ghTokenInput.value.trim(),
    autoSyncAfterArchive: ghAutoSyncInput.checked,
    compressGzip: ghCompressGzipInput.checked
  };
}

function updateNewRepoHref() {
  ghOpenNewRepoLink.href = buildCreatePrivateRepoUrl(
    ghRepoInput.value.trim() || 'vivaldi-history-archives'
  );
  ghOpenNewTokenLink.href = buildCreateTokenUrl();
}

async function loadGithubUi() {
  const locale = getIntlLocale();
  const numFmt = getNumFmt();
  const cfg = await getGithubConfig();

  ghEnabledInput.checked = Boolean(cfg.enabled);
  ghOwnerInput.value = cfg.owner || '';
  ghRepoInput.value = cfg.repo || '';
  ghBranchInput.value = cfg.branch || 'main';
  ghFolderInput.value = cfg.folder ?? 'archives';
  ghTokenInput.value = cfg.token || '';
  ghAutoSyncInput.checked = cfg.autoSyncAfterArchive !== false;
  ghCompressGzipInput.checked = Boolean(cfg.compressGzip);
  ghToggleTokenBtn.textContent =
    ghTokenInput.type === 'password' ? t('ghShowTokenBtn') : t('ghHideTokenBtn');
  updateNewRepoHref();

  if (cfg.lastSyncAt && cfg.lastSyncStatus?.ok) {
    ghLastSyncBox.textContent = t('ghLastSyncOk', {
      date: new Date(cfg.lastSyncAt).toLocaleString(locale),
      total: numFmt.format(cfg.lastSyncStatus.totalMonths || 0),
      pulled: numFmt.format(cfg.lastSyncStatus.pulled || 0),
      pushed: numFmt.format(cfg.lastSyncStatus.pushed || 0),
      skipped: numFmt.format(cfg.lastSyncStatus.skipped || 0)
    });
  } else {
    ghLastSyncBox.textContent = t('ghLastSyncNone');
  }
}

ghRepoInput.addEventListener('input', updateNewRepoHref);

ghToggleTokenBtn.addEventListener('click', () => {
  const show = ghTokenInput.type === 'password';
  ghTokenInput.type = show ? 'text' : 'password';
  ghToggleTokenBtn.textContent = show ? t('ghHideTokenBtn') : t('ghShowTokenBtn');
});

ghCreateRepoApiBtn.addEventListener('click', async () => {
  const form = readGithubFormValues();
  const targetRepo = form.repo || 'vivaldi-history-archives';
  ghSetupNotice.classList.remove('hidden', 'notice-ok');

  if (!form.token || !targetRepo) {
    ghSetupNotice.textContent = t('ghCreateRepoApiHint');
    return;
  }

  const granted = await requestGithubOriginPermission();
  if (!granted) {
    ghSetupNotice.textContent = t('ghPermissionDenied');
    return;
  }

  ghCreateRepoApiBtn.disabled = true;
  ghSetupNotice.textContent = t('ghCreatingRepo');
  try {
    const client = createGithubClient({ owner: form.owner, token: form.token });
    const created = await client.createPrivateRepository(targetRepo);
    ghOwnerInput.value = created.owner || form.owner;
    ghRepoInput.value = created.repo;
    ghBranchInput.value = created.branch || 'main';
    updateNewRepoHref();
    await saveGithubConfig({
      ...readGithubFormValues(),
      owner: created.owner || form.owner,
      repo: created.repo,
      branch: created.branch || 'main'
    });
    ghSetupNotice.classList.add('notice-ok');
    ghSetupNotice.textContent = t('ghCreateRepoOk', {
      repo: `${created.owner}/${created.repo}`
    });
  } catch (err) {
    ghSetupNotice.textContent = `${t('popupErrorPrefix', { error: err.message })} — ${t('ghCreateRepoApiHint')}`;
  } finally {
    ghCreateRepoApiBtn.disabled = false;
  }
});

ghSaveTestBtn.addEventListener('click', async () => {
  const form = readGithubFormValues();
  ghSyncNotice.classList.remove('hidden', 'notice-ok');

  if (!form.enabled && (!form.owner || !form.repo || !form.token)) {
    await saveGithubConfig(form);
    ghSyncNotice.classList.add('notice-ok');
    ghSyncNotice.textContent = t('settingsSavedNotice');
    return;
  }

  const granted = await requestGithubOriginPermission();
  if (!granted) {
    await saveGithubConfig({ ...form, enabled: false });
    ghEnabledInput.checked = false;
    ghSyncNotice.textContent = t('ghPermissionDenied');
    return;
  }

  ghSaveTestBtn.disabled = true;
  ghSyncNotice.textContent = t('ghTestingConn');
  try {
    const info = await testGithubConnection(form);
    await saveGithubConfig(form);
    ghSyncNotice.classList.add('notice-ok');
    ghSyncNotice.textContent = t('ghTestOk', {
      repo: info.fullName,
      count: info.remoteMonthsCount
    });
    await loadGithubUi();
  } catch (err) {
    ghSyncNotice.textContent = t('popupErrorPrefix', { error: err.message });
  } finally {
    ghSaveTestBtn.disabled = false;
  }
});

ghSyncNowBtn.addEventListener('click', async () => {
  const form = readGithubFormValues();
  ghSyncNotice.classList.remove('hidden', 'notice-ok');

  const granted = await requestGithubOriginPermission();
  if (!granted) {
    ghSyncNotice.textContent = t('ghPermissionDenied');
    return;
  }

  ghSyncNowBtn.disabled = true;
  ghSaveTestBtn.disabled = true;
  ghSyncProgress.classList.remove('hidden');
  ghSyncProgress.textContent = t('ghSyncRunning');
  ghSyncNotice.classList.add('hidden');

  try {
    const saved = await saveGithubConfig({ ...form, enabled: true });
    ghEnabledInput.checked = true;
    const res = await syncWithGithub(saved, {
      onProgress: ({ current, total, month }) => {
        ghSyncProgress.textContent = t('ghSyncProgress', { month, current, total });
      }
    });
    ghSyncNotice.classList.remove('hidden');
    ghSyncNotice.classList.add('notice-ok');
    ghSyncNotice.textContent = t('ghSyncSuccess', {
      pulled: res.pulled,
      pushed: res.pushed,
      skipped: res.skipped
    });
    await Promise.all([refreshGlobalState(), loadViewerResults(false), loadGithubUi()]);
  } catch (err) {
    ghSyncNotice.classList.remove('hidden', 'notice-ok');
    ghSyncNotice.textContent = t('popupErrorPrefix', { error: err.message });
  } finally {
    ghSyncProgress.classList.add('hidden');
    ghSyncNowBtn.disabled = false;
    ghSaveTestBtn.disabled = false;
  }
});

// Boot
(async () => {
  const settings = await getSettings();
  langSelect.value = settings.language || 'auto';
  setActiveLanguage(settings.language);
  applyStaticAndPresetTranslations();
  await Promise.all([
    refreshGlobalState(),
    loadViewerResults(false),
    loadAutoSettingsUi(),
    loadGithubUi()
  ]);
})().catch((err) => {
  console.error(err);
});
