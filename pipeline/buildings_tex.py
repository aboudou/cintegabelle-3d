"""Textures procedurales des batiments : 24 couches 512x512 empilees verticalement (bandes WebP).
buildings_alb.webp = albedo sRGB ; buildings_nrm.webp = normale xy + rugosite."""
import os, numpy as np
from PIL import Image
from scipy import ndimage as nd
N = 512; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'tex'); os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(31145); Y, X = np.mgrid[0:N, 0:N].astype(np.float32); U, V = (X+.5)/N, (Y+.5)/N       # V vers le bas
def noise(s, sy=None, seed=None):
    """bruit gaussien periodique, moyenne 0, ecart type 1"""
    n = nd.gaussian_filter((rng if seed is None else np.random.default_rng(seed)).standard_normal((N, N)), (sy or s, s), mode='wrap'); return ((n-n.mean())/n.std()).astype(np.float32)
def fbm(s, o=4, g=.55): return sum(noise(max(.4, s/2**i))*g**i for i in range(o))/sum(g**i for i in range(o))
sm = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
mix = lambda a, b, t: a*(1-t[..., None])+b*t[..., None]
C = lambda h: np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], np.float32)/255
layers = []
def add(col, h, rough, k=1.):
    """h : relief en pixels"""
    gx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*.5*k; gy = (np.roll(h, -1, 0)-np.roll(h, 1, 0))*.5*k; l = np.sqrt(gx*gx+gy*gy+1)
    layers.append((np.clip(col, 0, 1), np.stack([-gx/l*.5+.5, gy/l*.5+.5, np.clip(np.broadcast_to(rough, (N, N)), 0, 1)], -1)))
def cells(rows, cols, off, jx, jy, wx, wy):
    """appareil regle : renvoie id de brique, distance au joint (px)"""
    wv, wu = V+wy*.0016, U+wx*.0016; r = np.floor(wv*rows).astype(int) % rows; o = off[r]; c = np.floor((wu+o)*cols).astype(int) % cols
    fy = (wv*rows) % 1; fx = ((wu+o)*cols) % 1; dy = np.minimum(fy, 1-fy)*N/rows; dx = np.minimum(fx, 1-fx)*N/cols; return r*1000+c, dx, dy
def pick(ids, f): u, inv = np.unique(ids, return_inverse=True); return f(len(u))[inv.reshape(ids.shape)]
def brick(old):
    R, K = 40, 6; off = (np.arange(R) % 2)*.5/K+rng.uniform(-.03, .03, R); i, dx, dy = cells(R, K, off, 0, 0, noise(18), noise(22)*.8)
    e = np.minimum(dx, dy)+noise(2)*(.5 if old else .3); m = sm(1.1, 2.6, e); t = pick(i, lambda n: rng.random(n)); pal = np.stack([C(c) for c in ('bd8163', 'c78e6c', 'ad7156', 'cf9f7c', 'b9806a', 'd6ac88', '9f6650')])
    b = pal[pick(i, lambda n: rng.choice(7, n, p=[.24, .22, .14, .15, .13, .07, .05]))]*(.92+.16*t[..., None]); b = b*(1+.05*fbm(6)[..., None]); joint = C('cdb799')*(1+.05*noise(1.2)[..., None])
    h = m*2.1+noise(1.2)*.22*m+pick(i, lambda n: rng.uniform(-.4, .4, n))*m; c = mix(joint*.93, b, m)
    if old: s = sm(.2, 2.2, fbm(26)); c = mix(c, C('cdb99c')*(1+.06*noise(3)[..., None]), s*.38); h = h*(1-.6*s); d = sm(.9, 2., fbm(30)); c = mix(c, c*.68, d*.6)
    add(c, h, .9-.05*m)
brick(False); brick(True)                                                                                         # 0 1
def voro(px, py, ax, ay, rot=None):
    """distances aux 2 premiers germes, tore, metrique anisotrope"""
    d1 = np.full((N, N), 1e9, np.float32); d2 = d1.copy(); i1 = np.zeros((N, N), int)
    for k, (x, y) in enumerate(zip(px, py)):
        dx = (X-x+N/2) % N-N/2; dy = (Y-y+N/2) % N-N/2
        if rot is not None: c, s = np.cos(rot[k]), np.sin(rot[k]); dx, dy = dx*c+dy*s, -dx*s+dy*c
        d = np.hypot(dx/(ax if np.isscalar(ax) else ax[k]), dy/(ay if np.isscalar(ay) else ay[k])); n = d < d1; d2 = np.where(n, d1, np.minimum(d2, d)); i1[n] = k; d1 = np.minimum(d1, d)
    return i1, d1, d2
# 2 : lits de galets de l'Ariege entre arases de brique
bands = 4; bh = N/bands; px, py, ro, ax, ay = [], [], [], [], []
for b in range(bands):
    for r in range(3):
        n = 15; x0 = rng.uniform(0, N/n)
        for k in range(n): px.append(x0+k*N/n+rng.uniform(-3, 3)); py.append(b*bh+26+17+r*32+rng.uniform(-2, 2)); ro.append((.55 if (r+b) % 2 else -.55)+rng.uniform(-.2, .2)); ax.append(rng.uniform(17, 21)); ay.append(rng.uniform(10, 13.5))
i, d1, d2 = voro(px, py, np.array(ax), np.array(ay), ro); g = sm(1.02, .8, d1+noise(3)*.04); dome = np.sqrt(np.clip(1-d1**2, 0, 1)); pal = np.stack([C(c) for c in ('a59c8c', '8d8878', 'b7ab97', '9d8d79', '7f7c74', 'b99f86', 'c4bba9')]); st = pal[rng.integers(0, 7, len(px))][i]*(1+.07*fbm(4)[..., None])
col = mix(C('c9b797')*(1+.06*noise(1.5)[..., None]), st*(.75+.3*dome[..., None]), g); h = g*dome*7+noise(1)*.25
fy = (Y % bh); isb = fy < 26; r = np.floor(fy/13).astype(int)+(Y//bh).astype(int)*2; xo = (X+r*37) % N; k = np.floor(xo/(N/6)).astype(int); ex = np.minimum(xo % (N/6), N/6-xo % (N/6)); ey = np.minimum(fy % 13, 13-fy % 13); m = sm(1, 2.5, np.minimum(ex, ey)+noise(2)*.3)
bc = np.stack([C(c) for c in ('bd8163', 'c78e6c', 'ad7156', 'cf9f7c')])[pick(r*50+k, lambda n: rng.integers(0, 4, n))]*(1+.05*fbm(5)[..., None]); col = np.where(isb[..., None], mix(C('cdb799')*.95, bc, m), col); h = np.where(isb, m*2+3.2, h); add(col, h, .88, .8)
# 3 : moellons calcaires
px, py = [], []
for r in range(13):
    n = rng.integers(7, 11); x0 = rng.uniform(0, 60)
    for k in range(n): px.append((x0+k*N/n+rng.uniform(-10, 10)) % N); py.append((r+.5)*N/13+rng.uniform(-5, 5))
i, d1, d2 = voro(px, py, 1.75, 1); e = d2-d1+noise(2.5)*1.2; m = sm(1.5, 6, e); pal = np.stack([C(c) for c in ('c9bb9e', 'bcae92', 'd6cab0', 'ad9f86', 'c4b08f', 'b9a88f')]); st = pal[rng.integers(0, 6, len(px))][i]*(1+.07*fbm(8)[..., None])
add(mix(C('bfae90')*.9*(1+.05*noise(1.5)[..., None]), st, m), m*4+fbm(7)*.8*m+noise(1)*.2, .9, .9)
# 4 5 : enduits (teinte neutre, multipliee par la couleur du batiment)
f = fbm(1.6, 3); g = fbm(40); add(np.full((N, N, 3), .9, np.float32)*(1+.018*f+.02*g)[..., None], f*.15, .93)
f = fbm(2.6, 3); g = fbm(50, 5); c = np.full((N, N, 3), .88, np.float32)*(1+.03*f+.05*g)[..., None]; p = sm(1.5, 1.7, fbm(24, 5)); c = mix(c, C('b98b70')*(1+.08*noise(2)[..., None]), p*.75); w = fbm(30, 5); cr = np.exp(-(w/.012)**2)*sm(.2, .9, noise(40)); c = c*(1-.35*cr[..., None]); add(c, f*.2-p*1.5-cr*1., .95)
# 6 : parpaings   7 : bardage
i, dx, dy = cells(13, 5, (np.arange(13) % 2)*.1, 0, 0, noise(30)*.3, noise(30)*.3); m = sm(.8, 2.4, np.minimum(dx, dy)); add(np.full((N, N, 3), 1, np.float32)*C('aaa79f')*(.93+.07*m+.03*pick(i, lambda n: rng.standard_normal(n))+.05*noise(.8)+.03*fbm(20))[..., None], m*1.6+noise(.9)*.5, .95)
def planks(n, base, vert=True):
    A = U if vert else V; k = np.floor(A*n).astype(int); f = (A*n) % 1; e = np.minimum(f, 1-f)*N/n; m = sm(.6, 2, e); gr = noise(1, 40) if vert else noise(40, 1); t = rng.standard_normal(n)[k]; return base*(1+.05*t+.07*gr+.03*noise(12, 60))[..., None]*(.45+.55*m)[..., None], m*2+gr*.25
c, h = planks(14, C('9a8263')); add(c, h, .85)
# 8 : tuiles canal (12 colonnes, 7 rangs) ; relatif, teinte par l'orthophoto
def tiles(cols, rows, canal):
    fu = (U*cols) % 1; ku = np.floor(U*cols).astype(int); jit = rng.uniform(-.09, .09, (cols, 2)); H = 0
    if canal:
        a = np.abs(fu-.5)*2; cover = a < .62; prof = np.where(cover, np.sqrt(np.clip(1-(a/.66)**2, 0, 1))*9+3, 3.5*((a-.62)/.38)**0*(1-np.sqrt(np.clip(1-((1-a)/.45)**2, 0, 1)))*1.0)
    else: a = fu; cover = a < .5; prof = np.where(cover, np.clip(np.sin(np.pi*np.clip(a/.5, 0, 1)), 0, 1)**.8*6.5, .4*np.cos((a-.5)*2*np.pi)*0+.3)
    vv = V*rows+np.where(cover, jit[ku, 0], .5+jit[ku, 1] if canal else jit[ku, 0]*0); kv = np.floor(vv).astype(int) % rows; fv = vv % 1; tid = kv*100+ku*2+cover
    pal = rng.normal(0, 1, (4000, 3)); t = pal[tid]; lip = sm(0, .06, 1-fv); h = prof+fv*2.6*(1 if canal else .8)-(1-lip)*2.6
    shade = np.where(cover, .82+.24*np.clip(prof/12 if canal else prof/7, 0, 1), .60 if canal else .84); shade = shade*(.70+.30*sm(0, .10, fv))*(.96+.04*lip)
    t = np.clip(t, -1.8, 1.8); l = shade*(1+.075*t[..., 0]); c = np.stack([l*(1+.022*t[..., 1]), l, l*(1-.03*t[..., 1])], -1)*.86*(1+.035*fbm(3)[..., None]); li = sm(.7, 1.7, fbm(9, 4)); c = mix(c, c*.55+.17*np.array([.9, .95, .8]), li*.55)
    return c, h
c, h = tiles(12, 7, True); add(c, h, .88, .62); c, h = tiles(9, 7, False); add(c*1.03, h, .82, .6)                    # 8 9
f = np.sin(U*2*np.pi*14); add(np.full((N, N, 3), .86, np.float32)*(1+.06*f+.03*fbm(20)+.02*noise(2, 60))[..., None], f*3, .5)   # 10 tole / fibrociment
f = noise(1.1); add(np.full((N, N, 3), .82, np.float32)*(1+.1*f+.05*fbm(30))[..., None], f*.9, .97)                         # 11 gravier
# 12 volet a barres  13 persienne  14 porte  15 garage  16 portail  (uv 0..1 sur l'objet, blanc -> teinte)
W = np.ones((N, N, 3), np.float32)*.93
def bar(h, c, v0, v1, u0=.03, u1=.97, z=5):
    e = np.minimum(np.minimum((V-v0)*N*1.0, (v1-V)*N), np.minimum((U-u0)*N, (u1-U)*N)); m = sm(0, 3, e); sh = sm(-9, 0, e)*(1-m); return h+m*z, c*(1-.35*sh)[..., None]*(1+.03*m)[..., None]
c, h = planks(5, W); 
for a, b in ((.13, .21), (.79, .87)): h, c = bar(h, c, a, b)
add(c, h, .62)
sl = (V*30) % 1; ins = (U > .11) & (U < .89) & (((V > .06) & (V < .47)) | ((V > .53) & (V < .94))); gr = noise(1, 30); c = W*np.where(ins, .42+.62*sl, 1+.02*gr)[..., None]; add(c, np.where(ins, sl*6-3, 4), .6)
c = W*(1+.025*noise(1, 40))[..., None]; h = np.zeros((N, N), np.float32)
for u0, u1 in ((.1, .46), (.54, .9)):
    for v0, v1 in ((.07, .30), (.36, .64), (.70, .93)): e = np.minimum(np.minimum(V-v0, v1-V)*2*N, np.minimum(U-u0, u1-U)*N); m = sm(0, 7, e)-sm(10, 24, e)*.7; h -= m*5; c = c*(1-.3*np.exp(-((e-3)/4)**2))[..., None]
e = np.abs(U-.5)*N; c = c*(1-.55*np.exp(-(e/1.6)**2))[..., None]; k = np.hypot((U-.56)*N*.5, (V-.53)*N)/7; c = mix(c, C('c9a24a'), sm(1.1, .8, k)); add(c, h, .55)
fv = (V*5) % 1; e = np.minimum(fv, 1-fv)*N/5; m = sm(.8, 3, e); fu = (U*8) % 1; ee = np.minimum(np.minimum(fu, 1-fu)*N/8, e*1.0); q = sm(6, 9, ee)-sm(12, 16, ee); add(W*(.5+.5*m-.07*q)[..., None], m*2-q*1.4, .5)
c, h = planks(12, W); e = np.abs(U-.5)*N; c = c*(1-.7*np.exp(-(e/2)**2))[..., None]
for a, b in ((.1, .16), (.47, .53), (.84, .9)): h, c = bar(h, c, a, b, .01, .99, 4)
add(c, h, .75)
f = fbm(3); add(np.full((N, N, 3), .93, np.float32)*(1+.018*f+.02*fbm(40))[..., None], f*.35, .8)                       # 17 lisse
fu = (U*12) % 1; r = np.hypot((fu-.5)*2/.92, (1-V)/.86); o = sm(1.02, .95, r); inn = sm(.76, .68, r); c = np.ones((N, N, 3), np.float32)*C('d9b295'); c = mix(c*.95, C('c47f5c')*(1+.1*rng.standard_normal(12)[np.floor(U*12).astype(int)])[..., None], o); c = mix(c, C('3a2a22'), inn); add(c*(1+.04*fbm(3)[..., None]), o*6-inn*7, .9)   # 18 genoise / about de tuiles
add(np.full((N, N, 3), .9, np.float32)*(1+.015*noise(3))[..., None], noise(1)*.08, .38)                                   # 19 metal peint
# 20 bardage horizontal satine (18 lames de 14 cm)  21 madriers lasures (20 x 12,6 cm)  22 parpaing peint  23 volet roulant (60 lames) : blancs, teintes par la fiche
def boards(n, gw, bev, gr, tv, dk):
    k = np.floor(V*n).astype(int); f = (V*n) % 1*N/n; e = np.minimum(f, N/n-f); m = sm(.4, gw, e); g = noise(34, .8); t = rng.standard_normal(n)[k]; j = np.zeros((N, N), np.float32)
    for r in range(n): x = rng.integers(0, N); d = np.abs((X-x+N/2) % N-N/2); j = np.where(k == r, np.maximum(j, sm(1.1, .3, d)), j)
    return k, f, m, np.ones((N, N, 3), np.float32)*(.92*(1+tv*t+gr*g)*(dk+(1-dk)*m)*(1-.28*j))[..., None], m*bev+g*.12-j*.6
k, f, m, c, h = boards(18, 1.9, 1.9, .012, .012, .55); add(c, h, .42-.08*m)
k, f, m, c, h = boards(20, 2., 1.5, .075, .06, .5); kn = np.zeros((N, N), np.float32)
for _ in range(26): x, y = rng.integers(0, N, 2); kn = np.maximum(kn, sm(5, 1.5, np.hypot((X-x+N/2) % N-N/2, ((Y-y+N/2) % N-N/2)*1.5)))
add(c*(1-.4*kn*m)[..., None], h, .55)
i, dx, dy = cells(12, 5, (np.arange(12) % 2)*.1, 0, 0, noise(30)*.3, noise(30)*.3); m = sm(.6, 2.6, np.minimum(dx, dy)); st = sm(.9, 2.2, fbm(18)); add(np.ones((N, N, 3), np.float32)*(.93*(.80+.20*m+.02*pick(i, lambda n: rng.standard_normal(n))+.03*noise(.9))*(1-.16*st))[..., None], m*1.8+noise(.9)*.8, .9)
f = (V*60) % 1; add(np.ones((N, N, 3), np.float32)*(.95*(.72+.28*sm(0, .22, f)*sm(1, .86, f)))[..., None], np.sin(np.pi*f)*1.6, .42)
assert len(layers) == 24
for k, n in enumerate(('alb', 'nrm')): im = Image.fromarray((np.concatenate([l[k] for l in layers])*255+.5).astype(np.uint8)); im.save(f'{OUT}/buildings_{n}.webp', quality=92, method=4); print(n, os.path.getsize(f'{OUT}/buildings_{n}.webp')//1024, 'Ko')
prev = Image.new('RGB', (5*330, 5*330))
for k, l in enumerate(layers): prev.paste(Image.fromarray((l[0]*255).astype(np.uint8)).resize((326, 326), 3), (k % 5*330, k//5*330))
prev.save(os.environ.get('PREV', '/dev/null') if os.environ.get('PREV') else os.path.join(OUT, '..', '..', 'shots', 'bat_tex.png'))
