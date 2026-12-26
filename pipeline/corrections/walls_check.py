"""Controle de pipeline/corrections/walls*.json : pas de mur dans un batiment, ni en travers d'une chaussee, ni doublon. usage : walls_check.py [fichier]"""
import json, os, sys, collections
import numpy as np
from shapely.geometry import LineString, Polygon, Point
from shapely.strtree import STRtree
H = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(H, '..', '..', 'public', 'data')
F = sys.argv[1] if len(sys.argv) > 1 else os.path.join(H, 'walls.json')
W = json.load(open(F)); J = lambda n: json.load(open(f'{D}/{n}.json'))
B = [Polygon(b['ring'], b['holes']).buffer(0) for b in J('buildings')]; T = STRtree(B)
R = [r for r in J('roads') if r['nature'] in ('Route à 1 chaussée', 'Rond-point', 'Route à 2 chaussées') and r['car']]
RL = [LineString([(p[0], p[2]) for p in r['pts']]) for r in R]; RT = STRtree(RL)
KIND = {'mur', 'muret', 'soutenement', 'grillage', 'cloture_rigide', 'lames', 'haie', 'mur_haie', 'mur_grillage'}
err = collections.defaultdict(list); L = collections.Counter(); hs = collections.defaultdict(list)
G = []
for i, w in enumerate(W['murs']):
    n = w.get('id', i); l = LineString(w['pts']); G.append(l); L[w['kind']] += l.length; hs[w['kind']].append((w['h'], l.length))
    if w['kind'] not in KIND: err['genre inconnu'].append(n)
    if not (0 <= w['h'] <= 4.5) or w.get('h2', 0) > 8: err['hauteur'].append((n, w['h'], w.get('h2')))
    inb = sum(l.intersection(B[k].buffer(-.35)).length for k in T.query(l) if B[k].intersects(l))
    if inb > .6 and not w.get('adosse'): err['dans un batiment'].append((n, round(inb, 1)))
    for k in RT.query(l):
        if RL[k].crosses(l) and not R[k]['bridge']:
            x = RL[k].intersection(l); err['coupe un axe de chaussee'].append((n, R[k]['name'], [round(v, 1) for v in x.centroid.coords[0]]))
    if l.length < .8: err['trop court'].append(n)
t = STRtree(G)
for i, l in enumerate(G):
    for j in t.query(l.buffer(.35)):
        if j > i:
            o = l.buffer(.35).intersection(G[j]).length
            if o > 1.5 and o > .3*min(l.length, G[j].length): err['doublon'].append((W['murs'][i].get('id', i), W['murs'][j].get('id', int(j)), round(o, 1)))
print(os.path.basename(F), len(W['murs']), 'murs', len(W['portails']), 'portails', round(sum(L.values())), 'm')
for k, v in L.most_common(): a = np.array(hs[k]); print(f'  {k:15s}{v:7.0f} m  h moyenne {np.average(a[:,0], weights=a[:,1]):.2f}')
for k, v in err.items(): print('!', k, len(v), v[:25])
print('OK' if not err else 'a revoir')
