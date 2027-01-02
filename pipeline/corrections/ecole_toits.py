"""Toits de l'ancienne ecole, de la mairie (cote cour), de l'annexe en brique et des garages, releves sur le LiDAR HD et cales sur des photos prises sur place.
Les ajustements automatiques se trompaient : ecole en un seul toit bas (corps central a etage perdu), mairie sans son pignon bas cote rue.
Sortie : buildings_geo_vu.json (applique par buildings_roofs.py et player_roofs.py), et mise a jour de public/data/buildings_geo.json et src/player/roofs.json.
Usage : python pipeline/corrections/ecole_toits.py"""
import json, math, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..'); ID = 'BATIMENT00000003480'
B = json.load(open(f'{ROOT}/public/data/buildings.json')); fg = f'{ROOT}/public/data/buildings_geo.json'; G = json.load(open(fg)); IX = {b['id']: i for i, b in enumerate(B)}
FAITE, EGOUT, RIVE = 0, 1, 2
def repere(o, p):
    """repere d'un mur : u le long de o->p, v vers l'interieur (a droite de o->p vu du ciel, x est, z sud)"""
    l = math.hypot(p[0]-o[0], p[1]-o[1]); d = ((p[0]-o[0])/l, (p[1]-o[1])/l); return (lambda u, v: (o[0]+d[0]*u+d[1]*v, o[1]+d[1]*u-d[0]*v)), l
def plan(a, b, c):
    """pan passant par trois points (x, z, y)"""
    (x0, z0, y0), (x1, z1, y1), (x2, z2, y2) = a, b, c; D = (x1-x0)*(z2-z0)-(x2-x0)*(z1-z0); k = ((y1-y0)*(z2-z0)-(y2-y0)*(z1-z0))/D; m = ((x1-x0)*(y2-y0)-(x2-x0)*(y1-y0))/D; return k, m, y0-k*x0-m*z0
def pan(pts, abc, teinte, bords, groupe):
    s = sum(p[0]*q[1]-q[0]*p[1] for p, q in zip(pts, pts[1:]+pts[:1]))
    if s < 0: pts = pts[::-1]; bords = bords[:-1][::-1]+bords[-1:]      # sens commun aux autres toits
    return [[round(v, 2) for p in pts for v in p], round(abc[0], 4), round(abc[1], 4), round(abc[2], 3), teinte, bords, groupe]
at = lambda r, p: r[1]*p[0]+r[2]*p[1]+r[3]
def croise(p, d, q, e): t = ((q[0]-p[0])*e[1]-(q[1]-p[1])*e[0])/(d[0]*e[1]-d[1]*e[0]); return p[0]+d[0]*t, p[1]+d[1]*t
vec = lambda p, q: (q[0]-p[0], q[1]-p[1])
OUT = {}
def poser(k, r, murs=None, haut=None):
    i = IX[ID+k]; g = {**G[i], 'r': r, 's': []}; g['w'] = [list(w) for w in g['w']]
    for j, pr in (murs or {}).items(): g['w'][j][4] = [round(v, 2) for v in pr]
    OUT[ID+k] = {'geo': g, 'haut': haut}; return g

# --- ancienne ecole : u depuis l'angle est du mur de la cour, v vers la place
P, L = repere((-60.14, -191.44), (-32.77, -209.6)); E = lambda u, v: P(L-u, v)
if E(0, 5)[1] < E(0, 0)[1]: P0 = P; E = lambda u, v: P0(L-u, -v)
U0, U1, PC, PA = 10.81, 21.78, 10.17, 8.76; UM = (U0+U1)/2
c = lambda u, v, y: (*E(u, v), y); ye, yf, de = 30.1, 31.76, .45; A, D_, F, H = (U0-de, -de), (U1+de, -de), (U1+de, PC+de), (U0-de, PC+de); R0, R1 = (UM-1.25, PC/2), (UM+1.25, PC/2); r = []
for pts, t in (([A, D_, R1, R0], [EGOUT, 0, 0, 0]), ([D_, F, R1], [EGOUT, 0, 0]), ([F, H, R0, R1], [EGOUT, 0, 0, 0]), ([H, A, R0], [EGOUT, 0, 0])):
    r.append(pan([E(*p) for p in pts], plan(c(*pts[0], ye), c(*pts[1], ye), c(*pts[2], yf)), 'b5806a', t, 1))
ya, yr, da = 26.44, 28.25, .5
for k, (a, b) in enumerate(((-.06, U0), (U1, L+.06))):
    for v0, tt in ((-da, 'a88373'), (PA+da, 'bc968a')): r.append(pan([E(a, v0), E(b, v0), E(b, PA/2), E(a, PA/2)], plan(c(a, v0, ya), c(b, v0, ya), c(a, PA/2, yr)), tt, [EGOUT, RIVE, FAITE, RIVE], 2+k))
m = ya+da*(yr-ya)/(PA/2+da); mc = ye+de*(yf-ye)/(PC/2+de)
poser('56559', r, {0: [0, mc, 10.97, mc], 1: [0, mc, 1.43, mc], 2: [0, m, 10.81, m], 3: [0, m, 4.38, yr, 4.38, yr, 8.76, m], 4: [0, m, L-U1, m, L-U1, mc, L-U0, mc, L-U0, m, L, m], 5: [0, m, 4.25, yr, 4.25, yr, 8.51, m], 6: [0, m, 10.79, m], 7: [0, mc, 1.3, mc]}, 33)

# --- mairie : pignon symetrique de 3,5 m de profondeur cote rue, puis grand toit dissymetrique ; auvent cote cour
g = G[IX[ID+'56471']]; ouest, est = (G[IX[ID+'56471']]['r'][k] for k in (0, 1)); ouest, est = [*ouest], [*est]
if len(g['r']) > 2: ouest, est = g['r'][0], g['r'][1]
W, S, N = (-71.24, -173.66), (-59.2, -181.69), (-79.78, -203.55); ms = vec(W, S); lm = math.hypot(*ms); ms = (ms[0]/lm, ms[1]/lm); me = vec(S, N); lc = math.hypot(*me); me = (me[0]/lc, me[1]/lc)
C = lambda u, v: (S[0]+me[0]*u-me[1]*v, S[1]+me[1]*u+me[0]*v)           # u depuis l'angle sur rue, v vers la cour
if C(0, 1)[0] < S[0]: C = lambda u, v: (S[0]+me[0]*u+me[1]*v, S[1]+me[1]*u-me[0]*v)
J = (-73.5, -176.36); FG, FD = (-91.23, -199.46), vec((-91.23, -199.46), (-68.3, -175.16)); mil = (W[0]+ms[0]*lm/2, W[1]+ms[1]*lm/2); F1 = croise(mil, me, J, ms); S1 = croise(FG, FD, J, ms); av = .88
e = [croise(W, ms, C(0, av), me), mil, F1, S1, FG, (-86.49, -200.31), croise((-86.49, -200.31), vec((-86.49, -200.31), (-79.7, -204.02)), C(0, .5), me), C(20.3, .5), C(20.4, 3.2), C(16.8, 3.2), C(13.5, av)]
rE = pan(e, est[1:4], est[4], [RIVE, FAITE, RIVE, FAITE, RIVE, RIVE, EGOUT, RIVE, EGOUT, RIVE, EGOUT], 0)
bo = (-73.74, -175.67); rO = pan([S1, croise(J, ms, bo, vec(bo, (-91.67, -194.66))), (-91.67, -194.66), (-91.44, -194.88), (-95.09, -198.76), FG], ouest[1:4], ouest[4], [RIVE, EGOUT, EGOUT, EGOUT, RIVE, FAITE], 0)
wo = lambda p, k: (p[0]-ms[0]*k, p[1]-ms[1]*k); ym = at(rE, mil); yw = ym-lm/2*(ym-at(rE, S))/(lm/2); J1 = croise(J, ms, W, vec(W, J))
rF = pan([mil, F1, wo(J1, .45), wo(W, .45)], plan((*mil, ym), (*F1, at(rE, F1)), (*W, yw)), est[4], [FAITE, RIVE, EGOUT, RIVE], 0); yj = at(rF, J1)
poser('56471', [rO, rE, rF], {0: [0, yw, lm/2, ym, lm/2, ym, lm, yw], 1: [0, yw, 3.52, yj]}, 31.2)
OUT[ID+'56471']['geo']['c'] = [q for q in g['c'] if q[0] < -80 and q[2] < 1.5]      # la sirene et les branches des platanes etaient prises pour des cheminees

# --- annexe en brique (rives dans les acroteres) et garages (rives a fleur) : memes pans, debord de pignon corrige
for k, o, p, dp, rive in (('56511', (-78.96, -203.6), (-68.46, -207.36), 7.1, 0), ('56472', (-65.97, -202.9), (-50.52, -208.46), 5.6, .06)):
    g = G[IX[ID+k]]; a, b = g['r']; Q, l = repere(o, p); Q0 = Q
    if Q(0, 5)[1] > Q(0, 0)[1]: Q = lambda u, v, Q0=Q0: Q0(u, -v)
    sud = a if at(a, Q(l/2, -.3)) < at(b, Q(l/2, -.3)) else b; nord = b if sud is a else a; h = lambda u, v: at(sud, Q(u, v))-at(nord, Q(u, v)); f = lambda u: -h(u, 0)/(h(u, 1)-h(u, 0))
    u0, u1, d0 = -rive, l+rive, .5; r = [pan([Q(u0, -d0), Q(u1, -d0), Q(u1, f(u1)), Q(u0, f(u0))], sud[1:4], sud[4], [EGOUT, RIVE, FAITE, RIVE], 0), pan([Q(u1, f(u1)), Q(u0, f(u0)), Q(u0, dp+d0), Q(u1, dp+d0)], nord[1:4], nord[4], [FAITE, RIVE, EGOUT, RIVE], 0)]
    poser(k, r, None, None)
OUT[ID+'56511']['geo']['c'] = []                                          # cheminee dessinee avec l'annexe
json.dump(OUT, open(f'{HERE}/buildings_geo_vu.json', 'w'), separators=(',', ':'))
fr = f'{ROOT}/src/player/roofs.json'; R = json.load(open(fr))
for k, o in OUT.items():
    G[IX[k]] = o['geo']
    if o['haut']: R[IX[k]] = o['haut']
json.dump(G, open(fg, 'w'), separators=(',', ':')); json.dump(R, open(fr, 'w'), separators=(',', ':'))
for k, o in OUT.items(): print(k, [(q[0], [round(at(q, (q[0][i], q[0][i+1])), 2) for i in range(0, len(q[0]), 2)]) for q in o['geo']['r']])
