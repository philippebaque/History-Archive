> **Français | [English](README.en.md)**

# History Archive — Extension Vivaldi (Manifest V3)

**History Archive** est une extension **Manifest V3** conçue pour **alléger l’historique actif de Vivaldi** (et des navigateurs basés sur Chromium) en archivant vos anciennes visites **mois par mois** dans une base locale **IndexedDB** et/ou en **fichiers JSON**, tout en restant consultables à la demande.

---

## 🎯 Objectif de l’extension

Contrairement à Chrome qui supprime automatiquement l’historique au-delà de 90 jours, Vivaldi permet de le conserver **« Toujours »**. Au fil des années, la base SQLite interne `History` accumule des dizaines de milliers d’URL et des centaines de milliers de visites, ce qui finit par pénaliser le quotidien :
- saccades ou lenteurs lors de la frappe dans la **barre d’adresse** (autocomplétion) ;
- ouverture lente du **panneau Historique** ;
- alourdissement progressif du profil navigateur.

**Comment History Archive résout le problème :**
1. **Vous conservez uniquement les mois récents** (par exemple les 6 ou 12 derniers mois) dans l’historique actif de Vivaldi.
2. **Les mois plus anciens sont déplacés dans des archives mensuelles** (`YYYY-MM`) stockées dans l’**IndexedDB** dédiée de l’extension et exportables en **JSON**.
3. **Zéro impact au quotidien :** les archives ne sont jamais interrogées par la barre d’adresse ni au démarrage de Vivaldi. Le *service worker* reste en veille et les données ne sont chargées que lorsque vous ouvrez l’interface de consultation.
4. **Suppression sécurisée :** avant de retirer une plage de dates de Vivaldi (`chrome.history.deleteRange`), l’extension sauvegarde les visites exactes (`chrome.history.getVisits`), relit l’archive depuis IndexedDB pour vérifier son intégrité, puis seulement purge la période dans Vivaldi.

---

## ✨ Fonctionnalités

- **Scanner & Archiver par mois** :
  - Parcours automatique de l’historique actif de Vivaldi mois par mois.
  - Sélections rapides (*Avant l’année en cours*, *Plus vieux que 6 mois*, *Plus vieux que 12 mois*).
  - **Mode sauvegarde seule** disponible pour tester ou sauvegarder sans rien supprimer de Vivaldi.
  - Option de téléchargement simultané d’un fichier `.json` pour chaque mois archivé.
- **Consultation hors-ligne des archives** :
  - Navigation par année et par mois, ou recherche globale sur toutes les archives.
  - Filtrage instantané par titre, URL ou domaine ; tri par date récente, ancienne ou nombre de visites.
  - Affichage des horaires exacts et du type de transition de chaque visite.
- **Import / Export JSON portable** :
  - Export d’un mois, d’une année entière ou de toutes les archives (fichiers mensuels séparés ou lot groupé).
  - Ré-import par glisser-déposer ou sélecteur de fichiers avec **fusion sans doublon** des visites.
- **Archivage automatique mensuel** :
  - Tâche périodique (`chrome.alarms`) qui archive automatiquement chaque mois terminé dépassant votre durée de conservation configurée (sans jamais toucher au mois en cours).

---

## 🛠️ Installation dans Vivaldi

L’extension est sans dépendance externe et ne nécessite aucune compilation.

### 1. Récupérer le code
Clonez le dépôt (ou téléchargez l’archive ZIP depuis GitHub et décompressez-la) :

```bash
git clone https://github.com/philippebaque/History-Archive.git
```

### 2. Charger l’extension dans Vivaldi
1. Ouvrez Vivaldi et rendez-vous sur `vivaldi://extensions`.
2. Activez le **Mode développeur** (interrupteur en haut à droite).
3. Cliquez sur **Charger l’extension non empaquetée** (*Load unpacked*).
4. Sélectionnez le dossier `History-Archive` (celui qui contient `manifest.json`).
5. *(Recommandé)* Épinglez l’icône **History Archive** dans votre barre d’outils pour accéder rapidement au résumé et au gestionnaire.

---

## 🚀 Démarrage rapide (premier archivage conseillé)

1. Cliquez sur l’icône **History Archive** → **Ouvrir le gestionnaire & les archives**.
2. Dans l’onglet **Scanner & Archiver**, cliquez sur **Scanner l’historique actif de Vivaldi**.
3. **Premier test sans risque :** cochez un seul ancien mois (par exemple le plus ancien), cochez **Mode sauvegarde seule (ne pas supprimer de Vivaldi)** et **Télécharger aussi un fichier JSON par mois**, puis lancez l’archivage.
4. Vérifiez dans l’onglet **Consulter les archives** que vos URL et visites apparaissent bien.
5. Vous pouvez ensuite décocher *Mode sauvegarde seule* et archiver vos anciens mois/années pour alléger Vivaldi.
6. Dans l’onglet **Archivage automatique**, activez l’archivage mensuel et choisissez le nombre de mois récents à conserver dans Vivaldi (ex. `6` ou `12` mois).

---

## 🔒 Confidentialité et permissions

L’extension fonctionne **100 % en local** : aucune donnée n’est envoyée sur Internet ni à un serveur tiers.

Permissions déclarées dans `manifest.json` :
- `history` : lire les visites par plage de dates et supprimer les plages archivées de Vivaldi.
- `unlimitedStorage` : stocker plusieurs années d’archives dans IndexedDB sans blocage de quota.
- `storage` : enregistrer vos préférences d’archivage automatique.
- `alarms` : exécuter la vérification périodique de l’archivage automatique mensuel.
- `downloads` : enregistrer les exports JSON dans votre dossier de téléchargements.

---

## 📦 Format des fichiers JSON exportés

Chaque archive mensuelle suit un format JSON lisible et versionné (`schemaVersion: 1`) :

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

## 🧹 Conseil après un gros premier archivage (`VACUUM`)

Lorsque vous supprimez plusieurs années d’historique via `chrome.history.deleteRange()`, Vivaldi retire bien les entrées de la base active (ce qui soulage immédiatement les requêtes et la barre d’adresse), mais SQLite ne réduit pas automatiquement la taille physique du fichier `History` sur le disque.

Pour récupérer l’espace disque et défragmenter le fichier :
1. **Fermez complètement Vivaldi**.
2. Faites une copie de sauvegarde du fichier `History` de votre profil :
   - **macOS :** `~/Library/Application Support/Vivaldi/Default/History`
   - **Linux :** `~/.config/vivaldi/Default/History`
   - **Windows :** `%LocalAppData%\Vivaldi\User Data\Default\History`
3. Compactez la base (exemple macOS / Linux avec `sqlite3`) :

```bash
sqlite3 "$HOME/Library/Application Support/Vivaldi/Default/History" "VACUUM;"
```

---

## 📁 Structure du projet et tests

- `manifest.json` — Configuration Manifest V3
- `_locales/en/` & `_locales/fr/` — Localisation du manifeste de l’extension
- `src/background.js` — *Service worker* et planification `chrome.alarms`
- `src/lib/i18n.js` — Dictionnaire bilingue FR/EN et sélecteur de langue
- `src/lib/date-utils.js` — Bornes mensuelles et calcul de rétention
- `src/lib/archive-format.js` — Normalisation, fusion sans doublon, validation JSON
- `src/lib/db.js` — Stockage et recherche IndexedDB (`HistoryArchiveDB`)
- `src/lib/history-service.js` — Interaction `chrome.history`, export/import, cycle automatique
- `src/popup.html` / `src/popup.js` — Popup rapide de la barre d’outils
- `src/app.html` / `src/app.js` / `src/styles.css` — Interface complète de gestion et consultation
- `tests/core.test.mjs` — Tests unitaires Node.js

Exécuter les tests unitaires :

```bash
node --test tests/core.test.mjs
```
