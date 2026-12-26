"""Matieres du sol en 2K : photographies CC0 (pipeline/raw/cc0, Poly Haven) retouchees et recalees, plus feuilles et fontes calculees.
Pour chaque couche : public/tex/ground_<nom>_c.webp (albedo, gamma 2) et _h.webp (relief en gris). La normale est recalculee au chargement depuis le relief
(ground_tex.js) : couleur et relief viennent toujours du meme champ. Echelles, profondeurs et moyennes : public/tex/ground_layers.json.
Trames communes de 1024 px (vagues, nuages, distances aux fissures) : public/tex/ground_noise.webp, 9 canaux gris empiles.
python pipeline/ground_detail.py [nom ...]   (sans nom : tout)"""
import os, sys, json
import numpy as np, cv2
from scipy.spatial import cKDTree
from PIL import Image
from ground_io import atomic
HERE = os.path.dirname(os.path.abspath(__file__)); RAW = f'{HERE}/raw/cc0'; OUT = f'{HERE}/../public/tex'; N = 2048
SIZE = {k: v['taille_m'][0] for k, v in json.load(open(f'{RAW}/index.json')).items()}
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def freq(n): fy, fx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing='ij'); return fx, fy, np.hypot(fx, fy)
FX, FY, FR = freq(N)
def low(a, sigma):
    """flou gaussien raccordable, sigma en pixels"""
    k = np.exp(-2 * (np.pi * sigma * FR / N) ** 2); f = lambda q: np.real(np.fft.ifft2(np.fft.fft2(q) * k)); return f(a) if a.ndim == 2 else np.stack([f(a[..., i]) for i in range(a.shape[2])], -1)
def noise(rng, lo, hi, p=1., n=N):
    fr = FR if n == N else freq(n)[2]; a = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * np.where((fr >= lo) & (fr <= hi), np.maximum(fr, 1) ** -p, 0))); return (a - a.mean()) / a.std()
lum = lambda c: c @ np.array([.2126, .7152, .0722])
def photo(name, keep):
    """albedo lineaire et relief en metres. Le relief est integre depuis la carte de normales (Poisson, FFT), donc exact aux petites echelles ;
    les ondulations plus longues que `keep` metres sont retirees."""
    im = lambda f: np.asarray(Image.open(f'{RAW}/{name}/{f}.jpg').convert('RGB')).astype(np.float64) / 255
    c = im('albedo') ** 2.2; n = im('normal') * 2 - 1; ao = im('arm')[..., 0]; z = np.maximum(n[..., 2], .25); gx, gy = -n[..., 0] / z, n[..., 1] / z; gx -= gx.mean(); gy -= gy.mean()
    w = 2 * np.pi / N; k2 = (FX ** 2 + FY ** 2) * w * w; k2[0, 0] = 1; H = (-1j * FX * w * np.fft.fft2(gx) - 1j * FY * w * np.fft.fft2(gy)) / k2; T = SIZE[name]
    H *= 1 - np.exp(-(FR / (T / keep)) ** 2); return c, np.real(np.fft.ifft2(H)) * T / N, ao
def heal(arrs, mask, shifts, soft=9):
    """remplace les zones masquees par la meme matiere prise ailleurs dans l'image (decalages essayes dans l'ordre), bords fondus"""
    todo = mask.astype(bool); wide = low(todo.astype(float), soft) > .12; out = [a.copy() for a in arrs]; left = wide.copy()
    for dy, dx in shifts:
        ok = left & ~np.roll(wide, (dy, dx), (0, 1))
        if not ok.any(): continue
        w = np.clip(low(ok.astype(float), soft) * 1.6 - .1, 0, 1) * np.where(np.roll(wide, (dy, dx), (0, 1)), 0, 1)
        for k, a in enumerate(arrs): r = np.roll(a, (dy, dx), (0, 1)); q = w if a.ndim == 2 else w[..., None]; out[k] = out[k] * (1 - q) + r * q
        left &= ~ok
    print('   reste', round(float(left.mean()) * 100, 3), '%'); return out
def flatten(c, sigma, k=.8):
    """retire les taches larges (elles sont rejouees en coordonnees du monde, sans repetition)"""
    m = c.mean((0, 1)); return c * (m / np.maximum(low(c, sigma), 1e-3)) ** k
def tone(c, target, sat=1., gain=1.):
    """moyenne exacte, saturation et contraste choisis"""
    l = lum(c)[..., None]; c = l + (c - l) * sat; m = c.mean((0, 1)); c = c / m; c = np.maximum(1 + (c - 1) * gain, .06); return np.clip(c / c.mean((0, 1)) * np.array(target), .002, .95)
META = {}
def save(name, c, h, tile, q=74, qh=84, lo=.15, hi=99.9, nrm=0):
    """nrm : qualite d'une carte de normales _n.webp (nx au-dessus de ny, en gris) pour les reliefs profonds et lisses, que 256 niveaux de hauteur rendraient en escalier"""
    k = N / tile; gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k / 2; nl = np.sqrt(1 + gx ** 2 + gy ** 2); NM = (np.clip(np.concatenate([.5 - .5 * gx / nl, .5 - .5 * gy / nl]), 0, 1) * 255 + .5).astype(np.uint8)
    a, b = np.percentile(h, [lo, hi]); u = np.clip((h - a) / (b - a), 0, 1); C = (np.sqrt(np.clip(c, 0, 1)) * 255 + .5).astype(np.uint8); H = (u * 255 + .5).astype(np.uint8); sz = []
    for s, im, k in (('c', Image.fromarray(C), q), ('h', Image.fromarray(H), qh), *([('n', Image.fromarray(NM), nrm)] if nrm else [])): f = f'{OUT}/ground_{name}_{s}.webp'; atomic(f, lambda t: im.save(t, 'WEBP', quality=k, method=6)); sz.append(os.path.getsize(f) // 1024)
    META[name] = dict(tile=round(float(tile), 3), depth=round(float(b - a), 4), mean=round(float(lum(c).mean()), 4), hmean=round(float(u.mean()), 3), n=int(nrm > 0), rgb=[round(float(v), 4) for v in np.clip(c, 0, 1).mean((0, 1))]); print(name, META[name], sz, 'Ko', flush=True)
SH = [(0, 520), (0, -560), (330, 700), (610, -430), (-420, 390), (840, 260), (-700, -640), (470, 940), (150, -880), (930, 620)]
SHN = [(int(a), int(b)) for a, b in np.random.default_rng(3).integers(-N // 2, N // 2, (60, 2))]
GREY = (.112, .109, .103)

def enrobe():
    c, h, ao = photo('asphalt_02', .12); cr = low((h < np.percentile(h, 1.2)).astype(float), 7) > .16; cr = low(cr.astype(float), 10) > .10; L = low(lum(c), 5); cr |= low((L < np.median(L) * .60).astype(float), 8) > .10
    c2, h2 = heal([c, h], cr, SH + SHN); save('enrobe', tone(flatten(c2, 60), GREY, .55, 1.05), h2, SIZE['asphalt_02'], 72, 82)
def fissure():
    c, h, ao = photo('asphalt_02', .5); save('fissure', tone(flatten(c, 160, .6), GREY, .55, 1.05), h, SIZE['asphalt_02'], 66, 76, .05)
def fin():
    c, h, ao = photo('asphalt_01', .08); save('fin', tone(flatten(c, 60), (.150, .147, .140), .30, 1.9), h, SIZE['asphalt_01'], 74, 82)
def sable():
    c, h, ao = photo('gravelly_sand', .14); save('sable', tone(flatten(c, 80), (.300, .245, .170), .50, 1.1), h, SIZE['gravelly_sand'], 72, 82)
def galets():
    c, h, ao = photo('ganges_river_pebbles', .5); c = c / (.45 + .55 * ao[..., None]); save('galets', tone(flatten(c, 200, .5), (.235, .208, .172), .85), h, SIZE['ganges_river_pebbles'], 76, 86, nrm=80)
def herbe():
    c, h, ao = photo('leafy_grass', .2); r, g, b = [c[..., i] for i in range(3)]; red = ss(1.02, 1.35, r / np.maximum(g, 1e-3)); L = lum(c)[..., None]      # les feuilles rousses deviennent brins secs et terre
    dry = L * np.array([1.12, 1.0, .52]); green = c * np.array([.72, 1.0, .62]); c = green * (1 - red[..., None]) + dry * red[..., None] * .62; c = c * (.55 + .45 * ao[..., None]) * 1.2; save('herbe', tone(flatten(c, 90), (.092, .118, .034), 1.0, 1.0), h, SIZE['leafy_grass'], 72, 82)
def paves():
    c, h, ao = photo('rock_tile_floor', .7); save('paves', tone(flatten(c, 260, .5), (.270, .243, .205), .8, .92), h, SIZE['rock_tile_floor'], 74, 86, nrm=74)
def pierre():
    c, h, ao = photo('rock_tile_floor', .09); hh = np.asarray(Image.open(f'{RAW}/rock_tile_floor/height.jpg').convert('L')) / 255.; j = low(hh, 3) < low(hh, 90) - .085; j = low(j.astype(float), 12) > .10
    c2, h2 = heal([c, h], j, SHN, 14); save('pierre', tone(flatten(c2, 70), (.330, .300, .250), .7, .62), h2, SIZE['rock_tile_floor'], 74, 84, nrm=72)
def bois():
    c, h, ao = photo('weathered_brown_planks', .5); g = noise(np.random.default_rng(5), 2, 30, 1.2) * .06      # bois expose aux intemperies : gris argente, un reste de brun
    c = np.rot90(c); h = np.rot90(h); save('bois', tone(flatten(c, 200, .6), (.235, .212, .180), .34, 1.15) * (1 + g)[..., None], h, SIZE['weathered_brown_planks'], 82, 88, nrm=78)
def brique():
    c, h, ao = photo('brick_wall_006', .4); save('brique', tone(flatten(c, 260, .6), (.350, .178, .112), .82, 1.0), h, SIZE['brick_wall_006'], 76, 86, nrm=76)
def moellon():
    c, h, ao = photo('stone_wall', .8); save('moellon', tone(flatten(c, 260, .6), (.330, .285, .215), .85), h, SIZE['stone_wall'], 72, 84, nrm=76)

def feuilles():
    """feuilles mortes, brindilles et poussiere des caniveaux : relief nul = rien (tuile de 1,2 m)"""
    rng = np.random.default_rng(11); K = 2; T = 1.2; px = N * K / T; H = np.zeros((N * K, N * K), np.float32); C = np.zeros((N * K, N * K, 3), np.float32); C[:] = (.16, .125, .085)
    P = np.array([[.36, .22, .075], [.42, .27, .10], [.27, .150, .065], [.19, .115, .062], [.33, .28, .10], [.24, .20, .10], [.45, .33, .17]])
    def shape(kind, L):
        t = np.linspace(0, 1, 40)
        if kind == 0: w = .26 * np.sin(np.pi * t ** .8) ** .9 * (1 + .05 * np.sin(t * 60)); return np.r_[np.c_[t - .5, w], np.c_[t[::-1] - .5, -w[::-1]]] * L       # ovale (charme, tilleul)
        a = np.linspace(-2.75, 2.75, 121); r = .20 + .34 * np.abs(np.cos(a * 1.25)) ** 1.6 * (1 - .22 * np.abs(a) / 2.75) + .035 * np.abs(((a * 5.7) % 1) - .5); return np.c_[np.cos(a) * r, np.sin(a) * r] * L * 1.05      # platane, cinq lobes
    for k in range(560):
        kind = int(rng.random() < .55); L = (rng.uniform(.045, .075) if kind == 0 else rng.uniform(.07, .13)) * px; a = rng.random() * 6.2832; sh = shape(kind, L) * [1, rng.uniform(.6, 1)]; o = rng.random(2) * N * K; R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]); q = sh @ R.T; m = int(np.abs(q).max()) + 4
        M = np.zeros((2 * m, 2 * m), np.uint8); cv2.fillPoly(M, [np.round((q + m) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4); M = M / 255.; yy, xx = np.mgrid[-m:m, -m:m]; u, v = xx * np.cos(a) + yy * np.sin(a), -xx * np.sin(a) + yy * np.cos(a)
        vein = np.exp(-(v / (L * .012)) ** 2); side = np.abs(((np.abs(v) * .9 - u) / (L * .11)) % 1 - .5); vein = np.maximum(vein, ss(.10, .0, side) * .5); curl = (v / (L * .3)) ** 2 * rng.uniform(.1, .7) + (u / (L * .5)) ** 2 * rng.uniform(0, .5)
        hh = (.42 + .25 * rng.random() + .33 * np.clip(curl, 0, 1) + .05 * vein) * (M > .5); col = P[rng.integers(len(P))] * rng.uniform(.65, 1.1); cc = col[None, None] * (1 + .30 * vein[..., None] - .25 * np.clip(curl, 0, 1)[..., None]) * (1 + .12 * cv2.GaussianBlur(rng.standard_normal((2 * m, 2 * m)), (0, 0), 6)[..., None] * 6)
        ys, xs = (np.arange(-m, m) + int(o[1])) % (N * K), (np.arange(-m, m) + int(o[0])) % (N * K); ix = np.ix_(ys, xs); top = hh > H[ix] * .8; keep = (M > .5) & top; A = H[ix]; A[keep] = hh[keep]; H[ix] = A; B = C[ix]; B[keep] = cc[keep]; C[ix] = B
    for k in range(260):                                                                        # brindilles et petiolesh
        L = rng.uniform(.015, .07) * px; a = rng.random() * 6.2832; o = rng.random(2) * N * K; b = a + rng.uniform(-.5, .5); w = int(rng.integers(3, 9)); p = np.array([o, o + L * .5 * np.array([np.cos(a), np.sin(a)]), o + L * .5 * np.array([np.cos(a) + np.cos(b), np.sin(a) + np.sin(b)])]); col = [float(v) for v in np.array([.20, .145, .095]) * rng.uniform(.6, 1.3)]
        for ox in (0, N * K, -N * K):
            for oy in (0, N * K, -N * K): z = [np.round(p + (ox, oy)).astype(np.int32)]; cv2.polylines(H, z, False, .5, w, cv2.LINE_AA); cv2.polylines(C, z, False, col, w, cv2.LINE_AA)
    H = cv2.resize(H, (N, N), interpolation=cv2.INTER_AREA); C = cv2.resize(C, (N, N), interpolation=cv2.INTER_AREA); a = f'feuilles'; save(a, C.astype(np.float64), H.astype(np.float64) * .02, T, 72, 80, 0, 100)
def fonte():
    """planche 2 x 2 de fontes : tampon rond, grille d'avaloir, chambre carree, bouche a cle. Relief seul, la couleur suit l'usure des reliefs."""
    n = N // 2; K = 2; m = n * K; rng = np.random.default_rng(4); y, x = (np.mgrid[0:m, 0:m] + .5) / m * 2 - 1; r = np.hypot(x, y); an = np.arctan2(y, x); T = []
    st = lambda a, w=.006: ss(-w, w, a)                                                          # bord net avec un petit chanfrein
    # tampon rond : cadre, jeu, anneau, losanges en relief, deux trous de levage
    h = np.where(r < .985, .55, 0.) * 1.; gap = st(.012 - np.abs(r - .865)); h = h * (1 - gap); inn = r < .845; u, v = (x + y) / .115, (x - y) / .115; cell = np.maximum(np.abs(u % 1 - .5), np.abs(v % 1 - .5)); los = st(.33 - cell, .03); h += .32 * los * inn * (r < .74) * (r > .27); h += .30 * st(.022 - np.abs(r - .795)) + .3 * st(.018 - np.abs(r - .245)) + .26 * st(.12 - r, .01)
    h += .25 * st(.05 - np.abs(r - .925)) * (np.abs((an / (2 * np.pi) * 36) % 1 - .5) < .33)
    for s in (-1, 1): h *= 1 - st(.030 - np.hypot(np.maximum(np.abs(x - s * .56) - .03, 0), y), .008)
    T.append(h)
    # grille d'avaloir 50 cm : cadre, barreaux inclines, fond noir
    f = np.maximum(np.abs(x), np.abs(y)); h = st(.985 - f) * .75; op = (f < .86); b = (y + 0) / .148; bar = st(np.abs(b % 1 - .5) - .20, .02); rib = st(.045 - np.abs(np.abs(x) - .29), .01); h = np.where(op, .95 * np.maximum(bar * .9, rib), h); h *= 1 - st(.010 - np.abs(f - .90)); T.append(h)
    # chambre a deux vantaux : damier de barrettes
    h = st(.985 - f) * .5; h *= 1 - st(.011 - np.abs(f - .91)); h *= 1 - st(.010 - np.abs(x)) * (f < .91); i, j = np.floor(x / .1), np.floor(y / .1); px_, py_ = x / .1 % 1 - .5, y / .1 % 1 - .5; sw = (i + j) % 2 == 0; A, B = np.where(sw, px_, py_), np.where(sw, py_, px_); h += .38 * st(.36 - np.maximum(np.abs(A), np.abs(B) * 3.0), .05) * (f < .86) * (np.abs(x) > .05)
    for s in (-1, 1): h *= 1 - st(.035 - np.maximum(np.abs(x - s * .12), np.abs(y) * .5), .01)
    T.append(h)
    # bouche a cle : octogone, couvercle rond
    oc = np.maximum(np.maximum(np.abs(x), np.abs(y)), (np.abs(x) + np.abs(y)) * .7071); h = st(.97 - oc) * .55; h *= 1 - st(.03 - np.abs(r - .62), .01); h += .3 * st(.05 - np.abs(r - .5), .02) + .3 * st(.05 - np.abs(x), .02) * (r < .4); T.append(h)
    im = np.concatenate([np.concatenate(T[:2], 1), np.concatenate(T[2:], 1)], 0); im = cv2.resize(im.astype(np.float32), (N, N), interpolation=cv2.INTER_AREA).astype(np.float64); im = cv2.GaussianBlur(im, (0, 0), .9); im = im * (1 + .02 * noise(rng, 60, 600, .4)); up = np.clip(im / .85, 0, 1)
    rust = .5 + .5 * np.tanh(noise(rng, 3, 200, 1.1)); c = np.array([.060, .050, .044])[None, None] * (1 - rust[..., None]) + np.array([.115, .062, .038])[None, None] * rust[..., None]; c = c * (.35 + .65 * up[..., None]) + np.array([.085, .080, .075])[None, None] * ss(.75, 1, up)[..., None]; save('fonte', c, im * .012, 1., 78, 86, 0, 100)

def trames():
    """9 canaux de 1024 px : vagues (nx, ny, albedo) ; nuages, veines, taches ; distances a une fissure, a un colmatage, au bord d'une ecaille de faiencage (0..10 cm sur 6 m)"""
    n = 1024; rng = np.random.default_rng(7); fx, fy, fr = freq(n); ani = np.exp(-(np.abs(np.arctan2(fy, np.abs(fx) + 1e-6)) / .9) ** 2); out = []
    def nz(lo, hi, p, an=None): a = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * np.where((fr >= lo) & (fr <= hi), np.maximum(fr, 1) ** -p, 0) * (1 if an is None else an))); return (a - a.mean()) / a.std()
    h = nz(3, 60, 1.75, ani) + .55 * nz(6, 120, 1.5); gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 9, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 9; l = np.sqrt(gx ** 2 + gy ** 2 + 1); out += [.5 - .5 * gx / l, .5 - .5 * gy / l, .5 + nz(4, 50, 1.2) * .16]
    out += [.5 + nz(1, 90, 1.35) * .17, .5 + nz(2, 60, 1.6) * .17, .5 + nz(2, 200, 1.1) * .17]
    yy, xx = np.mgrid[0:n, 0:n] + .5; Q = np.stack([xx, yy], -1).reshape(-1, 2); wob = np.stack([nz(2, 40, 1.3), nz(2, 40, 1.3)], -1).reshape(-1, 2)
    def walk(p, a, L, wig, st=1.5):
        o = [np.array(p, float)]; a0 = a
        for k in range(int(L / st)): a += rng.normal() * wig + (a0 - a) * .035; o.append(o[-1] + st * np.array([np.cos(a), np.sin(a)]))
        return o, a
    fine = []
    for k in range(9):
        a0 = rng.random() * 6.28; w, a = walk(rng.random(2) * n, a0, rng.uniform(180, 620), .20); fine += w
        for b in range(int(rng.integers(1, 4))): i = int(rng.integers(5, len(w) - 1)); fine += walk(w[i], a0 + rng.choice([-1, 1]) * rng.uniform(.6, 1.3), rng.uniform(40, 170), .22)[0]
    seal = []
    for k in range(4): seal += walk(rng.random(2) * n, rng.random() * 6.28, rng.uniform(350, 900), .045)[0]
    dist = lambda pts, w: cKDTree(np.array(pts) % n, boxsize=n).query((Q + wob * w) % n, 1, workers=-1)[0].reshape(n, n) * 6 / n
    out += [dist(fine, 1.2) / .1, dist(seal, 2.5) / .1]; g = 74; c = (np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1).reshape(-1, 2) + .5 + (rng.random((g * g, 2)) - .5) * .85) * n / g; d, _ = cKDTree(c % n, boxsize=n).query((Q + wob * 2.5) % n, 2, workers=-1); out.append(((d[:, 1] - d[:, 0]) / 2).reshape(n, n) * 6 / n / .05)
    im = (np.clip(np.concatenate(out), 0, 1) * 255 + .5).astype(np.uint8); f = f'{OUT}/ground_noise.webp'; atomic(f, lambda t: Image.fromarray(im).save(t, 'WEBP', quality=90, method=6)); print('trames', im.shape, os.path.getsize(f) // 1024, 'Ko')

ORDER = ['enrobe', 'fissure', 'fin', 'sable', 'galets', 'herbe', 'paves', 'pierre', 'bois', 'brique', 'moellon', 'feuilles', 'fonte']      # indices de couche dans ground_tex.js
if __name__ == '__main__':
    f = f'{OUT}/ground_layers.json'; old = json.load(open(f)) if os.path.exists(f) else {}; todo = sys.argv[1:] or [*ORDER, 'trames']
    for n in todo: globals()[n]()
    META = {**{k: old[k] for k in ORDER if k in old}, **META}; atomic(f, lambda t: open(t, 'w').write(json.dumps({k: META[k] for k in ORDER if k in META}, indent=1)))
    print('total', sum(os.path.getsize(f'{OUT}/{g}') for g in os.listdir(OUT) if g.startswith('ground_') and g.endswith('.webp')) // 1024, 'Ko')
