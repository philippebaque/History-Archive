/**
 * Lightweight bilingual (EN / FR) i18n helper with automatic browser detection
 * and optional user language override.
 */

export const TRANSLATIONS = {
  en: {
    appTitle: 'History Archive — Vivaldi Manager',
    appSubtitle: 'Monthly archiving & offline browsing for Vivaldi',
    langLabel: 'Language',
    langAuto: 'Auto',
    langEn: 'English',
    langFr: 'Français',

    // Header stats
    hdrMonthsLabel: 'archived months',
    hdrUrlsLabel: 'URLs',
    hdrVisitsLabel: 'visits',
    hdrEstimatedSize: 'Estimated size:',
    byteUnits: 'B,KB,MB,GB',

    // Tabs
    tabArchive: 'Scan & Archive',
    tabViewer: 'Browse Archives',
    tabIo: 'JSON Import / Export',
    tabAuto: 'Auto-Archive',
    tabGithub: 'GitHub Sync',

    // Popup
    popupAutoOn: 'Auto: On',
    popupAutoOff: 'Auto: Off',
    popupMonthsArchived: 'Archived months',
    popupUrls: 'URLs',
    popupVisits: 'Visits',
    popupLoading: 'Loading…',
    popupAutoSummaryOn: 'Retention: last {months} months (archiving before {cutoff}).',
    popupAutoSummaryOff: 'Monthly automatic archiving is disabled.',
    popupLastRunOk: 'Last run ({date}): {count} month(s) archived.',
    popupLastRunErr: 'Last run ({date}) failed: {error}',
    popupLastRunNone: 'No automatic cycle executed yet.',
    popupOpenApp: 'Open manager & archives',
    popupRunAutoNow: 'Run auto-archive now',
    popupRunning: 'Archiving…',
    popupDoneArchived: 'Done: {count} month(s) archived.',
    popupDoneNone: 'No month earlier than {cutoff} to archive.',
    popupErrorPrefix: 'Error: {error}',
    popupLoadError: 'Loading error: {error}',

    // Tab 1: Scan & Archive
    scanBtn: 'Scan active Vivaldi history',
    presetBeforeYear: 'Before current year',
    presetOlder6: 'Older than 6 months',
    presetOlder12: 'Older than 12 months',
    presetClear: 'Clear selection',
    scanStarting: 'Scanning Vivaldi history…',
    scanProgress: 'Scanning {month} ({scanned} months checked, {found} active)…',
    scanDone: 'Scan complete: {count} active month(s) found.',
    scanError: 'Scan error: {error}',
    optExportJson: 'Also download a JSON file for each archived month',
    optBackupOnly: 'Backup-only mode (do not delete from Vivaldi)',
    archiveSelectedBtn: 'Archive selection ({count} months)',
    thMonth: 'Month',
    thActiveUrls: 'Active URLs in Vivaldi',
    thIdbStatus: 'IndexedDB status',
    tableScanPrompt: 'Click "Scan active Vivaldi history" to list available months.',
    tableEmptyHistory: 'No active history found in Vivaldi.',
    badgeCurrentMonth: 'Current month',
    badgeArchivedVisits: 'Archived ({count} visits)',
    badgeNotArchived: 'Not archived',
    urlCountUnit: '{count} URLs',
    confirmArchiveTitle: 'Confirm archiving',
    confirmArchiveBodyBackup: 'Save {count} month(s) into IndexedDB without deleting anything from Vivaldi',
    confirmArchiveBodyPurge: 'Archive {count} month(s) into IndexedDB and then delete those visits from Vivaldi',
    confirmArchiveCurrentWarn: ' Warning: the current in-progress month is selected.',
    confirmBtnBackup: 'Save only',
    confirmBtnPurge: 'Archive & purge',
    cancelBtn: 'Cancel',
    confirmDefaultBtn: 'Confirm',
    archivingProgress: 'Archiving {month} ({current}/{total})…',
    archivingDoneLabel: 'Archiving complete ({count} months).',
    archivingSuccessBackup: 'Backup complete: {months} month(s), {visits} visits saved to IndexedDB.',
    archivingSuccessPurge:
      'Archiving complete: {months} month(s) ({visits} visits across {urls} URLs) archived and removed from Vivaldi. Tip: to shrink the History file on disk, close Vivaldi and run "sqlite3 History VACUUM;" after backing it up.',
    archivingError: 'Error during archiving: {error}',

    // Tab 2: Viewer
    viewerSidebarTitle: 'Archived periods',
    viewerSidebarEmpty: 'No archives saved.',
    viewerAllArchives: 'All archives',
    viewerYearGroup: '{year} ({count} mo)',
    searchPlaceholder: 'Search by title, URL or domain…',
    sortRecent: 'Most recent',
    sortOldest: 'Oldest',
    sortVisits: 'Most visited',
    exportMonthBtn: 'Export this month (JSON)',
    deleteMonthBtn: 'Delete archive',
    loadMoreBtn: 'Show next 100 results',
    viewerSummary: '{count} matching URL(s) in {scope}.',
    viewerNoResults: 'No results match this search.',
    entryLastVisit: 'Last visit: {date}',
    entryVisitCount: '{count} visit(s)',
    entryTimesBtn: 'Visit times',
    unknownDomain: 'unknown',
    confirmDeleteTitle: 'Delete this archive',
    confirmDeleteBody:
      'Permanently delete the IndexedDB archive for {label} ({month})? Make sure you have exported it to JSON if needed.',
    confirmDeleteBodyGithub:
      'Delete the local IndexedDB archive for {label} ({month})? The remote file in your private GitHub repository is kept and will be re-imported on the next sync unless deleted on GitHub.',
    deleteBtn: 'Delete',

    // Tab 3: Import / Export
    importTitle: 'Import JSON files',
    importDesc:
      'Import monthly archives (history-archive-YYYY-MM.json) or a bundle file. Existing visits are merged without duplicates.',
    dropzonePrompt: 'Drag and drop your .json files here',
    dropzoneOr: 'or',
    importingCount: 'Importing {count} file(s)…',
    importSuccess: 'Import complete: {count} monthly archive(s) merged into IndexedDB.',
    importPartialError: 'Import finished with {errors} error(s) ({ok} succeeded): {details}',
    exportTitle: 'Export archives',
    exportDesc: 'Back up your IndexedDB archives to disk as portable JSON files.',
    exportScopeLabel: 'Export scope',
    exportAllOption: 'All archives ({count} months)',
    exportYearOption: 'Year {year} ({count} months)',
    exportModeSeparate: 'One JSON file per month (history-archive-YYYY-MM.json)',
    exportModeBundle: 'A single bundled JSON file',
    exportRunBtn: 'Download JSON export',
    exportEmptyNotice: 'No archives available for this scope.',
    exportDoneNotice: '{count} JSON file(s) downloaded.',

    // Tab 4: Auto-Archive
    autoTitle: 'Monthly automatic archiving',
    autoDesc:
      'A lightweight background check runs periodically to archive every completed month older than your retention window and remove it from Vivaldi.',
    autoEnableLabel: 'Enable monthly automatic archiving',
    autoKeepLabel: 'Keep the last N months in Vivaldi',
    autoKeepPreset: '{count} mo',
    autoCutoffPreview:
      'With this setting today, every month earlier than {label} ({month}) will be archived automatically.',
    autoExportJsonLabel: 'Also download a JSON file to Downloads for each archived month',
    saveSettingsBtn: 'Save settings',
    runCycleNowBtn: 'Run cycle now',
    settingsSavedNotice: 'Settings saved and schedule updated.',
    autoCycleRunning: 'Running automatic cycle…',
    autoCycleDoneArchived: 'Cycle complete: {count} month(s) archived and purged from Vivaldi.',
    autoCycleDoneNone: 'Cycle complete: no active months earlier than {cutoff}.',
    autoLastRunBoxOk:
      'Last run ({date}): {months} month(s) archived, {visits} visits (cutoff < {cutoff}).',
    autoLastRunBoxErr: 'Last run ({date}) failed: {error}',
    autoLastRunBoxNone: 'No automatic run recorded yet.',

    // Tab 5: GitHub Sync
    ghSecurityTitle: 'Security & privacy notice (important)',
    ghSecurityDesc1:
      'Your browsing history contains sensitive personal data (URLs, page titles, exact timestamps).',
    ghSecurityRule1:
      'Always store archives in a dedicated PRIVATE GitHub repository — never in a public repository or in the extension’s source code repository.',
    ghSecurityRule2:
      'Use a Fine-grained Personal Access Token scoped strictly to that single repository, with only "Contents: Read and write" permission.',
    ghSecurityRule3:
      'For your safety, the extension verifies repository visibility and refuses to sync with any public repository.',
    ghSetupTitle: 'Create a dedicated private repository (if you don’t have one yet)',
    ghSetupStep1:
      'Create a dedicated private repository on GitHub (recommended name: vivaldi-history-archives), or create it directly below if your token has repo-creation rights.',
    ghSetupStep2:
      'Create a Fine-grained Personal Access Token restricted to that single private repository with Contents: Read and write.',
    ghSetupStep3:
      'Enter the same repository and a token on each of your Macs to share and merge archives bidirectionally.',
    ghCreateRepoWebBtn: 'Create private repo on GitHub ↗',
    ghCreateTokenWebBtn: 'Create Fine-grained Token ↗',
    ghCreateRepoApiBtn: 'Create private repo via API',
    ghConfigTitle: 'GitHub synchronization settings',
    ghEnableLabel: 'Enable bidirectional GitHub sync (optional)',
    ghOwnerLabel: 'GitHub username or organization',
    ghRepoLabel: 'Dedicated private repository name',
    ghRepoPlaceholder: 'vivaldi-history-archives',
    ghBranchLabel: 'Branch',
    ghFolderLabel: 'Subfolder in repository',
    ghTokenLabel: 'Personal Access Token (stored locally only)',
    ghTokenPlaceholder: 'github_pat_...',
    ghShowTokenBtn: 'Show',
    ghHideTokenBtn: 'Hide',
    ghAutoSyncLabel: 'Automatically sync after archiving (manual & auto-archive)',
    ghCompressLabel:
      'Compress remote files as .json.gz (smaller repo & avoids 1 MB API limit; uncheck for plain .json)',
    ghSaveTestBtn: 'Save & test connection',
    ghSyncNowBtn: 'Sync now (bidirectional)',
    ghPermissionDenied:
      'Permission to access api.github.com was denied. GitHub sync remains disabled.',
    ghTestingConn: 'Checking private repository on GitHub…',
    ghTestOk: 'Connected to private repository {repo} ({count} remote month(s) found). Settings saved.',
    ghCreatingRepo: 'Creating private repository on GitHub…',
    ghCreateRepoOk:
      'Private repository {repo} created and settings filled in. Now generate a Fine-grained Token scoped only to this repository if needed.',
    ghCreateRepoApiHint:
      'Enter a token and repository name first. Note: if your token is already scoped to existing repositories, use "Create private repo on GitHub ↗" instead.',
    ghSyncRunning: 'Running bidirectional sync with GitHub…',
    ghSyncProgress: 'Syncing {month} ({current}/{total})…',
    ghSyncSuccess:
      'Sync complete: {pulled} month(s) pulled/updated locally, {pushed} month(s) pushed to GitHub, {skipped} unchanged.',
    ghLastSyncOk:
      'Last sync ({date}): {total} month(s) ({pulled} pulled, {pushed} pushed, {skipped} unchanged).',
    ghLastSyncNone: 'No GitHub sync run yet.',
    archivingSuccessGithubSuffix: ' GitHub sync: {pulled} pulled, {pushed} pushed.',
    archivingErrorGithubSuffix: ' (GitHub sync failed: {error})',

    // Shared service/validation errors
    errInvalidMonthKey: 'Invalid month key: {value}',
    errMissingUrl: 'Invalid entry: missing URL.',
    errInvalidJson: 'Invalid JSON: {error}',
    errUnrecognizedJson: 'Unrecognized JSON format (expected a monthly archive or bundle).',
    errEmptyJsonArchives: 'The JSON file contains no monthly archives.',
    errInvalidMonthlyArchive: 'Invalid monthly archive for month: {month}',
    errOpenIndexedDb: 'Unable to open IndexedDB.',
    errTxIndexedDb: 'IndexedDB transaction error.',
    errTxAbortIndexedDb: 'IndexedDB transaction aborted.',
    errVerifyIndexedDb: 'IndexedDB verification failed for {month} — deletion aborted.',
    errUnknown: 'Unknown error',
    errGithubMissingConfig: 'Please fill in GitHub owner, repository name, and token.',
    errGithubAuthFailed: 'GitHub authentication failed (401): {message}',
    errGithubForbidden: 'GitHub permission denied (403): {message}',
    errGithubMissingRepoName: 'Please enter a repository name first.',
    errGithubCreateRepoFailed: 'Failed to create private repository',
    errGithubRepoPublic:
      'Security block: the target GitHub repository is PUBLIC. Browsing history archives can only be synced to a PRIVATE repository.',
    errGithubRepoNotFound: 'Repository "{repo}" not found or inaccessible with this token.',
    errGithubVerifyRepoFailed: 'Failed to verify GitHub repository',
    errGithubListFailed: 'Failed to list archive files on GitHub',
    errGithubFetchFileFailed: 'Failed to download {path} from GitHub',
    errGithubPushFailed: 'Failed to upload {path} to GitHub'
  },

  fr: {
    appTitle: 'History Archive — Gestionnaire Vivaldi',
    appSubtitle: 'Archivage mensuel & consultation hors-ligne pour Vivaldi',
    langLabel: 'Langue',
    langAuto: 'Auto',
    langEn: 'English',
    langFr: 'Français',

    // Header stats
    hdrMonthsLabel: 'mois archivés',
    hdrUrlsLabel: 'URL',
    hdrVisitsLabel: 'visites',
    hdrEstimatedSize: 'Taille estimée :',
    byteUnits: 'o,Ko,Mo,Go',

    // Tabs
    tabArchive: 'Scanner & Archiver',
    tabViewer: 'Consulter les archives',
    tabIo: 'Import / Export JSON',
    tabAuto: 'Archivage automatique',
    tabGithub: 'Synchro GitHub',

    // Popup
    popupAutoOn: 'Auto : Actif',
    popupAutoOff: 'Auto : Inactif',
    popupMonthsArchived: 'Mois archivés',
    popupUrls: 'URL',
    popupVisits: 'Visites',
    popupLoading: 'Chargement…',
    popupAutoSummaryOn: 'Conservation : {months} mois récents (archivage avant {cutoff}).',
    popupAutoSummaryOff: 'L’archivage automatique mensuel est désactivé.',
    popupLastRunOk: 'Dernier cycle ({date}) : {count} mois archivé(s).',
    popupLastRunErr: 'Dernier cycle ({date}) en erreur : {error}',
    popupLastRunNone: 'Aucun cycle automatique exécuté pour le moment.',
    popupOpenApp: 'Ouvrir le gestionnaire & les archives',
    popupRunAutoNow: 'Lancer l’archivage auto maintenant',
    popupRunning: 'Archivage en cours…',
    popupDoneArchived: 'Terminé : {count} mois archivé(s).',
    popupDoneNone: 'Aucun mois antérieur à {cutoff} à archiver.',
    popupErrorPrefix: 'Erreur : {error}',
    popupLoadError: 'Erreur de chargement : {error}',

    // Tab 1: Scan & Archive
    scanBtn: 'Scanner l’historique actif de Vivaldi',
    presetBeforeYear: 'Avant l’année en cours',
    presetOlder6: 'Plus vieux que 6 mois',
    presetOlder12: 'Plus vieux que 12 mois',
    presetClear: 'Tout désélectionner',
    scanStarting: 'Analyse de l’historique Vivaldi en cours…',
    scanProgress: 'Analyse de {month} ({scanned} mois parcourus, {found} actifs)…',
    scanDone: 'Analyse terminée : {count} mois trouvés.',
    scanError: 'Erreur lors du scan : {error}',
    optExportJson: 'Télécharger aussi un fichier JSON par mois',
    optBackupOnly: 'Mode sauvegarde seule (ne pas supprimer de Vivaldi)',
    archiveSelectedBtn: 'Archiver la sélection ({count} mois)',
    thMonth: 'Mois',
    thActiveUrls: 'URL actives dans Vivaldi',
    thIdbStatus: 'Statut dans IndexedDB',
    tableScanPrompt: 'Cliquez sur « Scanner l’historique actif de Vivaldi » pour lister vos mois disponibles.',
    tableEmptyHistory: 'Aucun historique actif trouvé dans Vivaldi.',
    badgeCurrentMonth: 'Mois en cours',
    badgeArchivedVisits: 'Archivé ({count} visites)',
    badgeNotArchived: 'Non archivé',
    urlCountUnit: '{count} URL',
    confirmArchiveTitle: 'Confirmer l’archivage',
    confirmArchiveBodyBackup: 'Sauvegarder {count} mois dans IndexedDB (sans rien supprimer de Vivaldi)',
    confirmArchiveBodyPurge: 'Archiver {count} mois dans IndexedDB puis supprimer ces visites de Vivaldi',
    confirmArchiveCurrentWarn: ' Attention : le mois en cours est sélectionné.',
    confirmBtnBackup: 'Sauvegarder',
    confirmBtnPurge: 'Archiver et purger',
    cancelBtn: 'Annuler',
    confirmDefaultBtn: 'Confirmer',
    archivingProgress: 'Archivage de {month} ({current}/{total})…',
    archivingDoneLabel: 'Archivage terminé ({count} mois).',
    archivingSuccessBackup: 'Sauvegarde terminée : {months} mois, {visits} visites enregistrées dans IndexedDB.',
    archivingSuccessPurge:
      'Archivage terminé : {months} mois ({visits} visites sur {urls} URL) archivés et retirés de Vivaldi. Astuce : pour réduire la taille du fichier History sur disque, fermez Vivaldi et lancez « sqlite3 History "VACUUM;" » après sauvegarde.',
    archivingError: 'Erreur pendant l’archivage : {error}',

    // Tab 2: Viewer
    viewerSidebarTitle: 'Périodes archivées',
    viewerSidebarEmpty: 'Aucune archive enregistrée.',
    viewerAllArchives: 'Toutes les archives',
    viewerYearGroup: '{year} ({count} mois)',
    searchPlaceholder: 'Rechercher par titre, URL ou domaine…',
    sortRecent: 'Plus récent',
    sortOldest: 'Plus ancien',
    sortVisits: 'Plus visité',
    exportMonthBtn: 'Exporter ce mois (JSON)',
    deleteMonthBtn: 'Supprimer l’archive',
    loadMoreBtn: 'Afficher 100 résultats suivants',
    viewerSummary: '{count} URL trouvée(s) dans {scope}.',
    viewerNoResults: 'Aucun résultat pour cette recherche.',
    entryLastVisit: 'Dernière visite : {date}',
    entryVisitCount: '{count} visite(s)',
    entryTimesBtn: 'Horaires',
    unknownDomain: 'inconnu',
    confirmDeleteTitle: 'Supprimer cette archive',
    confirmDeleteBody:
      'Voulez-vous supprimer définitivement l’archive IndexedDB de {label} ({month}) ? Pensez à l’avoir exportée en JSON si nécessaire.',
    confirmDeleteBodyGithub:
      'Supprimer l’archive locale IndexedDB de {label} ({month}) ? Le fichier sur votre dépôt GitHub privé est conservé et sera réimporté à la prochaine synchronisation (sauf suppression sur GitHub).',
    deleteBtn: 'Supprimer',

    // Tab 3: Import / Export
    importTitle: 'Importer des fichiers JSON',
    importDesc:
      'Importez des archives mensuelles (history-archive-YYYY-MM.json) ou un lot groupé. Les visites déjà présentes sont fusionnées sans doublon.',
    dropzonePrompt: 'Glissez-déposez vos fichiers .json ici',
    dropzoneOr: 'ou',
    importingCount: 'Importation de {count} fichier(s)…',
    importSuccess: 'Import réussi : {count} archive(s) mensuelle(s) fusionnée(s) dans IndexedDB.',
    importPartialError: 'Import terminé avec {errors} erreur(s) ({ok} réussie(s)) : {details}',
    exportTitle: 'Exporter des archives',
    exportDesc: 'Sauvegardez vos archives IndexedDB sur disque en fichiers JSON portables.',
    exportScopeLabel: 'Périmètre à exporter',
    exportAllOption: 'Toutes les archives ({count} mois)',
    exportYearOption: 'Année {year} ({count} mois)',
    exportModeSeparate: 'Un fichier JSON par mois (history-archive-YYYY-MM.json)',
    exportModeBundle: 'Un seul fichier JSON groupé',
    exportRunBtn: 'Télécharger l’export JSON',
    exportEmptyNotice: 'Aucune archive à exporter pour ce périmètre.',
    exportDoneNotice: '{count} fichier(s) JSON téléchargé(s).',

    // Tab 4: Auto-Archive
    autoTitle: 'Archivage automatique mensuel',
    autoDesc:
      'Un contrôle léger s’exécute automatiquement en arrière-plan pour archiver chaque mois terminé qui dépasse votre durée de conservation, puis l’effacer de Vivaldi.',
    autoEnableLabel: 'Activer l’archivage automatique mensuel',
    autoKeepLabel: 'Conserver les N derniers mois dans Vivaldi',
    autoKeepPreset: '{count} mois',
    autoCutoffPreview:
      'Avec ce réglage aujourd’hui, tout mois antérieur à {label} ({month}) sera archivé automatiquement.',
    autoExportJsonLabel: 'Télécharger aussi un fichier JSON dans Téléchargements pour chaque mois archivé',
    saveSettingsBtn: 'Enregistrer les réglages',
    runCycleNowBtn: 'Exécuter un cycle maintenant',
    settingsSavedNotice: 'Réglages enregistrés et planification mise à jour.',
    autoCycleRunning: 'Exécution du cycle automatique en cours…',
    autoCycleDoneArchived: 'Cycle terminé : {count} mois archivé(s) et purgé(s) de Vivaldi.',
    autoCycleDoneNone: 'Cycle terminé : aucun mois actif antérieur à {cutoff}.',
    autoLastRunBoxOk:
      'Dernière exécution ({date}) : {months} mois archivé(s), {visits} visites (seuil < {cutoff}).',
    autoLastRunBoxErr: 'Dernière exécution ({date}) en erreur : {error}',
    autoLastRunBoxNone: 'Aucune exécution automatique enregistrée pour le moment.',

    // Tab 5: GitHub Sync
    ghSecurityTitle: 'Consignes de sécurité & confidentialité (important)',
    ghSecurityDesc1:
      'Votre historique de navigation contient des données personnelles sensibles (URL, titres de pages, horaires exacts).',
    ghSecurityRule1:
      'Stockez toujours vos archives dans un dépôt GitHub PRIVÉ dédié — jamais dans un dépôt public ni dans le dépôt du code source de l’extension.',
    ghSecurityRule2:
      'Utilisez un Fine-grained Personal Access Token limité strictement à ce seul dépôt, avec uniquement la permission « Contents: Read and write ».',
    ghSecurityRule3:
      'Par sécurité, l’extension vérifie la visibilité du dépôt et refuse toute synchronisation avec un dépôt public.',
    ghSetupTitle: 'Créer un dépôt privé dédié (si vous n’en avez pas encore)',
    ghSetupStep1:
      'Créez un dépôt privé dédié sur GitHub (nom conseillé : vivaldi-history-archives), ou créez-le directement ci-dessous si votre token a le droit de création.',
    ghSetupStep2:
      'Créez un Fine-grained Personal Access Token restreint à ce seul dépôt privé avec « Contents: Read and write ».',
    ghSetupStep3:
      'Renseignez le même dépôt et un token sur chacun de vos Mac pour partager et fusionner vos archives dans les deux sens.',
    ghCreateRepoWebBtn: 'Créer un dépôt privé sur GitHub ↗',
    ghCreateTokenWebBtn: 'Créer un Fine-grained Token ↗',
    ghCreateRepoApiBtn: 'Créer le dépôt privé via l’API',
    ghConfigTitle: 'Paramètres de synchronisation GitHub',
    ghEnableLabel: 'Activer la synchronisation bidirectionnelle GitHub (optionnel)',
    ghOwnerLabel: 'Nom d’utilisateur ou organisation GitHub',
    ghRepoLabel: 'Nom du dépôt privé dédié',
    ghRepoPlaceholder: 'vivaldi-history-archives',
    ghBranchLabel: 'Branche',
    ghFolderLabel: 'Sous-dossier dans le dépôt',
    ghTokenLabel: 'Personal Access Token (stocké uniquement en local)',
    ghTokenPlaceholder: 'github_pat_...',
    ghShowTokenBtn: 'Afficher',
    ghHideTokenBtn: 'Masquer',
    ghAutoSyncLabel: 'Synchroniser automatiquement après chaque archivage (manuel & auto)',
    ghCompressLabel:
      'Compresser les fichiers distants en .json.gz (dépôt plus léger & évite la limite API de 1 Mo ; décocher pour du .json lisible)',
    ghSaveTestBtn: 'Enregistrer & tester la connexion',
    ghSyncNowBtn: 'Synchroniser maintenant (bidirectionnel)',
    ghPermissionDenied:
      'L’autorisation d’accès à api.github.com a été refusée. La synchro GitHub reste désactivée.',
    ghTestingConn: 'Vérification du dépôt privé sur GitHub…',
    ghTestOk: 'Connecté au dépôt privé {repo} ({count} mois détecté(s) à distance). Paramètres enregistrés.',
    ghCreatingRepo: 'Création du dépôt privé sur GitHub…',
    ghCreateRepoOk:
      'Dépôt privé {repo} créé et champs pré-remplis. Créez maintenant un Fine-grained Token limité uniquement à ce dépôt si nécessaire.',
    ghCreateRepoApiHint:
      'Saisissez d’abord un token et un nom de dépôt. Remarque : si votre token est déjà limité à des dépôts existants, utilisez plutôt « Créer un dépôt privé sur GitHub ↗ ».',
    ghSyncRunning: 'Synchronisation bidirectionnelle avec GitHub en cours…',
    ghSyncProgress: 'Synchronisation de {month} ({current}/{total})…',
    ghSyncSuccess:
      'Synchronisation terminée : {pulled} mois récupéré(s)/mis à jour localement, {pushed} mois envoyé(s) sur GitHub, {skipped} inchangé(s).',
    ghLastSyncOk:
      'Dernière synchro ({date}) : {total} mois ({pulled} récupéré(s), {pushed} envoyé(s), {skipped} inchangé(s)).',
    ghLastSyncNone: 'Aucune synchronisation GitHub effectuée pour le moment.',
    archivingSuccessGithubSuffix: ' Synchro GitHub : {pulled} récupéré(s), {pushed} envoyé(s).',
    archivingErrorGithubSuffix: ' (Échec synchro GitHub : {error})',

    // Shared service/validation errors
    errInvalidMonthKey: 'Clé de mois invalide : {value}',
    errMissingUrl: 'Entrée invalide : URL manquante.',
    errInvalidJson: 'JSON invalide : {error}',
    errUnrecognizedJson: 'Format JSON non reconnu (attendu : archive mensuelle ou lot d’archives).',
    errEmptyJsonArchives: 'Le fichier JSON ne contient aucune archive mensuelle.',
    errInvalidMonthlyArchive: 'Archive mensuelle invalide pour le mois : {month}',
    errOpenIndexedDb: 'Impossible d’ouvrir IndexedDB.',
    errTxIndexedDb: 'Erreur de transaction IndexedDB.',
    errTxAbortIndexedDb: 'Transaction IndexedDB annulée.',
    errVerifyIndexedDb: 'Échec de vérification IndexedDB pour {month} — suppression annulée.',
    errUnknown: 'Erreur inconnue',
    errGithubMissingConfig: 'Veuillez renseigner le propriétaire GitHub, le nom du dépôt et le token.',
    errGithubAuthFailed: 'Échec d’authentification GitHub (401) : {message}',
    errGithubForbidden: 'Permission GitHub refusée (403) : {message}',
    errGithubMissingRepoName: 'Veuillez d’abord saisir un nom de dépôt.',
    errGithubCreateRepoFailed: 'Impossible de créer le dépôt privé',
    errGithubRepoPublic:
      'Blocage de sécurité : le dépôt GitHub ciblé est PUBLIC. Les archives d’historique ne peuvent être synchronisées que vers un dépôt PRIVÉ.',
    errGithubRepoNotFound: 'Dépôt « {repo} » introuvable ou inaccessible avec ce token.',
    errGithubVerifyRepoFailed: 'Impossible de vérifier le dépôt GitHub',
    errGithubListFailed: 'Impossible de lister les archives sur GitHub',
    errGithubFetchFileFailed: 'Impossible de télécharger {path} depuis GitHub',
    errGithubPushFailed: 'Impossible d’envoyer {path} sur GitHub'
  }
};

/**
 * Resolves 'auto', 'en', or 'fr' to a concrete supported language ('en' or 'fr').
 * @param {string} [preference]
 * @returns {'en'|'fr'}
 */
export function resolveLanguage(preference = 'auto') {
  if (preference === 'en' || preference === 'fr') {
    return preference;
  }
  let uiLang = '';
  if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
    uiLang = chrome.i18n.getUILanguage();
  } else if (typeof navigator !== 'undefined' && navigator.language) {
    uiLang = navigator.language;
  }
  return uiLang.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

let activeLanguage = resolveLanguage('auto');

export function setActiveLanguage(preference = 'auto') {
  activeLanguage = resolveLanguage(preference);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = activeLanguage;
  }
  return activeLanguage;
}

export function getActiveLanguage() {
  return activeLanguage;
}

export function getIntlLocale(lang = activeLanguage) {
  return lang === 'fr' ? 'fr-FR' : 'en-US';
}

/**
 * Translates a key with optional {var} placeholders.
 * @param {string} key
 * @param {Record<string, string|number>} [vars]
 * @param {'en'|'fr'} [lang]
 * @returns {string}
 */
export function t(key, vars = {}, lang = activeLanguage) {
  const table = TRANSLATIONS[lang] || TRANSLATIONS.en;
  let template = table[key] ?? TRANSLATIONS.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    template = template.replaceAll(`{${k}}`, String(v));
  }
  return template;
}

/**
 * Applies static data-i18n and data-i18n-placeholder attributes across a DOM subtree.
 * @param {ParentNode} [root]
 */
export function applyDomTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key));
  });
}
