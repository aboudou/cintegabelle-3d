"""Surfaces au sol : chaussees, trottoirs, chemins, eau -> cartes de distance (public/tex/ground_surf.png, ground_mat.png),
carte de types (public/data/ground_type.png) et maillages drapes exactement sur la grille terrainCore (public/data/ground_geo.*).
A lancer apres prepare.py et ground_ortho.py."""
import os, json, sys, time
import numpy as np, cv2, shapely, shapely.affinity, contourpy, mapbox_earcut
from shapely import geometry as G, ops
from PIL import Image
from fetch import RAW, HERE, HALF
from ground_io import atomic, put as write
import ground_streets as gst
from ground_parcel import CONCRETE, JOINTS, SLAB, ROAD, WALK, GUTTER, LOW, ZONE, CHECK, ROUND, SQUARE, KERB, a as par_a
T0 = time.time(); log = lambda *a: print(f'{time.time()-T0:5.1f}s', *a, flush=True)
PUB = os.path.join(HERE, '..', 'public'); J = lambda n: json.load(open(f'{PUB}/data/{n}.json'))
roads, blds, osm, water = J('roads'), J('buildings'), J('osm'), J('water')
core = np.fromfile(f'{PUB}/data/terrain_core.bin', '<u2').astype(np.float64) * .01 - 10; NC = int(round(HALF)); assert core.size == (NC + 1) ** 2, 'terrain_core.bin et fetch.HALF ne correspondent pas : relancer prepare.py'; core = core.reshape(NC + 1, NC + 1)   # NC mailles de 2 m
CENTER = np.array([-40., -60.]); BOX = G.box(-HALF, -HALF, HALF, HALF)

def height(x, z):
    """altitude exacte du maillage rendu"""
    u, v = np.clip((np.asarray(x) + HALF) / 2, 0, NC - .001), np.clip((np.asarray(z) + HALF) / 2, 0, NC - .001); i, j = u.astype(int), v.astype(int); a, b = u - i, v - j
    h00, h10, h01, h11 = core[j, i], core[j, i+1], core[j+1, i], core[j+1, i+1]
    return np.where(a + b <= 1, h00 + (h10 - h00) * a + (h01 - h00) * b, h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b))
ground_ = height; FL = gst.Fill(height)                                           # remblais de walls.js : le sol visible derriere les soutenements
def height(x, z): return np.maximum(ground_(x, z), FL(x, z))
polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-4] if g and not g.is_empty else []
def clean(g, a=0): return shapely.unary_union([p for p in polys(shapely.make_valid(g)) if p.area > a])

# ---------- rasters de travail (8192 px, 0,17 m)
N = 8192; PX = 2 * HALF / N; SH = 4
def raster(g, n=N, win=(-HALF, -HALF, 2 * HALF)):
    """masque n x n de la fenetre carree (x0, z0, cote)"""
    k = n / win[2]; m = np.zeros((n, n), np.uint8); f = lambda r: np.round((np.asarray(r.coords)[:, :2] - win[:2]) * k * 16 - 8).astype(np.int32); bx = G.box(win[0], win[1], win[0] + win[2], win[1] + win[2])
    for p in polys(g):
        if not p.intersects(bx): continue
        if p.interiors:
            b = p.bounds; x0, z0, x1, z1 = [int(np.clip((v - o) * k + d, 0, n)) for v, o, d in zip(b, (win[0], win[1]) * 2, (-2, -2, 3, 3))]
            if x1 <= x0 or z1 <= z0: continue
            t = np.zeros((z1 - z0, x1 - x0), np.uint8); o = np.array([x0, z0]) * 16
            cv2.fillPoly(t, [f(p.exterior) - o], 1, shift=SH)
            for h in p.interiors: cv2.fillPoly(t, [f(h) - o], 0, shift=SH)
            m[z0:z1, x0:x1] |= t
        else: cv2.fillPoly(m, [f(p.exterior)], 1, shift=SH)
    return m
def sdf(m, px=PX): return ((cv2.distanceTransform(m, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)) * px).astype(np.float32)   # > 0 dedans
def vectorize(m, tol=.12):
    """masque -> polygones lisses"""
    f = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 5); f[[0, -1]] = 0; f[:, [0, -1]] = 0
    c = (np.arange(f.shape[0]) + .5) * 2 * HALF / f.shape[0] - HALF; L = contourpy.contour_generator(c, c, f).lines(.5)
    g = G.Polygon()
    rs = [G.Polygon(l).buffer(0) for l in L if len(l) > 6]; rs.sort(key=lambda p: -p.area); out = []
    for p in rs: out.append(p)
    return shapely.simplify(ops.unary_union([]) if not out else shapely.symmetric_difference_all(out), tol)

BR = [G.Polygon(b['ring'], b['holes']).buffer(0) for b in blds]; B = clean(shapely.unary_union(BR)); shapely.prepare(B)
bm = raster(B); bdist = cv2.distanceTransform(1 - bm, cv2.DIST_L2, 5) * PX          # distance au batiment le plus proche
alb = np.load(f'{RAW}/ground_albedo.npy').astype(np.float32); mnh = np.load(f'{RAW}/mnh_core.npy')
samp = lambda a, x, z: a[np.clip(((z + HALF) / (2 * HALF) * a.shape[0]).astype(int), 0, a.shape[0]-1), np.clip(((x + HALF) / (2 * HALF) * a.shape[1]).astype(int), 0, a.shape[1]-1)]
mx, mn = alb.max(2), alb.min(2); grey = ((mx - mn) / np.maximum(mx, 1) < .115) & (mx > 95) & (mx < 190)      # aspect bitume
grey = cv2.GaussianBlur(grey.astype(np.float32), (0, 0), 1.2) > .5
log('rasters')

# ---------- chaussees : bords mesures sur l'orthophoto et les facades
steps_src = [r for r in roads if r['nature'] == 'Escalier' or r['name'] == 'Rampe Theodore Nole']
SOFT = {'Sentier': 1.5, 'Chemin': 2.5, 'Route empierrée': 3.2}
car = [r for r in roads if r not in steps_src and r['nature'] not in SOFT]
deg = {}
for r in car:
    for k in 'ab': deg[r[k]] = deg.get(r[k], 0) + 1
def med(a, k):
    k = min(k, len(a) // 2 * 2 - 1) if len(a) > 2 else 1
    if k < 3: return a
    p = np.pad(a, k // 2, mode='edge'); return np.median(np.lib.stride_tricks.sliding_window_view(p, k), 1)
def gauss(a, s):
    k = np.exp(-.5 * (np.arange(-3*s, 3*s+1) / s) ** 2); k /= k.sum(); return np.convolve(np.pad(a, len(k) // 2, mode='edge'), k, 'valid')
def line(r, step=1.):
    l = G.LineString([(p[0], p[2]) for p in r['pts']]); n = max(2, int(round(l.length / step)) + 1); s = np.linspace(0, l.length, n)
    p = shapely.get_coordinates(shapely.line_interpolate_point(l, s)); t = np.gradient(np.stack([gauss(p[:, 0], 2), gauss(p[:, 1], 2)], 1), axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    return l, s, p, t, np.stack([-t[:, 1], t[:, 0]], 1)                          # n = droite du sens de parcours
asph, side = [], []
for r in car:
    l, s, p, t, nn = line(r); w = r['width'] or (3.5 if r['nature'] != 'Rond-point' else 4); half = w / 2; big = w >= 4
    town = np.hypot(*(p - CENTER).T) < 345; r['_s'], r['_p'], r['_t'], r['_n'] = s, p, t, nn; r['_line'] = l
    # rond-point : la ligne est l'axe de l'anneau
    if r['nature'] == 'Rond-point': r['_e'] = {1: np.full(len(s), 2.6), -1: np.full(len(s), 2.6)}; asph.append(l.buffer(2.6, cap_style='round')); continue
    r['_e'] = {}
    for sg in (1, -1):
        o = np.arange(0, 9, .1); X = p[:, None, 0] + sg * nn[:, None, 0] * o; Z = p[:, None, 1] + sg * nn[:, None, 1] * o
        b = samp(bm, X, Z) > 0; df = np.where(b.any(1), o[b.argmax(1)], 99.)
        g = samp(grey, X, Z) & (samp(mnh, X, Z) < 2.5); start = int(half * .8 * 10); ng = ~g[:, start:]; run = ng & np.roll(ng, -1, 1) & np.roll(ng, -2, 1) & np.roll(ng, -4, 1)
        dc = np.where(run.any(1), o[start + run.argmax(1)], 9.)
        ec = np.clip(med(dc, 25), half * .92, half * 1.35 + .35)
        lane = 1.35 if w < 4 else 1.6
        near = df < ec + 2.6; f = np.where(df < 20, df, 99)
        swmax = np.where(town, 1.75, 1.5); cu = np.where(near, np.clip(np.minimum(ec, f - 1.25), np.maximum(lane, f - swmax), None), ec)
        no = near & (f - np.maximum(cu, lane) < .72); cu = np.where(near, np.maximum(cu, lane), cu)
        c2 = gauss(med(cu, 11), 3); c2 = np.where(near, np.minimum(c2, np.maximum(f - .75, lane)), c2)
        c2 = np.where(no, f + .4, c2); r['_e'][sg] = np.where(no, f - .05, c2)
        P0, P1 = p, p + sg * nn * c2[:, None]
        q = shapely.polygons(np.stack([P0[:-1], P0[1:], P1[1:], P1[:-1]], 1)); asph.append(clean(shapely.unary_union(shapely.make_valid(q)).buffer(.02)))
        # trottoir : le long des facades proches ; ailleurs seulement sur les rues larges du bourg avec du bati a moins de 8 m
        fr = np.convolve(np.pad((df < 8.5).astype(float), 15, mode='edge'), np.ones(31) / 31, 'valid'); fringe = (~near) & town & big & (fr > .3) & bool(r['urban'])
        has = (near & ~no) | fringe; has = med(has.astype(float), 7) > .5; has &= ~no
        ou = np.where(near, f + .1, c2 + 1.35)
        P2 = p + sg * nn * ou[:, None]; k = has[:-1] & has[1:]
        if k.any() and not r['bridge']:
            q = shapely.polygons(np.stack([P1[:-1], P1[1:], P2[1:], P2[:-1]], 1)[k]); side.append(clean(shapely.unary_union(shapely.make_valid(q)).buffer(.03)))
    for e in (0, -1): asph.append(G.Point(p[e]).buffer(float(max(1.2, min(np.median(r['_e'][1][:3] if e == 0 else r['_e'][1][-3:]), np.median(r['_e'][-1][:3] if e == 0 else r['_e'][-1][-3:]), 4)))))
A = clean(shapely.unary_union(asph))
tag = lambda o, k: o['tags'].get(k)
_rail = json.load(open(f'{RAW}/troncon_de_voie_ferree.json')); _rail = _rail['features'] if isinstance(_rail, dict) else _rail
RAIL = []
for f in _rail:
    l = G.LineString([(p[0] - 580900, 6247000 - p[1]) if abs(p[0]) > 1e5 else (p[0], p[1]) for p in f['geometry']['coordinates']]).intersection(BOX)
    RAIL += [g for g in getattr(l, 'geoms', [l]) if g.length > 4]
print('   voie ferree', [round(l.length) for l in RAIL])
gravel = [G.LineString([(q[0], q[2]) for q in r['pts']]).buffer(SOFT[r['nature']] / 2) for r in roads if r['nature'] in SOFT and not r['bridge']] + [l.buffer(1.9) for l in RAIL]
marks, park = [], []
for o in osm:
    if o['t'] != 'w' or len(o['pts']) < 2: continue
    closed = len(o['pts']) > 3 and o['pts'][0] == o['pts'][-1]; h, sf = tag(o, 'highway'), tag(o, 'surface')
    if closed and (tag(o, 'amenity') == 'parking' or tag(o, 'landuse') == 'asphalte' or (tag(o, 'area') == 'yes' and h)):
        g = clean(G.Polygon(o['pts'])); (gravel if sf in ('gravel', 'compacted') else asph).append(g); park.append(g) if tag(o, 'amenity') == 'parking' else 0
    elif closed and tag(o, 'amenity') == 'parking_space':
        g = G.Polygon(o['pts']).buffer(0); asph.append(g.buffer(.3)); park.append(g); c = np.asarray(g.minimum_rotated_rectangle.exterior.coords); a, b = c[1] - c[0], c[2] - c[1]
        if np.hypot(*a) < np.hypot(*b): a, b, c = b, -a, c[1:]
        La, Lb = np.hypot(*a), np.hypot(*b); marks.append(g.boundary)              # rangee entiere : on trace chaque place (2,5 m)
        if Lb > 8: marks.append(G.LineString([c[0] + b / 2, c[0] + a + b / 2]))
        if Lb > 3.6 and La > 4.2 and not (La < 6 and Lb < 4): marks += [G.LineString([c[0] + a * i / k, c[0] + a * i / k + b]) for k in [max(1, round(La / 2.5))] for i in range(1, k)]
    elif h == 'service' and not closed: asph.append(G.LineString(o['pts']).buffer(2.6 if tag(o, 'service') == 'parking_aisle' else 1.8)) if sf != 'gravel' else gravel.append(G.LineString(o['pts']).buffer(1.6))
    elif h in ('footway', 'path', 'track') and sf != 'grass' and not closed:
        (asph if sf in ('asphalt', 'concrete') or (h == 'footway' and not sf and np.hypot(*(np.mean(o['pts'], 0) - CENTER)) < 215) else gravel).append(G.LineString(o['pts']).buffer({'footway': .75, 'path': .6, 'track': 1.5}[h]))
# esplanades grises du bourg (bitume visible sur l'image, a moins de 14 m d'une rue)
near = raster(shapely.unary_union([r['_line'].buffer(13) for r in car if np.hypot(*(r['_p'].mean(0) - CENTER)) < 260]), 4096)
au = (grey & (near > 0) & (cv2.resize(mnh, (4096, 4096)) < 2)).astype(np.uint8); au |= (cv2.resize(raster(A), (4096, 4096), interpolation=cv2.INTER_AREA) > 0).astype(np.uint8)
au = cv2.morphologyEx(au, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
auto = clean(vectorize(au), 12)
A0 = A; A = clean(shapely.unary_union([A, *asph, auto]))
SB = clean(shapely.unary_union(side))
A = clean(A.buffer(2.2).buffer(-2.2))                                             # conges de carrefour, ilots minuscules absorbes
bridge = [r for r in car if r['bridge']]; BP = shapely.unary_union([r['_line'].buffer(7 if 'Clausel' in (r['name'] or '') else (r['width'] or 3) / 2 + 1.7, cap_style='flat') for r in bridge])
core_lane = clean(shapely.unary_union([r['_line'].buffer(1.3) for r in car]))
S = clean(SB.difference(shapely.unary_union([core_lane, *[r['_line'].buffer(max(1.3, min(np.median(r['_e'][1]), np.median(r['_e'][-1])) - .35), cap_style='flat') for r in car]])))
S = clean(S.buffer(-.28).buffer(.56).buffer(-.28), 1.2)
# les conges de A priment sur les angles de trottoirs, pas sur leur longueur
A = clean(A.difference(S.buffer(.0)).union(core_lane).buffer(-.35).buffer(.35))
hull = clean(A.union(S)); gap = clean(B.buffer(.85).difference(B).difference(hull).intersection(hull.buffer(.8)))   # interstices contre les murs
gs = [g for g in polys(gap)]; touchS = shapely.unary_union([g for g in gs if g.buffer(.05).intersection(S).area > .02]) if gs else G.Polygon()
S = clean(S.union(clean(touchS).buffer(.03)).difference(A).difference(B.buffer(-.12)), .8); A = clean(A.union(clean(gap.difference(touchS)).buffer(.03)).difference(S))
hb = shapely.unary_union([hull, B]); town = G.Point(*CENTER).buffer(240)               # tout residu etroit entre murs et rue est revetu
A = clean(A.union(clean(hb.buffer(1.7).buffer(-1.7).difference(hb).intersection(hull.buffer(4)).intersection(town), .3).buffer(.04)).difference(S).difference(B.buffer(-.4)))
# coeur du bourg : a moins de 8 m d'une rue, tout ce qui n'est pas vu comme vert est revetu
seen = cv2.GaussianBlur(np.load(f'{RAW}/ground_seen.npy').astype(np.float32) / 255, (0, 0), 2); al = cv2.GaussianBlur(alb, (0, 0), 2); green = (seen > .35) & (al[..., 1] > al[..., 0] * 1.03) & (al[..., 1] > al[..., 2] * 1.10)
heart = raster(clean(shapely.unary_union([r['_line'].buffer(8) for r in car]).intersection(G.Point(-45, -60).buffer(170))), 4096)
gy, gx = np.gradient(cv2.resize(np.load(f'{RAW}/mnt_core.npy'), (4096, 4096)), 2 * HALF / 4096); flat = cv2.GaussianBlur(np.hypot(gx, gy).astype(np.float32), (0, 0), 2) < .28
rn = cv2.distanceTransform((raster(shapely.unary_union([r['_line'].buffer(.2) for r in car]), 4096) == 0).astype(np.uint8), cv2.DIST_L2, 5) * 2 * HALF / 4096; dull = (al.max(2) - al.min(2)) < al.max(2) * .2
hv = clean(vectorize(cv2.morphologyEx(((heart > 0) & flat & np.where(seen > .35, ~green & dull, rn < 4.5)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))), 4); A = clean(A.union(hv).difference(S).difference(B.buffer(-.4)), .5)
BPX = shapely.unary_union([ops.substring(r['_line'], 0, 1).buffer(4.4, cap_style='square') for r in bridge] + [ops.substring(r['_line'], r['_line'].length - 1, r['_line'].length).buffer(4.4, cap_style='square') for r in bridge])
sb = shapely.unary_union([S, B]); gs = clean(sb.buffer(.9).buffer(-.9).difference(sb).difference(core_lane), .15); gs = shapely.unary_union([g for g in polys(gs) if g.buffer(.06).intersection(S).area > .08]).buffer(.03)   # bande perdue entre trottoir et mur
S = clean(S.union(gs).difference(B.buffer(-.12))); A = clean(A.difference(S))
S = clean(S.buffer(-.2).buffer(.2, join_style='mitre'), 1.).difference(BP).difference(BPX); A = A.difference(BP)
log('chaussees', round(A.area), 'trottoirs', round(S.area))

# ---------- voirie relevee : remplace tout ce qui precede dans son emprise
RL = gst.load(); SZ = gst.surveyed(RL); shapely.prepare(SZ); inz = lambda x, z: bool(shapely.contains_xy(SZ, x, z)); BI = clean(B.buffer(-.15))
Rs, Vt = gst.union([e for e in RL['trottoirs'] if e['bordure'] != 'aucune']), gst.union(RL['vert_public']); Rlow = gst.union([e for e in RL['trottoirs'] if e['bordure'] == 'basse'])
SURF = [(gst.poly(e), e['matiere'], e['teinte'], k) for k in ('chaussees', 'places') for e in RL[k]] + [(gst.poly(e), e['matiere'], e['teinte'], 'plat') for e in RL['trottoirs'] if e['bordure'] == 'aucune']
hard = shapely.unary_union([g for g, *_ in SURF]) if SURF else G.Polygon(); PUB_ = shapely.unary_union([hard, Rs])
foot = clean(B.buffer(1.1).intersection(PUB_.buffer(1.1)).intersection(SZ).difference(shapely.unary_union([B, PUB_, Vt])))     # pied de facade : l'espace entre le revetement et le mur
rest, onS = [], []
for g in polys(foot.buffer(-.02).buffer(.02)): (onS if g.buffer(.12).intersection(Rs).area > .04 else rest).append(g)
Rs = clean(shapely.unary_union([Rs, *[g.buffer(.06) for g in onS]]).difference(hard).difference(BI))
for i, (g, mat_, tint_, k) in enumerate(SURF):
    add = [q for q in rest if q.distance(g) < .1 and q.buffer(.12).intersection(g).area > .02]; ids = {id(q) for q in add}; rest = [q for q in rest if id(q) not in ids]
    SURF[i] = (clean(shapely.unary_union([g, *[q.buffer(.06) for q in add]]).difference(shapely.unary_union([Rs, BI]))), mat_, tint_, k)
hard, Rgv = [clean(shapely.unary_union([g for g, m_, *_ in SURF if (m_ == 'gravier') == q])) if SURF else G.Polygon() for q in (False, True)]; PUB_ = shapely.unary_union([hard, Rgv, Rs])
A1 = A.difference(SZ); S = clean(S.difference(SZ).union(Rs).difference(BP)); join = clean(shapely.unary_union([A1, hard]).buffer(1.5).buffer(-1.5).intersection(SZ.boundary.buffer(5)))
A = clean(shapely.unary_union([A1, hard, join]).difference(S).difference(BP)); A0 = clean(A0.difference(SZ).union(hard)); marks = [m_.difference(SZ) for m_ in marks]
mid_ = lambda q: q['pts'][len(q['pts']) // 2]; park = [g.difference(SZ) for g in park] + [G.Polygon(e['pts']).buffer(0) for e in RL['stationnement']]; steps_src = [q for q in steps_src if not inz(mid_(q)[0], mid_(q)[2])]
print('   releve', gst.FILE, 'chaussees+places', round(hard.area), 'trottoirs', round(Rs.area), 'pied de facade', round(foot.area))
write(f'{PUB}/data/parkings.json', json.dumps([dict(pts=e['pts'], type=e.get('type', 'place'), reel=e.get('reel', True), **({'teinte': e['teinte']} if 'teinte' in e else {})) for e in RL['stationnement']]).encode()); write(f'{PUB}/data/trees_public.json', json.dumps([dict(x=e['x'], z=e['z']) for e in RL['arbres_publics']]).encode())

# ---------- escaliers
def corridor(p, nn, cap, dflt):
    out = []
    for sg in (1, -1):
        o = np.arange(0, 6, .05); b = samp(bm, p[:, None, 0] + sg * nn[:, None, 0] * o, p[:, None, 1] + sg * nn[:, None, 1] * o) > 0
        d = np.where(b.any(1), o[b.argmax(1)], 99.); d = np.where(d < cap, d, dflt); out.append(gauss(med(d, 5), 1))
    return out
stairs = []; seen = []
cand = [(r['name'], [(q[0], q[2]) for q in r['pts']]) for r in steps_src] + [(tag(o, 'name') or 'osm', o['pts']) for o in osm if tag(o, 'highway') == 'steps' and not inz(*np.mean(o['pts'], 0))]
for name, pts in cand:
    l = G.LineString(pts)
    if any(l.intersection(q).length > .4 * l.length for q in seen) or l.length < 2.2: continue
    seen.append(l.buffer(2.5)); l = l.simplify(.4); n = max(3, int(l.length / .25)); s = np.linspace(0, l.length, n); p = shapely.get_coordinates(shapely.line_interpolate_point(l, s))
    # recentrage entre les facades
    t = np.gradient(np.stack([gauss(p[:, 0], 4), gauss(p[:, 1], 4)], 1), axis=0) if n > 12 else np.gradient(p, axis=0); t /= np.hypot(*t.T)[:, None]; nn = np.stack([-t[:, 1], t[:, 0]], 1)
    R, L = corridor(p, nn, 3.2, 1.1 if l.length > 6 else .9); y = height(*p.T); y = gauss(y, 3) if n > 20 else y
    if y[-1] < y[0]: p, t, nn, y, R, L = p[::-1], -t[::-1], -nn[::-1], y[::-1], L[::-1], R[::-1]; s = s[-1] - s[::-1]
    free = ~np.asarray(shapely.contains_xy(shapely.unary_union([A0.buffer(-.2), S]), p)) if n > 12 else np.ones(n, bool)
    if free.any(): a, b = np.argmax(free), n - np.argmax(free[::-1]); p, t, nn, y, R, L, s = [v[a:b] for v in (p, t, nn, y, R, L, s)]
    if np.median(R + L) < .9: continue
    y = np.maximum.accumulate(y); dy = y[-1] - y[0]
    if dy < .3: continue
    k = max(2, int(round(dy / .155))); lv = y[0] + dy * np.arange(1, k) / k; cut = np.interp(lv - dy / k / 2 * 0, y + np.arange(len(y)) * 1e-6, s)
    stairs.append(dict(name=name, s=s, p=p, n=nn, y=y, R=R, L=L, cut=cut, rise=dy / k)); print('   escalier', name, 'L %.1f dy %.2f marches %d larg %.1f' % (s[-1] - s[0], dy, k, np.median(R + L)))
for e in RL['escaliers']:                                                        # releves : largeur et nombre de marches comptes
    if 'eglise' in e['nom']: continue                                             # parvis : construit avec l'eglise
    l = G.LineString(e['pts']); n = max(5, int(l.length / .25)); s = np.linspace(0, l.length, n); p = shapely.get_coordinates(shapely.line_interpolate_point(l, s)); t = np.gradient(np.stack([gauss(p[:, 0], 4), gauss(p[:, 1], 4)], 1), axis=0) if n > 30 else np.gradient(p, axis=0); t /= np.hypot(*t.T)[:, None]; nn = np.stack([-t[:, 1], t[:, 0]], 1)
    hw_ = e['largeur'] / 2; R, L = corridor(p, nn, hw_ + 1.3, hw_); R, L = [np.clip(v_ + .06, hw_ * .6, hw_ + 1.3) for v_ in (R, L)]; y = height(*p.T); y = gauss(y, 3) if n > 30 else y
    if y[-1] < y[0]: p, t, nn, y, R, L = p[::-1], -t[::-1], -nn[::-1], y[::-1], L[::-1], R[::-1]
    y = np.maximum.accumulate(y); dy = y[-1] - y[0]; k = max(2, int(e['marches'])); k = k if dy / k < .19 else int(round(dy / .165))
    if dy < .3 or dy / k < .05: print('   escalier releve ignore (terrain plat)', e['nom'], round(dy, 2), 'releve', e['denivele']); continue
    lv = y[0] + dy * np.arange(1, k) / k; stairs.append(dict(name=e['nom'], s=s, p=p, n=nn, y=y, R=R, L=L, cut=np.interp(lv, y + np.arange(n) * 1e-6, s), rise=dy / k)); print('   escalier releve', e['nom'], 'dy %.2f (releve %.2f) marches %d' % (dy, e['denivele'], k))
def rail(st, v): return [np.interp(v, st['s'], st[k][:, i]) for k in ('p', 'n') for i in (0, 1)] + [np.interp(v, st['s'], st['R']), np.interp(v, st['s'], st['L'])]
def quadline(st, v, w=0.): x, z, nx, nz, R, L = rail(st, v); R, L = R + w, L + w; return np.array([x + nx * R, z + nz * R]), np.array([x - nx * L, z - nz * L])
STP = clean(shapely.unary_union([G.Polygon([*[quadline(st, v)[0] for v in st['s']], *[quadline(st, v)[1] for v in st['s'][::-1]]]).buffer(0) for st in stairs]))
S = clean(S.difference(STP.buffer(.02)), .5); A = clean(A.difference(STP))

# ---------- rue pavee, graviers, eau
pav = clean(shapely.unary_union([G.LineString(o['pts']).buffer(5, cap_style='flat') for o in osm if tag(o, 'surface') == 'paving_stones' and tag(o, 'highway')]).intersection(A).difference(SZ).buffer(-.3).buffer(.3), 4)
Gv = clean(shapely.unary_union([shapely.unary_union(gravel).difference(shapely.unary_union([PUB_, Vt])), Rgv]).difference(A.union(S).union(STP).union(BP.buffer(-2))))
W = [G.Polygon(w['rings'][0], w['rings'][1:]).buffer(0).intersection(BOX) for w in water if min(abs(np.array(w['rings'][0])).max(1)) < HALF * 1.5]
# les emprises « ecoulement naturel » debordent sur les talus : on ne garde que le fond plat du lit
PX4 = 2 * HALF / 4096; hw_ = np.load(f'{RAW}/mnt_core.npy')[:2 * NC, :2 * NC].astype(np.float32); hw_ = cv2.GaussianBlur(cv2.resize(hw_, (4096, 4096), interpolation=cv2.INTER_LINEAR), (0, 0), 1.5); over = lambda m, sg: hw_ - cv2.GaussianBlur(cv2.erode(hw_, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(m / PX4) + 1,) * 2)), (0, 0), sg)
bed = (over(9, 6) < .55) | (over(4.5, 2) < .42); gy_, gx_ = np.gradient(hw_, 2 * HALF / 4096); bed &= np.hypot(gx_, gy_) < .30
_w = clean(shapely.unary_union(W)); W = [clean(vectorize((bed & (raster(_w, 4096) > 0)).astype(np.uint8), .1), 40)]; print('   eau', round(_w.area), '->', round(W[0].area))
POOL = [G.Polygon(o['pts']).buffer(0) for o in osm if tag(o, 'leisure') == 'swimming_pool' and len(o['pts']) > 3]          # piscines : bassin plan et margelle, hors carte d'eau
for e in RL.get('piscines', []):
    q = G.Polygon(e.get('ring') or e.get('pts')).buffer(0)
    if not any(q.intersects(p_) for p_ in POOL): POOL.append(q)
POOL = [p_ for q in POOL for p_ in polys(clean(q.difference(B.buffer(.3)))) if p_.area > 4 and max(map(abs, p_.bounds)) < HALF - 5]
for o in osm:
    jade = tag(o, 'waterway') == 'river' and 'Ari' not in (tag(o, 'name') or '')
    if (tag(o, 'waterway') == 'stream' or jade) and tag(o, 'tunnel') is None:
        l = G.LineString(o['pts']); n = max(3, int(l.length / 2)); p = shapely.get_coordinates(shapely.line_interpolate_point(l, np.linspace(0, l.length, n))); t = np.gradient(p, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        if (np.abs(p) > HALF - 6).any(): p, t = p[(np.abs(p) < HALF - 6).all(1)], t[(np.abs(p) < HALF - 6).all(1)]
        if len(p) < 3: continue
        off = np.arange(-8, 8.1, .5) if jade else np.arange(-4, 4.1, .5); hh = height(p[:, None, 0] - t[:, None, 1] * off, p[:, None, 1] + t[:, None, 0] * off) + np.abs(off) * .04; o_ = gauss(med(off[hh.argmin(1)], 5), 2)
        W.append(G.LineString(np.stack([p[:, 0] - t[:, 1] * o_, p[:, 1] + t[:, 0] * o_], 1)).buffer(1.5 if jade else .75))
W = clean(shapely.unary_union(W)).difference(A.union(S))

# ---------- maillages drapes : decoupe exacte par les triangles du terrain
def split(t, q):
    """dans les remblais (surface courbe), triangles redecoupes a 0,5 m environ"""
    if FL.zone.is_empty or not len(t): return t
    for _ in range(4):
        e = np.maximum.reduce([np.hypot(*(t[:, i] - t[:, (i + 1) % 3]).T) for i in range(3)]); k = (e > .7) & shapely.intersects(FL.zone, shapely.polygons(t))
        if not k.any(): break
        a, b, c = [t[k][:, i] for i in range(3)]; d, e_, f = (a + b) / 2, (b + c) / 2, (c + a) / 2; t = np.concatenate([t[~k], *[np.stack(v, 1) for v in ((a, d, f), (d, b, e_), (f, e_, c), (d, e_, f))]])
    return t
def tris_in(b):
    i0, j0, i1, j1 = [int(np.clip(np.floor((v + HALF) / 2), 0, NC - 1)) for v in b]; i, j = [a.ravel() for a in np.meshgrid(np.arange(i0, i1 + 1), np.arange(j0, j1 + 1))]
    x, z = i * 2. - HALF, j * 2. - HALF; a, b_, c, d = [np.stack(q, 1) for q in ((x, z), (x + 2, z), (x, z + 2), (x + 2, z + 2))]
    return np.concatenate([np.stack([a, c, b_], 1), np.stack([b_, c, d], 1)])
def drape(g, lift):
    """coupe la surface au bord des remblais : une marche franche, jamais un triangle tendu entre les deux niveaux"""
    if FL.zone.is_empty or g.is_empty or not g.intersects(FL.zone): return drape1(g, lift, False)
    a, b = clean(g.intersection(FL.zone)), clean(g.difference(FL.zone)); return np.concatenate([drape1(q, lift, k) for q, k in ((b, False), (a, True)) if polys(q)] or [np.zeros((0, 3, 3))])
def drape1(g, lift, fill):
    """triangles (n,3,3) de la surface g posee a lift(x,z) au-dessus du terrain"""
    out = []
    for p in polys(g):
        t = tris_in(p.bounds); q = shapely.polygons(t); shapely.prepare(p); inn = shapely.contains_properly(p, q); hit = shapely.intersects(p, q) & ~inn; out.append(t[inn])
        for piece in shapely.intersection(q[hit], p):
            for c in polys(piece):
                if c.area < 2e-4: continue
                rs = [np.asarray(r.coords)[:-1] for r in (c.exterior, *c.interiors)]; v = np.concatenate(rs); ix = mapbox_earcut.triangulate_float64(v, np.cumsum([len(r) for r in rs]).astype(np.uint32)).reshape(-1, 3)
                out.append(v[ix])
    t = np.concatenate(out); t = split(t, None) if fill else t; ar = (t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 1, 1] - t[:, 0, 1]) * (t[:, 2, 0] - t[:, 0, 0]); t[ar > 0] = t[ar > 0][:, ::-1]; t = t[np.abs(ar) > 1e-5]   # normale vers le haut
    x, z = t[..., 0], t[..., 1]; l = lift(x, z) if callable(lift) else lift; return np.stack([x, (np.maximum(ground_(x, z), FL(x, z, True)) + .03 if fill else ground_(x, z)) + l, z], -1)
zeb = []; cross = []
def nearest(pt, need=lambda r: True):
    q = G.Point(pt); r = min((r for r in car if need(r)), key=lambda r: r['_line'].distance(q)); v = r['_line'].project(q); i = int(np.argmin(np.abs(r['_s'] - v))); return r, i, r['_line'].distance(q), v
for o in osm:
    if tag(o, 'highway') != 'crossing' or tag(o, 'crossing') in ('informal', 'unmarked') or max(map(abs, o['pts'][0])) > HALF - 5: continue
    if inz(*o['pts'][0]): continue
    r, i, d, _ = nearest(o['pts'][0])
    if d > 5 or r['bridge'] or any(np.hypot(*(r['_p'][i] - c[0])) < 2.6 for c in cross): continue
    c, t, n = r['_p'][i], r['_t'][i], r['_n'][i]; cross.append((c, t, n)); a, b = -r['_e'][-1][i] - 1, r['_e'][1][i] + 1
    m = np.arange(np.ceil(a), b, 1.) + .25
    for v in m: q = c + n * v; zeb.append(G.Polygon([q - t * 1.3 - n * .25, q + t * 1.3 - n * .25, q + t * 1.3 + n * .25, q - t * 1.3 + n * .25]))
    # un passage ne sert que sur la chaussee du bourg : on borne a 1,2 m des bords
zeb = shapely.unary_union(zeb).intersection(A.buffer(-.25)) if zeb else G.Polygon(); zeb = clean(zeb, .35)
MW, MY, MC = gst.marks(RL); PW, PC = gst.painted(RL); cross += [(np.array(c), np.array(t), np.array(n)) for c, t, n in MC]
paint = [zeb, clean(shapely.unary_union(marks).buffer(.05, cap_style='flat')).intersection(A)]
junction = [np.array(r['_p'][0 if k == 'a' else -1]) for r in car for k in 'ab' if deg[r[k]] >= 3]; junction = np.array(junction)
for r in car:                                                                    # axe T3 des departementales a double sens
    if not (r['num'] and (r['width'] or 0) >= 5.5 and r['oneway'] == 0 and not r['bridge']): continue
    for v in np.arange(.7, r['_s'][-1] - 2, 4.33):
        q = r['_p'][min(len(r['_p']) - 1, int(round(v + 1.5)))]
        if np.hypot(*(junction - q).T).min() < 9 or any(np.hypot(*(q - c[0])) < 5 for c in cross): continue
        if not inz(*q): paint.append(ops.substring(r['_line'], v, v + 3).buffer(.06, cap_style='flat'))
for o in osm:
    if tag(o, 'highway') == 'stop' and not inz(*o['pts'][0]) and max(map(abs, o['pts'][0])) < HALF - 5:
        r, i, d, v = nearest(o['pts'][0]); end = v > r['_s'][-1] / 2; t, n, p = r['_t'][i], r['_n'][i], r['_p'][i]; sg = 1 if end else -1; e = r['_e'][sg][i]
        lo = -r['_e'][-sg][i] + .3 if r['oneway'] or (r['width'] or 3) < 4 and e < 2 else .1; q0, q1 = p + n * sg * lo, p + n * sg * (e - .25); paint.append(G.LineString([q0, q1]).buffer(.25, cap_style='flat').intersection(A)); print('   stop', r['name'], np.round(p))
isl = []; hatch = []                                                              # ilots : petits trous de la chaussee
for p in polys(A):
    for h in p.interiors:
        g = G.Polygon(h).difference(S)
        for q in polys(g):
            if 1.5 < q.area < 420 and not q.buffer(.3).intersects(B) and not q.intersects(SZ): isl.append(q)
for q in list(isl):
    if q.area < 75 and q.area / q.length < 1.6 and np.hypot(*(np.array(q.centroid.coords[0]) - CENTER)) < 330:                 # ilot directionnel peint
        isl.remove(q); A = clean(A.union(q.buffer(.05))); b = q.minimum_rotated_rectangle; c = np.asarray(b.exterior.coords); e = c[1] - c[0] if np.hypot(*(c[1] - c[0])) > np.hypot(*(c[2] - c[1])) else c[2] - c[1]; e = e / np.hypot(*e); d = np.array([e[0] - e[1], e[0] + e[1]]) * .7071; m = np.array(q.centroid.coords[0])
        paint.append(q.boundary.buffer(.08).intersection(q)); paint += [G.LineString([m + e * k - d * 20, m + e * k + d * 20]).buffer(.2).intersection(q.buffer(-.1)) for k in np.arange(-16, 16, 1.5)]; print('   ilot peint', np.round(m), round(q.area))
PT = clean(shapely.unary_union([*paint, *MW, *PW]).difference(S), .02); PT = PT.difference(shapely.unary_union([STP, B, pav]))
log('marquages', round(PT.area), 'ilots', len(isl))
CX = np.array([c[0] for c in cross]); LIFT = .042
def dip(x, z):                                                                   # bateau devant les passages pietons
    d = np.min(np.hypot(x[..., None] - CX[:, 0], z[..., None] - CX[:, 1]) - 3.2, -1); return np.clip(d / 1.2, 0, 1) * .75 + .25
low_ = Rlow.buffer(.1); shapely.prepare(low_)
def dipc(x, z): return dip0(x, z) * np.where(shapely.contains_xy(low_, x, z), .5, 1.)
def dip0(x, z): out = np.ones_like(x); k = [np.abs((x - c[0]) * t[0] + (z - c[1]) * t[1]) / 1 + 99 * (np.hypot(x - c[0], z - c[1]) > 7) for c, t, n in cross]; return .22 + .78 * np.clip((np.min(k, 0) - 1.6) / .9, 0, 1)
curbs = []                                                                       # (polyligne, cote interieur, largeur, hauteur)
IR, IW = clean(shapely.unary_union([G.Polygon(p).buffer(0) for p in ROAD])), clean(G.Polygon(WALK).buffer(0))     # impasse refaite d apres photos
IR = clean(IR.difference(IW)); IZ = G.Polygon(ZONE).buffer(0); S = clean(S.difference(IZ).union(IW)); A = clean(A.difference(IZ).union(IR).difference(IW)); Gv = clean(Gv.difference(IZ))
SS = clean(shapely.simplify(S, .05).difference(A.buffer(-.02)).difference(FL.lines))
raised = clean(shapely.unary_union([SS, *[q.buffer(.05) for q in isl]]))
Vp, Vc, Vl, Vu = [], [], [], []                                                   # positions, couleur, couche, uv
def put(t, layer, arc=None):                                                      # couche : 0 trottoir 1 bordure 2 pave 3 marche 4 contremarche ; arc = abscisse le long de la bordure (cm)
    Vp.append(t.reshape(-1, 3)); n = len(Vp[-1]); Vl.append(np.full(n, layer)); Vc.append(np.zeros(n) if arc is None else np.asarray(arc).reshape(-1) * 100)
def strip(p0, p1): a = np.stack([p0[:-1], p1[:-1], p1[1:]], 1); b = np.stack([p0[:-1], p1[1:], p0[1:]], 1); return np.concatenate([a, b])
BB = B.buffer(.22); shapely.prepare(BB); AN = A.buffer(.25); shapely.prepare(AN); cw = []
for q in polys(raised):
    q = G.polygon.orient(q)                                                       # interieur a gauche en (x,z)
    for ring in (q.exterior, *q.interiors):
        l = ring; n = max(4, int(np.ceil(l.length / .5))); d = np.unique(np.concatenate([np.linspace(0, l.length, n), shapely.line_locate_point(l, shapely.points(np.asarray(l.coords)[1:-1]))])); d = d[np.concatenate([[True], np.diff(d) > .04])]; p = shapely.get_coordinates(shapely.line_interpolate_point(l, d)); p[-1] = p[0]
        t = np.diff(p, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; e = np.stack([-t[:, 1], t[:, 0]], 1); m = np.roll(e, 1, 0) + e; m /= np.maximum(np.hypot(*m.T), .5)[:, None]; m = np.concatenate([m, m[:1]])   # vers l'interieur
        hid = shapely.contains_xy(BB, p); vis = ~(hid[:-1] & hid[1:]); road = shapely.contains_xy(AN, p); wd = np.where(road, .14, .08)[:, None]; pi = p + m * wd; pb = p + m * .018
        y = lambda q_, l_: np.stack([q_[:, 0], height(*q_.T) + l_ * dipc(*p.T), q_[:, 1]], 1)
        base = np.stack([p[:, 0], height(*p.T) - .12, p[:, 1]], 1); hi = LIFT + .006
        for a_, b_ in ((base, y(p, hi - .018)), (y(p, hi - .018), y(pb, hi)), (y(pb, hi), y(pi, hi)), (y(pi, hi), y(pi, LIFT - .02))):
            tr = strip(a_, b_)[np.tile(vis, 2)]
            if len(tr): put(tr, 1, strip(d[:, None], d[:, None])[np.tile(vis, 2)] % 600)
        sg = [G.LineString([p[i], p[i+1]]) for i in np.nonzero(vis)[0]]; cw += sg
inner = clean(SS.difference(shapely.unary_union(cw).buffer(.125)))
bet = gst.union([e for e in RL['trottoirs'] if e['matiere'] == 'beton']).buffer(.1); iw_ = clean(inner.difference(IW)); up_ = lambda x, z: LIFT * dipc(x, z)
if polys(clean(iw_.intersection(bet))): put(drape(clean(iw_.intersection(bet)), up_), 0)
put(drape(clean(iw_.difference(bet)), up_), 12)
LAY = dict(enrobe=5, bicouche=5, beton=6, gravier=13, terre=13, pave=2); full = lambda tr, v: np.full(tr.shape[:2], v / 100)
for g, m_, t_, k_ in SURF:
    g = clean(g.difference(shapely.unary_union([STP, BP, Rs, FL.lines])))
    if polys(g): tr = drape(g, .006 if k_ != 'plat' else .012); put(tr, LAY[m_], full(tr, gst.TINTS.get(t_, 0)))
for c_, g in [*PC, *[(2, g) for g in MY]]:
    g = clean(g.difference(shapely.unary_union([STP, B, S])))
    if polys(g): tr = drape(g, .010); put(tr, 14, full(tr, c_))
put(drape(clean(inner.intersection(IW)), LIFT), 11)
def ribbon(line, w, top, layer, foot=None, side=0):
    """bande le long d'une ligne : dessus a `top`, flancs jusqu'au sol si foot"""
    l = G.LineString(line); d = np.linspace(0, l.length, max(2, int(l.length / .25) + 1)); p = shapely.get_coordinates(shapely.line_interpolate_point(l, d)); t = np.gradient(p, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; e = np.stack([-t[:, 1], t[:, 0]], 1)
    f = lambda o, h: (lambda q_: np.stack([q_[:, 0], height(*q_.T) + h, q_[:, 1]], 1))(p + e * o); L_, R_2 = side - w / 2, side + w / 2; D_ = strip(d[:, None], d[:, None]) % 600
    for a_, b_ in ((f(R_2, top), f(L_, top)), *(((f(L_, top), f(L_, foot)), (f(R_2, foot), f(R_2, top))) if foot is not None else ())): put(strip(a_, b_), layer, D_)
for e in RL['caniveaux']: ribbon(e['pts'], e['largeur'], .011, 1)
put(drape(IR, .006), 5); DM = clean(G.Polygon(CHECK).buffer(0).difference(B.buffer(-.1)).difference(IW)); put(drape(DM, .02), 8)
ribbon(GUTTER, .48, .016, 1)
for l_, h_ in zip(LOW, (.10, .045, .04)): ribbon(l_, .15, h_, 1, -.1)
kl_ = shapely.get_coordinates(G.LineString(par_a(KERB)).segmentize(.5)); ribbon(kl_, .34, .012, 10, side=.17); ribbon(LOW[0], .40, .013, 10, side=-.12)       # mousse au pied des bordures
IC = clean(shapely.unary_union([*[G.Point(x, z).buffer(r_) for x, z, r_ in ROUND], *[shapely.affinity.rotate(G.box(x - w_ / 2, z - h_ / 2, x + w_ / 2, z + h_ / 2), 40) for x, z, w_, h_ in SQUARE]])); put(drape(clean(IC.intersection(IW)), LIFT + .006), 9); put(drape(clean(IC.difference(IW)), .013), 9)
if polys(pav): put(drape(pav, .012), 2)
CC = clean(shapely.unary_union([G.Polygon(p).buffer(0) for p in [*CONCRETE, SLAB]]).difference(A).difference(B.buffer(-.15))); tr = drape(CC, .02); put(tr, 6, full(tr, 1))       # allee de Dabiou
put(drape(clean(shapely.unary_union([G.LineString(l).buffer(.008, cap_style='flat') for l in JOINTS]).intersection(CC)), .0235), 7)
put_isl = clean(shapely.unary_union([q.buffer(-.09) for q in isl if q.area < 40]))
if polys(put_isl): put(drape(put_isl, LIFT), 0)
for q in POOL:                                                                   # eau a plat, margelle claire de 35 cm au-dessus du terrain le plus haut
    q = G.polygon.orient(q.simplify(.05)); o_ = q.buffer(.35, join_style='mitre'); c_ = np.asarray(o_.exterior.coords) if o_.geom_type == 'Polygon' else None
    if c_ is None: continue
    y_ = float(height(*c_.T).max()) + .03
    def lay(g, layer, h):
        for p_ in polys(g): rs = [np.asarray(r_.coords)[:-1] for r_ in (p_.exterior, *p_.interiors)]; v_ = np.concatenate(rs); t = v_[mapbox_earcut.triangulate_float64(v_, np.cumsum([len(r_) for r_ in rs]).astype(np.uint32)).reshape(-1, 3)]; ar = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); t[ar > 0] = t[ar > 0][:, ::-1]; put(np.stack([t[..., 0], np.full(t.shape[:2], h), t[..., 1]], -1), layer)
    lay(q, 15, y_ - .06); lay(o_.difference(q), 1, y_)
    for ring, lo_, hi_ in ((c_, None, y_), (np.asarray(q.exterior.coords), y_ - .06, y_)): f_ = lambda h: np.stack([ring[:, 0], h, ring[:, 1]], 1); put(strip(f_(height(*ring.T) - .1 if lo_ is None else np.full(len(ring), lo_)), f_(np.full(len(ring), hi_))), 1)
print('   piscines', len(POOL))
STEP, RISER = 3, 4
for st in stairs:                                                                # marches
    c = [st['s'][0], *st['cut'], st['s'][-1]]; y0 = st['y'][0]; rs = st['rise']
    for k in range(len(c) - 1):
        a, b = quadline(st, c[k], .3), quadline(st, c[k+1], .3); h = y0 + rs * k + rs * .5 if 0 else y0 + rs * k + rs / 2 * 0; h = np.interp((c[k] + c[k+1]) / 2, st['s'], st['y']) if k in (0, len(c) - 2) and 0 else y0 + rs * (k + .5) - rs * .5 * (k == 0) * 0
        h -= rs * .5 if k == 0 else 0
        V = lambda q_, y_: np.array([q_[0], y_, q_[1]]); no = (a[0] - b[0]) / max(np.hypot(*(a[0] - b[0])), 1e-6) * .03
        a0, a1 = V(a[0] + no, h), V(a[1] + no, h); b0, b1 = V(b[0], h), V(b[1], h); prev = h - rs * (1.02 if k > 1 else .52); g = lambda v, y_: np.array([v[0], y_, v[2]])
        quad = lambda A_, B_, C_, D_, col: put(np.array([[A_, B_, C_], [A_, C_, D_]]), col)
        nh = (b0 - a0); n_ = np.cross(a1 - a0, b1 - a0); quad(*((a0, a1, b1, b0) if n_[1] > 0 else (a0, b0, b1, a1)), STEP)
        if k: r0, r1 = V(a[0], prev - .02), V(a[1], prev - .02); n_ = np.cross(r1 - r0, a1 - r0); fw = b0 - a0; quad(*((r0, r1, a1, a0) if np.dot(n_, fw) < 0 else (r0, a0, a1, r1)), RISER)
        for u, v_, o_ in ((a0, b0, 1), (b1, a1, -1)): quad(g(u, h - .75), u, v_, g(v_, h - .75), RISER) if o_ > 0 else quad(g(u, h - .75), u, v_, g(v_, h - .75), RISER)
Vp, Vc, Vl = np.concatenate(Vp), np.concatenate(Vc), np.concatenate(Vl); Pp = drape(PT, .006).reshape(-1, 3)
log('triangles mineral', len(Vp) // 3, 'peinture', len(Pp) // 3)
def pack(P, extra):
    k = np.concatenate([np.round(P * 200), extra], 1).astype(np.int64); u, inv = np.unique(k, axis=0, return_inverse=True); return u, inv.reshape(-1).astype(np.uint32)
m = pack(Vp, np.stack([Vl, np.round(Vc)], 1)); q = pack(Pp, np.zeros((len(Pp), 1))); blob = b''; idx = {}
for name, (u, i) in (('mineral', m), ('paint', q)):
    for key, a in (('pos', (u[:, :3] / 200).astype('<f4')), ('att', u[:, 3:].astype('<u2') if name == 'mineral' else None), ('idx', i.astype('<u4'))):
        if a is None: continue
        idx[f'{name}_{key}'] = [len(blob), int(a.size)]; blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4)
k7 = np.ones((7, 7), np.uint8); cellm = lambda g, k: cv2.dilate(raster(g, NC * 4), np.ones((k, k), np.uint8)).reshape(NC, 4, NC, 4).max((1, 3)); cl = cellm(W, 5); cl[cellm(STP.union(STP.buffer(1.4).intersection(B)), 5) > 0] = 2
idx['cells'] = [len(blob), cl.size]; blob += cl.astype(np.uint8).tobytes()                        # par maille du terrain : 1 eau, 2 escalier (terrain evide)
write(f'{PUB}/data/ground_geo.bin', blob)
write(f'{PUB}/data/ground_geo.json', json.dumps(dict(bytes=len(blob), arrays=idx, rail=[[[round(v, 2) for v in p[:2]] for p in l.coords] for l in RAIL], crossings=[[round(float(v), 2) for v in (*c, *t)] for c, t, n in cross], stairs=[dict(name=s['name'], a=[round(float(v), 2) for v in s['p'][0]], b=[round(float(v), 2) for v in s['p'][-1]], rise=round(float(s['rise']), 3), n=len(s['cut']) + 1) for s in stairs])).encode())

# ---------- cartes
# deux jeux : toute la zone, et le bourg (+-HALF/2) deux fois plus fin
Afill = clean(shapely.unary_union([A, B.intersection(A.buffer(1.2)), S.intersection(A.buffer(.3))]))                  # la chaussee continue sous les murs et bordures
HOLE = clean(shapely.unary_union([STP, STP.buffer(1.4).intersection(B)]))
a = cv2.GaussianBlur(alb, (0, 0), 1.6); R_, G_, B_ = [a[..., i] for i in range(3)]; mm = np.maximum(a.max(2), 1)
grass = np.clip((1.10 - R_ / np.maximum(G_, 1)) / .16, 0, 1) * np.clip((G_ / np.maximum(B_, 1) - 1.05) / .14, 0, 1); gr = np.clip((.17 - (mm - a.min(2)) / mm) / .10, 0, 1); grass[raster(CC.buffer(.2), 4096) > 0] = 0; lawn_ = raster(gst.union([e for e in RL['vert_public'] if e['nature'] in ('gazon', 'herbe')]), 4096) > 0; grass[lawn_] = np.maximum(grass[lawn_], .85); gr[lawn_] = 0; grass[raster(PUB_, 4096) > 0] = 0; grass[raster(clean(shapely.unary_union([IR, IW])), 4096) > 0] = 0
for tag_, win in (('', (-HALF, -HALF, 2 * HALF)), ('_c', (-HALF / 2, -HALF / 2, HALF))):
    px = win[2] / N; enc = lambda g: np.clip(np.round(cv2.resize(sdf(raster(g, N, win), px), (4096, 4096), interpolation=cv2.INTER_AREA) / 3.2 * 127.5 + 127.5), 0, 255).astype(np.uint8)
    surf = np.stack([enc(Afill), enc(Gv), enc(W)], -1); atomic(f'{PUB}/tex/ground_surf{tag_}.png', lambda t: cv2.imwrite(t, surf[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 9]))
    sl = slice(None) if not tag_ else slice(1024, 3072); half = lambda q: cv2.resize(q[sl, sl].astype(np.float32), (2048, 2048), interpolation=cv2.INTER_AREA)
    bd = np.clip(cv2.resize(np.maximum(-sdf(raster(B, N, win), px), 0), (2048, 2048), interpolation=cv2.INTER_AREA) / 3, 0, 1) * 200; hole = cv2.resize(raster(HOLE, N, win).astype(np.float32), (2048, 2048), interpolation=cv2.INTER_AREA)
    mat = np.stack([half(grass) * 255, half(gr) * 255, np.where(hole > .5, 255, bd)], -1).astype(np.uint8); atomic(f'{PUB}/tex/ground_mat{tag_}.png', lambda t: cv2.imwrite(t, mat[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 9]))
TY = NC * 4; ty = np.zeros((TY, TY), np.uint8); g28 = cv2.resize(grass.astype(np.float32), (TY, TY)) > .45; ty[g28] = 6
for code, g in ((3, Gv), (5, W), (1, A), (7, clean(shapely.unary_union(park)).intersection(A)), (4, pav), (2, S), (2, CC), (4, DM), (4, STP), (5, clean(shapely.unary_union(POOL))), (8, zeb.buffer(.5))): ty[raster(g, TY) > 0] = code
atomic(f'{PUB}/data/ground_type.png', lambda t: Image.fromarray(ty).save(t, optimize=True))
pal = np.array([[0, 0, 0], [90, 90, 100], [230, 200, 160], [200, 160, 60], [220, 80, 200], [40, 90, 255], [0, 0, 0], [120, 120, 170], [255, 255, 255]], np.uint8)
dbg = cv2.resize(alb, (8192, 8192)).astype(np.uint8); T = np.zeros((8192, 8192), np.uint8)
for code, g in ((3, Gv), (5, W), (1, A), (4, pav), (2, S), (2, CC), (4, DM), (4, STP), (5, clean(shapely.unary_union(POOL))), (8, PT)): T[raster(g) > 0] = code
dbg = np.where((T > 0)[..., None], pal[T], dbg); dbg[raster(B) > 0] = (150, 60, 40); np.save(f'{RAW}/ground_debug.npy', dbg)
log('fini', {f: os.path.getsize(f'{PUB}/{f}') // 1024 for f in ('tex/ground_surf.png', 'tex/ground_surf_c.png', 'tex/ground_mat.png', 'tex/ground_mat_c.png', 'data/ground_type.png', 'data/ground_geo.bin')})
