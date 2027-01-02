# Recréer une maison d'après photos

Une maison décrite dans `public/data/buildings_custom.json` remplace la version générée automatiquement. Aucune photo n'est publiée : elles servent seulement à remplir la fiche. **Ni nom, ni adresse, ni plaque dans ce fichier.**

1. Déposer les photos **originales** dans `pipeline/photos/a_traiter` (HEIC accepté, dossier exclu de git). La position et le cap se lisent dans l'EXIF (`GPSLatitude`, `GPSLongitude`, `GPSImgDirection`) ; le GPS d'un téléphone est précis à quelques mètres, donc confirmer la maison sur la vue aérienne.
2. Trouver le `id` (cleabs) du bâtiment dans `public/data/buildings.json`, puis ajouter une fiche sous cette clé.
3. Vérifier : `node src/world/buildings_check.js` (baies hors mur ou superposées, annexe ou muret dans un bâtiment, pièce flottante, teinte invalide).

Idéalement : une photo par angle de la maison, montrant deux façades, au grand-angle normal (1x). Ce qui n'est vu sur aucune photo reste sans ouverture.

## Fiche (mètres, teintes `#rrggbb`)

| Clé | Contenu |
|---|---|
| `retrait` | recul des murs par rapport à l'emprise BD TOPO |
| `base`, `hauteur` | altitude − 190 du bas des murs ; hauteur jusqu'à la sous-face du toit |
| `mur` | `matiere` : bardage, madrier, bois_vertical, enduit, enduit_ancien, brique, brique_ancienne, galets, moellon, parpaing, parpaing_peint, beton, crepi (gros grain) ; `teinte` |
| `cornieres`, `soubassement` | teinte ; `{matiere, teinte}` |
| `menuiserie` | `teinte`, `encadrement` (largeur), `tableau` (profondeur), `appui`, `coffre` et `volet` (teintes) |
| `toit` | `type` croupe ou deux_pans, `pente`, `debord`, `tuile` canal/romane/tole, `relief` (tuiles en volume), `teinte`, `sousface`, `rive`, `gouttiere`, `panneaux`, `antenne`, `cheminees`, `faitage` (orientation du faîtage), `rive_tuiles`, `epis` (teinte), `relief: "leger"` (3 fois moins de triangles). Autres types : `un_pan` (`haut` : côté haut), croupe sur polygone convexe (`libre: true`). Auvent : `emprise` et `depart` (altitude de l'égout). Sans `toit` : celui du LiDAR |
| `volumes` | maison à plusieurs corps : liste de sous-fiches avec leur `emprise` (polygone [x, z]) et leurs propres `base`, `hauteur`, `toit`, `facades` ; le reste est hérité de la fiche. `annexe: true` : corps absent du cadastre, qui arrête le promeneur. L'emprise BD TOPO suit souvent le bord du toit : rentrer les murs d'environ 0,4 m |
| `facades` | par orientation `N NE E SE S SO O NO`, liste de baies et d'accessoires |
| `annexes` | bâtiments absents du cadastre : `centre`, `cap` de la façade avant, `largeur`, `longueur`, puis mêmes clés que la maison |
| `murets`, `bornes` | `pts` [x, z] avec `sommet` (altitude) ou `haut` (au-dessus du sol) ; bornes lumineuses [x, z] |

Dans une façade, `x` se mesure depuis la **gauche vue de dehors**, `y` depuis `base` ; `l` et `h` incluent l'encadrement.
- Baies : `fenetre`, `porte`, `baie`, `garage`. Options : `vantaux`, `carreaux` [colonnes, rangs], `coffre`, `volet` (0 ouvert à 1 fermé), `ouverte`, `vitre`, `rideaux`, `seuil`.
- `porche` : niche en retrait (`profondeur`, `sol`), `contenu` = baies du fond. Autres options : `battants` (teinte, volets pleins fermés), `pentures`, `barreaux`, `appui` (teinte).
- Accessoires : `descente`, `applique`, `lanterne`, `volet_ouvert`, `borne_recharge`, `devidoir`, `boitier`, `potence`.

## Extérieurs (mêmes fiches, coordonnées [x, z])

| Clé | Contenu |
|---|---|
| `murs` | `pts`, `matiere`, `teinte`, `ep`, et `sommet` (altitude) ou `haut` : une valeur, une par tronçon (redans) ou `[début, fin]` par tronçon (rampant). `couvertine` {teinte, debord, h, plate}, `taches` {teinte, force, hauteur, cote} pour les coulures, `cloture` posée dessus, `passant: true` si on peut l'enjamber |
| `clotures` | `pts`, `h`, `teinte`, `type` : rigide (treillis soudé), grillage, lames (têtes rondes), planches ; `sauf` : tronçons ouverts |
| `portails` | `pts` [a, b], `h`, `bas` (altitude), `type` lames (`fleche` : creux au milieu) ou ajoure (portillon à bas plein), `ouvert` |
| `piliers` | `pos`, `cote`, `cap`, `sommet`, `chapeau` |
| `coffrets` | `pos`, `cap` de la face avant, `y`, `l`, `h`, `p`, `style` boite, compteur ou rien ; `mural: true` si encastré |
| `terre_pleins` | `pts` [x, z, altitude] : jardin tenu par des murs, au-dessus du relief |
| `tas_bois`, `escaliers`, `caniveaux`, `poteaux`, `cables`, `tables` | voir la maison ocre et la maison rose dans la fiche |

Murs, clôtures et portails fermés arrêtent le promeneur. Plantes : `public/data/vegetation_custom.json` (clé `_doc`) ; voitures garées : `FIXES` dans `src/life/parking.js` ; lampadaires relevés : `FIXES` dans `src/world/streetlights.js`.

## Caler plusieurs photos prises du même endroit

Le cap EXIF peut être faux de 5 à 10°. Ajuster ensemble position, focale et orientation de toutes les photos sur des angles de bâtiments connus et sur les objets communs à deux photos voisines, puis projeter chaque baie sur son mur.

## Fiche « simple »
Pour corriger une façade générée sans tout redessiner : `"<id>": {"simple": {"mur": "ENDUIT|BRICK|BRICK_OLD|GALET|MOELLON|PARPAING|BARDAGE", "teinte": "#rrggbb", "aveugles": [caps des murs sans ouverture], "grille": "#rrggbb", "baies": [{"cap": cap du mur, "liste": [{"x", "y", "l", "h", "volets", "encadrement"}]}]}}`. `grille` : la porte sur rue devient une grille à barreaux de cette teinte. `baies` : seules fenêtres de ce mur, `x` au centre depuis la gauche vue de dehors, `y` depuis le sol, `volets` (teinte) et `encadrement: "brique"` facultatifs. Dans `walls.json`, `teinte_vue` impose la teinte d'un mur connu sur place, `couvertine_vue: "brique"` son couronnement.

## Bâtiments dessinés à la main
L'ancienne école, la mairie (rue et cour), l'annexe et les garages ne passent pas par les fiches : `src/world/buildings_ecole.js` (baies cintrées, chaînes et arases de brique, perrons, fronton). Leurs toits, mal ajustés par le calcul automatique, viennent de `pipeline/corrections/ecole_toits.py`, à relancer après une modification ; `buildings_roofs.py` reprend son résultat.
