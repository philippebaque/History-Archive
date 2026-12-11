> **[Français](README.md) | English**

# History Archive

A Manifest V3 extension for Vivaldi (and Chromium-based browsers) that archives browsing history month by month into IndexedDB and JSON files, keeping the active browser history lean while preserving older visits for on-demand lookup.

## Why this exists

Unlike Chrome, which expires history after 90 days, Vivaldi lets you keep browsing history forever. After a few years of heavy use, the internal `History` SQLite database can grow quite large and slow down address bar autocomplete and the History panel.

The approach here is to keep only recent months in Vivaldi (for example 6 or 12 months) and move older months into monthly archives (`YYYY-MM`) stored in the extension's own IndexedDB and/or exported as JSON files. Since Vivaldi's address bar and startup do not query the extension's IndexedDB, those archives stay out of the way until you open the viewer page.

Before calling `chrome.history.deleteRange()`, the extension fetches exact visit timestamps (`chrome.history.getVisits`), writes the monthly archive to IndexedDB, reads it back to verify it, and only then removes that date range from Vivaldi.

## Features

- Scans active Vivaldi history month by month, with quick presets (before current year, older than 6 or 12 months).
- Backup-only mode to test or export without deleting anything from Vivaldi.
- Offline archive viewer: filter by month, year, or across all archives by title, URL, or domain, sort by date or visit count, and inspect individual visit timestamps.
- Portable JSON export and drag-and-drop import (single month or bundle), merging visits without duplicates.
- Optional monthly automatic archiving via `chrome.alarms` (keeps the last N months and never touches the current in-progress month).
- Optional bidirectional GitHub sync (across multiple Macs/devices) to a **dedicated private** GitHub repository, with duplicate-free visit merging, optional `.json.gz` compression, and > 1 MB Git Blobs support.
- English and French UI (auto-detected from browser language, or switchable in the header).

## Installation in Vivaldi

### Option A: from Releases (easiest)

1. Download `history-archive-v1.1.0.zip` from the [Releases page](https://github.com/philippebaque/History-Archive/releases/latest) and extract it.
2. Open `vivaldi://extensions` in Vivaldi.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the extracted folder.

### Option B: from Git

```bash
git clone https://github.com/philippebaque/History-Archive.git
```

Load the `History-Archive` folder from `vivaldi://extensions` with Developer mode enabled. To build a clean release ZIP yourself:

```bash
./scripts/package.sh
```

## Suggested first run

1. Open the manager from the extension icon and click **Scan active Vivaldi history**.
2. Select a single old month with **Backup-only mode** and JSON export enabled, then check the result in **Browse Archives**.
3. Once you are happy with it, uncheck backup-only mode to archive and purge older months, and optionally configure **Auto-Archive**.

## Privacy, GitHub sync, and permissions

By default, everything runs locally in your browser; no data is sent anywhere unless you explicitly enable optional GitHub synchronization.

### Security guidelines for GitHub sync (multi-Mac)

When using Vivaldi Sync across multiple Macs, purging old browser history on one Mac also removes it from your other Macs via Vivaldi Sync, whereas IndexedDB archives remain local to each machine. The **GitHub Sync** tab lets you share and merge monthly archives across all your devices.

> **Important:** your browsing history contains sensitive personal data (URLs, page titles, exact visit timestamps). Follow these security rules strictly:
> 1. **Always use a dedicated PRIVATE GitHub repository** (e.g. `vivaldi-history-archives`). **Never store archives in a public repository**, and never store them in the extension's own source repository.
> 2. **Use a Fine-grained Personal Access Token** scoped **exclusively to that single private repository**, with only `Contents: Read and write` permission.
> 3. **Built-in safeguard:** the extension checks repository visibility via the GitHub API and **refuses to sync with any public repository**.
> 4. The **GitHub Sync** tab provides guided links (and optional API repo creation) to set up this dedicated private repository and minimal token.

Permissions in `manifest.json`:
- `history`: read visits by date range and delete already-archived ranges from Vivaldi.
- `unlimitedStorage`: store years of archives in IndexedDB without hitting the default quota.
- `storage`: save retention, language, and local GitHub sync settings.
- `alarms`: schedule periodic monthly auto-archive checks.
- `downloads`: save exported JSON files to your Downloads folder.
- `optional_host_permissions` (`https://api.github.com/*`): requested only if you enable GitHub synchronization.

## JSON format (`schemaVersion: 1`)

```json
{
  "schemaVersion": 1,
  "month": "2024-05",
  "exportedAt": "2026-12-08T15:30:00.000Z",
  "source": "vivaldi-history-archive",
  "stats": {
    "urlCount": 1234,
    "visitCount": 5678
  },
  "entries": [
    {
      "url": "https://example.com/",
      "title": "Example",
      "domain": "example.com",
      "visitCount": 2,
      "firstVisitTime": 1714550400000,
      "lastVisitTime": 1714636800000,
      "visits": [
        { "visitTime": 1714550400000, "transition": "typed" },
        { "visitTime": 1714636800000, "transition": "link" }
      ]
    }
  ]
}
```

## Shrinking the History file on disk after a big purge

`chrome.history.deleteRange()` removes rows from Vivaldi, but SQLite does not immediately shrink the physical `History` file on disk. After your initial purge, you can close Vivaldi completely, back up the `History` file in your profile folder, and run:

```bash
sqlite3 "$HOME/Library/Application Support/Vivaldi/Default/History" "VACUUM;"
```

*(Linux: `~/.config/vivaldi/Default/History`; Windows: `%LocalAppData%\Vivaldi\User Data\Default\History`.)*

## Tests

```bash
node --test tests/core.test.mjs
```
