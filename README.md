# Cintegabelle 3D

Une promenade à pied dans Cintegabelle (Haute-Garonne), dans le navigateur, à l'heure, à la saison et par le temps de votre choix. Le village est reconstruit à partir de données publiques : relevés laser, vues aériennes, cadastre et OpenStreetMap.

**[Visiter le village →](https://aboudou.github.io/cintegabelle-3d/)**

![La place près du pont](docs/images/pont-place.jpg)

| | |
|---|---|
| ![Rue de la République](docs/images/rue-republique.jpg) | ![Le parvis de l'église](docs/images/parvis.jpg) |
| ![Le pont sur l'Ariège](docs/images/pont-ariege.jpg) | ![Le moulin du Calvaire](docs/images/moulin.jpg) |
| ![Le village et le pont vus du ciel](docs/images/vue-aerienne.jpg) | ![Mur de galets et de brique](docs/images/galets.jpg) |

Projet personnel, sans lien avec la commune, l'IGN ou la SNCF.

## La visite

- **Marcher :** souris pour regarder, ZQSD ou flèches pour avancer, Maj pour courir, F pour survoler le village, H pour masquer l'interface. Sur écran tactile, pouce gauche pour marcher et pouce droit pour regarder.
- **Heure, saison, météo :** le soleil suit sa position réelle à Cintegabelle. Les arbres perdent leurs feuilles, le brouillard se lève, les lampadaires s'allument.
- **Vie :** voitures, piétons, chiens en laisse, et un TER qui dessert la gare.
- **Carte :** un clic pour aller où l'on veut, plus des visites rapides (mairie, église, pont, moulin, gare).
- **« Voir en vrai » :** ouvre Google Street View au même endroit, pour comparer.

### Mode 2077
| | |
|---|---|
| ![La rue de la République en 2077](docs/images/2077-rue.jpg) | ![Le bourg et le halo de Toulouse en 2077](docs/images/2077-ciel.jpg) |

Le bouton **2077** (touche N, ou `?annee=2077` dans l'adresse) transforme le village sous vos yeux : façades de béton et de métal, néons, voitures et engins volants, pluie, truite holographique au-dessus du pont. Le même bouton ramène en 2026.

Les rues, les bâtiments et leurs volumes restent les vrais. Tout le reste est inventé, enseignes et marques comprises. L'ambiance s'inspire du jeu *Cyberpunk 2077*, sans en reprendre d'image, de logo ni de marque. Ce projet n'a aucun lien avec son éditeur.

### Matériel
Prévu pour un ordinateur récent avec une bonne carte graphique. Le premier chargement est long et mieux vaut éviter le réseau mobile. Cinq versions existent, dans **Réglages > Qualité de l'image** :

| Version | Pour | Mémoire graphique | À charger |
|---|---|---|---|
| Économe | téléphones et ordinateurs qui manquent de mémoire | 390 Mo | 37 Mo |
| Allégée | téléphones et tablettes récents, ordinateurs de 4 Go | 700 Mo | 60 Mo |
| Fluide | ordinateurs de 8 Go ou à puce graphique Intel intégrée, ou si l'image saccade | 850 Mo | 115 Mo |
| Détaillée | ordinateurs récents | 2 Go | 145 Mo |
| Ultra | cartes graphiques puissantes | 2,3 Go | 145 Mo |

La version Économe garde les mêmes rues, bâtiments, murs et arbres. Elle retire les habitants et simplifie les textures et les ombres.

**Choix automatique.** Un navigateur ne dit jamais combien de mémoire est libre. Le site estime donc la version d'après l'appareil : mémoire installée sur Chrome, Edge et Android, taille d'écran sur iPhone, carte graphique ailleurs. Si la page s'arrête quand même en cours de visite, elle repart une version plus bas. Un choix fait dans les réglages est retenu.

Testé avec Chrome sur Mac et Safari sur iPhone simulé (iOS 26).

## Ce qui est réel, ce qui est supposé

La forme du village est mesurée. Son apparence, vue de la rue, est en grande partie imaginée.

| Élément | D'où il vient | Fiabilité |
|---|---|---|
| Relief | Laser aéroporté (LiDAR HD) | Bonne |
| Bâtiments (1 468) | BD TOPO, recalée sur le cadastre et la vue aérienne à 5 cm | Bonne au centre, correcte ailleurs |
| Toits | Forme ajustée au laser, écart médian d'environ 5 cm | Bonne, sauf 175 bâtiments dont une partie du toit est standard |
| Rues, trottoirs, places | Relevés sur la vue aérienne à 5 cm | La moitié des bords à moins de 15-20 cm, la plupart à moins de 50 cm |
| Murs, clôtures, haies | Laser et vue aérienne, tracés à la main au centre, semi-automatiques ailleurs | Environ 4 tracés sur 5 sont justes hors du centre ; grillages et murets bas souvent absents |
| Arbres (≈ 14 000) | Position et taille mesurées au laser | Bonne ; **l'espèce est supposée**, sauf les platanes de l'avenue de la Gare |
| Matériau des murs | BD TOPO, connu pour environ la moitié des bâtiments | Partielle |
| **Façades** : teintes, portes, fenêtres, volets | **Générées** | **Imaginées**, sauf l'exception ci-dessous |
| Intérieurs, vitrines | Générés | Imaginés |
| Commerces | Noms et positions d'OpenStreetMap | Dépend de la mise à jour d'OpenStreetMap |
| Lampadaires, plaques d'égout, jardinières, panneaux d'entrée | Placés de façon plausible | Supposés |
| Habitants, véhicules | Générés | Fictifs |

**Exception :** la façade de l'église, le moulin du Calvaire, la gare, l'ancienne école (bibliothèque), la mairie côté rue et côté cour, son annexe, les garages et quelques maisons ont été modélisés d'après des photos.

### Limites des sources
- **Vu du ciel, on ne voit pas les murs.** C'est la limite principale : une vue aérienne donne les toits, le sol et l'emprise des bâtiments, mais ni la couleur d'un enduit ni la position d'une fenêtre.
- **Street View n'est pas utilisé.** Les règles de Google interdisent d'en extraire des images ou des informations. Son équivalent libre, [Panoramax](https://panoramax.fr/), n'avait aucune photo du bourg en décembre 2026.
- **Les sources n'ont pas le même âge :** vue aérienne à 5 cm de début 2022 au plus tard, laser de mai 2022, photo aérienne à 20 cm de juin 2025. Une construction, une démolition ou un arbre abattu depuis peuvent manquer.
- **Les arbres et les ombres cachent le sol.** Certains bords de rue sont déduits, surtout sous les platanes de l'avenue du Lauragais et de l'avenue de la Gare.
- **Le laser confond parfois** le bord d'un toit avec un arbre, ou la cime d'un arbre avec un pont. Les cas repérés sont corrigés, il peut en rester.
- **Place Jacques Pic :** le tracé des escaliers et de la terrasse vient de la vue aérienne et du laser. Le bas de l'escalier nord, caché par un platane, est déduit ; la hauteur du muret est supposée. Les matières de la mairie et des murets viennent d’une connaissance des lieux, sans relevé ; leurs teintes sont approchées.
- **Derrière la mairie :** le pignon est de l'école et l'arrière de l'annexe et des garages n'ont été vus sur aucune photo ; ils sont laissés sans ouverture. La façade de la mairie sur la place Jacques Pic reste approchée.
- **Les petits escaliers** n'ont pas toujours le bon nombre de marches : il est calculé d'après la pente.
- **La zone détaillée** couvre 2 km × 2 km autour du bourg. Au-delà, le paysage est simplifié. Les hameaux n'y figurent pas.

### Signaler une erreur
Ouvrez une [issue](https://github.com/aboudou/cintegabelle-3d/issues) avec le nom de la rue et, si possible, une capture. Évitez les photos où l'on voit une personne, une plaque d'immatriculation ou un numéro de maison. Si votre maison est reconnaissable et que cela vous gêne, demandez-le de la même façon : elle sera remplacée par une version générique.

## Sources et licences

| Données | Producteur | Licence |
|---|---|---|
| LiDAR HD, BD TOPO, BD ORTHO, PCRS | [IGN](https://geoservices.ign.fr/) | Licence Ouverte 2.0 |
| Parcellaire Express (cadastre) | IGN / DGFiP | Licence Ouverte 2.0 |
| Rues, commerces, mobilier | © les contributeurs d'[OpenStreetMap](https://www.openstreetmap.org/copyright) | ODbL |
| Textures de base | [Poly Haven](https://polyhaven.com/), liste dans `pipeline/fetch_cc0.py` | CC0 |

Les fichiers de `public/data` dérivés d'OpenStreetMap restent sous ODbL. Les crédits affichés dans l'application doivent rester visibles.

Le code est sous [licence MIT](LICENSE). Elle ne couvre pas les données ci-dessus, qui gardent chacune leur licence.

## Développer

```bash
npm install
npm run dev -- --open
```

`npm run build` produit le site statique dans `dist/`. Chaque envoi sur `main` le publie sur GitHub Pages.

| Dossier | Contenu |
|---|---|
| `src/core` | démarrage, choix de la version, altitude, collisions, position du soleil |
| `src/world` | sol, bâtiments, végétation, mobilier, ciel et rendu |
| `src/life` | circulation, piétons, train |
| `src/cyber` | mode 2077 : état et shaders, enseignes, décor, voitures, ciel |
| `src/player`, `src/ui` | déplacement, carte, interface |
| `public/data` | données préparées pour l'application |
| `pipeline` | scripts Python et Node qui fabriquent ces données |
| `pipeline/corrections` | corrections relevées sur la vue aérienne et le cadastre |

Conventions techniques : [PLAN.md](PLAN.md). Ajouter une maison d'après photos : [PHOTOS.md](PHOTOS.md).

<details><summary>Régénérer les données</summary>

Python avec `pip install -r requirements.txt`, puis, dans l'ordre, dans `pipeline/` : `fetch.py`, `fetch_pcrs.py`, `fetch_cc0.py`, `prepare.py`, `player_roofs.py`, `buildings_roofs.py`, `buildings_tex_hd.py`, `walls.py`, `ground_ortho.py`, `ground_detail.py`, `ground.py`, `walls.py`, `vegetation.py`, `vegetation_tex.py`, `mobile_tex.py` puis `mini_tex.py` (images réduites des versions Allégée et Économe, à relancer après tout changement de texture ou de sol). Relancer toujours `buildings_roofs.py` après `prepare.py`. Prévoir environ 2 Go de données brutes.

Véhicules : `sh pipeline/vehicles/all.sh` puis `node pipeline/vehicles/train.mjs`. Habitants : `node src/life/humanModel_bake.mjs`.
</details>

<details><summary>Contrôles automatiques</summary>

- `node src/world/buildings_check.js` : portes, fenêtres et toits bien placés.
- `node src/world/place_pic_check.mjs` : place Jacques Pic, sol plat et escaliers praticables à pied.
- `node src/life/check.mjs [heure] [graine] [minutes]` : circulation et piétons sans collision.
- `python pipeline/walls_check.py 900` : aucune rue bloquée par un mur.
- `node tools/perf.mjs <port>` : temps de calcul par image.
- `node tools/memoire.mjs <port> "quality=mini"` : mémoire utilisée, à vérifier après tout ajout (`NOBC=1` pour imiter un téléphone).
- `node src/core/profil_check.mjs` et `node tools/versions.mjs <port>` : version choisie selon l'appareil, reprise après un arrêt.
</details>
