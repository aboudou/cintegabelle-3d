"""Toits LiDAR : public/data/buildings.json + MNS/MNT + orthophoto -> public/data/buildings_geo.json
Chaque emprise est decoupee par demi-plans (BSP) en morceaux ; chaque morceau porte une enveloppe inferieure de 1 a 4 plans
(plat, un pan, deux pans, croupe) ajustee au MNS par moindres carres robustes. y = a*x + b*z + c (altitude - 190).
Sortie par batiment : r = pans [[x,z,...], a, b, c, coul, [type d'arete, ...]]  (0 interne, 1 egout, 2 rive, 3 contre voisin)
  s = ressauts entre morceaux [x0,z0,x1,z1, bas0,haut0,bas1,haut1]
  w = murs [x0,z0,x1,z1,[s0,y0,s1,y1,...],[s0,s1,degagement,hVoisin,...],distRue]   ; c = cheminees [x,z,hauteur] ; q = [type, erreur mediane, repli]"""
import json, os, sys, math
from multiprocessing import get_context
import numpy as np
from PIL import Image
from scipy import ndimage
from shapely.geometry import Polygon, LineString, Point, box
from shapely.strtree import STRtree
from shapely import contains_xy, make_valid
from shapely.ops import unary_union
HERE = os.path.dirname(os.path.abspath(__file__)); RAW = f'{HERE}/raw'; DATA = f'{HERE}/../public/data'
Image.MAX_IMAGE_PIXELS = None
mns = np.load(f'{RAW}/mns_core.npy').astype(np.float32) - 190; mnt = np.load(f'{RAW}/mnt_core.npy').astype(np.float32) - 190
HALF = (mnt.shape[0]-1)//2; B = json.load(open(f'{DATA}/buildings.json')); ROADS = json.load(open(f'{DATA}/roads.json'))
ORTHO = np.zeros((8192, 8192, 3), np.uint8)
for r in range(4):
    for c in range(4): ORTHO[r*2048:r*2048+2048, c*2048:c*2048+2048] = np.asarray(Image.open(f'{RAW}/ortho_{r}_{c}.jpg').convert('RGB').resize((2048, 2048)))
CH = (-11.5, -69.5)                                    # axe du clocher
TOIT = {e['id']: e['plans'] for e in json.load(open(f'{HERE}/corrections/buildings_fix.json')).get('toit', [])}
TEINTE = {e['id']: [int(e['teinte'][i:i+2], 16) for i in (0, 2, 4)] for e in json.load(open(f'{HERE}/corrections/buildings_fix.json')).get('toit', []) if 'teinte' in e}
CHURCH = 'BATIMENT0000000348056761'; TOWER = 'BATIMENT0000000348056760'
def clean(p):
    p = make_valid(p) if not p.is_valid else p
    if p.geom_type != 'Polygon': p = max((g for g in getattr(p, 'geoms', []) if g.geom_type == 'Polygon'), key=lambda g: g.area, default=Polygon())
    return p
FP = [clean(Polygon(b['ring'], b['holes'])) for b in B]; TREE = STRtree(FP)
RL = [LineString([(p[0], p[2]) for p in r['pts']]) for r in ROADS if not (r['nature'] or '').startswith(('Sentier', 'Escalier')) or r['car']]; RT = STRtree(RL)
gnd = lambda x, z: float(ndimage.map_coordinates(mnt, [[(z+HALF)], [(x+HALF)]], order=1, mode='nearest')[0])

# ---------- ajustement ----------
def lsq(X, z, w):
    A = (X*w[:, None]).T @ X + np.eye(3)*1e-6
    return np.linalg.solve(A, (X*w[:, None]).T @ z)
def robust(X, z, it=4):
    p = np.array([0, 0, np.median(z)]); r = np.abs(z-p[2])
    w = np.ones(len(z))
    for _ in range(it): p = lsq(X, z, w); r = np.abs(X@p-z); w = 1/(1+(r/max(.08, 1.5*np.median(r)))**2)
    return p
def refine(P, X, z, it=7):
    """k-plans avec affectation par enveloppe inferieure"""
    P = np.array(P)
    for k in range(it):
        E = X@P.T; a = E.argmin(1); r = np.abs(E.min(1)-z); s = max(.08, 1.5*np.median(r)); w = 1/(1+(r/s)**2); N = P.copy()
        for i in range(len(P)):
            m = a == i
            if m.sum() >= 6: N[i] = lsq(X[m], z[m], w[m])
            elif k > 2: return None
        if np.abs(N-P).max() < 1e-3: break
        P = N
    return P
def snap(P, dirs, X, z):
    """aligne l'azimut des pans sur les cotes de l'emprise : egouts horizontaux"""
    Q = []; a = (X@P.T).argmin(1)
    for i, p in enumerate(P):
        g = math.hypot(p[0], p[1]); m = a == i; zz = z[m]; c0 = X[m].mean(0) if m.any() else X.mean(0); zc = c0@p
        if g < .045: q = np.array([0, 0, zc])
        else:
            best = max(dirs, key=lambda d: abs(d[0]*p[0]+d[1]*p[1])); k = (best[0]*p[0]+best[1]*p[1])
            q = np.array([best[0]*k, best[1]*k, 0]) if abs(k)/g > math.cos(math.radians(11)) else p.copy(); q[2] = zc-q[0]*c0[0]-q[1]*c0[1]
        Q.append(q)
    return np.array(Q)
cost = lambda r: float(np.minimum(np.abs(r), .6).mean())
PEN = .022; SMAX = .85                                 # pente maximale plausible (tuile canal : 0,25 a 0,45)
steep = lambda P: np.hypot(P[:, 0], P[:, 1]).max() > SMAX
def fit(X, z, dirs):
    n = len(z)
    if n < 5: return None, 9, 'vide'
    best = (robust(X, z)[None], 'pan')
    if steep(best[0]): best = (np.array([[0, 0, np.median(z)]]), 'pan')
    c = cost(X@best[0][0]-z); bs = c
    if c < .05 or n < 14: return snap(best[0], dirs, X, z), c, 'pan'
    xy = X[:, :2]; mid = xy.mean(0)
    for d in dirs[:4]:
        t = (xy-mid)@np.array(d); lo, hi = t.min(), t.max()
        if hi-lo < 2: continue
        for f in (.5, .3, .7):
            m = t < lo+(hi-lo)*f
            if min(m.sum(), (~m).sum()) < 6: continue
            P = refine([robust(X[m], z[m], 2), robust(X[~m], z[~m], 2)], X, z)
            if P is None or steep(P): continue
            c = cost((X@P.T).min(1)-z)
            if c+PEN < bs: best, bs = (P, 'deux pans'), c+PEN
    if n >= 30:
        for d in dirs[:2]:
            e = np.array([-d[1], d[0]]); u = (xy-mid)@np.array(d); v = (xy-mid)@e; hu, hv = np.ptp(u)/2, np.ptp(v)/2; u = u-(u.max()+u.min())/2; v = v-(v.max()+v.min())/2; h = min(hu, hv)
            D = np.stack([u+hu, hu-u, v+hv, hv-v], 1); a = D.argmin(1)
            for sel in ((0, 1, 2, 3), (0, 2, 3), (1, 2, 3), (0, 1, 2), (0, 1, 3)):
                a = np.array(sel)[D[:, sel].argmin(1)]
                if min((a == i).sum() for i in sel) < 6: continue
                P = refine([robust(X[a == i], z[a == i], 2) for i in sel], X, z)
                if P is None or steep(P): continue
                c = cost((X@P.T).min(1)-z)+PEN*(1.5 if len(sel) == 3 else 1.9)
                if c < bs: best, bs = (P, 'croupe'), c
    P = snap(best[0], dirs, X, z); return P, cost((X@P.T).min(1)-z), best[1]
def half(poly, line, side):
    (px, pz), (dx, dz) = line; L = 400; nx, nz = -dz*side, dx*side
    return clean(poly.intersection(Polygon([(px-dx*L, pz-dz*L), (px+dx*L, pz+dz*L), (px+dx*L+nx*L, pz+dz*L+nz*L), (px-dx*L+nx*L, pz-dz*L+nz*L)])))
def dirs_of(poly):
    e = np.array(poly.exterior.coords); v = np.diff(e, axis=0); l = np.hypot(*v.T); a = np.arctan2(v[:, 1], v[:, 0]) % (math.pi/2); H = np.zeros(90)
    for ai, li in zip(a, l): H[int(math.degrees(ai)) % 90] += li
    H = H+np.roll(H, 1)+np.roll(H, -1); k = H.argmax(); m = [i for i in range(len(a)) if abs((math.degrees(a[i])-k-.5+45) % 90-45) < 3]
    j = max(m, key=lambda i: l[i]) if m else l.argmax(); D = [v[j]/l[j]]; D.append(np.array([-D[0][1], D[0][0]]))
    for i in np.argsort(-l):
        if l[i] < 2: break
        u = v[i]/l[i]
        for w in (u, np.array([-u[1], u[0]])):
            if all(abs(w@d) < math.cos(math.radians(6)) for d in D): D.append(w)
    return [tuple(d) for d in D[:8]]
def points(poly, zz=None):
    x0, z0, x1, z1 = poly.bounds; i = np.arange(max(0, int((x0+HALF)*2)), min(mns.shape[0]-1, int((x1+HALF)*2)+2)); j = np.arange(max(0, int((z0+HALF)*2)), min(mns.shape[0]-1, int((z1+HALF)*2)+2))
    if not len(i) or not len(j): return np.zeros((0, 3)), np.zeros(0)
    gx, gz = np.meshgrid(i*.5-HALF, j*.5-HALF); return gx, gz, mns[j[0]:j[-1]+1, i[0]:i[-1]+1]
def split(leaf, full, dirs, X, z, depth, cuts):
    """BSP recursif : renvoie [(cuts, plans, type, erreur)]"""
    m = contains_xy(leaf, X[:, 0], X[:, 1]); Xi, zi = X[m], z[m]; P, c, kind = fit(Xi, zi, dirs)
    if P is None: return [(cuts, None, 'vide', 9)]
    if depth == 0 or c < (.05 if full.area > 700 else .085) or leaf.area < 14 or len(zi) < 40: return [(cuts, P, kind, c)]
    cand = []; co = np.array(leaf.exterior.coords)[:-1]; n = len(co); ccw = leaf.exterior.is_ccw
    for i in range(n):
        a, b, d = co[i-1], co[i], co[(i+1) % n]; cr = (b[0]-a[0])*(d[1]-b[1])-(b[1]-a[1])*(d[0]-b[0])
        if (cr < -.3) == ccw and abs(cr) > .3:
            for e in (b-a, d-b): cand.append((tuple(b), tuple(e/np.hypot(*e))))
    for d in dirs[:2]:                                # ressauts : lignes de plus fort decrochement
        t = (Xi[:, :2])@np.array([-d[1], d[0]]); lo, hi = t.min(), t.max(); st = max(1., (hi-lo)/16)
        r = np.arange(lo+1.2, hi-1.2+.01, st)
        for s in r: cand.append(((-d[1]*s, d[0]*s), d))
    if len(cand) > 44: cand = cand[:len(cand)-len(cand)//2*0][:44]
    best = None; sub = slice(None, None, max(1, len(zi)//500)); Xs, zs = Xi[sub], zi[sub]; quick = []
    for (p, d) in cand:
        s = (Xs[:, 0]-p[0])*-d[1]+(Xs[:, 1]-p[1])*d[0]; A = s > 0; na = A.sum()
        if min(na, len(s)-na) < 10: continue
        tot = 0                                        # note rapide : enveloppe a deux plans de chaque cote
        for M in (A, ~A):
            bb = cost(Xs[M]@robust(Xs[M], zs[M], 3)-zs[M])
            for dd in dirs[:2]:
                t = Xs[M][:, :2]@np.array(dd); h = t < (t.min()+t.max())/2
                if min(h.sum(), (~h).sum()) < 6: continue
                Q = refine([lsq(Xs[M][h], zs[M][h], np.ones(h.sum())), lsq(Xs[M][~h], zs[M][~h], np.ones((~h).sum()))], Xs[M], zs[M], 3)
                if Q is not None: bb = min(bb, cost((Xs[M]@Q.T).min(1)-zs[M]))
            tot += bb*M.sum()
        quick.append((tot/len(s), p, d))
    quick.sort(key=lambda q: q[0])
    for _, p, d in quick[:3]:
        la, lb = half(leaf, (p, d), 1), half(leaf, (p, d), -1)
        if min(la.area, lb.area) < 5: continue
        ca = []
        for L in (la, lb):
            k = contains_xy(L, Xi[:, 0], Xi[:, 1]); Pq, cq, kq = fit(Xi[k], zi[k], dirs); ca.append((cq, k.sum()))
        t = sum(a*b for a, b in ca)/max(1, sum(b for _, b in ca))
        if best is None or t < best[0]: best = (t, p, d, la, lb)
    if best is None or best[0] > c*.8-(.004 if full.area > 700 else .01): return [(cuts, P, kind, c)]
    _, p, d, la, lb = best
    return split(la, full, dirs, Xi, zi, depth-1, cuts+[((p, d), 1)])+split(lb, full, dirs, Xi, zi, depth-1, cuts+[((p, d), -1)])

def fit_building(k):
    b, fp = B[k], FP[k]; dirs = dirs_of(fp); gm = b['gmin']
    if b['id'] in TOIT: return k, [([], TOIT[b['id']], 'deux pans' if len(TOIT[b['id']]) > 1 else 'pan', .05)], [], 0, dirs      # plans donnes par les corrections (arbre pris pour un toit)
    got = points(fp); gx, gz, zz = got if len(got) == 3 else (np.zeros((0, 0)),)*3
    for ins in (.7, .45, .2, 0):
        m = contains_xy(fp.buffer(-ins), gx.ravel(), gz.ravel()) if gx.size else np.zeros(0, bool)
        if m.sum() >= 14: break
    x, y, z = gx.ravel()[m], gz.ravel()[m], zz.ravel()[m]
    if b['id'] == CHURCH: o = (np.hypot(x-CH[0], y-CH[1]) > 7.5) & (z > 33); x, y, z = x[o], y[o], z[o]
    X = np.stack([x, y, np.ones_like(x)], 1).astype(float); z = z.astype(float); fallback = 0
    ox = X[:, :2].mean(0) if len(X) else np.array(fp.centroid.coords[0])
    if b['id'] == CHURCH:                              # gouttereaux de la nef releves dans le MNS : chapelles basses de part et d'autre
        nl = [((x0, z0), ((x1-x0)/math.hypot(x1-x0, z1-z0), (z1-z0)/math.hypot(x1-x0, z1-z0))) for x0, z0, x1, z1 in ((-20.4, -108.0, 3.0, -79.4), (-36.3, -94.3, -17, -75))]
        leaves = []
        for cs in ([(nl[0], -1)], [(nl[0], 1), (nl[1], 1)], [(nl[0], 1), (nl[1], -1)]):
            lf = fp
            for l, sd in cs: lf = half(lf, l, sd)
            if lf.area > 3: leaves += split(lf, fp, dirs, X, z, 1 if len(cs) == 2 else 3, cs)
    else: leaves = split(fp, fp, dirs, X, z, 4 if fp.area > 60 else 2, []) if len(z) >= 5 and not b.get('sans') else [([], None, 'vide', 9)]
    out = []; H = b['h'] or 3.2
    for cuts, P, kind, c in leaves:
        lf = fp
        for l, s in cuts: lf = half(lf, l, s)
        if lf.is_empty: continue
        cen = lf.representative_point(); g0 = gnd(cen.x, cen.y); mm = contains_xy(lf, X[:, 0], X[:, 1]) if len(X) else np.zeros(0, bool); zi = z[mm]; med = np.median(zi)-g0 if len(zi) else 0
        bad = P is None or c > .42 or med > H*1.7+4 or (c > .22 and med > H*1.4+2.5)
        if not bad:
            full = fp                                  # tous les morceaux de la feuille, pas seulement le plus grand
            for l, s in cuts: full = half2(full, l, s)
            V = np.array([v for q in getattr(full, 'geoms', [full]) if q.geom_type == 'Polygon' for v in q.exterior.coords]); e = (np.c_[V, np.ones(len(V))]@P.T).min(1)
            if med < 1.7 or e.min()-g0 < 1.7:          # cour, terrasse ou pan plongeant : appentis bas borne
                if lf.area > .5*fp.area and med < 1.7: bad = True
                else: P = np.array([[0, 0, g0+max(2.3, med)]]); kind = 'pan'
        if bad:                                        # vegetation / emprise non construite : toit standard a la hauteur BD TOPO
            fallback = 1; d = np.array(dirs[0]); r = lf.minimum_rotated_rectangle; e = np.array([-d[1], d[0]]); V = np.array(lf.exterior.coords); u, v = V@d, V@e
            if np.ptp(u) < np.ptp(v): d, e, u, v = e, d, v, u
            eg = g0+max(2.2, min(H, 12)); m = (v.min()+v.max())/2; s = .32
            if np.ptp(v) < 5 or lf.area < 25: P = np.array([[*(e*.2), eg-.2*v.min()]]); kind = 'pan'
            else: P = np.array([[*(e*s), eg-s*v.min()], [*(-e*s), eg+s*v.max()]]); kind = 'deux pans'
        out.append((cuts, P, kind, c))
    # cheminees : residus positifs compacts
    ch = []
    if gx.size and not fallback and not b['light'] and b['id'] not in (CHURCH, TOWER):
        R = np.full(gx.shape, -9.)
        pts = np.stack([gx.ravel(), gz.ravel(), np.ones(gx.size)], 1); ins = contains_xy(fp.buffer(-.25), pts[:, 0], pts[:, 1])
        for cuts, P, kind, c in out:
            lf = fp
            for l, s in cuts: lf = half(lf, l, s)
            if c > .2: continue
            k2 = ins & contains_xy(lf.buffer(-.3), pts[:, 0], pts[:, 1]); R.ravel()[k2] = zz.ravel()[k2]-(pts[k2]@P.T).min(1)
        lab, n = ndimage.label(R > .3)
        for i in range(1, n+1):
            m = lab == i; a = m.sum()
            if 1 <= a <= 14 and R[m].max() > .4 and np.ptp(gx[m]) <= 2 and np.ptp(gz[m]) <= 2: w = R[m]; ch.append([round(float((gx[m]*w).sum()/w.sum()), 2), round(float((gz[m]*w).sum()/w.sum()), 2), round(float(min(1.7, w.max()+.25)), 2)])
        ch = sorted(ch, key=lambda c: -c[2])[:5]
    return k, [(cuts, P.tolist(), kind, c) for cuts, P, kind, c in out], ch, fallback, dirs

# ---------- decoupe ----------
def regions(poly, leaves):
    """partition d'un polygone par les morceaux puis par leurs plans"""
    R = []
    for li, (cuts, P, kind, c) in enumerate(leaves):
        lf = poly
        for l, s in cuts: lf = half2(lf, l, s)
        for i, p in enumerate(P):
            q = lf
            for j, o in enumerate(P):
                if j == i or q.is_empty: continue
                a, bb, cc = o[0]-p[0], o[1]-p[1], o[2]-p[2]; n2 = a*a+bb*bb
                if n2 < 1e-9:
                    if cc < 0 or (cc == 0 and j < i): q = Polygon()
                    continue
                n = math.sqrt(n2); px, pz = -a*cc/n2, -bb*cc/n2; q = half2(q, ((px, pz), (bb/n, -a/n)), 1)
            for g in getattr(q, 'geoms', [q]):
                if g.geom_type == 'Polygon' and g.area > .03: R.append((li, i, g))
    return R
def half2(poly, line, side):
    if poly.is_empty: return poly
    (px, pz), (dx, dz) = line; L = 400; nx, nz = -dz*side, dx*side; o = poly.centroid; t = (o.x-px)*dx+(o.y-pz)*dz; px += dx*t; pz += dz*t
    r = poly.intersection(Polygon([(px-dx*L, pz-dz*L), (px+dx*L, pz+dz*L), (px+dx*L+nx*L, pz+dz*L+nz*L), (px-dx*L+nx*L, pz-dz*L+nz*L)])); return r if r.is_valid else make_valid(r)
FITS = None
def height_at(k, x, z):
    """hauteur du toit du batiment k au point (x,z)"""
    if B[k]['id'] == TOWER: return 49.
    for cuts, P, kind, c in FITS[k][1]:
        if all(((x-l[0][0])*-l[1][1]+(z-l[0][1])*l[1][0])*s >= -1e-6 for l, s in cuts): return min(p[0]*x+p[1]*z+p[2] for p in P)
    P = FITS[k][1][0][1]; return min(p[0]*x+p[1]*z+p[2] for p in P)
def assemble(k):
    _, leaves, ch, fb, dirs = FITS[k]; b, fp = B[k], FP[k]; near = [int(j) for j in TREE.query(fp.buffer(1.2)) if j != k]
    others = unary_union([FP[j] for j in near]) if near else Polygon()
    ov = .22 if b['light'] or fp.area < 20 else .38
    ext = fp.buffer(ov, join_style=2, mitre_limit=2.2)
    if near: ext = unary_union([ext.difference(others.buffer(.03, join_style=2)), fp])
    ext = clean(ext.buffer(-.06, join_style=2).buffer(.06, join_style=2).union(fp)).simplify(.02)
    ext = clean(ext); R = regions(ext, leaves); out = []; steps = []
    planes = [leaves[l][1][i] for l, i, _ in R]; rings = []
    allv = np.array([v for _, _, g in R for v in g.exterior.coords[:-1]]) if R else np.zeros((0, 2))
    def node(co):                                      # insere les sommets voisins poses sur les aretes (pas de jonction en T)
        o = []
        for p, q in zip(co[:-1], co[1:]):
            p, q = np.array(p), np.array(q); d = q-p; L = np.hypot(*d)
            if L < .02: continue
            o.append(tuple(p)); t = (allv-p)@d/L; off = np.abs((allv-p)@np.array([-d[1], d[0]])/L); s = np.unique(np.round(t[(off < .015) & (t > .03) & (t < L-.03)], 2))
            for v in s: o.append(tuple(p+d*v/L))
        return o
    big = [g.buffer(.02) for _, _, g in R]
    for n, (l, i, g) in enumerate(R):
        g = g if g.exterior.is_ccw else Polygon(g.exterior.coords[::-1], [h.coords for h in g.interiors])
        ring = node(list(g.exterior.coords)); p = planes[n]; ty = []
        for a, c in zip(ring, ring[1:]+ring[:1]):
            d = np.array(c)-np.array(a); L = np.hypot(*d); nn = np.array([d[1], -d[0]])/L; m = (np.array(a)+np.array(c))/2+nn*.05; f = -1
            for j in range(len(R)):
                if j != n and R[j][2].distance(Point(m)) < .01: f = j; break
            if f >= 0:
                ty.append(0); o = planes[f]; ha = [p[0]*q[0]+p[1]*q[1]+p[2] for q in (a, c)]; hb = [o[0]*q[0]+o[1]*q[1]+o[2] for q in (a, c)]
                da, dc = ha[0]-hb[0], ha[1]-hb[1]
                if max(da, dc) > .02:                  # ce cote est le plus haut
                    A, C, h = list(a), list(c), [hb[0], ha[0], hb[1], ha[1]]
                    if da < 0: t = da/(da-dc); A = [a[0]+(c[0]-a[0])*t, a[1]+(c[1]-a[1])*t]; h[0] = h[1] = hb[0]+(hb[1]-hb[0])*t
                    if dc < 0: t = da/(da-dc); C = [a[0]+(c[0]-a[0])*t, a[1]+(c[1]-a[1])*t]; h[2] = h[3] = hb[0]+(hb[1]-hb[0])*t
                    if math.hypot(C[0]-A[0], C[1]-A[1]) > .05: steps.append([round(float(v), 2) for v in (*A, *C, *h)])
            elif near and others.distance(Point(m)) < .06: ty.append(3)
            else: sl = abs(p[0]*d[0]+p[1]*d[1])/L; ty.append(1 if sl < .06 and (p[0]*nn[0]+p[1]*nn[1]) <= .02 else 2)
        # couleur : mediane des pixels eclaires de l'orthophoto
        q = g.buffer(-.4); q = q if q.area > 1 else g; x0, z0, x1, z1 = q.bounds; K = 8192/(2*HALF); u0, v0, u1, v1 = [int((t+HALF)*K) for t in (x0, z0, x1, z1)]; col = None
        U, V = np.meshgrid(np.arange(max(0, u0), min(8191, u1)+1, 1+(u1-u0)//40), np.arange(max(0, v0), min(8191, v1)+1, 1+(v1-v0)//40)); px = ORTHO[V.ravel(), U.ravel()][contains_xy(q, (U.ravel()+.5)/K-HALF, (V.ravel()+.5)/K-HALF)].astype(float)
        if len(px) >= 4: lum = px.sum(1); px = px[lum >= np.percentile(lum, 45)]; col = np.median(px, 0)
        else: col = np.array([165, 115, 95.])
        col = TEINTE.get(b['id'], col)
        out.append([[round(float(v), 2) for q in ring for v in q], *[round(float(v), 4) for v in p[:2]], round(float(p[2]), 3), '%02x%02x%02x' % tuple(int(v) for v in col), ty, l])
    # murs
    Rin = regions(fp, leaves); W = []
    for ring in [b['ring']]+b['holes']:
        ar = sum(p[0]*q[1]-q[0]*p[1] for p, q in zip(ring, ring[1:]+ring[:1])); ring = ring if ar > 0 else ring[::-1]
        for a, c in zip(ring, ring[1:]+ring[:1]):
            a, c = np.array(a), np.array(c); d = c-a; L = float(np.hypot(*d))
            if L < .05: continue
            d /= L; nn = np.array([d[1], -d[0]]); cut = {0., L}
            for _, _, g in Rin:
                V = np.array(g.exterior.coords[:-1]); t = (V-a)@d; o = np.abs((V-a)@nn); cut |= {round(float(v), 3) for v in t[(o < .03) & (t > .04) & (t < L-.04)]}
            cut = sorted(cut); prof = []
            for s0, s1 in zip(cut, cut[1:]):
                if s1-s0 < .02: continue
                m = a+d*(s0+s1)/2-nn*.06; best = min(range(len(Rin)), key=lambda j: Rin[j][2].distance(Point(m))); p = leaves[Rin[best][0]][1][Rin[best][1]]
                y = [p[0]*q[0]+p[1]*q[1]+p[2] for q in (a+d*s0, a+d*s1)]; prof += [round(s0, 2), round(float(y[0]), 2), round(s1, 2), round(float(y[1]), 2)]
            n = max(1, min(40, int(math.ceil(L/.6)))); run = []; st = 99
            for t in range(n):
                q = a+d*L*(t+.5)/n; ray = LineString([q+nn*.02, q+nn*14]); clear, hn = 14., 0
                for j in TREE.query(ray):
                    if j == k and True:
                        I = ray.intersection(FP[k]);
                        if not I.is_empty and I.length > .1: dd = Point(q).distance(I); clear = min(clear, dd) if dd > .1 else clear
                        continue
                    I = ray.intersection(FP[j])
                    if not I.is_empty and I.length > .05:
                        dd = Point(q).distance(I)
                        if dd < clear: clear, hn = dd, height_at(j, *(q+nn*(dd+.3)))
                r = LineString([q, q+nn*min(clear, 14)])
                for j in RT.query(r):
                    I = r.intersection(RL[j])
                    if not I.is_empty: st = min(st, Point(q).distance(I))
                clear = round(clear, 1); hn = round(hn, 1); s0, s1 = L*t/n, L*(t+1)/n; cls = 0 if clear < .5 else 1 if clear < 1.6 else 2
                if run and run[-1][4] == cls and abs(run[-1][3]-hn) < .25: run[-1][1] = round(s1, 2); run[-1][2] = min(run[-1][2], clear)
                else: run.append([round(s0, 2), round(s1, 2), clear, hn, cls])
            W.append([*[round(float(v), 2) for v in (*a, *c)], prof, [v for r in run for v in r[:4]], round(st, 1)])
    kinds = [x[2] for x in leaves]; err = [x[3] for x in leaves]
    return dict(r=out, s=steps, w=W, c=ch, q=[kinds, round(float(np.mean(err)), 3), fb])
if __name__ == '__main__':
    ctx = get_context('fork'); n = len(B); ids = [b['id'] for b in B]; VU = {ids.index(k): o for k, o in json.load(open(f'{HERE}/corrections/buildings_geo_vu.json')).items() if k in ids}      # toits releves a la main : corrections/ecole_toits.py
    with ctx.Pool() as p: FITS = p.map(fit_building, range(n), 8)
    globals()['FITS'] = FITS
    with ctx.Pool() as p: G = p.map(assemble, range(n), 8)
    for i, o in VU.items(): G[i] = o['geo']
    json.dump(G, open(f'{DATA}/buildings_geo.json', 'w'), separators=(',', ':'))
    if not os.path.exists(f'{DATA}/buildings_photos.json'): open(f'{DATA}/buildings_photos.json', 'w').write('{}')   # crochet : {id batiment: 'tex/facades/x.jpg'}
    import collections
    e = np.array([g['q'][1] for g in G]); big = np.array([FP[i].area > 25 and not B[i]['light'] for i in range(n)])
    print('Ko', os.path.getsize(f'{DATA}/buildings_geo.json')//1024, collections.Counter(t for g in G for t in g['q'][0]), 'replis', sum(g['q'][2] for g in G), 'dont non legers >25m2', sum(g['q'][2] for g, m in zip(G, big) if m))
    print('erreur moyenne (m) p50/p75/p90 :', np.percentile(e, [50, 75, 90]).round(3), 'grands batiments', np.percentile(e[big], [50, 75, 90]).round(3), 'pans', sum(len(g['r']) for g in G), 'cheminees', sum(len(g['c']) for g in G), 'ressauts', sum(len(g['s']) for g in G))
