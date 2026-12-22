# Sel et poivre

Un jeu incrémental pour mobile, dans le navigateur. Un tas mélangé, deux bols, et 18 millions de grains à trier avec des outils de plus en plus puissants. La vue 2D ou 3D se change à tout moment.

## Contenu de la première version

- **3 échelles** : la pincée (5 000 grains), la salière (1 million) et la table (17 millions).
- **10 outils** : doigt, ballon, souffle, tapotement, tamis, cuillère, eau, savon, rigole et éternuement.
- **3 combinaisons à découvrir**, des blocs de sel à casser, un écho qui rejoue ton dernier geste et des grains dorés.
- **4 matières** qui bloquent un outil et en appellent un autre : sel humide, poivre en grains, riz et huile.
- **2 monnaies** : le poivre et le sel. Plus le tri est pur, plus il rapporte.
- Sauvegarde automatique sur l'appareil, sans serveur.

## Développer

```sh
npm install
npm run dev      # serveur local, accessible aussi depuis un téléphone du même réseau
npm test         # règles du jeu, sans navigateur
npm run build    # site statique dans dist/
```

| Fichier | Rôle |
| --- | --- |
| `src/config.js` | Tout l'équilibrage : échelles, prix, puissance des outils |
| `src/sim.js` | Physique des grains |
| `src/world.js` | Outils, combinaisons, blocs, écho |
| `src/game.js` | Monnaies, achats, progression, sauvegarde |
| `src/view.js` | Rendu 2D et 3D avec three.js |
| `src/ui.js`, `src/audio.js` | Interface et sons |

Ajouter `?debug` à l'adresse expose la partie dans la console, sous `__game`.

## Publier

Chaque envoi sur `main` lance les tests, puis publie le site sur GitHub Pages. À faire une seule fois : dans **Settings > Pages**, choisir **GitHub Actions** comme source.
