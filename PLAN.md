# Cintegabelle 3D : plan

Se promener à pied dans les rues de Cintegabelle (31), dans un navigateur, à l'heure de son choix, avec des voitures et des habitants.

## 1. Sources (vérifiées le 26/12/2026)

| Besoin | Source | Licence |
|---|---|---|
| Relief 1 m, toits, arbres | IGN LiDAR HD (MNT, MNS, MNH) | Licence Ouverte 2.0 |
| Sol vu du ciel, couleur des toits | IGN BD ORTHO 20 cm | Licence Ouverte 2.0 |
| Bâtiments (hauteur, étages, **matériau des murs et du toit**, année), rues, rivière | IGN BD TOPO v3 | Licence Ouverte 2.0 |
| Commerces, passages piétons, lampadaires, bancs, arbres, parkings | OpenStreetMap | ODbL |

**Google Maps / Street View.** Les conditions de Google interdisent d'en extraire images ou textures. L'équivalent libre, Panoramax, n'a aucune photo du bourg. Donc :
- façades **générées** bâtiment par bâtiment d'après les vraies données (brique, enduit, pierre, étages, année) et la couleur réelle du toit sur l'orthophoto ;
- bouton « Voir en vrai » qui ouvre Street View au même endroit et dans la même direction (lien officiel) ;
- l'architecture accepte de vraies photos de façades plus tard (`public/tex/facades/<id>.jpg`).

## 2. Périmètre
Zone détaillée de 2 km × 2 km centrée sur le bourg (rives de l'Ariège, pont, coteaux) ; lointain de 6 km × 6 km.

## 3. Étapes
1. Données : `pipeline/fetch.py`, `pipeline/prepare.py`. **Fait.**
2. Socle commun `src/core/`. **Fait.**
3. Construction par domaines, chacun avec ses fichiers (tableau ci-dessous).
4. Assemblage, performances, contrôle visuel, corrections.

| Domaine | Fichiers | Livrable |
|---|---|---|
| Sol | `src/world/ground*.js`, `pipeline/ground*.py` | terrain, chaussées, trottoirs, marquages, rivière, pont |
| Bâtiments | `src/world/buildings*.js`, `pipeline/buildings*.py` | toits LiDAR, façades, église, commerces |
| Végétation et mobilier | `src/world/vegetation*.js`, `src/world/furniture*.js`, `pipeline/vegetation*.py` | arbres LiDAR, haies, clôtures, bancs, plaques de rue |
| Ciel et lumière | `src/world/sky*.js`, `src/world/streetlights*.js` | soleil réel, crépuscule, nuit, ombres, lampadaires, post-traitement |
| Vie | `src/life/*` | voitures (sens uniques, priorités), piétons, voitures garées |
| Mode 2077 | `src/cyber/*` | chargé à la demande ; onde `uCy` (etat.js) lue par les façades, le TER et le décor ; voitures calées sur `TYPES` |
| Commandes et interface | `src/player/*`, `src/ui/*` | marche, collisions, tactile, heure, carte, crédits |

## 4. Contrat technique (à respecter par tous)
- **Repère** : mètres, x = est, y = haut (altitude − 190), z = **sud**. Origine Lambert-93 (580900, 6247000). Hauteur des yeux 1,7 m.
- **Module** : `export async function create(ctx)` ajoute ses objets à `ctx.scene` et renvoie `{ update(dt)?, ...api }`, accessible aux autres par `ctx.modules.<nom>` (facultatif : toujours tester `?.`, l'autre module peut manquer).
- **ctx** (voir `src/core/main.js`) : `scene, camera, renderer, data, uniforms {night, time}, time {hours, day, speed, sunDir, sunElev, night, setHours, setDay}, groundHeight(x,z), bridgeHeight(x,z), surfaceHeight(x,z,fromY?), collision {buildingAt, resolve}, quality, params, baseUrl, events, render` (`ctx.render = dt => …` remplace le rendu ; réservé à l'agent Ciel).
- **Terrasses, parvis, quais** : `ctx.platforms.add({ ring, height })` rend praticable une surface posée au-dessus du terrain (escaliers compris, `height` peut être une fonction) ; les parois se déclarent en collision.
- **Deux niveaux de part et d'autre d'un mur** : la grille de 2 m en fait un talus. Place Jacques Pic : `src/world/place_pic.js` abaisse la grille au chargement (`preparer`, appelé par `main.js`), pose les surfaces et recale l'enrobé ; rien à refaire après `ground.py`. Trottoir qui gondole au pied d'un jardin surélevé (rue Escoussières) : ajouter le mur et les nœuds à corriger dans `LIEUX` de `src/world/ground_niveau.js`. Cour tenue au-dessus d'un jardin (derrière la mairie) : même fichier, `COUR` ; surface ajustée au LiDAR, enrobé redécoupé, marquages dans `PEINTURE`.
- **Nuit** : `uniforms.night.value` va de 0 (jour) à 1 (nuit). Fenêtres, phares et lampadaires s'en servent.
- **Lumières** : seul l'agent Ciel crée des lumières de scène. Les autres posent `castShadow` / `receiveShadow` et des matériaux PBR standard (pas de teinte « déjà éclairée »).
- **Terrain rendu** : maillage exactement sur la grille `terrainCore` (meta.coreN², pas 2 m, demi-côté meta.coreHalf = 1000), diagonale (i+1,j)–(i,j+1), pour que `groundHeight` tombe juste sur le maillage.
- **Données** : `public/data/*.json`, formats dans `pipeline/prepare.py`. Codes matériaux cadastraux, un chiffre par matériau. Murs : 1 pierre, 2 meulière, 3 béton, 4 brique, 5 aggloméré, 6 bois, 9 autre, 0 inconnu. Toit : 1 tuile, 2 ardoise, 3 zinc/alu, 4 béton.
- **Budget pour toute la scène** : 60 i/s sur un portable récent, < 700 appels de rendu, < 5 M triangles, chargement < 10 s. Fusionner et instancier systématiquement.
- **Ressources** : tout est procédural ou issu des données ci-dessus. Aucun modèle ni texture tiers.
- **Versions** : `ctx.profil.profil` vaut `mini | lite | low | high | ultra` (`src/core/profil.js`). `ctx.lite` est vrai pour `mini` et `lite`, `ctx.mini` pour `mini` seul ; `ctx.quality` y vaut `low`. Les positions (arbres, sol, bâtiments) restent identiques dans toutes les versions. Essai : `?quality=mini`.
- **URL de test** : `?t=21.5&day=172&pos=x,z,hauteur&yaw=deg&pitch=deg&only=…&skip=…` (yaw 0 = nord, 90 = est).
- **Captures** : `node tools/shot.mjs <port> <préfixe> "<requête>" "<requête>"` écrit dans `shots/` et affiche erreurs, i/s, appels, triangles.
- **Repères (x, z)** : église Notre-Dame et son clocher octogonal (−17, −71) à (0, −95), mairie (−59, −182), boulangerie (−52, −169), boucherie (−78, −153), pharmacie voisine, pont sur l'Ariège de (37, 107) à (161, 212), tablier bombé.
