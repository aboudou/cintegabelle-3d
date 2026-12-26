"""Controle de streets*.json : polygones valides, recouvrements, intersections avec le bati corrige, bilan (surfaces, lineaires).
python streets_check.py [fichier...] ; code retour 1 si erreur"""
import json, os, sys, glob, math
import shapely
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
H = os.path.dirname(os.path.abspath(__file__)); MAT = {'enrobe', 'bicouche', 'beton', 'gravier', 'terre', 'pave'}; BORD = {'haute', 'basse', 'aucune'}
CLES = ['chaussees', 'trottoirs', 'places', 'stationnement', 'marquages', 'escaliers', 'caniveaux', 'vert_public', 'arbres_publics', 'sans_trottoir']
def bati():
    f = f'{H}/../../public/data/buildings.json'                         # emprises corrigees : font foi
    return unary_union([Polygon(b['ring'], b['holes']).buffer(0) for b in json.load(open(f))]), 'public/data/buildings.json'
def check(f, B):
    d = json.load(open(f)); err = []; G = {}; n = lambda k: len(d.get(k, []))
    err += [f'cle absente {k}' for k in CLES if k not in d]
    for k in ('chaussees', 'trottoirs', 'places', 'vert_public'):
        G[k] = []
        for i, e in enumerate(d.get(k, [])):
            p = Polygon(e['ring'], e.get('holes', []))
            if not p.is_valid: err.append(f'{k}[{i}] invalide : {shapely.is_valid_reason(p)}'); p = p.buffer(0)
            if k != 'vert_public' and e.get('matiere') not in MAT: err.append(f'{k}[{i}] matiere {e.get("matiere")}')
            if k == 'trottoirs' and e.get('bordure') not in BORD: err.append(f'{k}[{i}] bordure')
            G[k].append(p)
    for i, e in enumerate(d.get('stationnement', [])):
        if len(e['pts']) != 4 or not Polygon(e['pts']).is_valid: err.append(f'stationnement[{i}]')
    for k in ('marquages', 'escaliers', 'caniveaux', 'sans_trottoir'): err += [f'{k}[{i}] pts' for i, e in enumerate(d.get(k, [])) if len(e['pts']) < 2]
    for i, e in enumerate(d.get('piscines', [])):
        p = Polygon(e['ring'])
        if not p.is_valid or p.intersection(B).area > .3: err.append(f'piscines[{i}]')
    U = {k: unary_union(v) for k, v in G.items()}; K = list(U)
    for i, a in enumerate(K):
        s = sum(p.area for p in G[a]) - U[a].area
        if s > .5: err.append(f'recouvrement interne {a} : {s:.2f} m2')
        for b in K[i+1:]:
            s = U[a].intersection(U[b]).buffer(-.03).area      # arrondis au cm toleres
            if s > .2: err.append(f'recouvrement {a}/{b} : {s:.2f} m2')
        g = U[a].intersection(B).buffer(-.03)
        if g.area > .5: err.append(f'{a} sur bati : {g.area:.2f} m2 ; ' + ' '.join(f'({q.centroid.x:.0f},{q.centroid.y:.0f}):{q.area:.1f}' for q in sorted(getattr(g, 'geoms', [g]), key=lambda q: -q.area)[:6]))
    L = lambda k: sum(LineString(e['pts']).length for e in d.get(k, []) if len(e['pts']) > 1)
    print(os.path.basename(f)); print('  surfaces m2 :', {k: round(U[k].area) for k in K}, '; trottoirs (lineaire approx.)', round(sum(p.length/2 for p in G['trottoirs'])), 'm')
    print('  nombres :', {k: n(k) for k in CLES + ['piscines']}); print('  lineaires m :', {k: round(L(k)) for k in ('marquages', 'escaliers', 'caniveaux', 'sans_trottoir')})
    m = {}
    for e in d.get('chaussees', []): m[e['matiere']] = m.get(e['matiere'], 0) + Polygon(e['ring'], e.get('holes', [])).area
    print('  chaussees par matiere :', {k: round(v) for k, v in m.items()})
    for e in err: print('  ERREUR', e)
    if not err: print('  ok')
    return len(err)
if __name__ == '__main__':
    B, src = bati(); print('bati :', src); sys.exit(1 if sum(check(f, B) for f in (sys.argv[1:] or sorted(glob.glob(f'{H}/streets*.json')))) else 0)
