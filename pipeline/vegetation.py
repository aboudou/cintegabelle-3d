"""Arbres reels (LiDAR IGN), haies, masque d'herbe -> public/data/vegetation_*  (n'ecrase PAS vegetation.json)
vegetation_trees.bin : 10 octets/arbre : x,z int16 (0,1 m) ; h uint8 (0,2 m) ; r uint8 (0,05 m) ; espece uint8 ; r,g,b uint8
Les nNear premiers sont dans la zone LiDAR, les suivants sont les bois lointains. Voir vegetation_meta.json."""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
H = os.path.dirname(os.path.abspath(__file__)); RAW = f'{H}/raw'; D = f'{H}/../public/data'
S = 2; HALF = json.load(open(f'{D}/meta.json'))['coreHalf']; N = 2*HALF*S+1      # 2 px par metre ; zone LiDAR lue dans meta.json
E0, N0 = 580900, 6247000
SP = ['platane', 'peuplier', 'saule', 'chene', 'cypres', 'pin', 'fruitier', 'arbuste', 'cedre', 'erable']
PLA, PEU, SAU, CHE, CYP, PIN, FRU, ARB, CED, ERA = range(10)
rng = np.random.default_rng(31550)
J = lambda n: json.load(open(f'{D}/{n}.json'))
roads, blds, water, osm, hedges = J('roads'), J('buildings'), J('water'), J('osm'), J('hedges')
mnh = np.load(f'{RAW}/mnh_core.npy').astype(np.float32); assert mnh.shape == (N, N), mnh.shape

def mask(): im = Image.new('L', (N, N)); return im, ImageDraw.Draw(im)
px = lambda pts: [((p[0]+HALF)*S, (p[-1]+HALF)*S) for p in pts]
arr = lambda im: np.asarray(im) > 0
def polyfill(items):
    im, d = mask()
    for rings in items:
        d.polygon(px(rings[0]), fill=1)
        for h in rings[1:]: d.polygon(px(h), fill=0)
    return arr(im)
bld = polyfill([[b['ring'], *b['holes']] for b in blds])
wat = polyfill([w['rings'] for w in water if len(w['rings'][0]) > 2])
RW = lambda r: r['width'] or {'Sentier': 1.2, 'Escalier': 2.0, 'Chemin': 2.2, 'Route empierrée': 3.0}.get(r['nature'], 3)
OW = dict(footway=1.4, path=1.0, steps=1.6, service=3.0, residential=4, track=2.4, secondary=5.5, tertiary=5, unclassified=4)
lines = [([(p[0], p[2]) for p in r['pts']], RW(r), r['bridge']) for r in roads]
lines += [(e['pts'], OW[e['tags']['highway']], False) for e in osm if e['t'] == 'w' and e['tags'].get('highway') in OW and e['tags'].get('area') != 'yes']
rim, rd = mask(); bim, bd = mask()
for pts, w, br in lines:
    rd.line(px(pts), fill=1, width=max(2, int(round(w*S))), joint='curve')
    if br: bd.line(px(pts), fill=1, width=int((w+12)*S))
road, bridge = arr(rim), arr(bim)
for e in osm:                                    # parkings, terrains : surfaces sans arbre au milieu des places
    pass
isf = lambda e, k, v: e['t'] == 'w' and len(e['pts']) > 3 and e['tags'].get(k) in v
park = polyfill([[e['pts']] for e in osm if isf(e, 'amenity', ('parking', 'parking_space')) or isf(e, 'landuse', ('asphalte',))])
pitch = polyfill([[e['pts']] for e in osm if isf(e, 'leisure', ('pitch', 'swimming_pool', 'track'))])
cem = polyfill([[e['pts']] for e in osm if isf(e, 'landuse', ('cemetery',))])
farm = polyfill([[e['pts']] for e in osm if isf(e, 'landuse', ('farmland',))])

ortho = Image.new('RGB', (N-1, N-1))
for r in range(4):
    for c in range(4): ortho.paste(Image.open(f'{RAW}/ortho_{r}_{c}.jpg').resize((N//4, N//4), Image.LANCZOS), (c*(N//4), r*(N//4)))
rgb = np.pad(np.asarray(ortho), ((0, 1), (0, 1), (0, 0)), 'edge').astype(np.float32)
rgbs = np.stack([ndi.gaussian_filter(rgb[..., k], 1.5) for k in range(3)], -1)
lum = rgbs.mean(-1); exg = (rgbs[..., 1]*2-rgbs[..., 0]-rgbs[..., 2])/np.maximum(lum, 1)   # exces de vert normalise
warm = rgbs[..., 0]-rgbs[..., 2]
green = (exg > .03) & (warm < 32)

edt = lambda m: ndi.distance_transform_edt(~m)/S
dB, dBi = ndi.distance_transform_edt(~bld, return_indices=True); dB = dB/S
dR, dRi = ndi.distance_transform_edt(~road, return_indices=True); dR = dR/S
inW, wIdx = ndi.distance_transform_edt(wat, return_indices=True); inW = inW/S; dW = edt(polyfill([w['rings'] for w in water if w['nature'] == 'Ecoulement naturel']))
chm = mnh.copy(); chm[(dB < .8) | bridge | (inW > 2.5)] = 0
# artefacts : objets bas non verts (voitures, murets, auvents)
chm[(chm < 5) & ~ndi.binary_dilation(green, iterations=1)] = 0
chm[chm < 1.3] = 0
chm = ndi.grey_opening(chm, size=(2, 2))
sm = ndi.gaussian_filter(chm, 1.6)

# ---- alignements de platanes le long des departementales
trees = []                                       # x,z,h,r,sp,(rgb)
alley = np.zeros((N, N), bool)
def at(a, x, z): return a[min(max(int(round((z+HALF)*S)), 0), N-1), min(max(int(round((x+HALF)*S)), 0), N-1)]
def localmax(x, z, m):
    c, r, k = int(round((x+HALF)*S)), int(round((z+HALF)*S)), int(m*S)
    w = mnh[max(r-k, 0):r+k+1, max(c-k, 0):c+k+1]; return (float(np.percentile(w, 85)), float((w > 6).mean())) if w.size else (0, 0)
ALLEY = {'Avenue du Marechal Clausel', 'Avenue de la Gare', 'Avenue du Lauragais', "Route d'Auterive"}
aim, ad = mask()
taken = []
for r in roads:
    if r['name'] not in ALLEY or r['bridge'] or not r['num']: continue
    P = np.array([(p[0], p[2]) for p in r['pts']]); seg = np.hypot(*np.diff(P, axis=0).T); L = np.r_[0, np.cumsum(seg)]
    for side in (-1, 1):
        s = 3.0 if side > 0 else 7.0
        while s < L[-1]:
            i = min(np.searchsorted(L, s, 'right')-1, len(P)-2); u = (P[i+1]-P[i])/max(seg[i], 1e-6); q = P[i]+u*(s-L[i]); n = np.array([-u[1], u[0]])*side
            off = r['width']/2+1.7; x, z = q+n*off+u*rng.uniform(-.5, .5)
            step = 8.6
            if max(abs(x), abs(z)) < HALF-3 and at(dB, x, z) > 1.0:
                h, cov = localmax(*(q+n*(off+1.2)), 2.6)
                clash = any((x-a)**2+(z-b)**2 < 36 for a, b in taken) or at(dR, x, z) < .7
                if h > 10.5 and cov > .75 and not clash and at(inW, x, z) == 0:
                    trees.append([x, z, h+.4, min(rng.uniform(5.2, 6.3), at(dB, x, z)+1.5), PLA]); taken.append((x, z))
                    ad.ellipse([(x+HALF)*S-13, (z+HALF)*S-13, (x+HALF)*S+13, (z+HALF)*S+13], fill=1)
            s += step
alley = arr(aim)
print('platanes alignes', len(trees))

# ---- maxima locaux de canopee
pk = (sm == ndi.maximum_filter(sm, size=5)) & (sm > 1.1) & ~alley
r_, c_ = np.nonzero(pk); hh = ndi.maximum_filter(chm, 3)[r_, c_]; o = np.argsort(-hh); r_, c_, hh = r_[o], c_[o], hh[o]
# faux arbres : bords de toit et objets sans feuillage sur l'orthophoto de juin 2025 (y compris arbres abattus depuis le LiDAR de 2022)
gf = ndi.uniform_filter(green.astype(np.float32), 7)[r_, c_]; edge = (dB[r_, c_] < 2.4) & (hh < 11) & (gf < .5); felled = gf < .06
print('faux arbres ecartes : bords de toit', int(edge.sum()), ', sans feuillage en 2025', int((felled & ~edge).sum()), 'sur', len(r_))
ok_ = ~(edge | felled); r_, c_, hh = r_[ok_], c_[ok_], hh[ok_]
R0 = np.where(hh > 6, 1.0+.165*hh, .75+.2*hh)
pts = np.c_[c_, r_]/S-HALF; kd = cKDTree(pts); dead = np.zeros(len(pts), bool); keep = []
for i in range(len(pts)):
    if dead[i]: continue
    keep.append(i)
    for j in kd.query_ball_point(pts[i], R0[i]*(1.05 if hh[i] < 12 else .95)):
        if j > i: dead[j] = True
print('maxima', len(pts), '->', len(keep))
lab = np.zeros((N, N), np.int32)
for n, i in enumerate(keep): lab[r_[i], c_[i]] = n+1
# bassins : plus proche sommet pondere par le rayon attendu (rapide), restreint a la canopee
ys, xs = np.nonzero((chm > 1.3) & ~alley); kk = cKDTree(pts[keep]); d, idx = kk.query(np.c_[xs, ys]/S-HALF, k=4)
Rk = R0[keep]; best = idx[np.arange(len(xs)), np.argmin(d/Rk[idx], 1)]; dmin = (d/Rk[idx]).min(1); ok = dmin < 1.7
hk = hh[keep]; ok &= chm[ys, xs] > hk[best]*.35
cnt = np.bincount(best[ok], minlength=len(keep)); area = cnt/S/S
col = np.stack([np.bincount(best[ok], rgb[ys[ok], xs[ok], k], minlength=len(keep)) for k in range(3)], -1)/np.maximum(cnt, 1)[:, None]
G = np.bincount(best[ok], green[ys[ok], xs[ok]], minlength=len(keep))/np.maximum(cnt, 1)
urb = ndi.uniform_filter(bld.astype(np.float32), 61) > .3; bare = ndi.uniform_filter((warm > 22).astype(np.float32), 41) > .6
forest = ndi.uniform_filter((chm > 4).astype(np.float32), 81) > .62
def place(x, z, h, r, big):
    """tronc hors chaussee, hors murs ; None si impossible"""
    for _ in range(5):
        i, j = min(max(int(round((z+HALF)*S)), 0), N-1), min(max(int(round((x+HALF)*S)), 0), N-1)
        if inW[i, j] > 0:                         # pied dans l'eau : ramene sur la berge
            a, b = wIdx[0][i, j], wIdx[1][i, j]; v = np.array([a-i, b-j], float); v /= np.hypot(*v)+1e-6; i, j = min(max(int(round(a+v[0])), 0), N-1), min(max(int(round(b+v[1])), 0), N-1)
        for dist, ind, lim, m in ((dB, dBi, .9, bld), (dR, dRi, 1.0 if big else .7, road)):
            if dist[i, j] < lim:
                if m[i, j]:                       # a l'interieur : cherche le point libre le plus proche
                    if m is bld or not big: return None
                    w = 12; a, b = max(i-w, 0), max(j-w, 0); fr = np.argwhere((dR[a:i+w+1, b:j+w+1] >= lim) & (dB[a:i+w+1, b:j+w+1] > .9))
                    if not len(fr): return None
                    q = fr[np.argmin(((fr-[i-a, j-b])**2).sum(1))]; i, j = q[0]+a, q[1]+b
                else:
                    v = np.array([i-ind[0][i, j], j-ind[1][i, j]], float); v /= np.hypot(*v)+1e-6; i, j = int(round(i+v[0]*lim*S)), int(round(j+v[1]*lim*S))
                i, j = min(max(i, 0), N-1), min(max(j, 0), N-1)
        x2, z2 = j/S-HALF, i/S-HALF
        if dB[i, j] >= .8 and dR[i, j] >= (.9 if big else .6) and not wat[i, j]: return (x, z) if abs(x2-x)+abs(z2-z) < .6 else (x2, z2)
        x, z = x2, z2
    return None
kO = cKDTree(np.array([e['pts'][0] for e in osm if e['tags'].get('natural') == 'tree']))
drop = dict(petit=0, couleur=0, place=0)
for n, i in enumerate(keep):
    x, z = pts[i]; h = float(hk[n]); a = area[n]; r = np.sqrt(a/np.pi)*1.08
    if a < .6 or (h > 7 and a < 2.5): drop['petit'] += 1; continue
    if (h < 6 and G[n] < .45) or (h < 12 and G[n] < .2): drop['couleur'] += 1; continue
    if (-41 < x < -24 and -189 < z < -179) or G[n] < .25 or (at(urb, x, z) and (G[n] < .62 or at(road, x, z) or at(dB, x, z) < 1.3 or (h < 8 and at(dB, x, z) < 2.6 and at(dR, x, z) < 2.6))) or (h < 9 and at(road, x, z)) or (h < 3 and at(bare, x, z)): drop['couleur'] += 1; continue
    if (at(park, x, z) and h < 2.6) or (at(pitch, x, z) and h < 5) or (at(farm, x, z) and h < 2.2): drop['couleur'] += 1; continue
    q = place(x, z, h, r, h > 4.5)
    if q is None: drop['place'] += 1; continue
    x, z = q; r = float(np.clip(r, .45+.05*h, .6+.33*h)); r = min(r, max(.5, at(dB, x, z)+.6)); R, Gc, B = col[n]; dark = (R+Gc+B)/3 < 62; slim = h/r; u = rng.random(); dw = at(dW, x, z); f = at(forest, x, z)
    if at(cem, x, z): sp = CYP if h > 2.2 else ARB
    elif h < 2.3: sp = ARB
    elif dw < 70 and (f or dw < 35):              # ripisylve
        sp = PEU if h > 21 and u < .62 else SAU if dw < 22 and h < 17 and u < .5 else CHE if u < .75 else ERA
        if h < 4: sp = ARB if u < .6 else SAU
    elif f or h > 17: sp = CHE if u < .72 else ERA
    elif slim > 4.0 and h > 3.2 and (dark or u < .5): sp = CYP
    elif h < 4.2: sp = FRU if u < .45 else ARB
    elif h < 6.5: sp = FRU if u < .5 else CHE if u < .68 else ERA if u < .85 else CYP if slim > 3 else ARB
    else: sp = PIN if (r > 2.6 and u < .13) else CED if (u < .24 and slim > 2) else ERA if u < .55 else CHE if u < .85 else PLA
    if h > 4 and kO.query((x, z))[0] < 5: sp = PLA; r = max(r, 1.8)
    trees.append([x, z, h, r, sp, R, Gc, B])
print('rejets', drop)
# ---- arbres OSM absents du LiDAR (plantations recentes)
kd = cKDTree(np.array([t[:2] for t in trees])); add = 0
osmT = [e['pts'][0] for e in osm if e['tags'].get('natural') == 'tree']
for e in osm:
    if e['tags'].get('natural') == 'tree_row':
        for a, b in zip(e['pts'], e['pts'][1:]):
            k = max(1, int(np.hypot(b[0]-a[0], b[1]-a[1])/7)); osmT += [(a[0]+(b[0]-a[0])*i/k, a[1]+(b[1]-a[1])*i/k) for i in range(k+1)]
for x, z in osmT:
    dd, k = kd.query((x, z))
    if dd > max(2.4, trees[k][3]*1.1):
        q = place(x, z, 5, 2, True)
        if q: trees.append([*q, max(3.6, min(9, localmax(x, z, 1)[0])) , 1.9, ERA if rng.random() < .6 else PLA]); add += 1
print('ajouts OSM', add)
# ---- du pont au rond-point de la gare, tous les arbres de bordure sont des platanes (connu sur place)
GARE = [((p[0], p[2]), (q[0], q[2])) for r in roads if r['num'] == 'D25' and not r['bridge'] and (r['name'] in ('Avenue de la Gare', 'Avenue du Marechal Clausel') or not r['name'] and [-911.3, 662.0] in ([p[0], p[2]] for p in (r['pts'][0], r['pts'][-1]))) for p, q in zip(r['pts'], r['pts'][1:])]
GA, GB = np.array([s[0] for s in GARE], float), np.array([s[1] for s in GARE], float); GV = GB-GA
for t in trees:
    if t[2] < 5: continue
    w = np.clip(((np.array(t[:2])-GA)*GV).sum(1)/np.maximum((GV**2).sum(1), 1e-9), 0, 1); d = np.hypot(*(np.array(t[:2])-GA-GV*w[:, None]).T).min()
    if d <= (12 if t[2] >= 15 else 10): t[4] = PLA
near = trees

# ---- bois lointains (BD TOPO, hors zone LiDAR)
far = []
FW, FS = 6000, 4                                 # 6 km, 4 m/px
fim = Image.new('L', (FW//FS, FW//FS)); fd = ImageDraw.Draw(fim); cod = {'Haie': 2, 'Bois': 1, 'Peupleraie': 4, 'Lande ligneuse': 5, 'Verger': 6, 'Forêt fermée de conifères': 7}
loc = lambda c: ((c[0]-E0+FW/2)/FS, (N0-c[1]+FW/2)/FS)
for f in json.load(open(f'{RAW}/zone_de_vegetation.json'))['features'] if isinstance(json.load(open(f'{RAW}/zone_de_vegetation.json')), dict) else json.load(open(f'{RAW}/zone_de_vegetation.json')):
    k = cod.get(f['properties']['nature'], 3)
    if f['properties']['nature'] == 'Vigne': continue
    g = f['geometry']
    for poly in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]):
        fd.polygon([loc(c) for c in poly[0]], fill=k)
        if k == 2: fd.line([loc(c) for c in poly[0]], fill=2, width=1)
        for hr in poly[1:]: fd.polygon([loc(c) for c in hr], fill=0)
fm = np.asarray(fim); of = np.asarray(Image.open(f'{RAW}/ortho_far.jpg').convert('RGB').resize((FW//FS, FW//FS), Image.LANCZOS)).astype(float)
print('surface lointaine ha', (fm > 0).sum()*FS*FS/1e4)
inner = ndi.distance_transform_edt(fm > 0)*FS
for step, lo, hi in ((9, 0, 1300), (14, 1300, 2000), (20, 2000, 2990)):
    g = np.arange(-hi, hi, step); X, Z = np.meshgrid(g, g); X = X+rng.uniform(-.42, .42, X.shape)*step; Z = Z+rng.uniform(-.42, .42, Z.shape)*step
    m = np.maximum(abs(X), abs(Z)); sel = (m >= max(lo, HALF+1)) & (m < hi)
    for x, z in zip(X[sel], Z[sel]):
        i, j = int((z+3000)/FS), int((x+3000)/FS); k = fm[i, j]
        if not k: continue
        if of[i, j, 1] < of[i, j, 0]-6: continue   # orthophoto brune : pas d'arbre
        big = step/9; edge = inner[i, j] < 10; h = rng.uniform(9, 17) if k in (1, 3) else rng.uniform(5, 11) if k == 2 else rng.uniform(16, 24) if k == 4 else rng.uniform(3, 6)
        r = (4.6 if k != 4 else 3.4)*big**.92*rng.uniform(.85, 1.2)*(.8 if k == 2 or edge else 1)
        far.append([x, z, h, r, PEU if k == 4 else ARB if k == 5 else FRU if k == 6 else CED if k == 7 else (CHE if rng.random() < .75 else ERA), *of[i, j]])
print('arbres proches', len(near), 'lointains', len(far))
def pack(T):
    b = bytearray()
    for t in T:
        c = t[5:8] if len(t) >= 8 else rgbs[min(max(int((t[1]+HALF)*S), 0), N-1), min(max(int((t[0]+HALF)*S), 0), N-1)]
        b += np.array([round(t[0]*10), round(t[1]*10)], '<i2').tobytes()+bytes([min(255, int(t[2]*5)), min(255, int(t[3]*20)), t[4], *[int(min(255, max(0, v))) for v in c[:3]]])
    return bytes(b)
open(f'{D}/vegetation_trees.bin', 'wb').write(pack(near)+pack(far))

# ---- haies : hauteur reelle, coupees aux chaussees et aux murs
HG = []
src = [(h['rings'][0], 1.3) for h in hedges]+[(e['pts'], 1.0) for e in osm if e['tags'].get('barrier') == 'hedge']
for pts_, w in src:
    cur = []
    def flush():
        if len(cur) > 2: HG.append(dict(w=w, p=[v for q in cur for v in q]))
        cur.clear()
    for a, b in zip(pts_, pts_[1:]):
        L = np.hypot(b[0]-a[0], b[1]-a[1]); k = max(1, int(round(L/1.6)))
        for i in range(k+(b is pts_[-1])):
            x, z = a[0]+(b[0]-a[0])*i/k, a[1]+(b[1]-a[1])*i/k
            if max(abs(x), abs(z)) > HALF-2 or at(dR, x, z) < w/2+.35 or at(dB, x, z) < w/2+.2 or at(inW, x, z) > 0: flush(); continue
            c, r = int((x+HALF)*S), int((z+HALF)*S); win = mnh[max(r-2, 0):r+3, max(c-2, 0):c+3]; h = float(np.percentile(win, 70))
            if h < .55: flush(); continue
            if h > 4.5: h = 1.5+rng.uniform(0, .7)      # sous une rangee d'arbres : sous-bois
            cur.append((round(x, 1), round(z, 1), round(min(h, 2.8), 1)))
    flush()
json.dump(HG, open(f'{D}/vegetation_hedges.json', 'w'), separators=(',', ':')); print('haies', len(HG), sum(len(h['p'])//3 for h in HG), 'points')

# ---- masque d'herbe 1 m : 0 rien, 90 pelouse, 170 pre, 255 berge/friche
free = (dR > .9) & (dB > .5) & (inW == 0) & ~park & ~pitch & ~bridge & ~cem
ge = ndi.uniform_filter(exg, 5); lu = ndi.uniform_filter(lum, 5); brown = warm > 24
v = np.zeros((N, N), np.uint8); base = free & (ge > .05+np.maximum(0, lu-80)*.0016) & ~brown & (lu > 40) & (lu < 150)
v[base & (mnh < 1.2)] = 90
v[base & (mnh > .12) & (mnh < 1.2)] = 170
v[free & (dW < 45) & (mnh < 1.2) & (ge > .01) & ((lu < 100) | (ge > .12))] = 255
v[free & (dR < 2.6) & (dR > .9) & (dB > 6) & (mnh < 1) & base] = 150        # bas-cotes
v[free & (chm > 4) & (mnh > 1.2)] = 120             # sous-bois clair
v[free & (chm > 4) & (dW < 60)] = 200
v[farm & (dR > 4)] = 0
g = ndi.median_filter(v[:N-1:2, :N-1:2], 3); Image.fromarray(g).save(f'{D}/vegetation_grass.png', optimize=True)
Image.fromarray(np.clip(rgbs[:N-1:4, :N-1:4], 0, 255).astype(np.uint8)).save(f'{D}/vegetation_tint.jpg', quality=82)
json.dump(dict(nNear=len(near), nFar=len(far), species=SP, grass=dict(n=2*HALF, step=1, half=HALF), tint=dict(n=HALF, step=2)), open(f'{D}/vegetation_meta.json', 'w'))
for f in sorted(os.listdir(D)):
    if f.startswith('vegetation_'): print(f, os.path.getsize(f'{D}/{f}')//1024, 'Ko')
cnts = np.bincount([t[4] for t in near], minlength=10); print({SP[i]: int(cnts[i]) for i in range(10)}, 'h', np.percentile([t[2] for t in near], [5, 25, 50, 75, 95]).round(1), 'r', np.percentile([t[3] for t in near], [5, 25, 50, 75, 95]).round(1))
if len(sys.argv) > 1:                            # controle visuel
    im = Image.blend(ortho, Image.new('RGB', ortho.size), .15).copy(); d = ImageDraw.Draw(im); C = ['#ffe000', '#60ff60', '#a0ffd0', '#00c000', '#00ffff', '#ff8000', '#ff60ff', '#d0d0ff', '#4080ff', '#ff4040']
    for t in near: x, z = (t[0]+HALF)*S, (t[1]+HALF)*S; q = t[3]*S; d.ellipse([x-q, z-q, x+q, z+q], outline=C[t[4]]); d.point([x, z], fill='white')
    for h in HG: p = h['p']; d.line([((p[i]+HALF)*S, (p[i+1]+HALF)*S) for i in range(0, len(p), 3)], fill='#ff0000', width=2)
    im.save(sys.argv[1]); Image.fromarray(g).save(sys.argv[1].replace('.png', '_g.png'))
