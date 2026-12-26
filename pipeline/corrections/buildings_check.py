"""buildings_base.json = emprises BD TOPO d'origine (sortie de prepare.py avant corrections). Controle des fichiers buildings_fix*.json : ids existants, polygones valides, sens, chevauchements apres application. Usage : python buildings_check.py [fichier.json ...]"""
import json, os, sys, glob
from shapely.geometry import Polygon
from shapely.strtree import STRtree
H = os.path.dirname(os.path.abspath(__file__)); B = {b['id']: b for b in json.load(open(f'{H}/buildings_base.json'))}
sgn = lambda r: sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(r, r[1:]+r[:1])) > 0
SENS = sum(sgn(b['ring']) for b in B.values()) > len(B)/2
KIND = {'maison', 'garage', 'abri', 'veranda', 'carport', 'hangar', 'serre', 'public', 'autre'}; TOIT = {'tuile', 'ardoise', 'metal', 'plat', 'transparent'}
def apply(d, base=B):
    """-> {id: anneau(x) final(aux)} ; split : id, id_s1, id_s2..."""
    F = {k: (b['ring'], b['holes']) for k, b in base.items()}
    for e in d['remove']: F.pop(e['id'], None)
    for e in d['reshape']: F[e['id']] = (e['ring'], e.get('holes', []))
    for e in d['split']:
        F.pop(e['id'], None)
        for i, r in enumerate(e['rings']): F[e['id']+(f'_s{i}' if i else '')] = (r, [])
    for e in d['add']: F[e['id']] = (e['ring'], [])
    return F
def check(f):
    d = json.load(open(f)); err = []; seen = {}
    for k in ('remove', 'reshape', 'split', 'height'):
        for e in d[k]:
            if e['id'] not in B: err.append(f'{k}: id inconnu {e["id"]}')
            if k != 'height':
                if e['id'] in seen: err.append(f'{e["id"]} dans {seen[e["id"]]} et {k}')
                seen[e['id']] = k
    rm = {e['id'] for e in d['remove']}; err += [f'height sur un retire {e["id"]}' for e in d['height'] if e['id'] in rm]
    ids = [e['id'] for e in d['add']]; err += [f'id ajoute en double {i}' for i in set(ids) if ids.count(i) > 1 or i in B]
    for e in d['add']:
        if e['kind'] not in KIND or e['toit'] not in TOIT or not 0 <= e['confiance'] <= 1 or not 1 < e['h'] < 25 or e['faitage'] < e['h']: err.append(f'add {e["id"]} champs {e["kind"]} {e["toit"]} {e["h"]} {e["faitage"]}')
    for n, r in [(e['id'], e['ring']) for k in ('add', 'reshape') for e in d[k]]+[(e['id'], r) for e in d['split'] for r in e['rings']]:
        p = Polygon(r)
        if not p.is_valid or p.area < 2 or r[0] == r[-1]: err.append(f'{n} polygone invalide ({p.area:.1f} m2)')
        elif sgn(r) != SENS: err.append(f'{n} sens inverse')
    def over(F):
        K = list(F); P = [Polygon(*F[k]).buffer(0) for k in K]; T = STRtree(P); o = []
        for i, p in enumerate(P):
            for j in T.query(p):
                if j > i:
                    a = p.intersection(P[j]).area
                    if a > .05: o.append((round(a, 2), K[i], K[j]))
        return sorted(o, reverse=True)
    old = {frozenset(x[1:]) for x in over({k: (b['ring'], b['holes']) for k, b in B.items()})}; F = apply(d); o = over(F); new = [x for x in o if frozenset(x[1:]) not in old]
    print(os.path.basename(f), {k: len(v) for k, v in d.items()}, 'batiments apres application', len(F), '| chevauchements nouveaux', len(new), new[:12], 'preexistants', len(o)-len(new)); print('  ERREURS' if err else '  OK', *err[:30], sep='\n  ' if err else ' ')
    return not err and not new
if __name__ == '__main__': sys.exit(not all([check(f) for f in (sys.argv[1:] or sorted(glob.glob(f'{H}/buildings_fix*.json')))]))
