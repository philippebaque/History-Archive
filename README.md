# History Archive — Extension Vivaldi (Manifest V3)

Extension conçue pour alléger l’historique actif de Vivaldi en archivant les visites **mois par mois** dans **IndexedDB** et en **fichiers JSON**, tout en conservant une interface de consultation rapide et un **archivage automatique mensuel**.

## Fonctionnalités

- **Scanner & Archiver par mois** : analyse votre historique Vivaldi actif mois par mois, vérifie la sauvegarde dans IndexedDB avant toute suppression (`chrome.history.deleteRange`), avec option *Mode sauvegarde seule* et export JSON simultané.
- **Consultation hors-ligne** : recherche par titre, URL ou domaine sur un mois précis ou sur toutes les archives, tri (récent / ancien / plus visité), affichage des horaires exacts de chaque visite.
- **Import / Export JSON** : export d’un mois, d’une année entière ou de toutes les archives (fichiers mensuels séparés ou lot groupé) et ré-import par glisser-déposer avec fusion sans doublon.
- **Archivage automatique mensuel** : via `chrome.alarms` dans le *service worker*, archive automatiquement chaque mois terminé dépassant le nombre de mois récents à conserver (ex. 6 ou 12 mois).

## Installation dans Vivaldi

1. Ouvrez `vivaldi://extensions` dans Vivaldi.
2. Activez le **Mode développeur** (en haut à droite).
3. Cliquez sur **Charger l’extension non empaquetée**.
4. Sélectionnez le dossier `/Users/philoxera/Projets/History-Archive`.

## Conseil après un gros premier archivage

Une fois les anciens mois archivés et retirés de Vivaldi, `chrome.history.deleteRange()` libère les entrées logiques mais SQLite ne rétrécit pas immédiatement le fichier `History` sur disque. Pour compacter le fichier :
1. **Fermez complètement Vivaldi**.
2. Faites une copie de sauvegarde de `~/Library/Application Support/Vivaldi/Default/History`.
3. Exécutez `sqlite3 "$HOME/Library/Application Support/Vivaldi/Default/History" "VACUUM;"`.

## Tests locaux

```bash
node --test tests/core.test.mjs
```
