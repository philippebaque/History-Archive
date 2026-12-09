> **Français | [English](README.en.md)**

# History Archive

Extension Manifest V3 pour Vivaldi (et navigateurs Chromium) permettant d'archiver l'historique de navigation mois par mois dans IndexedDB et en fichiers JSON, afin de garder une base active légère tout en conservant l'accès aux anciennes visites.

## Pourquoi cette extension

Contrairement à Chrome qui purge l'historique après 90 jours, Vivaldi permet de le conserver sans limite de durée. Au bout de quelques années, le fichier SQLite `History` grossit fortement et peut ralentir l'autocomplétion de la barre d'adresse ainsi que l'ouverture du panneau Historique.

L'idée est de ne garder dans Vivaldi que les mois récents (par exemple 6 ou 12 mois) et de déplacer les mois plus anciens dans des archives mensuelles (`YYYY-MM`) stockées séparément dans l'IndexedDB de l'extension et exportables en JSON. Comme la barre d'adresse et le démarrage de Vivaldi n'interrogent pas l'IndexedDB de l'extension, ces archives n'ont pas d'impact sur l'usage quotidien et ne sont chargées que lorsque vous ouvrez la page de consultation.

Avant de supprimer une période via `chrome.history.deleteRange()`, l'extension récupère les visites exactes (`chrome.history.getVisits`), enregistre l'archive dans IndexedDB, la relit pour vérifier qu'elle est bien écrite, puis seulement lance la suppression.

## Fonctionnalités

- Scan de l'historique actif mois par mois, avec sélections rapides (avant l'année en cours, plus vieux que 6 ou 12 mois).
- Mode sauvegarde seule pour tester ou exporter sans rien supprimer de Vivaldi.
- Consultation hors-ligne des archives par mois ou sur l'ensemble des périodes, avec filtre sur le titre, l'URL ou le domaine, tri et affichage des horaires de visite.
- Export et import JSON par mois ou par lot groupé, avec fusion sans doublon des visites.
- Archivage automatique mensuel configurable via `chrome.alarms` (conserve les N derniers mois et ne touche jamais au mois en cours).
- Interface disponible en français et en anglais (détection automatique ou choix manuel).

## Installation dans Vivaldi

### Option A : depuis la release (le plus simple)

1. Téléchargez `history-archive-v1.0.0.zip` depuis la [page Releases](https://github.com/philippebaque/History-Archive/releases/latest) et décompressez l'archive.
2. Ouvrez `vivaldi://extensions` dans Vivaldi.
3. Activez le **Mode développeur** en haut à droite.
4. Cliquez sur **Charger l'extension non empaquetée** et sélectionnez le dossier décompressé.

### Option B : depuis le dépôt Git

```bash
git clone https://github.com/philippebaque/History-Archive.git
```

Puis chargez le dossier `History-Archive` depuis `vivaldi://extensions` (mode développeur). Pour générer un `.zip` propre :

```bash
./scripts/package.sh
```

## Premier essai conseillé

1. Ouvrez le gestionnaire depuis l'icône de l'extension puis cliquez sur **Scanner l'historique actif de Vivaldi**.
2. Cochez d'abord un seul ancien mois avec **Mode sauvegarde seule** et l'export JSON activés, puis vérifiez le résultat dans **Consulter les archives**.
3. Une fois le fonctionnement validé, décochez le mode sauvegarde seule pour archiver et purger vos anciens mois, puis configurez si besoin l'onglet **Archivage automatique**.

## Confidentialité et permissions

Tout s'exécute en local : aucune donnée n'est envoyée sur Internet ni à un serveur tiers.

Permissions utilisées dans `manifest.json` :
- `history` : lecture des visites par plage de dates et suppression des plages déjà archivées.
- `unlimitedStorage` : stockage de plusieurs années d'historique dans IndexedDB sans limite de quota.
- `storage` : sauvegarde des réglages (rétention, langue).
- `alarms` : vérification périodique pour l'archivage automatique mensuel.
- `downloads` : téléchargement des fichiers JSON exportés.

## Format JSON (`schemaVersion: 1`)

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

## Compacter le fichier History après un gros archivage

`chrome.history.deleteRange()` supprime les entrées dans Vivaldi mais SQLite ne rétrécit pas tout de suite la taille du fichier sur le disque. Après un premier gros nettoyage, vous pouvez fermer complètement Vivaldi, sauvegarder le fichier `History` de votre profil, puis exécuter :

```bash
sqlite3 "$HOME/Library/Application Support/Vivaldi/Default/History" "VACUUM;"
```

*(Sous Linux : `~/.config/vivaldi/Default/History` ; sous Windows : `%LocalAppData%\Vivaldi\User Data\Default\History`.)*

## Tests

```bash
node --test tests/core.test.mjs
```
