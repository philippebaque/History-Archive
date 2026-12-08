> **[Français](README.md) | English**

# History Archive — Vivaldi Extension (Manifest V3)

**History Archive** is a **Manifest V3** browser extension designed to **keep Vivaldi (and Chromium-based browsers) fast** by archiving older browsing history **month by month** into a local **IndexedDB** store and/or **JSON files**, while keeping all archived history searchable on demand.

---

## 🎯 Purpose

Unlike Chrome (which automatically expires history after 90 days), Vivaldi allows saving browsing history **"Forever"**. Over the years, the internal SQLite `History` database grows to tens of thousands of URLs and hundreds of thousands of visits, which can degrade everyday performance:
- stuttering or lag when typing in the **address bar** (autocomplete);
- slow loading of the **History panel**;
- steady profile bloat on disk.

**How History Archive solves this:**
1. **Keep only recent months** (for example the last 6 or 12 months) inside Vivaldi's active history database.
2. **Move older months into monthly archives** (`YYYY-MM`) stored in the extension's isolated **IndexedDB** and exportable as portable **JSON** files.
3. **Zero daily overhead:** archived data is never queried by the address bar or at browser startup. The service worker stays idle and archives are only loaded when you open the viewer page.
4. **Safe delete-after-verify:** before removing any date range from Vivaldi (`chrome.history.deleteRange`), the extension collects exact visit timestamps (`chrome.history.getVisits`), writes the archive to IndexedDB, reads it back to verify integrity, and only then purges that month from Vivaldi.

---

## ✨ Features

- **Scan & Archive by Month**:
  - Scans active Vivaldi history month by month.
  - Quick selection presets (*Before current year*, *Older than 6 months*, *Older than 12 months*).
  - **Backup-only mode** to save/export without deleting anything from Vivaldi.
  - Option to automatically download a `.json` file for each archived month.
- **Offline Archive Browser**:
  - Browse by year and month, or search across all archives at once.
  - Instant filtering by page title, URL, or domain; sort by newest, oldest, or most visited.
  - Expandable per-URL list of exact visit timestamps and transition types.
- **Portable JSON Import / Export**:
  - Export a single month, a full year, or all archives (separate monthly files or one bundled JSON file).
  - Drag-and-drop JSON import with automatic **deduplication** of visits.
- **Monthly Automatic Archiving**:
  - Periodic background check (`chrome.alarms`) that automatically archives every completed month older than your configured retention window (never touching the current in-progress month).
- **Bilingual Interface (EN / FR)**:
  - Automatically follows your browser UI language (`_locales/en`, `_locales/fr`), with an in-app language selector (`Auto` / `English` / `Français`).

---

## 🛠️ Installation in Vivaldi

This extension has zero external dependencies and requires no build step.

### 1. Get the code
Clone the repository (or download and extract the ZIP from GitHub):

```bash
git clone https://github.com/philippebaque/History-Archive.git
```

### 2. Load the extension in Vivaldi
1. Open Vivaldi and navigate to `vivaldi://extensions`.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked**.
4. Select the `History-Archive` folder (containing `manifest.json`).
5. *(Recommended)* Pin the **History Archive** icon to your toolbar for quick access.

---

## 🚀 Quick Start (Safe First Run)

1. Click the **History Archive** toolbar icon → **Open manager & archives**.
2. In the **Scan & Archive** tab, click **Scan active Vivaldi history**.
3. **Safe dry run first:** select a single old month (e.g., the oldest one), enable **Backup-only mode (do not delete from Vivaldi)** and **Also download a JSON file for each archived month**, then run the archive.
4. Open the **Browse Archives** tab to verify your URLs and visit timestamps are stored properly.
5. Once confident, uncheck *Backup-only mode* and archive older months/years to slim down Vivaldi's active history.
6. In the **Auto-Archive** tab, enable monthly automatic archiving and choose how many recent months to keep (e.g. `6` or `12`).

---

## 🔒 Privacy & Permissions

The extension runs **100% locally**: no browsing history data is ever sent over the network or to external servers.

Permissions declared in `manifest.json`:
- `history`: read visits by date range and delete archived ranges from Vivaldi.
- `unlimitedStorage`: store years of archives in IndexedDB without hitting default quota limits.
- `storage`: persist auto-archive and language preferences.
- `alarms`: schedule periodic monthly auto-archive checks.
- `downloads`: save exported JSON files to your Downloads folder.

---

## 📦 Exported JSON Format

Each monthly archive uses a clean, versioned JSON schema (`schemaVersion: 1`):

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

---

## 🧹 Tip After a Large Initial Purge (`VACUUM`)

When `chrome.history.deleteRange()` removes old years of history, Vivaldi deletes those rows from its active database (which immediately speeds up queries and address bar suggestions), but SQLite does not automatically shrink the physical `History` file on disk.

To reclaim disk space and defragment the database:
1. **Completely close Vivaldi**.
2. Back up your profile's `History` file:
   - **macOS:** `~/Library/Application Support/Vivaldi/Default/History`
   - **Linux:** `~/.config/vivaldi/Default/History`
   - **Windows:** `%LocalAppData%\Vivaldi\User Data\Default\History`
3. Run `VACUUM;` (macOS / Linux example with `sqlite3`):

```bash
sqlite3 "$HOME/Library/Application Support/Vivaldi/Default/History" "VACUUM;"
```

---

## 📁 Project Structure & Tests

- `manifest.json` — Manifest V3 configuration
- `_locales/en/` & `_locales/fr/` — Extension manifest localization
- `src/background.js` — Service worker & `chrome.alarms` scheduling
- `src/lib/i18n.js` — Bilingual EN/FR dictionary and runtime switcher
- `src/lib/date-utils.js` — Monthly bounds and retention cutoff helpers
- `src/lib/archive-format.js` — Entry normalization, deduplicating merge, JSON validation
- `src/lib/db.js` — IndexedDB storage & cursor search (`HistoryArchiveDB`)
- `src/lib/history-service.js` — `chrome.history` integration, import/export, auto-archive cycle
- `src/popup.html` / `src/popup.js` — Toolbar popup UI
- `src/app.html` / `src/app.js` / `src/styles.css` — Full manager and archive viewer UI
- `tests/core.test.mjs` — Node.js unit tests

Run unit tests:

```bash
node --test tests/core.test.mjs
```
