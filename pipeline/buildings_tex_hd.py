"""Matieres HD des facades. Sources : photos CC0 de pipeline/raw/cc0 (Poly Haven, voir index.json) + recettes procedurales.
Sorties public/tex/buildings_hd_<serie><n>_{c,n,h}.webp : c = albedo ; n = normale x | y (deux planches grises, sans perte de chroma) ;
h = hauteur | auxiliaire (demi-definition). Serie a : 2048 px, serie b : 1024 px. Assemblage en tableaux de textures : src/world/buildings_lib.js.
Usage : python pipeline/buildings_tex_hd.py [nom ...]"""
import os, sys, numpy as np, cv2
from PIL import Image
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); RAW = f'{R}/pipeline/raw/cc0'; OUT = f'{R}/public/tex'; PREV = os.environ.get('PREV'); rng = np.random.default_rng(31145)
F = np.float32
sm = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1)).astype(F)
C = lambda h: np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], F)/255
lin = lambda c: np.clip(c, 0, 1)**2.2
srgb = lambda c: np.clip(c, 0, 1)**(1/2.2)
mix = lambda a, b, t: a*(1-t[..., None])+b*t[..., None]
lum = lambda c: c@np.array([.3, .55, .15], F)
def blur(a, s, sy=None):
    """gaussienne periodique, par FFT"""
    if a.ndim == 3: return np.stack([blur(a[..., k], s, sy) for k in range(a.shape[2])], -1)
    h, w = a.shape; fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.rfftfreq(w)[None]; return np.fft.irfft2(np.fft.rfft2(a)*np.exp(-2*np.pi**2*((fx*s)**2+(fy*(sy or s))**2)), s=a.shape).astype(F)
def noise(n, s, sy=None, w=None): a = blur(rng.standard_normal((n, w or n)).astype(F), s, sy); return (a-a.mean())/a.std()
def fbm(n, s, o=4, g=.55, w=None): return sum(noise(n, max(.4, s/2**i), w=w)*g**i for i in range(o))/sum(g**i for i in range(o))
def load(name, n=2048, rot=False):
    """albedo lineaire, normale (repere image : y vers le haut), occlusion, rugosite, hauteur 0..1"""
    rd = lambda k, m='RGB': np.asarray(Image.open(f'{RAW}/{name}/{k}.jpg').convert(m), F)/255
    a, nr, arm, h = lin(rd('albedo')), rd('normal')*2-1, rd('arm'), rd('height', 'L')
    if rot: a, arm, h = (np.rot90(q).copy() for q in (a, arm, h)); nr = np.rot90(nr).copy(); nr = np.stack([-nr[..., 1], nr[..., 0], nr[..., 2]], -1)   # rotation directe de 90 degres
    if n != 2048: a, nr, arm, h = (cv2.resize(q, (n, n), interpolation=cv2.INTER_AREA) for q in (a, nr, arm, h))
    return a, nr[..., :2], arm[..., 0], arm[..., 1], h
def flat(a, s=220, k=.8, ao=None, kao=.45):
    """attenue les ombres cuites et les grandes taches : la variation a grande echelle vient du shader"""
    l = lum(a); g = blur(l, s); a = a*((l.mean()/g)**k)[..., None]
    if ao is not None: a = a/(np.clip(ao, .35, 1)**kao)[..., None]
    return a
def tone(a, target, sat=1., con=1.):
    """recale la teinte moyenne (hex sRGB), la saturation et le contraste, en lineaire"""
    l = lum(a)[..., None]; a = l+(a-l)*sat; m = a.mean((0, 1)); return np.clip(a/m, 1e-4, None)**con*lin(C(target))/np.mean(np.clip(a/m, 1e-4, None)**con, (0, 1))
def nrm(h, k):
    """normale d'un relief en pixels"""
    gx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*.5*k; gy = (np.roll(h, -1, 0)-np.roll(h, 1, 0))*.5*k; l = np.sqrt(gx*gx+gy*gy+1); return np.stack([-gx/l, gy/l], -1)
def stretch(h, a=.5, b=99.7): lo, hi = np.percentile(h, [a, b]); return np.clip((h-lo)/(hi-lo), 0, 1).astype(F)
size = 0; shown = []
def save(tag, col, n2, h, aux, q=(80, 78, 84)):
    global size; g8 = lambda x: (np.clip(x, 0, 1)*255+.5).astype(np.uint8); N = col.shape[0]; half = lambda x: cv2.resize(x.astype(F), (N//2, N//2), interpolation=cv2.INTER_AREA)
    ims = dict(c=Image.fromarray(g8(srgb(col))), n=Image.fromarray(g8(np.concatenate([n2[..., 0], n2[..., 1]], 1)*.5+.5)), h=Image.fromarray(g8(np.concatenate([half(h), half(aux)], 1))))
    t = [];
    for (k, im), qq in zip(ims.items(), q): p = f'{OUT}/buildings_hd_{tag}_{k}.webp'; im.save(p, quality=qq, method=5); t.append(os.path.getsize(p)); size += t[-1]
    print(tag, [round(x/1024) for x in t], 'Ko ; albedo', (srgb(col).mean((0, 1))*255).round(), flush=True); shown.append((tag, col, h, n2))
want = sys.argv[1:]; do = lambda n: not want or n in want

# ---------------------------------------------------------------- serie a : 2048 px
def brique():                                                    # 28 assises ; posee en 2,8 x 1,8 m : briques foraines de 34 x 6,4 cm
    a, n, ao, ro, h = load('medieval_red_brick'); h = h-blur(h, 90)*.85; h = stretch(h, 1, 99.5); a = flat(a, 160, .85, ao)
    joint = sm(.52, .34, h); a = tone(a, 'cda488', .60, .85); a = mix(a, a*.35+lin(C('dccab0'))*.62*(lum(a)/lum(blur(a, 6)))[..., None], joint*.75); return a, n, ao, ro, h
if do('a0') or do('a2'): BR = brique()
if do('a0'): a, n, ao, ro, h = BR; save('a0', a, n, h, ro)
if do('a1'):                                                     # brique ancienne, manques et eclats
    a, n, ao, ro, h = load('brick_wall_006'); a = flat(a, 200, .7, ao); a = tone(a, 'c69c84', .54, .82); a = mix(a, np.broadcast_to(a.mean((0, 1))*.62, a.shape), sm(.48, .30, h)*.75); h = np.maximum(h, .42+.3*(h-.42)); e = sm(1.1, 2.3, fbm(2048, 90))*.38; a = mix(a, lin(C('ddd2c2'))*(.85+.15*lum(a)/lum(a).mean())[..., None], e)     # efflorescences
    save('a1', a, n, np.clip((h-.3)/.62, 0, 1), ro)
def pebbles():
    """decoupe les galets de la photo : liste de (albedo, normale, hauteur, masque), grand axe a l'horizontale"""
    a, n, ao, ro, h = load('ganges_river_pebbles'); a = a/(np.clip(ao, .3, 1)**.6)[..., None]; g = cv2.GaussianBlur(h, (0, 0), 3); base = cv2.GaussianBlur(h, (0, 0), 60); fg = ((g-base) > .03).astype(np.uint8)
    d = cv2.distanceTransform(fg, cv2.DIST_L2, 5); pk = (d == cv2.dilate(d, np.ones((41, 41)))) & (d > 20); _, mk = cv2.connectedComponents(pk.astype(np.uint8)); mk = mk+1; mk[(fg == 0) & (mk == 1)] = 1; mk[(fg == 1) & (mk == 1)] = 0; e = cv2.cvtColor((np.clip(h, 0, 1)*255).astype(np.uint8), cv2.COLOR_GRAY2BGR); mk = cv2.watershed(e, mk.astype(np.int32)); out = []
    for k in range(2, mk.max()+1):
        m = (mk == k).astype(np.uint8); m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))); cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        if not cs: continue
        c = max(cs, key=cv2.contourArea); A = cv2.contourArea(c)
        if A < 2600 or len(c) < 20: continue
        hull = cv2.contourArea(cv2.convexHull(c)); (x, y), (w1, w2), ang = cv2.fitEllipse(c); ell = np.pi*w1*w2/4
        if A/hull < .93 or abs(A/ell-1) > .10 or max(w1, w2) > 300 or x < 6 or y < 6 or x > 2042 or y > 2042: continue
        big, sml = max(w1, w2), min(w1, w2); s = int(big*1.5)//2*2+8; rot = ang+90 if w2 >= w1 else ang; M = cv2.getRotationMatrix2D((x, y), rot, 1); M[:, 2] += [s/2-x, s/2-y]
        W = lambda q, i=cv2.INTER_CUBIC: cv2.warpAffine(q, M, (s, s), flags=i, borderMode=cv2.BORDER_REFLECT); full = np.zeros_like(m); cv2.drawContours(full, [cv2.convexHull(c)], -1, 1, -1); mm = W(full.astype(F), cv2.INTER_LINEAR); t = np.deg2rad(rot); nn = W(n); nn = np.stack([nn[..., 0]*np.cos(t)-nn[..., 1]*np.sin(t), nn[..., 0]*np.sin(t)+nn[..., 1]*np.cos(t)], -1); hh = W(h); hh = hh-np.percentile(hh[mm > .5], 4)
        out.append((W(a), nn, hh/max(.05, np.percentile(hh[mm > .5], 98)), mm, big, sml))
    print('galets decoupes', len(out), flush=True); return out
def galets():                                                    # 2,8 x 2,4 m : 4 bandes de 60 cm, deux assises de brique puis quatre lits
    N = 2048; PX, PY = N/2.8, N/2.4; P = pebbles(); a0, n0, ao0, ro0, h0 = load('white_plaster_02'); mo = tone(flat(a0, 120, .9), 'c6b696', .5, .8); col = mo.copy(); H = np.full((N, N), .10, F)+(stretch(h0-blur(h0, 40))-.5)*.10+.05*noise(N, 26); nn = n0*.8; mk = np.zeros((N, N), F); bh = N//4; ab = int(.129*PY)
    put = []
    for b in range(4):
        top, hb = b*bh+ab, (bh-ab)/4
        for r in range(4):
            x, x0 = 0., rng.uniform(0, 90); row = []
            while x < N:
                w = rng.uniform(.115, .195)*PX; row.append([x, w]); x += w*1.03
            f = N/x
            for x, w in row: put.append(((x*f+x0) % N, top+hb*(r+.5)+rng.uniform(-3, 3), w*f*1.0, hb*rng.uniform(.84, 1.0), (14 if (r+b) % 2 else -14)+rng.uniform(-9, 9)))
    for x, y, w, h, an in put:
        c = min((P[i] for i in rng.integers(0, len(P), 7)), key=lambda p: abs(p[4]/p[5]-w/h)*(1+rng.random())); s = c[3].shape[0]; S = int(max(w, h)*1.35)//2*2; fl = rng.integers(0, 4); sx, sy = w/c[4], h/c[5]; co, si = np.cos(np.deg2rad(an)), np.sin(np.deg2rad(an)); fx, fy = (-1 if fl & 1 else 1), (-1 if fl & 2 else 1)
        A = np.array([[co*sx*fx, si*sy*fy], [-si*sx*fx, co*sy*fy]]); M = np.c_[A, np.array([S/2, S/2])-A@np.array([s/2, s/2])].astype(F); W = lambda q: cv2.warpAffine(q, M, (S, S), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT); m = np.clip(cv2.GaussianBlur(W(c[3]), (0, 0), 1.6), 0, 1); hh = np.clip(W(c[2]), 0, 1.1); ca = np.clip(W(c[0]), 0, 1); cn = W(c[1]); cn = np.stack([cn[..., 0]*fx, cn[..., 1]*fy], -1); cn = np.stack([cn[..., 0]*co-cn[..., 1]*si, cn[..., 0]*si+cn[..., 1]*co], -1)
        g = np.sqrt(np.clip(1-((np.arange(S)-S/2)[None]/(w*.55))**2-((np.arange(S)-S/2)[:, None]/(h*.55))**2, 0, 1)); hh = (.22+.62*(.55*hh+.45*g))*sm(.25, .75, m)*rng.uniform(.88, 1.08); iy = (np.arange(S)+int(y-S/2)) % N; ix = (np.arange(S)+int(x-S/2)) % N; I = np.ix_(iy, ix); k = sm(-.02, .05, hh-H[I])*sm(.3, .7, m)
        lt = lum(ca)[m > .5].mean(); ca = ca*((lt**.55*.27**.45)/lt); col[I] = mix(col[I], ca, k); nn[I] = mix(nn[I], cn, k); H[I] = np.where(k > .02, H[I]*(1-k)+np.maximum(hh, H[I])*k, H[I]); mk[I] = np.maximum(mk[I]*(1-k), k)
    peb = mk > .5; m = col[peb].mean(0); col = np.where(peb[..., None], np.clip(lum(col)[..., None]+(col-lum(col)[..., None])*.42, 0, 1)/lum(m)*lum(lin(C('a89d88')))*np.array([1.07, 1, .88], F), col)
    dirt = np.clip(blur(H, 9)-H, 0, .3); col = col*(1-1.6*dirt)[..., None]; nn = nn*.75+nrm(blur(H, 1.2), 30)*.45
    # arases : deux assises completes de la couche brique (meme largeur de motif)
    a, n, ao, ro, h = BR; rows = 28; prof = blur(np.repeat(h.mean(1)[:, None], 8, 1), 3)[:, 0]; ph = min(range(74), key=lambda s: sum(prof[(s+int(k*N/rows)) % N] for k in range(rows))); hs = int(round(2*N/rows))
    for b in range(4):
        r0 = (ph+int((b*7+2)*N/rows)) % N; iy = (r0+np.arange(hs)) % N; sh = b*517; tk = lambda q: cv2.resize(np.roll(q[iy], sh, 1), (N, ab+10), interpolation=cv2.INTER_AREA); y0 = b*bh-5; Y = (y0+np.arange(ab+10)) % N; e = np.minimum(np.arange(ab+10), ab+9-np.arange(ab+10))[:, None]+noise(ab+10, 5, w=N)*1.6; k = sm(1, 6, e); hh = tk(h)*.52+.12; col[Y] = mix(col[Y], tk(a), k); nn[Y] = mix(nn[Y], tk(n), k); H[Y] = H[Y]*(1-k)+hh*k
    return col, nn, H
if do('a2'): col, nn, H = galets(); save('a2', col, nn, H, np.full_like(H, .8))
if do('a3'):                                                     # moellons calcaires
    a, n, ao, ro, h = load('stone_wall'); a = tone(flat(a, 170, .8, ao), 'c0b08f', .85, .95); save('a3', a, n, np.clip((h-.25)/.72, 0, 1), ro)
if do('a4'):                                                     # enduit taloche : neutre, teinte par la facade
    a, n, ao, ro, h = load('painted_plaster_wall'); a = tone(flat(a, 60, .75), 'eeeeee', .25, .9); save('a4', a, n*1.25, stretch(h-blur(h, 60)), ro, (72, 74, 80))
if do('a5'):                                                     # enduit ancien lepreux ; aux = taches (0 sain, 1 noirci)
    a, n, ao, ro, h = load('concrete_wall_003'); l = lum(a); t = sm(.42, .16, blur(l, 3)); a = flat(a, 300, .45); cl = np.median(a[lum(a) > np.percentile(lum(a), 65)], 0); a = a/cl; a = lum(a)[..., None]+(a-lum(a)[..., None])*.5; a = np.clip(a, 0, 1.25)**.62*.78; hh = h-blur(h, 70); g = np.clip(.5+hh*2.2-(l < .2)*0-t*.18, 0, 1); save('a5', a, n, g, t, (80, 78, 82))
if do('a6'):                                                     # enduit gratte a gros grain
    a, n, ao, ro, h = load('white_plaster_02'); a = tone(flat(a, 70, .9, ao, .3), 'ececec', .3, .8); save('a6', a, n*1.3, stretch(h-blur(h, 45)), ro, (72, 74, 80))
if do('a7'):                                                     # tuiles canal, neutres : la teinte vient de l'orthophoto
    a, n, ao, ro, h = load('clay_roof_tiles_02'); a = flat(a, 260, .6, ao, .35); a = tone(a, 'd2c8c0', .42, .78); li = sm(.9, 2., fbm(2048, 14, 4))*sm(.45, .75, h); a = mix(a, lin(C('c9c8ae'))*(.8+.1*noise(2048, 3))[..., None], li*.55); save('a7', a, n, stretch(h), li)
if do('a8'):                                                     # planches verticales ; aux = seuil d'ecaillage de la peinture
    a, n, ao, ro, h = load('weathered_brown_planks', rot=True); a = tone(flat(a, 200, .7, ao, .3), '9c8468', .8, .9); g = noise(2048, 1.6, 34); w = .5+.13*fbm(2048, 34, 5)+.09*g+.10*(lum(a)/lum(blur(a, 5))-1); save('a8', a, n, stretch(h-blur(h, 160)*.6), np.clip(w, 0, 1))

if do('b18'):                                                    # bois plein sans joint (0,96 x 1,8 m) : coeur de huit planches accolees, fondu de 14 px
    a, n, ao, ro, h = load('weathered_brown_planks', rot=True); a = tone(flat(a, 200, .7, ao, .3), '9c8468', .8, .9); w = np.clip(.5+.13*fbm(2048, 34, 5)+.09*noise(2048, 1.6, 34)+.10*(lum(a)/lum(blur(a, 5))-1), 0, 1); h = h-blur(h, 24); J = [81, 237, 394, 552, 710, 869, 1025, 1181]; W, f = 137, 14; k8 = []
    for q in (a, n, h[..., None], w[..., None]):
        o = np.zeros((2048, 8*W, q.shape[2]), F)
        for i, j in enumerate(J): s = q[:, j+10:j+10+W+f].copy(); s *= (sm(0, f, np.arange(W+f))*sm(W+f, W, np.arange(W+f)))[None, :, None] ; ix = (i*W+np.arange(W+f)) % (8*W); o[:, ix] += s
        k8.append(cv2.resize(o, (1024, 1024), interpolation=cv2.INTER_AREA))
    save('b18', k8[0], k8[1], np.clip(.5+k8[2]*2, 0, 1), k8[3], (80, 80, 84))
# ---------------------------------------------------------------- serie b : 1024 px, recettes procedurales, grain tire des photos
N = 1024; Y, X = np.mgrid[0:N, 0:N].astype(F); U, V = (X+.5)/N, (Y+.5)/N; K = N/512
W1 = np.ones((N, N, 3), F)
def grain(name):
    a, n, ao, ro, h = load(name, N); l = lum(flat(a, 40, 1)); return l/l.mean(), n
def cells(rows, cols, off, wx, wy): wv, wu = V+wy*.0016, U+wx*.0016; r = np.floor(wv*rows).astype(int) % rows; o = off[r]; c = np.floor((wu+o)*cols).astype(int) % cols; fy = (wv*rows) % 1; fx = ((wu+o)*cols) % 1; return r*100+c, np.minimum(fx, 1-fx)/cols, np.minimum(fy, 1-fy)/rows
def pick(ids, f): u, inv = np.unique(ids, return_inverse=True); return f(len(u))[inv.reshape(ids.shape)].astype(F)
def out(tag, c, h, r=.9, k=1., n=None): h = np.clip(h, 0, 1); save(tag, lin(np.clip(c, 0, 1)), np.clip(nrm(h, k*N/64)+(0 if n is None else n), -1, 1), h, np.broadcast_to(np.asarray(r, F), (N, N)), (78, 80, 84))
if not want or any(w[0] == 'b' and w != 'b18' for w in want):
    gp, npl = grain('white_plaster_02'); gw, nw = grain('weathered_brown_planks'); gs, ns = grain('painted_plaster_wall'); gt, nt = grain('concrete_wall_003'); woodn = noise(N, 1.2, 60); woodl = noise(N, 60, 1.2)
    # b0 parpaings (2,5 m : 12,5 rangs de 20 cm -> 12)
    i, dx, dy = cells(12, 5, (np.arange(12) % 2)*.1, noise(N, 30)*.4, noise(N, 30)*.4); m = sm(.0016, .0042, np.minimum(dx, dy)+noise(N, 3)*.0004); t = pick(i, lambda n: rng.standard_normal(n)); out('b0', W1*C('aaa79f')*((.90+.10*m+.035*t+.03*fbm(N, 40))*gp**1.3)[..., None], .35+.45*m+.10*(gp-1)*2, .95, 1, npl*1.2)
    # b1 tuiles romanes mecaniques (9 colonnes, 7 rangs)
    fu = (U*9) % 1; ku = np.floor(U*9).astype(int); cov = fu < .52; pr = np.where(cov, np.clip(np.sin(np.pi*np.clip(fu/.52, 0, 1)), 0, 1)**.8, .04+.05*np.cos((fu-.76)*2*np.pi)); vv = V*7; kv = np.floor(vv).astype(int) % 7; fv = vv % 1; lip = sm(0, .05, 1-fv); t = np.clip(pick(kv*20+ku, lambda n: rng.standard_normal(n)), -2, 2); h = .08+pr*.62+fv*.24*lip; sh = (.80+.22*pr)*(.66+.34*sm(0, .09, fv)); c = W1*((sh*(1+.07*t)*.93)*gt**.22)[..., None]*(1+t[..., None]*np.array([.008, 0, -.012], F)); out('b1', c, h, .85, 1.3, npl*.4)
    f = np.sin(U*2*np.pi*14); out('b2', W1*(.86*(1+.05*f+.025*fbm(N, 40)+.02*noise(N, 2, 120))-.10*sm(1.2, 2.4, fbm(N, 26)))[..., None], .5+.45*f, .5, .7)
    out('b3', W1*(.80*gp**2.4)[..., None], .5+(gp-1)*1.6, .97, .8, npl*1.4)
    out('b4', W1*(.94*gs**.55*(1+.012*fbm(N, 50)))[..., None], .5+(gs-1)*1.2, .8, .3, ns*.9)                                                                # lisse : beton, pierre peinte
    fu = (U*12) % 1; r = np.hypot((fu-.5)*2/.92, (1-V)/.86); o = sm(1.02, .95, r); inn = sm(.76, .68, r); c = W1*C('d9b295'); c = mix(c*.95, C('c47f5c')*(1+.1*rng.standard_normal(12)[np.floor(U*12).astype(int)])[..., None].astype(F), o); c = mix(c, C('3a2a22'), inn); out('b5', c*(gp**1.2)[..., None], .45+.5*o-.7*inn, .9, 1)
    out('b6', W1*(.92*(1+.012*fbm(N, 30)))[..., None], .5+.05*noise(N, 5), .38+.06*np.clip(fbm(N, 20), -1, 1), .12)                                         # metal peint, legere peau d'orange
    def boards(n, gap, gr, tv, dk, g): k = np.floor(V*n).astype(int) % n; f = (V*n) % 1; e = np.minimum(f, 1-f)/n; m = sm(.0004, gap, e); t = rng.standard_normal(n)[k].astype(F); return m, W1*((.92*(1+tv*t)*(1+gr*(g-1)))*(dk+(1-dk)*m))[..., None]
    m, c = boards(18, .0024, .5, .015, .55, 1+.06*woodl); out('b7', c, .2+.7*m+.03*woodl, .5, .8)                                                          # lames horizontales
    i, dx, dy = cells(12, 5, (np.arange(12) % 2)*.1, noise(N, 60)*.3, noise(N, 60)*.3); m = sm(.0012, .005, np.minimum(dx, dy)); out('b8', W1*(.94*(.86+.14*m)*gp**.35*(1-.10*sm(.9, 2.2, fbm(N, 36))))[..., None], .3+.5*m+(gp-1)*.3, .9, .8, npl*.4)
    f = (V*60) % 1; out('b9', W1*(.95*(.74+.26*sm(0, .22, f)*sm(1, .86, f)))[..., None], .2+.7*np.sin(np.pi*f), .42, .5)
    def planks(n, gw): f = (U*n) % 1; k = np.floor(U*n).astype(int); e = np.minimum(f, 1-f)/n; m = sm(.0006, .006, e); t = rng.standard_normal(n)[k].astype(F); return m, W1*(.93*(1+.03*t+gw*woodn)*(.5+.5*m))[..., None], .30+.40*m+.03*woodn
    def bar(h, c, v0, v1, u0=.03, u1=.97, z=.26): e = np.minimum(np.minimum(V-v0, v1-V), np.minimum(U-u0, u1-U)); m = sm(0, .005, e); s = sm(-.02, 0, e)*(1-m); return np.maximum(h, h*(1-m)+(.66+z*.9)*m), c*(1-.35*s)[..., None]*(1+.03*m)[..., None]
    m, c, h = planks(5, .035)
    for a, b in ((.13, .20), (.80, .87)): h, c = bar(h, c, a, b)
    out('b10', c, h, .62)
    sl = (V*30) % 1; ins = (U > .11) & (U < .89) & (((V > .06) & (V < .47)) | ((V > .53) & (V < .94))); out('b11', W1*(.93*np.where(ins, .42+.62*sl, 1+.02*woodn))[..., None], np.where(ins, .05+.6*sl, .8), .6)
    c = W1*(.93*(1+.025*woodn))[..., None]; h = np.full((N, N), .75, F)
    for u0, u1 in ((.1, .46), (.54, .9)):
        for v0, v1 in ((.07, .30), (.36, .64), (.70, .93)): e = np.minimum(np.minimum(V-v0, v1-V)*2, np.minimum(U-u0, u1-U)); m = sm(0, .014, e)-sm(.02, .048, e)*.7; h -= m*.5; c = c*(1-.3*np.exp(-((e-.006)/.008)**2))[..., None]
    c = c*(1-.55*np.exp(-(np.abs(U-.5)/.003)**2))[..., None]; k = np.hypot((U-.56)*.5, (V-.53))/.0137; c = mix(c, C('c9a24a'), sm(1.1, .8, k)); out('b12', c, h, .55)
    fv = (V*5) % 1; e = np.minimum(fv, 1-fv)/5; m = sm(.0016, .006, e); ee = np.minimum(np.minimum((U*8) % 1, 1-(U*8) % 1)/8, e); q = sm(.012, .018, ee)-sm(.024, .032, ee); out('b13', W1*(.93*(.5+.5*m-.07*q))[..., None], .3+.5*m-.3*q, .5)
    m, c, h = planks(12, .04); c = c*(1-.7*np.exp(-(np.abs(U-.5)/.004)**2))[..., None]
    for a, b in ((.1, .16), (.47, .53), (.84, .9)): h, c = bar(h, c, a, b, .01, .99, .2)
    out('b14', c, h, .75)
    # b15 pierre de taille d'encadrement : layage fin, coquilles, aretes adoucies (1,2 m : blocs de 40 x 30 cm)
    i, dx, dy = cells(4, 3, np.array([0, .5, .1, .6])/3, noise(N, 40)*.5, noise(N, 40)*.5); m = sm(.0012, .005, np.minimum(dx, dy)+noise(N, 4)*.0005); t = pick(i, lambda n: rng.standard_normal(n)); la = noise(N, 1.3, 9)*.5+noise(N, 9, 1.3)*.2; pit = sm(1.9, 2.6, noise(N, 2.2)); out('b15', W1*(.93*(1+.03*t+.025*fbm(N, 60, 5)+.012*la)*(.80+.20*m)*(1-.25*pit)*gt**.14)[..., None], .35+.45*m+.035*la-.25*pit, .88, .9, npl*.5)
    # b16 lames de persienne (8 lames de 4,5 cm = 36 cm)
    f = (V*8) % 1; prof = np.where(f < .80, f/.80, 0.); c = W1*(.95*(.34+.66*sm(.0, .34, f))*(1+.03*woodl))[..., None]; c = np.where((f > .82)[..., None], c*.5, c); out('b16', c, .06+.88*prof+.01*woodl, .6, .55)
    m, c = boards(20, .003, 1., .06, .5, gw*(1+.05*woodl)); out('b17', c, .2+.6*m+.05*woodl, .55, .8)
print('total', round(size/1048576, 1), 'Mo')
if PREV:
    im = Image.new('RGB', (4*520, len(shown)*520))
    for k, (t, c, h, n2) in enumerate(shown):
        g = lambda x: Image.fromarray((np.clip(x, 0, 1)*255).astype(np.uint8)); L = np.clip(n2[..., 0]*-.5+n2[..., 1]*.5+np.sqrt(np.clip(1-(n2**2).sum(-1), 0, 1))*.7, 0, 1.3); s = c.shape[0]//2
        for j, x in enumerate((g(srgb(c)).resize((516, 516), 3), g(srgb(c*L[..., None])).resize((516, 516), 3), g(srgb(c*L[..., None])[:s//2, :s//2]).resize((516, 516), 3), g(np.repeat(h[..., None], 3, 2)).resize((516, 516), 3))): im.paste(x, (j*520, k*520))
    im.save(PREV)
