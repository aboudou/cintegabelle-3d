"""Murs, clotures, haies et portails releves -> public/data/walls.json, et pipeline/walls_terrain.json (relief a aplanir au pied des soutenements).
Source : pipeline/corrections/walls.json s'il existe (toute la zone), sinon walls_centre.json. Relancer apres toute mise a jour du releve, de buildings.json ou de terrain_core.bin.
usage : walls.py"""
import json, math, os, zlib
import numpy as np
from shapely.geometry import LineString, MultiPoint, Point, Polygon
from shapely.strtree import STRtree
H = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(H, '..', 'public', 'data'); C = os.path.join(H, 'corrections')
F = next(f for f in ('walls.json', 'walls_centre.json') if os.path.exists(f'{C}/{f}')); W = json.load(open(f'{C}/{F}')); J = lambda n: json.load(open(f'{D}/{n}.json'))
meta = J('meta'); HALF, N, ALT0 = meta['coreHalf'], meta['coreN'], meta['alt0']; r2 = lambda v: round(float(v), 2)
mnt = np.load(f'{H}/raw/mnt_core.npy') - ALT0                                     # terrain vrai, 1 m
core = np.fromfile(f'{D}/terrain_core.bin', '<u2').reshape(N, N) * meta['heightScale'] + meta['heightOffset']   # terrain affiche, 2 m
def raw(x, z):
    u = min(max(x + HALF, 0), mnt.shape[1] - 1.001); v = min(max(z + HALF, 0), mnt.shape[0] - 1.001); i, j = int(u), int(v); a, b = u - i, v - j
    return (mnt[j, i] * (1 - a) + mnt[j, i + 1] * a) * (1 - b) + (mnt[j + 1, i] * (1 - a) + mnt[j + 1, i + 1] * a) * b
def ground(x, z):                                                                  # identique a src/core/height.js
    u = min(max((x + HALF) / 2, 0), N - 1.001); v = min(max((z + HALF) / 2, 0), N - 1.001); i, j = int(u), int(v); a, b = u - i, v - j; h00, h10, h01, h11 = core[j, i], core[j, i + 1], core[j + 1, i], core[j + 1, i + 1]
    return h00 + (h10 - h00) * a + (h01 - h00) * b if a + b <= 1 else h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b)
PIED = [LineString([(p[0], p[2]) for p in r['pts']]).buffer(rw_ / 2 + .5) for r in J('roads') for rw_ in [r['width'] or {'Escalier': 2.6, 'Sentier': 2.}.get(r['nature'], 0)] if r['nature'] in ('Escalier', 'Sentier')]
for n in ('streets.json', 'streets_centre.json'):
    if os.path.exists(f'{C}/{n}'): PIED += [LineString(e['pts']).buffer(e.get('largeur', 2) / 2 + .3) for e in json.load(open(f'{C}/{n}')).get('escaliers', []) if len(e['pts']) > 1]; break
PT = STRtree(PIED)   # marches et sentiers : jamais recouverts par un remblai
hsh = lambda s, k=0: zlib.crc32(f'{s}/{k}'.encode()) / 2**32
BLD = J('buildings'); BP = [Polygon(b['ring'], b['holes']).buffer(0) for b in BLD]; BT = STRtree(BP)
RD = J('roads'); RL = [LineString([(p[0], p[2]) for p in r['pts']]) for r in RD]; RT = STRtree(RL); WD = {'Sentier': 1.2, 'Escalier': 2, 'Chemin': 2.2, 'Route empierrée': 3}
rw = lambda r: r['width'] or WD.get(r['nature'], 3)
def near_road(p, m=30):
    k = [i for i in RT.query(p.buffer(m))]; return min(((RL[i].distance(p) - rw(RD[i]) / 2, i) for i in k), default=(99., -1))
def visible(l):                                                                    # vu d'une rue a moins de 12 m, sans batiment entre les deux
    p = l.interpolate(.5, True); d, i = near_road(p, 16)
    if d > 12: return False
    s = LineString([p, RL[i].interpolate(RL[i].project(p))]); return not any(BP[k].buffer(-.4).intersects(s) for k in BT.query(s))
# --- exclusions : deja construits ailleurs
S2 = lambda a, b, n0, n1: Polygon([(a[0] + n0[0] * d, a[1] + n0[1] * d) if q == 0 else (b[0] + n0[0] * d, b[1] + n0[1] * d) for q, d in ((0, n1[0]), (1, n1[0]), (1, n1[1]), (0, n1[1]))])
EXCL = [('parvis', S2((-17.5, -113), (-39.8, -91.6), (-.692, -.722), (.6, 12))), ('impasse', Point(141, -782).buffer(35)), ('gare', Point(-985, 742).buffer(75))]
EXCL += [('pont', RL[i].buffer(rw(r) / 2 + 3.2, cap_style=2)) for i, r in enumerate(RD) if r['bridge']]
MAC = ('mur', 'muret', 'soutenement', 'mur_haie', 'mur_grillage'); log = {}; note = lambda k, v: log.setdefault(k, []).append(v)
def old_at(x, z):                                                                  # bourg ancien : meme regle que buildings_facade.js, sur les maisons voisines
    p = Point(x, z); k = sorted(((BP[i].distance(p), i) for i in BT.query(p.buffer(40))))[:5]
    if not k: return math.hypot(x + 50, z + 110) < 270
    o = [int(BLD[i]['year']) < 1945 if BLD[i]['year'] else math.hypot(x + 50, z + 110) < 270 for _, i in k]; return sum(o) * 2 >= len(o)
hx = lambda s: tuple(int(s[i:i + 2], 16) for i in (1, 3, 5)); st = lambda c: '%02x%02x%02x' % tuple(int(max(0, min(255, v))) for v in c)
def light(c, lo, hi, warm=0.):                                                     # la teinte aerienne est souvent a l'ombre (bleue et sombre) : on garde sa nuance, on borne sa clarte
    l = sum(c) / 3; g = [v / max(l, 1) for v in c]; k = .55 if l > 95 else .2; g = [1 + (v - 1) * k for v in g]; t = min(hi, max(lo, l if l > 95 else (lo + hi) / 2)); return [t * g[0] * (1 + warm), t * g[1], t * g[2] * (1 - warm)]
# --- lecture, nettoyage
A = []
for n, w in enumerate(W['murs']):
    w.setdefault('id', f'm{n}'); P, Y = [], []; ys = w.get('ysommet') or []
    for i, p in enumerate(w['pts']):
        if not P or math.dist(P[-1], p) > .06: P.append([float(p[0]), float(p[1])]); Y.append(ys[i] if i < len(ys) else None)
    if len(P) < 2: note('trop court', w['id']); continue
    l = LineString(P); c = w.get('confiance', 1)
    if w.get('sur_pont'): note('pont', w['id']); continue
    if c < (.7 if w['id'].startswith('a') else .6) and not (visible(l) and not w['id'].startswith('a')): note('confiance', w['id']); continue
    e = next((k for k, g in EXCL if l.intersection(g).length > .5 * l.length), None)
    if e: note(e, w['id']); continue
    if max(max(map(abs, p)) for p in P) > HALF - 4: note('hors zone', w['id']); continue
    A.append(dict(w, P=P, Y=Y, l=l))
# --- bouts : raccord aux murs voisins (< 0,6 m) et aux facades (< 0,7 m)
T = STRtree([a['l'] for a in A])
for a in A:
    if a['kind'] == 'haie': continue
    for e in (0, -1):
        p = Point(a['P'][e]); best = (.6, None)
        for k in T.query(p.buffer(.6)):
            b = A[k]
            if b is a or b['kind'] == 'haie': continue
            q = b['l'].interpolate(b['l'].project(p)); d = q.distance(p)
            for E in (b['P'][0], b['P'][-1]):
                if Point(E).distance(p) < .6: q = Point(E); d = min(d, .3 * q.distance(p))
            if d < best[0]: best = (d, q)
        if best[1] is None:
            for k in BT.query(p.buffer(.7)):
                g = BP[k]; d = g.distance(p)
                if 0 < d < best[0] + .1: best = (d, g.exterior.interpolate(g.exterior.project(p)))
        if best[1] is not None and math.dist(best[1].coords[0], a['P'][1 if e == 0 else -2]) > .3: a['P'][e] = [best[1].x, best[1].y]
    a['l'] = LineString(a['P'])
# --- matieres : un meme ensemble de murs jointifs garde la meme
par = list(range(len(A)))
def root(i):
    while par[i] != i: i = par[i]
    return i
T = STRtree([a['l'] for a in A])
for i, a in enumerate(A):
    if a['kind'] not in MAC: continue
    for k in T.query(a['l'].buffer(.1)):
        if A[k]['kind'] in MAC and A[k]['l'].distance(a['l']) < .1: par[root(i)] = root(int(k))
known = {}
for i, a in enumerate(A):
    if a['matiere'] != 'inconnu' and a['kind'] in MAC: known.setdefault(root(i), a['matiere'])
def matter(i, a):
    x, z = a['l'].interpolate(.5, True).coords[0]; old = old_at(x, z); m = a['matiere']; g = A[root(i)]['id']; t = hx(a['teinte']); r, h = hsh(g), max(a['h'], a.get('h2', 0)); s = a['kind'] == 'soutenement'; red = t[0] - t[2] > 30 and t[0] > 118; gris = bool(a.get('couvertine')) and max(t) - min(t) < 18 and sum(t) > 375   # couvertine claire et grise : dalle de beton sur enduit
    if m == 'inconnu' and root(i) in known and hsh(g, 1) < .75: m = known[root(i)]
    elif m == 'inconnu' and gris and r < .85: m = 'enduit'
    if m == 'crepi': k = 'crepi'
    elif m == 'brique': k = 'brique_ancienne' if old else 'brique'
    elif m == 'pierre': k = 'moellon'
    elif m == 'beton': k = 'beton'
    elif m == 'parpaing': k = 'parpaing'
    elif m == 'enduit': k = 'enduit_ancien' if old else 'enduit'
    elif old: k = 'brique_ancienne' if red and r < .6 else ('galets' if r < .5 else 'brique_ancienne' if r < .7 else 'moellon' if r < .8 else 'enduit_ancien') if s or h > .9 else ('brique_ancienne' if r < .45 else 'galets' if r < .7 else 'enduit_ancien')
    else: k = 'brique' if red and r < .4 else ('parpaing' if r < .35 else 'enduit' if r < .75 else 'beton') if s else ('enduit' if r < .62 else 'parpaing')
    if k.startswith('enduit'): p = [(0xd9, 0xc3, 0x9c), (0xcf, 0xc3, 0xae), (0xdc, 0xcf, 0xb6), (0xc9, 0xb4, 0x98)] if old else [(0xdf, 0xd3, 0xbd), (0xe0, 0xcb, 0xab), (0xd8, 0xd2, 0xc4), (0xd9, 0xc4, 0xa6)]; q = p[int(hsh(g, 2) * 4)]; L = light(t, 165, 205); col = [.65 * q[j] + .35 * L[j] for j in range(3)]
    elif k == 'beton': col = light(t, 150, 185)
    else: v = 238 + 14 * hsh(g, 3); col = [v, v * .985, v * .96]
    cap = None
    if a.get('couvertine'):
        if k.startswith('brique') or (red and old): cap = ['b', st([246, 236, 226])]
        elif k in ('galets', 'moellon') and hsh(g, 4) < .6: cap = ['b', st([236, 226, 214])]
        else: cap = ['d', st(light(t, 142, 196))]
    if a.get('teinte_vue'): col = hx(a['teinte_vue']); cap = cap and ['d', st([v * 1.06 for v in col])]   # teinte connue sur place : ni melange ni tirage
    if a.get('couvertine_vue') == 'brique': cap = ['b', st([246, 236, 226])]
    return k, st(col), cap
def side(P):                                                                       # stations tous les 2 m au plus, sommets d'origine compris
    o = []
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]; l = math.dist(a, b); n = max(1, math.ceil(l / 2)); u = ((b[0] - a[0]) / l, (b[1] - a[1]) / l); o += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, -u[1], u[0], i + k / n) for k in range(n)]
    return o + [(P[-1][0], P[-1][1], -u[1], u[0], len(P) - 1.)]
M, HA, TER, cut = [], [], [], []
for i, a in enumerate(A):
    P, kd = a['P'], a['kind']; h = a['h']; S = side(P); R = np.array([raw(s[0] + s[2] * d, s[1] + s[3] * d) for s in S for d in (-1.5, -1, 1, 1.5)]).reshape(-1, 4)
    lo = np.array([R[:, 0:2].min(1), R[:, 2:4].min(1)]); hi = np.array([R[:, 0:2].max(1), R[:, 2:4].max(1)]); sg = 1 if R[:, 2:].mean() >= R[:, :2].mean() else -1     # cote haut : +1 = normale (-dz, dx)
    up, dn = (hi[1], lo[0]) if sg > 0 else (hi[0], lo[1]); at = [min(range(len(S)), key=lambda k: abs(S[k][4] - j)) for j in range(len(P))]
    Y = [y if y is not None else float(max(up[at[j]], dn[at[j]])) + h for j, y in enumerate(a['Y'])]
    md = a['l'].interpolate(.5, True); rd, ri = near_road(md, 40); q = RL[ri].interpolate(RL[ri].project(md)) if ri >= 0 else md; away = -1 if (q.x - md.x) * S[len(S) // 2][2] + (q.y - md.y) * S[len(S) // 2][3] > 0 else 1   # cote oppose a la rue
    if kd in ('haie', 'mur_haie'):
        w = min(1.8, max(.7, a['ep'])) if kd == 'haie' else .85; o = 0 if kd == 'haie' else (.42 + a['ep'] / 2) * away; Q = LineString(P).offset_curve(o) if o else a['l']
        if Q.geom_type == 'LineString' and Q.length > .8:
            if (Q.coords[0][0] - P[0][0]) ** 2 + (Q.coords[0][1] - P[0][1]) ** 2 > (Q.coords[-1][0] - P[0][0]) ** 2 + (Q.coords[-1][1] - P[0][1]) ** 2: Q = Q.reverse()
            n = max(1, round(Q.length / 1.2)); p = [Q.interpolate(k / n, True) for k in range(n + 1)]; yy = np.interp([a['l'].project(t) for t in p], [a['l'].project(Point(t)) for t in P], Y); c = hx(a['teinte']); l = sum(c) / 3; v = .86 + .2 * hsh(a['id'])
            HA.append(dict(w=r2(w), c=[r2(v * min(1.12, max(.92, c[0] / l))), r2(v * 1.02), r2(v * min(1., max(.84, c[2] / l)))], p=[r2(t) for k, s in enumerate(p) for t in (s.x, s.y, yy[k])]))
    if kd == 'haie': M.append(dict(id=a['id'], t='haie', p=[r2(v) for p in P for v in p])); continue
    hm = a.get('hm'); topk = None; tall = 0.
    if kd in ('grillage', 'cloture_rigide', 'lames'): topk, tall, hm = {'grillage': 'gr', 'cloture_rigide': 'ri', 'lames': 'la'}[kd], max(.6, h), None
    elif kd == 'mur_grillage': topk = 'gr' if hsh(a['id'], 5) < .5 else 'ri'; tall = max(.4, h - (hm if hm is not None else h * .4)); hm = hm if hm is not None else h * .4
    elif a.get('sur') == 'garde-corps': topk = 'gc'; tall = max(.85, h - (hm or 0)); hm = hm or 0.
    if hm is not None and kd != 'mur_haie' or kd == 'mur_haie' and hm is not None: Y = [y - max(0., h - hm) for y in Y]
    if topk == 'gc': Y = [max(y, float(up[at[j]]) + .03) for j, y in enumerate(Y)]
    solid = kd in MAC; m = dict(id=a['id'], t='mur' if solid else topk, p=[r2(v) for p in P for v in p], e=r2(max(.12, a['ep']) if solid else .06))
    for e, j in ((0, 1), (-1, -2)):                                                # angle entre deux murs : le plus haut couvre toute l'epaisseur de l'autre
        o = [b for b in A if b is not a and b['kind'] in MAC and min(math.dist(P[e], b['P'][0]), math.dist(P[e], b['P'][-1])) < .03]
        if solid and o:
            b = o[0]; l = math.dist(P[e], P[j]); yb = (b['Y'][0] if math.dist(P[e], b['P'][0]) < .03 else b['Y'][-1]) or -99; ya = a['Y'][e] or -98
            if (ya, a['id']) > (yb, b['id']): x = b['ep'] / 2 + .01; q = [r2(P[e][c] + (P[e][c] - P[j][c]) / l * x) for c in (0, 1)]; m['p'][0 if e == 0 else -2:2 if e == 0 else None] = q
    if solid:
        m['m'], m['c'], cap = matter(i, a)
        if cap: m['cap'] = cap
        m['y'] = [r2(y) for y in Y]
    else: m['h'] = r2(tall); m['c'] = '5d6f62' if hsh(a['id'], 6) < .6 else '6a6d6e'
    if solid and topk: m['s'] = [topk, r2(tall), 'd3d5d2' if topk == 'gc' else '56685b' if hsh(a['id'], 6) < .55 else '55595b']
    if topk == 'la': m['c'] = st(light(hx(a['teinte']), 120, 215))
    if max(h, a.get('h2', 0)) >= .35 or topk: m['k'] = 1
    # --- soutenement : remblai derriere le mur jusqu'au terrain affiche, et pied a aplanir
    yy = np.interp([s[4] for s in S], range(len(P)), Y); hh = np.minimum(up, yy + (0. if kd == 'soutenement' or topk == 'gc' else -.02)); step = hh - dn
    if solid and np.median(step) > .45:                                            # profondeur maxi ; walls.js s'arrete des qu'il rejoint le terrain affiche
        r = []
        for k, s in enumerate(S):
            d = 4.6
            for u in np.arange(.3, d, .3):                                         # s'arrete aux facades et aux marches
                q = Point(s[0] + s[2] * sg * u, s[1] + s[3] * sg * u)
                if any(BP[b].contains(q) for b in BT.query(q)) or any(PIED[b].contains(q) for b in PT.query(q)): d = u; break
            r += [r2(s[0]), r2(s[1]), r2(s[2] * sg), r2(s[3] * sg), r2(hh[k]), r2(d)]
        m['r'] = r
    if solid and np.median(step) > .45:
        for k in range(len(S) - 1):
            s, t = S[k], S[k + 1]; bul = np.mean([ground(q[0] - q[2] * sg * d, q[1] - q[3] * sg * d) for q in (s, t) for d in (.4, 1)]) - (dn[k] + dn[k + 1]) / 2
            if bul > .3: TER.append(dict(mur=a['id'], poly=[[r2(q[0] - q[2] * sg * d), r2(q[1] - q[3] * sg * d)] for q, d in ((s, .15), (t, .15), (t, 1.6), (s, 1.6))], alt=[r2(dn[k]), r2(dn[k + 1])], bosse=r2(bul)))
    M.append(m)
    for k in RT.query(a['l']):
        if RL[k].crosses(a['l']) and not RD[k]['bridge']: x = RL[k].intersection(a['l']).centroid; note('croise', (a['id'], RD[k]['nature'], RD[k]['name'], r2(x.x), r2(x.y)))
# --- portails : fermes, sauf type « ouvert » ou s'ils barrent un axe de rue ; hauteur des murs voisins
G = []
for g in W.get('portails', []):
    l = LineString(g['pts']); ty = g.get('type', 'portail')
    if any(e.intersects(l) for _, e in EXCL): continue
    if ty in ('ouverture', 'passage', 'libre'): continue
    x = [k for k in RT.query(l) if RL[k].crosses(l)]; op = 'ouvert' in ty or bool(x); nb = [(m, min(math.dist(p, q) for p in (m['p'][:2], m['p'][-2:]) for q in (g['pts'][0], g['pts'][-1]))) for m in M if m['t'] == 'mur']; nb = [m for m, d in nb if d < 1.2]
    y0 = max(raw(*p) for p in g['pts']); top = max([max(m['y'][0], m['y'][-1]) + (m['s'][1] if 's' in m else 0) - y0 for m in nb if True] or [1.5]); md = l.interpolate(.5, True); d, i = near_road(md, 40); q = RL[i].interpolate(RL[i].project(md)) if i >= 0 else md
    G.append(dict(p=[r2(v) for p in g['pts'] for v in p], h=r2(min(2., max(1.05, top))), o=int(op), n=1 if l.length < 1.7 else 2, m=nb[0]['m'] if nb else 'enduit', c=nb[0]['c'] if nb else 'd8d2c4', k=['7a5a3e', 'e6e6e0', '46565a', '5b6b52', '3d4042'][int(hsh(str(g['pts'])) * 5)], r=[r2(q.x), r2(q.y)]))
    if x: note('portail ouvert (barre une rue)', [RD[k]['name'] or RD[k]['nature'] for k in x])
# --- emprise du releve (les clotures OSM et haies automatiques y sont remplacees) et elements declares faux
centre = F == 'walls_centre.json'; Z = W.get('zone') or W.get('emprise')
zone = [[list(p) for p in (Z[0] if isinstance(Z[0][0], list) else Z)]] if Z else [[[r2(x), r2(z)] for x, z in MultiPoint([p for a in A for p in a['P']]).convex_hull.buffer(4).simplify(1).exterior.coords[:-1]]] if centre else []
faux = []
def geo(o):
    if isinstance(o, dict): o = next((o[k] for k in ('pts', 'ring', 'poly', 'geometry', 'p') if k in o), [o['x'], o['z']] if 'x' in o else None)
    if not isinstance(o, (list, tuple)) or not o: return None
    return [[r2(o[0]), r2(o[1])]] if isinstance(o[0], (int, float)) else [[r2(p[0]), r2(p[1])] for p in o]
sup = W.get('supprimer') or []; sup = [x for v in sup.values() for x in (v if isinstance(v, list) else [v])] if isinstance(sup, dict) else sup
for o in sup: g = geo(o); faux.append(g) if g else note('supprimer illisible', o)
out = dict(source=F, zone=zone, faux=faux, murs=M, haies=HA, portails=G); f = f'{D}/walls.json'; json.dump(out, open(f, 'w'), separators=(',', ':'), ensure_ascii=False)
json.dump(TER, open(f'{H}/walls_terrain.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(F, len(W['murs']), 'lus ->', len(M), 'elements,', len(HA), 'haies,', len(G), 'portails,', sum('r' in m for m in M), 'remblais,', len(TER), 'zones de terrain,', os.path.getsize(f) // 1024, 'Ko'); print('longueur', round(sum(a['l'].length for a in A)), 'm')
from collections import Counter; print(Counter(m.get('m', m['t']) for m in M))
for k, v in log.items(): print('-', k, len(v), v[:30])
