"""Orthophoto -> albedo de sol : retire ombres portees, toits et couronnes d'arbres imprimes, neutralise la dominante.
Sorties : public/tex/ground_ortho_{r}_{c}.jpg (2048 px, HALF/2 m) et raw/ground_albedo.npy (4096 px sRGB, pour ground.py)."""
import os, json
import numpy as np, shapely
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter as gf, binary_dilation, zoom, map_coordinates
from fetch import RAW, HERE, HALF
from ground_io import atomic
from ground_parcel import LAWN
import ground_pcrs, ground_streets
Image.MAX_IMAGE_PIXELS = None
PUB = os.path.join(HERE, '..', 'public'); N = 8192; W = 4096; PX = 2 * HALF / W
load = lambda n: np.load(f'{RAW}/{n}.npy')
mns, mnt, mnh = load('mns_core'), load('mnt_core'), load('mnh_core')

def cast(H, az=150, el=63, reach=34):
    """ombre portee du MNS au moment de la prise de vue (soleil estime par correlation), grille 0,5 m"""
    a, t = np.radians(az), np.tan(np.radians(el)); dx, dz = np.sin(a), -np.cos(a); n = H.shape[0]; sh = np.zeros(H.shape, bool)
    for k in range(1, reach * 2):
        ox, oz = int(round(dx * k)), int(round(dz * k)); A = np.full(H.shape, -1e9, np.float32)
        ys, xs = slice(max(0, -oz), min(n, n - oz)), slice(max(0, -ox), min(n, n - ox))
        A[ys, xs] = H[ys.start + oz:ys.stop + oz, xs.start + ox:xs.stop + ox]; sh |= A - k * .5 * t > H + .5
    return sh
def up(a, n=W, order=1):
    c = (np.arange(n) + .5) * 2 * HALF / n * 2; g = np.meshgrid(c, c, indexing='ij'); return map_coordinates(a.astype(np.float32), g, order=order)
def pullpush(C, w):
    """remplit les pixels de poids nul depuis les voisins valides, sans couture"""
    if C.shape[0] <= 4: return C * w[..., None] + (1 - w[..., None]) * (C * w[..., None]).sum((0, 1)) / max(w.sum(), 1e-6)
    h = C.shape[0] // 2; r = lambda a: a.reshape(h, 2, h, 2, *a.shape[2:]).sum((1, 3))
    ws = r(w); cs = r(C * w[..., None]) / np.maximum(ws, 1e-6)[..., None]; low = pullpush(cs, np.minimum(ws, 1))
    big = np.repeat(np.repeat(low, 2, 0), 2, 1)
    for i in range(3): big[..., i] = gf(big[..., i], .9)
    return C * w[..., None] + big * (1 - w[..., None])

M = np.zeros((N, N, 3), np.uint8)
for r in range(4):
    for c in range(4): M[r*2048:(r+1)*2048, c*2048:(c+1)*2048] = np.asarray(Image.open(f'{RAW}/ortho_{r}_{c}.jpg').convert('RGB'))
low = np.asarray(Image.fromarray(M).resize((W, W), Image.BOX)).astype(np.float32) / 255; lin = low ** 2.2
# --- masques
P = lambda p: ((p[0] + HALF) / PX, (p[-1] + HALF) / PX)
B = Image.new('L', (W, W)); D = ImageDraw.Draw(B)
for b in json.load(open(f'{PUB}/data/buildings.json')): D.polygon([P(p) for p in b['ring']], fill=1)
it = lambda m: max(1, round(m / PX)); bat = binary_dilation(np.asarray(B) > 0, iterations=it(1.6))
hm = up(mnh); hi = binary_dilation(((hm > 1.1) & (lin[..., 1] > lin[..., 0] * 1.02)) | (hm > 4.5), iterations=it(.7))   # un champ brun haut de 2 m (mais) reste tel quel
wat = Image.new('L', (W, W)); D = ImageDraw.Draw(wat)
for q in json.load(open(f'{PUB}/data/water.json')):
    D.polygon([P(p) for p in q['rings'][0]], fill=1)
    for h in q['rings'][1:]: D.polygon([P(p) for p in h], fill=0)
wat = np.asarray(wat) > 0
sh = gf(up(cast(mns)), 1.0)
L = lin @ np.array([.3, .59, .11], np.float32)
# --- gain ombre -> soleil : mesure sur les chaussees
rd = Image.new('L', (W, W)); D = ImageDraw.Draw(rd)
for r in json.load(open(f'{PUB}/data/roads.json')):
    if (r['width'] or 0) >= 4: D.line([P(p) for p in r['pts']], fill=1, width=int(3 / PX))
rd = (np.asarray(rd) > 0) & ~hi
lit, dark = np.median(lin[rd & (sh < .05)], 0), np.median(lin[rd & (sh > .95)], 0)
print('chaussee soleil', lit, 'ombre', dark, 'gain', lit / dark)
gain = np.clip(lit / dark, 1, 6); wb = lit.mean() / lit                       # chaussee neutre
# une ombre calculee n'est retenue que si l'image y est effectivement sombre (le MNS et la photo n'ont pas la meme date)
rel = L / np.maximum(gf(np.where(sh < .3, L, 0), 25) / np.maximum(gf((sh < .3).astype(np.float32), 25), .02), 1e-3)
k = np.clip(sh * np.clip((.8 - rel) / .3, 0, 1), 0, 1)
fix = lin * (1 + (gain - 1) * k[..., None])
edge = np.abs(np.gradient(gf(k, 1.2))[0]) + np.abs(np.gradient(gf(k, 1.2))[1])
hedge = np.clip(1 - edge * 5, .0, 1)
w = np.where(bat | (hi & ~wat), 0, hedge * (1 - .6 * k)).astype(np.float32)
w[(fix[..., 2] > fix[..., 0] * wb[0] / wb[2] * 1.22) & (L > .05) & ~wat] = 0                # piscines, baches et voitures bleues ne bavent pas
w[(L < .012) & ~wat] = 0                                                         # noirs residuels (interieur des haies)
base = pullpush(fix, w)
# jardins : le vert est fane par la prise de vue ; couronnes et abords des maisons prennent la teinte d'herbe si le voisinage visible est vert
LAWNC = np.array([.125, .185, .062], np.float32) / wb; vis = (w > .35); gv = vis & (base[..., 1] * wb[1] > base[..., 0] * wb[0] * 1.02) & (base[..., 1] * wb[1] > base[..., 2] * wb[2] * 1.05)
dens = gf((np.asarray(B) > 0).astype(np.float32), 30 / PX); home = np.clip(dens * 14, 0, 1) * np.clip((.42 - dens) / .12, 0, 1); lg = gf(gv.astype(np.float32), 9 / PX) / np.maximum(gf(vis.astype(np.float32), 9 / PX), .02); fill = np.clip(1 - w / .35, 0, 1) * np.maximum(np.clip((lg - .08) / .3, 0, 1), gf((hi & ~bat).astype(np.float32), 1.5)) * .8 * home
base = base * (1 - fill[..., None]) + LAWNC * fill[..., None]
# sous-bois : loin de tout sol visible, teinte de litiere
far = gf((w > .3).astype(np.float32), 14); rs = np.random.default_rng(1); nz = sum(gf(rs.standard_normal((W // 4, W // 4)).astype(np.float32), q) * q for q in (2, 6, 16)); nz = np.repeat(np.repeat(nz / nz.std(), 4, 0), 4, 1)
m = np.clip(.5 + nz * .35, 0, 1)[..., None]; litter = np.array([.092, .082, .045], np.float32) * (1 - m) + np.array([.062, .082, .030], np.float32) * m
f = np.clip(1 - far * 5, 0, 1)[..., None] * .75 * (~bat[..., None]) * (~wat[..., None]); base = base * (1 - f) + litter * f
base *= wb; base[..., 1] = np.maximum(base[..., 1], np.minimum(base[..., 0], base[..., 2]) * .99)   # aucun sol n'est mauve ni bleu : reste de correction d'ombre
base[..., 2] = np.minimum(base[..., 2], np.maximum(base[..., 1] * .95 - np.maximum(base[..., 0] - base[..., 1], 0) * .6, base[..., 1] * .35)); nb = gf(bat.astype(np.float32), 6)[..., None] * (1 - np.clip(w, 0, 1)[..., None]) * .7; g_ = base.mean(2, keepdims=True); base = base * (1 - nb) + g_ * np.array([1.07, 1., .80], np.float32) * nb
# secteur bati : le PCRS 5 cm voit le sol sous les arbres nus et jusqu'au pied des murs
B2, w2, near, (PM, pk, pg) = ground_pcrs.ground(np.asarray(B) > 0, rd & ~bat, pullpush, lit * wb); near = near * ~wat; base = base * (1 - near[..., None]) + B2 * near[..., None]; w = w * (1 - near) + w2 * near
base = np.where(wat[..., None], lin * wb, base)
base[..., 0] = np.minimum(base[..., 0], base[..., 1] * 1.5); base[..., 2] = np.clip(base[..., 2], base[..., 1] * .42, base[..., 1] * .95)      # ni tole rouge, ni bache, ni bleu d'eau imprimes
# raccord avec le lointain (image d'origine) sur les 40 derniers metres
c = np.abs((np.arange(W) + .5) * PX - HALF); e = np.clip((HALF - np.maximum.outer(c, c)) / 40, 0, 1)[..., None]; base = base * e + lin * wb * (1 - e)
e = np.clip((base[..., 1] / np.maximum(base[..., 0], 1e-3) - .99) / .12, 0, 1) * np.clip((base[..., 1] / np.maximum(base[..., 2], 1e-3) - 1.02) / .12, 0, 1) * ~wat; base *= 1 + e[..., None] * np.array([-.12, .0, -.22], np.float32)
lp = Image.new('L', (W, W)); D = ImageDraw.Draw(lp); LAWN += [e['ring'] for e in ground_streets.load()['vert_public'] if e['nature'] == 'gazon']; [D.polygon([P(p) for p in g.exterior.coords], fill=1) for l in LAWN for g in [shapely.Polygon(l).buffer(0).buffer(.7)] if g.geom_type == 'Polygon']; lp = np.asarray(lp) > 0; nz2 = gf(np.random.default_rng(5).standard_normal((W, W)).astype(np.float32), 2.5) * 6; base[lp] = (LAWNC * wb)[None] * (1 + nz2[lp][:, None] * .16); w = np.where(lp, 0, w)
np.save(f'{RAW}/ground_seen.npy', (w * 255).astype(np.uint8)); np.save(f'{RAW}/ground_albedo.npy', (np.clip(base, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
json.dump([round(float(x), 4) for x in wb], open(f'{RAW}/ground_wb.json', 'w'))
# --- detail fin 8192 : rapport image/lowres la ou le sol est vraiment visible, bruit ailleurs
rng = np.random.default_rng(3); os.makedirs(f'{PUB}/tex', exist_ok=True)
for r in range(4):
    for c in range(4):
        s = (slice(r*1024, (r+1)*1024), slice(c*1024, (c+1)*1024)); b = np.repeat(np.repeat(base[s], 2, 0), 2, 1)
        for i in range(3): b[..., i] = gf(b[..., i], .7, mode='nearest')
        hr = (M[r*2048:(r+1)*2048, c*2048:(c+1)*2048].astype(np.float32) / 255) ** 2.2; lr = np.stack([gf(hr[..., i], 1.4, mode='nearest') for i in range(3)], -1)
        up2 = lambda q: np.repeat(np.repeat(q[s], 2, 0), 2, 1); hp = (PM[r*2048:(r+1)*2048, c*2048:(c+1)*2048].astype(np.float32) / 255) ** 2.2; lp2 = np.stack([gf(hp[..., i], 1.6, mode='nearest') for i in range(3)], -1); nr = up2(near)[..., None]
        ratio = np.clip((hr + .01) / (lr + .01), .6, 1.7) * (1 - nr) + np.clip((hp + .015) / (lp2 + .015), .78, 1.28) * nr; ww = np.repeat(np.repeat(w[s], 2, 0), 2, 1)[..., None]
        n = 1 + gf(rng.standard_normal((2048, 2048)).astype(np.float32), 1.5)[..., None] * .5
        out = np.clip(b * (ratio * ww + n * (1 - ww)), 0, 1) ** (1 / 2.2)
        im = Image.fromarray((out * 255 + .5).astype(np.uint8)); atomic(f'{PUB}/tex/ground_ortho_{r}_{c}.jpg', lambda t: im.save(t, quality=84))
Image.fromarray((np.clip(base, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).resize((2048, 2048)).save(f'{RAW}/ground_albedo_preview.jpg')
