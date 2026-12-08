import { formatMonthLabel, getCutoffMonthKey, toMonthKey } from './lib/date-utils.js';
import {
  deleteMonthArchive,
  getGlobalArchiveStats,
  getMonthArchive,
  listMonthMeta,
  searchArchives
} from './lib/db.js';
import {
  archiveSingleMonth,
  exportMonthsToJson,
  getSettings,
  importJsonFiles,
  saveSettings,
  scanActiveHistoryByMonth
} from './lib/history-service.js';

const numFmt = new Intl.NumberFormat('fr-FR');

function formatBytes(bytes) {
  if (!bytes) return '0 o';
  const units = ['o', 'Ko', 'Mo', 'Go'];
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
let selectedMonths = new Set();
let archivedMetaMap = new Map();
let currentViewerScope = 'ALL'; // 'ALL' | 'YEAR:2024' | '2024-05'
let viewerOffset = 0;
const VIEWER_PAGE_SIZE = 100;

// Header elements
const hdrMonths = document.getElementById('hdrMonths');
const hdrUrls = document.getElementById('hdrUrls');
const hdrVisits = document.getElementById('hdrVisits');
const hdrBytes = document.getElementById('hdrBytes');

// Modal elements
const confirmModal = document.getElementById('confirmModal');
const modalTitle = document.getElementById('modalTitle');
const modalBody = document.getElementById('modalBody');
const modalCancelBtn = document.getElementById('modalCancelBtn');
const modalConfirmBtn = document.getElementById('modalConfirmBtn');

function askConfirmation(title, message, confirmLabel = 'Confirmer', danger = false) {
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

async function refreshGlobalState() {
  const [stats, metas] = await Promise.all([getGlobalArchiveStats(), listMonthMeta()]);
  archivedMetaMap = new Map(metas.map((m) => [m.month, m]));

  hdrMonths.textContent = numFmt.format(stats.monthCount);
  hdrUrls.textContent = numFmt.format(stats.urlCount);
  hdrVisits.textContent = numFmt.format(stats.visitCount);
  hdrBytes.textContent = formatBytes(stats.totalBytes);

  renderSidebarMonths(metas);
  renderExportScopes(metas);
  if (activeMonths.length > 0) {
    renderActiveMonthsTable();
  }
}

// ---------------- TAB 1: SCANNER & ARCHIVER ----------------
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
const selectedCountSpan = document.getElementById('selectedCount');
const archiveResultNotice = document.getElementById('archiveResultNotice');
const selectAllMonths = document.getElementById('selectAllMonths');
const activeMonthsBody = document.getElementById('activeMonthsBody');

function updateSelectionControls() {
  selectedCountSpan.textContent = String(selectedMonths.size);
  runArchiveBtn.disabled = selectedMonths.size === 0;
  selectAllMonths.checked =
    activeMonths.length > 0 && activeMonths.every((m) => selectedMonths.has(m.month));
}

function renderActiveMonthsTable() {
  const currentMonth = toMonthKey(new Date());
  activeMonthsBody.textContent = '';

  if (activeMonths.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'muted';
    td.textContent = 'Aucun historique actif trouvé dans Vivaldi.';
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
    strong.textContent = `${item.month} — ${formatMonthLabel(item.month)}`;
    tdMonth.appendChild(strong);
    if (item.month === currentMonth) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-warn';
      badge.style.marginLeft = '8px';
      badge.textContent = 'Mois en cours';
      tdMonth.appendChild(badge);
    }

    const tdUrls = document.createElement('td');
    tdUrls.textContent = `${numFmt.format(item.urlCount)} URL`;

    const tdStatus = document.createElement('td');
    const meta = archivedMetaMap.get(item.month);
    const statusBadge = document.createElement('span');
    if (meta) {
      statusBadge.className = 'badge badge-ok';
      statusBadge.textContent = `Archivé (${numFmt.format(meta.visitCount)} visites)`;
    } else {
      statusBadge.className = 'badge badge-muted';
      statusBadge.textContent = 'Non archivé';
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
  scanProgressLabel.textContent = 'Analyse de l’historique Vivaldi en cours…';

  try {
    activeMonths = await scanActiveHistoryByMonth(({ scannedMonths, currentMonth, foundMonths }) => {
      scanProgressLabel.textContent = `Analyse de ${currentMonth} (${scannedMonths} mois parcourus, ${foundMonths} actifs)…`;
      scanProgressFill.style.width = `${Math.min(95, 10 + scannedMonths * 1.2)}%`;
    });

    scanProgressFill.style.width = '100%';
    scanProgressLabel.textContent = `Analyse terminée : ${activeMonths.length} mois trouvés.`;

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
    scanProgressLabel.textContent = `Erreur lors du scan : ${err.message}`;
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
  const monthsToRun = Array.from(selectedMonths).sort();
  if (monthsToRun.length === 0) return;

  const backupOnly = optBackupOnly.checked;
  const exportJson = optExportJson.checked;
  const currentMonth = toMonthKey(new Date());
  const includesCurrent = monthsToRun.includes(currentMonth);

  const actionText = backupOnly
    ? `Sauvegarder ${monthsToRun.length} mois dans IndexedDB (sans rien supprimer de Vivaldi)`
    : `Archiver ${monthsToRun.length} mois dans IndexedDB puis supprimer ces visites de Vivaldi`;
  const extraWarning = includesCurrent
    ? ' Attention : le mois en cours est sélectionné.'
    : '';

  const confirmed = await askConfirmation(
    'Confirmer l’archivage',
    `${actionText} (${monthsToRun[0]} → ${monthsToRun[monthsToRun.length - 1]}).${extraWarning}`,
    backupOnly ? 'Sauvegarder' : 'Archiver et purger',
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
      scanProgressLabel.textContent = `Archivage de ${monthKey} (${processed + 1}/${monthsToRun.length})…`;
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
    scanProgressLabel.textContent = `Archivage terminé (${processed} mois).`;

    archiveResultNotice.classList.remove('hidden');
    archiveResultNotice.classList.add('notice-ok');
    archiveResultNotice.textContent = backupOnly
      ? `Sauvegarde terminée : ${processed} mois, ${numFmt.format(totalVisits)} visites enregistrées dans IndexedDB.`
      : `Archivage terminé : ${processed} mois (${numFmt.format(totalVisits)} visites sur ${numFmt.format(totalUrls)} URL) archivés et retirés de Vivaldi. Astuce : pour réduire la taille du fichier History sur disque, fermez Vivaldi et lancez « sqlite3 History "VACUUM;" » après sauvegarde.`;

    await refreshGlobalState();
    renderActiveMonthsTable();
  } catch (err) {
    archiveResultNotice.classList.remove('hidden', 'notice-ok');
    archiveResultNotice.textContent = `Erreur pendant l’archivage : ${err.message}`;
  } finally {
    scanBtn.disabled = false;
    updateSelectionControls();
  }
});

// ---------------- TAB 2: CONSULTER ----------------
const monthSidebarList = document.getElementById('monthSidebarList');
const searchInput = document.getElementById('searchInput');
const sortSelect = document.getElementById('sortSelect');
const exportSelectedMonthBtn = document.getElementById('exportSelectedMonthBtn');
const deleteSelectedMonthBtn = document.getElementById('deleteSelectedMonthBtn');
const viewerSummary = document.getElementById('viewerSummary');
const viewerEntries = document.getElementById('viewerEntries');
const loadMoreBtn = document.getElementById('loadMoreBtn');

function renderSidebarMonths(metas) {
  monthSidebarList.textContent = '';
  if (metas.length === 0) {
    monthSidebarList.textContent = 'Aucune archive enregistrée.';
    return;
  }

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = `month-nav-btn ${currentViewerScope === 'ALL' ? 'active' : ''}`;
  allBtn.innerHTML = '<span>Toutes les archives</span>';
  const allCount = document.createElement('span');
  allCount.className = 'muted small';
  allCount.textContent = numFmt.format(metas.reduce((s, m) => s + m.visitCount, 0));
  allBtn.appendChild(allCount);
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
    yrHeader.textContent = `${year} (${items.length} mois)`;
    monthSidebarList.appendChild(yrHeader);

    for (const m of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `month-nav-btn ${currentViewerScope === m.month ? 'active' : ''}`;

      const lbl = document.createElement('span');
      lbl.textContent = formatMonthLabel(m.month);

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
  domainSpan.textContent = entry.domain || 'inconnu';

  const dateSpan = document.createElement('span');
  dateSpan.textContent = `Dernière visite : ${new Date(entry.lastVisitTime).toLocaleString('fr-FR')}`;

  const visitsBadge = document.createElement('span');
  visitsBadge.className = 'badge badge-muted';
  visitsBadge.textContent = `${entry.visitCount} visite(s)`;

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
  detailsBtn.textContent = 'Horaires';

  const detailsBox = document.createElement('div');
  detailsBox.className = 'visit-details hidden';

  detailsBtn.addEventListener('click', () => {
    const isHidden = detailsBox.classList.toggle('hidden');
    if (!isHidden && detailsBox.childElementCount === 0) {
      const list = [...(entry.visits || [])].sort((a, b) => b.visitTime - a.visitTime);
      for (const v of list) {
        const line = document.createElement('div');
        const ts = new Date(v.visitTime).toLocaleString('fr-FR');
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
      currentViewerScope === 'ALL' ? 'toutes les archives' : formatMonthLabel(currentViewerScope);
    viewerSummary.textContent = `${numFmt.format(res.totalMatches)} URL trouvée(s) dans ${scopeLabel}.`;
  }

  if (res.items.length === 0 && !append) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = 'Aucun résultat pour cette recherche.';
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
  const ok = await askConfirmation(
    'Supprimer cette archive',
    `Voulez-vous supprimer définitivement l’archive IndexedDB de ${formatMonthLabel(currentViewerScope)} (${currentViewerScope}) ? Pensez à l’avoir exportée en JSON si nécessaire.`,
    'Supprimer',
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
  const prev = exportScopeSelect.value;
  exportScopeSelect.textContent = '';

  const optAll = document.createElement('option');
  optAll.value = 'ALL';
  optAll.textContent = `Toutes les archives (${metas.length} mois)`;
  exportScopeSelect.appendChild(optAll);

  const years = Array.from(new Set(metas.map((m) => m.year))).sort((a, b) => b - a);
  for (const yr of years) {
    const count = metas.filter((m) => m.year === yr).length;
    const opt = document.createElement('option');
    opt.value = `YEAR:${yr}`;
    opt.textContent = `Année ${yr} (${count} mois)`;
    exportScopeSelect.appendChild(opt);
  }

  for (const m of metas) {
    const opt = document.createElement('option');
    opt.value = m.month;
    opt.textContent = `${m.month} — ${formatMonthLabel(m.month)}`;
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
  importResultNotice.textContent = `Importation de ${files.length} fichier(s)…`;

  const payloads = await Promise.all(
    files.map(async (f) => ({ name: f.name, text: await f.text() }))
  );

  const { importedMonths, errors } = await importJsonFiles(payloads);
  await refreshGlobalState();
  await loadViewerResults(false);

  if (errors.length === 0) {
    importResultNotice.classList.add('notice-ok');
    importResultNotice.textContent = `Import réussi : ${importedMonths.length} archive(s) mensuelle(s) fusionnée(s) dans IndexedDB.`;
  } else {
    importResultNotice.textContent = `Import terminé avec ${errors.length} erreur(s) (${importedMonths.length} réussie(s)) : ${errors.join(' | ')}`;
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
    bundleName = 'history-archive-complet.json';
  } else if (scope.startsWith('YEAR:')) {
    const yr = Number(scope.slice(5));
    monthKeys = metas.filter((m) => m.year === yr).map((m) => m.month);
    bundleName = `history-archive-${yr}.json`;
  } else {
    monthKeys = [scope];
  }

  exportResultNotice.classList.remove('hidden', 'notice-ok');
  if (monthKeys.length === 0) {
    exportResultNotice.textContent = 'Aucune archive à exporter pour ce périmètre.';
    return;
  }

  const mode = document.querySelector('input[name="exportMode"]:checked')?.value || 'separate';
  const count = await exportMonthsToJson(monthKeys, {
    bundle: mode === 'bundle',
    bundleName
  });

  exportResultNotice.classList.add('notice-ok');
  exportResultNotice.textContent = `${count} fichier(s) JSON téléchargé(s).`;
});

// ---------------- TAB 4: AUTOMATIQUE ----------------
const autoEnabledInput = document.getElementById('autoEnabledInput');
const autoKeepMonthsInput = document.getElementById('autoKeepMonthsInput');
const autoCutoffPreview = document.getElementById('autoCutoffPreview');
const autoExportJsonInput = document.getElementById('autoExportJsonInput');
const saveAutoSettingsBtn = document.getElementById('saveAutoSettingsBtn');
const triggerAutoCycleBtn = document.getElementById('triggerAutoCycleBtn');
const autoSaveNotice = document.getElementById('autoSaveNotice');
const autoLastRunBox = document.getElementById('autoLastRunBox');

function updateCutoffPreview() {
  const keep = Math.max(1, Number(autoKeepMonthsInput.value) || 6);
  const cutoff = getCutoffMonthKey(keep, new Date());
  autoCutoffPreview.textContent = `Avec ce réglage aujourd’hui, tout mois antérieur à ${formatMonthLabel(cutoff)} (${cutoff}) sera archivé automatiquement.`;
}

async function loadAutoSettingsUi() {
  const s = await getSettings();
  autoEnabledInput.checked = Boolean(s.autoArchiveEnabled);
  autoKeepMonthsInput.value = String(s.keepMonths || 6);
  autoExportJsonInput.checked = Boolean(s.autoExportJson);
  updateCutoffPreview();

  if (s.lastAutoRunAt) {
    const dt = new Date(s.lastAutoRunAt).toLocaleString('fr-FR');
    if (s.lastAutoStatus?.ok) {
      autoLastRunBox.textContent = `Dernière exécution (${dt}) : ${s.lastAutoStatus.monthsArchived} mois archivé(s), ${numFmt.format(s.lastAutoStatus.visitsArchived || 0)} visites (seuil < ${s.lastAutoStatus.cutoffMonth}).`;
    } else if (s.lastAutoStatus?.error) {
      autoLastRunBox.textContent = `Dernière exécution (${dt}) en erreur : ${s.lastAutoStatus.error}`;
    }
  } else {
    autoLastRunBox.textContent = 'Aucune exécution automatique enregistrée pour le moment.';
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
  autoSaveNotice.textContent = 'Réglages enregistrés et planification mise à jour.';
  await loadAutoSettingsUi();
});

triggerAutoCycleBtn.addEventListener('click', async () => {
  triggerAutoCycleBtn.disabled = true;
  autoSaveNotice.classList.remove('hidden', 'notice-ok');
  autoSaveNotice.textContent = 'Exécution du cycle automatique en cours…';

  try {
    await saveSettings({
      autoArchiveEnabled: autoEnabledInput.checked,
      keepMonths: Math.max(1, Math.min(120, Number(autoKeepMonthsInput.value) || 6)),
      autoExportJson: autoExportJsonInput.checked
    });
    const resp = await chrome.runtime.sendMessage({ type: 'RUN_AUTO_ARCHIVE_NOW' });
    if (!resp?.ok) throw new Error(resp?.error || 'Erreur inconnue');

    const n = resp.result?.archived?.length || 0;
    autoSaveNotice.classList.add('notice-ok');
    autoSaveNotice.textContent =
      n > 0
        ? `Cycle terminé : ${n} mois archivé(s) et purgé(s) de Vivaldi.`
        : `Cycle terminé : aucun mois actif antérieur à ${formatMonthLabel(resp.result.cutoffMonth)}.`;
    await refreshGlobalState();
    await loadAutoSettingsUi();
  } catch (err) {
    autoSaveNotice.textContent = `Erreur : ${err.message}`;
  } finally {
    triggerAutoCycleBtn.disabled = false;
  }
});

// Boot
Promise.all([refreshGlobalState(), loadViewerResults(false), loadAutoSettingsUi()]).catch((err) => {
  console.error(err);
});
