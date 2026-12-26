"""Ecorces et parois de haie, raccordables -> public/tex/vegetation_ecorce_<nom>_{a,b}.webp   (tuile 1,1 x 2,2 m)
  a (1024 x 2048) : couleur sRGB + relief ; b (gris, mosaique 2 x 2 de plans 512 x 1024) : normale x, y, rugosite, occlusion.
Platane et chene : photographies Poly Haven CC0 (pipeline/raw/cc0), ombres cuites attenuees, teinte recalee. Autres : relief simule.
Parois de haie : rameaux des planches vegetation_<espece> empiles sur sept epaisseurs (lancer vegetation_tex.py avant)."""
import sys, os
import numpy as np, cv2
from PIL import Image
from scipy.spatial import cKDTree
H = os.path.dirname(os.path.abspath(__file__)); OUT = f'{H}/../public/tex'; RAW = f'{H}/raw/cc0'; W, HT = 1024, 2048; MX, MY = 1.1, 2.2
lin = lambda c: (np.asarray(c, np.float32)/255)**2.2
def gauss(a, s): return cv2.GaussianBlur(np.pad(a, [(200, 200), (200, 200)]+[(0, 0)]*(a.ndim-2), 'wrap'), (0, 0), s)[200:-200, 200:-200]
def fn(R, lx, ly, p=1.6):
    """bruit periodique, echelles en metres"""
    f = np.fft.rfft2(R.normal(size=(HT, W))); ky = np.fft.fftfreq(HT, 1/HT)[:, None]*ly/MY; kx = np.fft.rfftfreq(W, 1/W)[None]*lx/MX; k = np.hypot(kx, ky); a = np.fft.irfft2(f*(k > 0)/(1+k**2)**p, (HT, W)); return (a/a.std()).astype(np.float32)
Y, X = np.mgrid[0:HT, 0:W].astype(np.float32); X *= MX/W; Y *= MY/HT
def cells(R, n, st, wx, wy):
    """cellules allongees (etirement vertical st) : distance au bord, numero"""
    w = (MX*MY/(n*st))**.5; nx, ny = max(2, round(MX/w)), max(2, round(MY/(w*st))); g = np.stack(np.meshgrid(np.arange(nx), np.arange(ny)), -1).reshape(-1, 2).astype(float); g[:, 1] += (g[:, 0] % 2)*.5; p = ((g+.5+R.uniform(-.36, .36, g.shape))/[nx, ny]) % 1*[MX, MY]; n = len(p); q = np.concatenate([p+[i*MX, j*MY] for i in (-1, 0, 1) for j in (-1, 0, 1)]); d, i = cKDTree(q*[1, 1/st]).query(np.stack([(X+wx).ravel(), ((Y+wy)/st).ravel()], -1), k=2, workers=-1); return (d[:, 1]-d[:, 0]).reshape(HT, W).astype(np.float32), (i[:, 0] % n % 90).reshape(HT, W)
def out(name, col, h, rough, nr=None, ao=None):
    """col lineaire ; h en metres ; normale tiree du relief sauf si fournie"""
    px = MX/W
    if nr is None: gx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))/(2*px); gy = (np.roll(h, -1, 0)-np.roll(h, 1, 0))/(2*px); nr = np.dstack([-gx, gy, np.ones_like(h)]); nr /= np.linalg.norm(nr, axis=2, keepdims=True)
    if ao is None: ao = np.ones_like(h); 
    for s in (3, 9, 28): ao = ao*(1-.5*np.clip((gauss(h, s)-h)/(s*px*.8), 0, 1))
    hh = (h-np.percentile(h, .3))/max(1e-6, np.percentile(h, 99.7)-np.percentile(h, .3)); A = np.dstack([np.clip(col, 0, 1)**(1/2.2), np.clip(hh, 0, 1)]); fa, fb = f'{OUT}/vegetation_ecorce_{name}_a.webp', f'{OUT}/vegetation_ecorce_{name}_b.webp'
    Image.fromarray((A*255+.5).astype(np.uint8)).save(fa, quality=76, alpha_quality=50, method=5, exact=True)
    P = [cv2.resize(p.astype(np.float32), (W//2, HT//2), interpolation=cv2.INTER_AREA) for p in (nr[..., 0]*.5+.5, nr[..., 1]*.5+.5, np.broadcast_to(rough, h.shape), ao)]
    Image.fromarray(np.clip(np.vstack([np.hstack(P[:2]), np.hstack(P[2:])])*255+.5, 0, 255).astype(np.uint8)).convert('RGB').save(fb, quality=74, method=5); print(name, os.path.getsize(fa)//1024, os.path.getsize(fb)//1024, 'Ko   albedo', (col.mean((0, 1))**(1/2.2)*255).round(), flush=True)
def photo(name, src, tint, sat, flat, depth):
    rd = lambda k: cv2.resize(np.asarray(Image.open(f'{RAW}/{src}/{k}.jpg').convert('RGB'), np.float32)/255, (W, HT), interpolation=cv2.INTER_AREA)
    c = rd('albedo')**2.2; n = rd('normal')*2-1; arm = rd('arm'); h = rd('height')[..., 0]*depth; L = c@np.float32([.3, .55, .15]); g = gauss(L, 90); c = c*(L.mean()/np.maximum(g, .02))[..., None]**flat; c = c/np.maximum(arm[..., :1], .35)**.5      # grandes taches de lumiere et ombres cuites attenuees
    L = (c@np.float32([.3, .55, .15]))[..., None]; c = L+(c-L)*sat; c = c*lin(tint)/c.mean((0, 1)); n[..., :2] -= n[..., :2].mean((0, 1)); n[..., :2] -= gauss(n[..., :2], 60)*.7; n[..., 2] = np.sqrt(np.clip(1-(n[..., :2]**2).sum(-1), .05, 1)); out(name, c, h, arm[..., 1], n, arm[..., 0])
def crevasses(name, seed, n, st, depth, cols, furrow, cross=.3, fur=.010):
    R = np.random.default_rng(seed); wx = fn(R, .16, .30)*.011+fn(R, .03, .07)*.0036+fn(R, .008, .02)*.0009; wy = fn(R, .2, .2)*.05; e, i = cells(R, n, st, wx, wy); e2, _ = cells(R, n*3, st*.7, wx, wy)
    r = np.clip(e/(fur*np.clip(1+.55*fn(R, .09, .30), .25, 2.2)), 0, 1); top = 1-(1-r)**2.2; h = depth*top*(1+.22*fn(R, .05, .12))+depth*.20*np.clip(e2/.004, 0, 1)*r+depth*.10*fn(R, .008, .05)*r+.0006*fn(R, .003, .008)
    a, b, c = [lin(q) for q in cols]; k = np.clip(.5+.35*fn(R, .1, .3), 0, 1)[..., None]; col = a*(1-k)+b*k; l = np.clip(fn(R, .05, .07)*.9-1.0, 0, 1)[..., None]; col = col*(1-.7*l)+c*.7*l                       # lichens
    col = col*(1+.16*fn(R, .006, .03)+.10*fn(R, .002, .004))[..., None]*(.85+.3*R.random(90)[i])[..., None]; f = np.clip(1.15-r*1.25, 0, 1)[..., None]; col = col*(1-f)+lin(furrow)*f; out(name, col, h, .92-.06*r)
def pine():
    R = np.random.default_rng(5); wx = fn(R, .12, .12)*.012+fn(R, .02, .02)*.0022; wy = fn(R, .12, .12)*.02; e, i = cells(R, 150, 1.9, wx, wy); r = np.clip(e/.011, 0, 1); lv = np.zeros_like(e)
    for s, k in ((.045, 4), (.028, 6)): q = fn(R, s, s*1.6)*.55+R.random(90)[i]*1.5; lv += np.floor(q*k)/k; 
    h = .016*(1-(1-r)**2)+.0022*lv*r+.0005*fn(R, .004, .008); t = np.clip(.5+.32*lv+.25*fn(R, .05, .1), 0, 1)[..., None]; col = lin((112, 78, 60))*(1-t)+lin((150, 122, 104))*t; g = np.clip(fn(R, .08, .16)*.6, 0, 1)[..., None]; col = col*(1-g*.6)+lin((120, 112, 104))*g*.6
    col *= (1+.14*fn(R, .006, .012))[..., None]*(.82+.36*R.random(90)[i])[..., None]; f = np.clip(1.1-r*1.3, 0, 1)[..., None]; out('pin', col*(1-f)+lin((52, 38, 32))*f, h, .9)
def smooth(name, seed, cols, lent, crack):
    R = np.random.default_rng(seed); a, b, c = [lin(q) for q in cols]; k = np.clip(.5+.3*fn(R, .2, .25), 0, 1)[..., None]; col = (a*(1-k)+b*k)*(1+.08*fn(R, .01, .02)+.06*fn(R, .003, .003))[..., None]; h = .0016*fn(R, .06, .16)+.0003*fn(R, .004, .004); m = np.zeros((HT, W), np.float32)
    for _ in range(lent):
        x, y, l, w = R.random()*W, R.random()*HT, R.uniform(4, 26), R.uniform(1.2, 3.2)
        for ox in (-W, 0, W):
            for oy in (-HT, 0, HT):
                if -40 < x+ox < W+40 and -40 < y+oy < HT+40: cv2.ellipse(m, (int(x+ox), int(y+oy)), (int(l), max(1, int(w))), R.normal()*4, 0, 360, 1, -1, cv2.LINE_AA)
    m = gauss(m, 1.); h += .0011*m; col = col*(1-.45*m[..., None])+lin((92, 72, 54))*.45*m[..., None]
    if crack: wx = fn(R, .2, .4)*.02+fn(R, .03, .06)*.003; e, i = cells(R, crack, 5, wx, wx); q = np.clip(e/.0045, 0, 1)*1.; g = np.clip(fn(R, .25, .5)*.7+.45, 0, 1); f = (1-q)*g; h -= .005*f; col = col*(1-.75*f[..., None])
    l = np.clip(fn(R, .06, .08)*.9-.9, 0, 1)[..., None]; out(name, col*(1-.6*l)+c*.6*l, h, .84)
def hedge(name, src, scale, n, dark):
    """empile des rameaux tournes au hasard, du fond vers la surface"""
    R = np.random.default_rng(77); a = np.asarray(Image.open(f'{OUT}/vegetation_{src}_a.webp').convert('RGBA'), np.float32)/255; b = np.asarray(Image.open(f'{OUT}/vegetation_{src}_b.webp').convert('L'), np.float32)/255; q = lambda i, j: b[i*1024:(i+1)*1024, j*1024:(j+1)*1024]; pl = [cv2.resize(p, (2048, 2048)) for p in (q(0, 0), q(0, 1), q(1, 1))]
    P = 220; C = np.zeros((HT+2*P, W+2*P, 3), np.float32)+lin(dark)*.35; N = np.zeros_like(C); N[..., 2] = 1; Z = np.zeros(C.shape[:2], np.float32); O = np.zeros_like(Z)+.18; sz = int(scale/MX*W)
    tiles = []
    for t in range(2): s = np.s_[1024:2048, t*1024:(t+1)*1024]; tiles.append([cv2.resize(m[s], (sz, sz), interpolation=cv2.INTER_AREA) for m in (a, *pl)])
    for k in range(n):
        u = k/n; tl = tiles[R.integers(2)]; th = R.normal()*50+(0 if R.random() < .7 else 180); M = cv2.getRotationMatrix2D((sz/2, sz/2), th, 1.); w = [cv2.warpAffine(m, M, (sz, sz), borderValue=0) for m in tl]; al = np.clip((w[0][..., 3:]-.35)/.3, 0, 1); c = np.clip(w[0][..., :3], 0, 1)**2.2; ca, sa = np.cos(np.radians(th)), np.sin(np.radians(th)); nx, ny = w[1]*2-1, w[2]*2-1; tilt = R.normal(size=2)*.35
        nn = np.dstack([nx*ca-ny*sa+tilt[0], nx*sa+ny*ca+tilt[1], np.sqrt(np.clip(1-nx*nx-ny*ny, .05, 1))]); nn /= np.linalg.norm(nn, axis=2, keepdims=True); sh = .20+.80*u**1.3; g0 = max(3, int(np.sqrt(n*.35))); q0 = k < g0*2*g0//2; x, y = (int(((k % g0)+R.random())/g0*W) if q0 else int(R.random()*W))+P-sz//2, (int(((k//g0)+R.random())/max(1, g0*2*g0//2//g0)*HT) if q0 else int(R.random()*HT))+P-sz//2
        for ox in (-W, 0, W):
            for oy in (-HT, 0, HT):
                X0, Y0 = x+ox, y+oy
                if X0 < 0 or Y0 < 0 or X0+sz > C.shape[1] or Y0+sz > C.shape[0]: continue
                s = np.s_[Y0:Y0+sz, X0:X0+sz]; sd = cv2.GaussianBlur(al[..., 0], (0, 0), 9); O[s] *= 1-.10*sd; O[s] = O[s]*(1-al[..., 0])+sh*al[..., 0]*w[3]**.3; C[s] = C[s]*(1-al)+c*al; N[s] = N[s]*(1-al)+nn*al; Z[s] = Z[s]*(1-al[..., 0])+(u*.10+w[3]*.004)*al[..., 0]
    s = np.s_[P:-P, P:-P]; o = O[s]; out(name, C[s]*(.45+.55*o[..., None]), Z[s], .72, N[s]/np.maximum(np.linalg.norm(N[s], axis=2, keepdims=True), 1e-5), o)
ALL = dict(platane=lambda: photo('platane', 'japanese_sycamore', (164, 158, 136), .95, .35, .006), chene=lambda: photo('chene', 'jolcham_oak_bark_01', (112, 101, 88), .42, .75, .016),
    peuplier=lambda: crevasses('peuplier', 3, 95, 7, .022, [(134, 126, 112), (112, 104, 90), (150, 156, 128)], (54, 46, 38)), saule=lambda: crevasses('saule', 9, 170, 5, .014, [(122, 108, 88), (98, 86, 68), (142, 146, 104)], (48, 40, 32), fur=.008), pin=pine,
    lisse=lambda: smooth('lisse', 4, [(118, 104, 90), (136, 126, 112), (158, 162, 138)], 420, 26), tetard=lambda: smooth('tetard', 8, [(128, 120, 102), (150, 142, 124), (168, 170, 146)], 160, 70),
    haie_photinia=lambda: hedge('haie_photinia', 'photinia', .36, 300, (24, 30, 14)), haie_laurier=lambda: hedge('haie_laurier', 'laurier', .38, 300, (20, 28, 14)), haie_thuya=lambda: hedge('haie_thuya', 'thuya', .26, 700, (20, 26, 12)), haie_mixte=lambda: hedge('haie_mixte', 'arbuste', .34, 330, (24, 28, 14)))
if __name__ == '__main__':
    for n in sys.argv[1:] or ALL: ALL[n]()
