"""Planches de rameaux feuillus -> public/tex/vegetation_<espece>_{a,b}.webp
Chaque feuille est modelisee (contour, nervures, pli, courbure) a sa taille reelle, posee sur un rameau en 3D, puis projetee
(tampon de profondeur, surechantillonnage 2x). Planche 2048 px en quatre quarts : T0, T1 (rameaux), B0, B1 (branchettes).
  a : couleur sRGB + couverture ; b (gris, mosaique 2 x 2 de plans 1024) : normale x, normale y, identifiant de feuille (0 = bois), transmission x occlusion.
usage : vegetation_tex.py [espece ...]"""
import sys, os, json, time
import numpy as np, cv2
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/tex'); Q = 1024; SS = 2
lin = lambda c: (np.asarray(c, np.float32)/255)**2.2
nrm = lambda v: v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def noise(R, n, f, oct=3):
    o = np.zeros((n, n), np.float32); a = 1
    for k in range(oct):
        m = max(2, int(f*2**k)); o += a*cv2.resize(R.random((m+3, m+3)).astype(np.float32)-.5, (n, n), interpolation=cv2.INTER_CUBIC); a *= .5
    return o
def chaikin(p, k=2):
    p = np.asarray(p, float)
    for _ in range(k): q = np.empty((2*len(p)-2+2, 2)); q[0] = p[0]; q[-1] = p[-1]; q[1:-1:2] = p[:-1]*.75+p[1:]*.25; q[2:-1:2] = p[:-1]*.25+p[1:]*.75; p = q
    return p
# ---------- contours (demi-limbe, petiole en (0,0), pointe en (0,1))
T = np.linspace(0, 1, 90)
def ell(w, peak=.45, tip=1., base=.8): a = np.where(T < peak, T/peak*.5, .5+(T-peak)/(1-peak)*.5); s = np.sin(np.pi*a); return np.stack([w/2*np.where(T < peak, s**base, s**tip), T], -1)
def teeth(p, n, d): p = p.copy(); f = (T*n) % 1; p[:, 0] *= 1-d*f*(p[:, 0] > .02); return p
def oak(): e = ell(.60, .60, .75, 1.15); e[:, 0] *= 1-.42*(.5+.5*np.cos(2*np.pi*(5.2*T**.92+.02)))**1.3*np.clip(T*5, 0, 1)*np.clip((1-T)*6, 0, 1); return e
PLAT = chaikin([(0, .10), (.12, .02), (.27, .05), (.45, .02), (.41, .13), (.29, .21), (.47, .27), (.53, .36), (.64, .50), (.47, .47), (.39, .52), (.20, .47), (.28, .645), (.20, .70), (.165, .80), (.09, .87), (0, 1)], 1)
ERA = chaikin([(0, .13), (.16, .04), (.33, .04), (.40, .12), (.30, .24), (.42, .32), (.60, .50), (.44, .56), (.36, .52), (.20, .55), (.26, .74), (.13, .80), (.06, .93), (0, 1)], 2)
PALM = chaikin([(0, .10), (.12, .04), (.34, .0), (.17, .20), (.36, .26), (.62, .50), (.36, .44), (.15, .42), (.20, .60), (.10, .84), (0, 1)], 1)
DELT = chaikin([(0, .04), (.20, .0), (.38, .07), (.43, .20), (.36, .38), (.22, .60), (.10, .80), (.025, .93), (0, 1)], 2)
SHAPE = dict(platane=PLAT, erable=ERA, palmatum=PALM, deltoide=DELT, chene=oak(), saule=ell(.17, .4, 1.5), olive=ell(.21, .52, 1.0), photinia=teeth(ell(.40, .55, .9), 26, .035), laurier=ell(.33, .55, .8), nerion=ell(.17, .5, 1.1),
             buis=ell(.55, .5, .7, .7), folioles=ell(.48, .5, .65, .65), yeuse=teeth(ell(.44, .42, .9), 9, .10), prunus=teeth(ell(.50, .45, 1.25), 24, .05), noisetier=teeth(ell(.82, .5, 1.05, .6), 18, .08), eucalyptus=ell(.15, .35, 1.4), rosier=teeth(ell(.62, .45, 1., .7), 12, .09), hortensia=teeth(ell(.68, .42, 1.2, .7), 20, .05))
PALMATE = dict(platane=[(.42, .05), (.60, .47)], erable=[(.38, .08), (.57, .49)], palmatum=[(.32, .02), (.60, .49)])
def master(shape, R, n=640):
    """feuille a plat : grille n x n, x dans [-.65,.65], y dans [0,1] -> alpha, hauteur, clarte des nervures"""
    p = SHAPE[shape].copy(); j = 1+.05*R.normal(size=2); L = p.copy(); Rr = p.copy(); L[:, 0] *= -j[0]; Rr[:, 0] *= j[1]
    if shape in PALMATE: L[:, 1] += .02*R.normal()
    poly = np.concatenate([Rr, L[::-1]]); px = lambda q: np.stack([(q[:, 0]/1.3+.5)*n, q[:, 1]*n], -1)
    a = np.zeros((n*2, n*2), np.uint8); cv2.fillPoly(a, [np.round(px(poly)*2*16).astype(np.int32)], 255, cv2.LINE_AA, 4); a = cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA).astype(np.float32)/255
    v = np.zeros((n, n), np.float32); S = 16
    def line(q, w, k): t = np.zeros((n, n), np.uint8); cv2.polylines(t, [np.round(px(np.asarray(q))*S).astype(np.int32)], False, 255, max(1, int(round(w*n))), cv2.LINE_AA, 4); np.maximum(v, t.astype(np.float32)/255*k, out=v)
    def pinnate(o, d, l, m, ang, side_len):
        s = np.array([d[1], -d[0]])
        for i in range(m):
            t = (i+.7)/m; b = o+d*l*t; sl = side_len(t)
            for sg in (-1, 1):
                e = d*np.cos(ang)+s*sg*np.sin(ang); q = [b+e*sl*u+d*.10*sl*u*u for u in np.linspace(0, 1, 7)]; line(q, .0045*(1-.4*t), .62)
                if sl > .12:
                    for u in (.35, .6, .82): c = b+e*sl*u; line([c, c+(d*np.cos(ang*.3)+s*sg*np.sin(ang*.3))*sl*.28], .0032, .22)
    o0 = np.array([0., .0]); up = np.array([0., 1.])
    line([(0, 0), (0, .97)], .013, 1.)
    if shape in PALMATE:
        for t in PALMATE[shape]:
            for sg in (-1, 1): d = np.array([sg*t[0], t[1]-.09]); l = np.linalg.norm(d); line([(0, .09), (sg*t[0]*.97, t[1])], .009, .9); pinnate(np.array([0, .09]), d/l, l, 5, .75, lambda u: .17*(1-u)+.03)
        pinnate(np.array([0, .12]), up, .84, 7, .72, lambda u: .28*(1-u)+.03)
    else:
        w = p[:, 0].max(); pinnate(o0, up, .96, {'chene': 6, 'noisetier': 8, 'photinia': 11, 'laurier': 9}.get(shape, 8), .85, lambda u: 1.15*np.interp(min(u+.1, 1), p[:, 1], p[:, 0]) if shape != 'saule' else w*.8)
    v = cv2.GaussianBlur(v, (0, 0), 1.0); wide = cv2.GaussianBlur(v, (0, 0), n*.018); h = -v*.010-wide*.02+noise(R, n, 9, 3)*.012+noise(R, n, 60, 2)*.0022
    d = cv2.distanceTransform((a > .5).astype(np.uint8), cv2.DIST_L2, 3)/n
    return dict(a=a, h=h, v=v, e=np.exp(-d/.018), m=noise(R, n, 5, 4), f=noise(R, n, 90, 2))
# ---------- tampon de rendu : points tries par profondeur
class Card:
    def __init__(s, size, R, w=None):
        s.n = Q*SS; s.size = size; s.R = R; N = s.n*s.n; s.z = np.full(N, -9., np.float32); s.c = np.zeros((N, 3), np.float32); s.nr = np.zeros((N, 3), np.float32); s.nr[:, 2] = 1; s.id = np.zeros(N, np.float32); s.tr = np.zeros(N, np.float32); s.buf = []; s.cnt = 0; s.axes = []; s.pts = []; s.gap = .56
    def room(s, c, r):
        """ecart minimal entre feuilles : le jour passe entre elles, le rameau ne devient pas un aplat au loin"""
        if any((c[0]-q[0])**2+(c[1]-q[1])**2 < (r if r > q[2] else q[2])**2 for q in s.pts): return False
        s.pts.append((c[0], c[1], r)); return True
    k = property(lambda s: s.n/s.size)
    def add(s, P, N, C, idv, tr, m=None):
        """P x,y,z en metres (x centre, y depuis le bas)"""
        G2 = P.shape[:-1]; C = np.broadcast_to(C, P.shape).reshape(-1, 3); tr = np.broadcast_to(tr, G2).reshape(-1); idv = np.broadcast_to(idv, G2).reshape(-1); P = P.reshape(-1, 3); N = np.broadcast_to(N, (*G2, 3)).reshape(-1, 3)
        if m is not None: m = m.reshape(-1); P, N, C, tr, idv = P[m], N[m], C[m], tr[m], idv[m]
        x = ((P[:, 0]/s.size+.5)*s.n).astype(np.int32); y = (P[:, 1]/s.size*s.n).astype(np.int32); q = (x >= 3) & (x < s.n-3) & (y >= 0) & (y < s.n-3)
        s.buf.append((y[q]*s.n+x[q], P[q, 2].astype(np.float32), N[q].astype(np.float32), C[q].astype(np.float32), idv[q].astype(np.float32), tr[q].astype(np.float32))); s.cnt += q.sum()
        if s.cnt > 4e6: s.flush()
    def flush(s):
        if not s.buf: return
        k, z, N, C, i, t = [np.concatenate(a) for a in zip(*s.buf)]; s.buf = []; s.cnt = 0; m = z > s.z[k]; k, z, N, C, i, t = k[m], z[m], N[m], C[m], i[m], t[m]; o = np.argsort(z, kind='stable'); k = k[o]
        s.z[k] = z[o]; s.c[k] = C[o]; s.nr[k] = N[o]; s.id[k] = i[o]; s.tr[k] = t[o]
    def grid(s, P, C, idv, tr, m=None):
        """surface parametree P[h,w,3] ; normales par derivees, tournees vers l'observateur"""
        N = nrm(np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))); f = np.sign(N[..., 2:3]); f[f == 0] = 1; s.add(P, N*f, C, idv, tr, m)
    def tube(s, pts, r0, r1, col, bump=0., idv=0., tr=0.):
        pts = np.asarray(pts, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
        if L[-1] < 1e-6: return
        m = max(3, int(L[-1]*s.k*1.4)); t = np.linspace(0, 1, m); c = np.stack([np.interp(t*L[-1], L, pts[:, i]) for i in range(3)], -1); d = nrm(np.gradient(c, axis=0)); sd = nrm(np.cross(d, [0, 0, 1.])); up = np.cross(sd, d); r = r0+(r1-r0)*t
        if bump: r = r*(1+bump*np.sin(t*L[-1]/max(r0, 1e-4)*1.1))
        w = max(3, int(2*max(r0, r1)*s.k*1.5)+2); a = np.linspace(-1.5, 1.5, w); N = sd[:, None]*np.sin(a)[None, :, None]+up[:, None]*np.cos(a)[None, :, None]; P = c[:, None]+N*r[:, None, None]
        g = 1+s.R.normal(size=(m, 1, 1))*.10; s.add(P, N, np.clip(np.asarray(col)*g, 0, 1), idv, tr)
class Leaf:
    """moule de feuille : variantes a plat + couleur"""
    def __init__(s, R, shape, L, col, col2=None, vein=.35, fold=.35, curl=.35, wave=.03, under=0., ucol=None, falc=0., n=4, veincol=(170, 176, 110), tip=None):
        s.__dict__.update(R=R, L=L, col=lin(col), col2=lin(col2 or col), vein=vein, fold=fold, curl=curl, wave=wave, under=under, ucol=lin(ucol or col), falc=falc, vc=lin(veincol), tip=tip, M=[master(shape, R) for _ in range(n)]); s.tr = 1.
    def put(s, card, o, d, up, L=None, tint=None, idv=None, shade=1.):
        R = s.R; L = L or s.L*(.72+.42*R.random()); M = s.M[R.integers(len(s.M))]; n = M['a'].shape[0]; q = max(10, int(L*card.k*1.45)); st = n/q; iy = np.minimum((np.arange(q)*st).astype(int), n-1); ix = np.minimum((np.arange(int(q*1.3))*st/1.3).astype(int), n-1)
        g = lambda k: M[k][np.ix_(iy, ix)]; a = g('a'); m = a > .5
        if not m.any(): return
        d = nrm(np.asarray(d, float)); o = np.asarray(o, float); W = card.size*.485; w = L*.30
        for _ in range(3):                                               # une feuille ne sort jamais de la carte : elle se tourne vers l'interieur, puis raccourcit
            e = o+d*L; ov = max(abs(e[0])+w-W, e[1]+w*.6-card.size*.985, w*.4-e[1])
            if ov <= 0: break
            d = nrm(d+np.array([-np.sign(e[0])*(abs(e[0])+w > W)*.9, (-.9 if e[1]+w*.6 > card.size*.985 else 0)+(.9 if e[1] < w*.4 else 0), .15])); L *= .93; w = L*.30
        if abs((o+d*L)[0])+w*.8 > W or (o+d*L)[1] > card.size*.99 or (o+d*L)[1] < w*.7 or abs(o[0]) > W: return
        if idv is None and not card.room((o+d*L*.55)[:2], L*card.gap): return
        sd = nrm(np.cross(d, up)); nn = np.cross(sd, d); fl = -1 if R.random() < .5 else 1
        v = (iy/n)[:, None]; u = ((ix/n-.5)*1.3)[None, :]*fl; cu = s.curl*(.4+1.2*R.random()); fo = s.fold*(.5+R.random()); wv = s.wave*np.sin(v*17+R.random()*6+np.sign(u))*np.abs(u)*3
        x = u+s.falc*v*v*fl; zz = np.abs(u)*fo-cu*v*v*.55+wv+g('h')*1.; y = v*(1-.18*cu*v)
        P = np.asarray(o, float)+L*(x[..., None]*sd+(y+0*u)[..., None]*d+zz[..., None]*nn)
        und = R.random() < s.under; k = R.random(); base = s.ucol if und else s.col*(1-k)+s.col2*k; base = base*(.80+.42*R.random())*shade
        if tint is not None: base = tint*(.85+.3*R.random())
        c = base*(1+.34*g('m')+.25*g('f'))[..., None]*(1-.18*g('e'))[..., None]; vv = (g('v')*s.vein)[..., None]; c = c*(1-vv)+s.vc*base.sum()/s.vc.sum()*1.7*vv
        if s.tip is not None: c = c*(1-.5*np.clip(v*1.6-.6, 0, 1)[..., None])+lin(s.tip)*.5*np.clip(v*1.6-.6, 0, 1)[..., None]
        card.grid(P, np.clip(c, 0, 1), idv if idv is not None else .12+.88*R.random(), s.tr*(1-.55*g('v')), m)
# ---------- croissance d'un rameau
def curve(R, o, d, L, wander=.12, sag=0., n=9):
    p = [np.asarray(o, float)]; d = nrm(np.asarray(d, float))
    for i in range(n): d = nrm(d+R.normal(size=3)*wander*np.array([1, 1, .5])+np.array([0, -sag/n, 0])); p.append(p[-1]+d*L/n)
    return np.array(p)
def at(p, t): i = min(int(t*(len(p)-1)), len(p)-2); f = t*(len(p)-1)-i; return p[i]*(1-f)+p[i+1]*f, nrm(p[i+1]-p[i])
def side(R, d, phi, ang):
    a = nrm(np.cross(d, [0, 0, 1.])); b = np.cross(a, d); r = a*np.cos(phi)+b*np.sin(phi); return nrm(d*np.cos(ang)+r*np.sin(ang))
def shoot(card, leaf, o, d, L, sp, depth, r, first=.12, shade=1.):
    R = card.R; W = card.size*.47
    for _ in range(4):                                                   # raccourci tant qu'il sort du cadre
        p = curve(R, o, d, L, sp.get('wander', .10), sp.get('sag', 0)*(1+.5*depth), 9)
        if np.abs(p[:, 0]).max() < W and p[:, 1].max() < card.size*.97 or sp.get('hang2'): break
        L *= .72
    card.axes.append(p); card.tube(p, r, r*.35, lin(sp.get('wood', (98, 84, 60))))
    step = sp['node']; n = max(2, int(L*(1-first)/step)); phi = R.random()*6.28; opp = sp.get('opp', 0)
    for i in range(n+1):
        t = first+(1-first)*i/n; q, e = at(p, min(t, .999)); phi += np.pi/2 if opp else sp.get('phi', 2.4)+R.normal()*.3
        for s in ((0, np.pi) if opp else (0,)):
            f = phi+s; f = np.arctan2(np.sin(f)*sp.get('flat', .55), np.cos(f))
            if depth > 0 and i < n and R.random() < sp.get('fork', .6): shoot(card, leaf, q, side(R, e, f, sp.get('bang', .75)*(.8+.4*R.random())), L*sp.get('sub', .5)*(1-.62*t)*(.75+.5*R.random())+step*1.5, sp, depth-1, r*.55, .15, shade)
            elif leaf is None:
                if R.random() < .8: b = side(R, e, f, .6); card.tube([q, q+b*sp.get('bud', .005)], sp.get('bud', .005)*.32, .0004, lin((92, 64, 44)))
            elif depth == 0 or R.random() < sp.get('along', .35):
                la = sp.get('lang', .95)*(.75+.5*R.random())*(1-.5*(i == n)); ld = side(R, e, f, la); ld = nrm(ld+np.array([0, -sp.get('hang', .15)*R.random(), 0])); pl = sp.get('pet', .15)*leaf.L; b = q+ld*pl
                if pl > .004: card.tube([q, (q+b)/2+np.array([0, .06*pl, 0]), b], sp.get('petr', .0009), .0007, lin(sp.get('petc', (118, 120, 62))), idv=.5)
                up = nrm(np.array([0, .15, 1.])+R.normal(size=3)*sp.get('tilt', .42)); sp.get('put', Leaf.put)(leaf, card, b, ld, up, shade=shade)
def pinna(leaf, card, o, d, up, shade=1., N=8, LL=.19):
    """feuille composee : rachis et folioles opposees"""
    R = card.R; L = LL*(.75+.5*R.random()); p = curve(R, o, d, L, .05, .35, 7)
    if N > 4 and not card.room(p[4][:2], L*.44): return
    card.tube(p, .0011, .0006, lin((116, 124, 60)), idv=.5); n = N; idv = .12+.88*R.random()
    for i in range(1, n+1):
        q, e = at(p, min(.999, .12+.88*i/n)); s = nrm(np.cross(e, up))
        for sg in ((-1, 1) if i < n else (0,)): leaf.put(card, q, nrm(e*(.45 if sg else 1)+s*sg*.95+R.normal(size=3)*.10), nrm(np.asarray(up)+R.normal(size=3)*.18), idv=min(1, max(.1, idv+R.normal()*.05)), shade=shade)
def needles(card, p, r, L, n, w, col, col2, spread=.9, idv=1.):
    """aiguilles le long d'un rameau p"""
    R = card.R; m = max(4, int(L*card.k*1.4)); ww = max(2, int(w*card.k*1.6)+1); t = np.linspace(0, 1, m); a = np.linspace(-1.35, 1.35, ww); c0, c1 = lin(col), lin(col2)
    for i in range(n):
        q, e = at(p, R.random()**.8*.999); d = side(R, e, R.random()*6.28, spread*(.45+.75*R.random())); l = L*(.75+.4*R.random()); bend = R.normal(size=3)*.10; c = q+d*l*t[:, None]+bend*l*(t*t)[:, None]; dd = nrm(np.gradient(c, axis=0)); sd = nrm(np.cross(dd, [0, 0, 1.])+1e-6); u = np.cross(sd, dd)
        N = sd[:, None]*np.sin(a)[None, :, None]+u[:, None]*np.cos(a)[None, :, None]; P = c[:, None]+N*(w*.5*(1-t**6*.7))[:, None, None]; k = R.random(); card.add(P, N, (c0*(1-k)+c1*k)*(.8+.4*R.random()), idv, .35)
def scales(card, o, d, L, r, depth, col, up=np.array([0, 0, 1.]), idv=1., ang=.62):
    """ramules ecailleux de cypres / thuya, en palmette"""
    R = card.R; p = curve(R, o, d, L, .05, .06, 7); c = lin(col)*(.72+.5*R.random()); card.tube(p, r, r*.55, c, .22, idv, .25)
    if depth == 0: return
    n = max(3, int(L/(r*(5.0 if depth == 1 else 9.)))); s0 = R.integers(2)
    for i in range(n):
        t = .10+.88*i/n; q, e = at(p, t); s = nrm(np.cross(e, up)); sg = 1 if (i+s0) % 2 else -1; scales(card, q, nrm(e*np.cos(ang)+s*sg*np.sin(ang)+up*R.normal()*.16), L*.44*(1-.72*t)*(.8+.4*R.random())+r*4, r*.82, depth-1, col, nrm(up+R.normal(size=3)*.14), idv, ang)
def flower(card, c, r, col, n=5, core=(214, 170, 40), N=np.array([0, 0, 1.])):
    R = card.R; a = nrm(np.cross(N, [0, 1, .01])); b = np.cross(N, a); m = max(8, int(r*card.k*2.6)); t = np.linspace(0, 1, m)[:, None]; f = np.linspace(-1, 1, m)[None, :]
    for i in range(n): th = i/n*6.283+R.normal()*.08; u = a*np.cos(th)+b*np.sin(th); v = np.cross(N, u); w = np.sin(np.pi*np.clip(t, 0, 1)**.7*.94+.06)*r*2.6/n; P = c+u*(t*r)[..., None]+v*(f*w)[..., None]+N*((t*t*.25+f*f*.10)*r)[..., None]; card.grid(P, lin(col)*(.85+.3*R.random())*(1-.25*(1-t))[..., None], 1., .8)
    if core: card.tube([c, c+N*r*.2], r*.2, r*.12, lin(core))
# ---------- especes : taille T (m), taille B (m), feuille, croissance
G = lambda *a, **k: (a, k)
SP = {
 'platane': dict(T=.72, B=1.9, leaf=G('platane', .175, (88, 112, 50), (104, 124, 56), vein=.42, fold=.18, curl=.30, wave=.05, veincol=(176, 180, 116)), g=dict(node=.034, pet=.24, lang=1.0, hang=.35, tilt=.40, fork=.62, sub=.55, bang=.8, wood=(112, 98, 66)), r=.0045, balls=1),
 'chene': dict(gap=.44, T=.42, B=1.15, leaf=G('chene', .092, (74, 94, 42), (92, 106, 50), vein=.36, fold=.22, curl=.3, wave=.05), g=dict(node=.017, pet=.08, lang=.95, tilt=.5, fork=.6, sub=.6, bang=.85, wood=(104, 94, 76)), r=.0028),
 'peuplier': dict(T=.46, B=1.3, leaf=G('deltoide', .082, (92, 114, 50), (112, 128, 62), vein=.40, fold=.16, curl=.22, wave=.03), g=dict(node=.022, pet=.62, petr=.0008, lang=.9, hang=.55, tilt=.62, fork=.55, sub=.55, bang=.6, wood=(128, 116, 84)), r=.0028),
 'erable': dict(T=.40, B=1.15, leaf=G('erable', .088, (80, 102, 44), (100, 116, 52), vein=.38, fold=.18, curl=.28, wave=.04), g=dict(node=.036, opp=1, pet=.62, lang=1.0, hang=.3, tilt=.45, fork=.62, sub=.6, bang=.78, wood=(112, 92, 68)), r=.0026),
 'fruitier': dict(gap=.45, T=.36, B=.95, leaf=G('prunus', .078, (78, 100, 44), (98, 114, 52), vein=.34, fold=.40, curl=.4, wave=.04), g=dict(node=.017, pet=.18, lang=.9, hang=.3, tilt=.5, fork=.6, sub=.55, bang=.75, wood=(98, 72, 58)), r=.0026),
 'arbuste': dict(gap=.49, T=.36, B=.95, leaf=G('noisetier', .068, (84, 106, 46), (100, 118, 56), vein=.42, fold=.16, curl=.3, wave=.05), g=dict(node=.018, pet=.12, lang=.95, hang=.2, tilt=.5, fork=.65, sub=.6, bang=.75, wood=(118, 98, 74)), r=.0024),
 'saule': dict(gap=.22, T=.62, B=1.5, leaf=G('saule', .115, (104, 120, 68), (122, 134, 82), vein=.35, fold=.25, curl=.35, under=.25, ucol=(140, 150, 116)), g=dict(node=.016, hang2=1, pet=.05, lang=.55, hang=.0, tilt=.7, fork=.35, sub=.75, bang=.22, wander=.05, wood=(150, 138, 72)), r=.0018, hang=1),
 'olivier': dict(gap=.36, T=.32, B=.80, leaf=G('olive', .056, (92, 104, 72), (108, 118, 84), vein=.28, fold=.18, curl=.2, under=.34, ucol=(158, 164, 142)), g=dict(node=.017, opp=1, pet=.05, lang=.72, tilt=.7, fork=.6, sub=.6, bang=.6, wood=(134, 126, 106)), r=.0019),
 'photinia': dict(gap=.44, T=.40, B=.95, leaf=G('photinia', .098, (70, 92, 38), (98, 108, 44), vein=.22, fold=.28, curl=.3, wave=.02, veincol=(180, 170, 90)), g=dict(node=.013, pet=.12, lang=.85, tilt=.42, fork=.6, sub=.55, bang=.7, along=.6, wood=(110, 72, 50)), r=.0030, young=(136, 72, 46)),
 'laurier': dict(gap=.42, T=.42, B=.95, leaf=G('laurier', .120, (70, 90, 46), (90, 106, 54), vein=.20, fold=.22, curl=.35, wave=.02, veincol=(150, 166, 92)), g=dict(node=.017, pet=.08, lang=.85, tilt=.42, fork=.6, sub=.55, bang=.7, along=.6, wood=(88, 92, 54)), r=.0032),
 'laurier-rose': dict(gap=.34, T=.46, B=1.05, leaf=G('nerion', .135, (78, 98, 54), (98, 114, 66), vein=.5, fold=.18, curl=.2, wave=.01), g=dict(node=.019, opp=1, pet=.04, lang=.6, tilt=.5, fork=.55, sub=.6, bang=.5, wood=(110, 112, 76)), r=.0032, blooms=(206, 96, 128)),
 'buis': dict(gap=.50, T=.20, B=.50, leaf=G('buis', .021, (72, 94, 40), (100, 118, 52), vein=.28, fold=.15, curl=.15), g=dict(node=.0075, opp=1, pet=.05, lang=.9, tilt=.45, fork=.7, sub=.55, bang=.7, along=.8, wood=(122, 116, 72)), r=.0013),
 'robinier': dict(T=.50, B=1.20, leaf=G('folioles', .040, (90, 114, 54), (106, 126, 62), vein=.22, fold=.12, curl=.12), g=dict(node=.034, pet=.0, lang=1.0, hang=.3, tilt=.35, fork=.66, sub=.62, bang=.75, wood=(108, 84, 62), put=pinna), r=.0030),
 'sumac': dict(T=.72, B=1.5, leaf=G('folioles', .095, (92, 112, 52), (110, 122, 58), vein=.3, fold=.15, curl=.3), g=dict(node=.06, pet=.0, lang=1.05, hang=.4, tilt=.3, fork=.4, sub=.6, bang=.75, wood=(120, 86, 62), put=lambda l, c, o, d, u, shade=1.: pinna(l, c, o, d, u, shade, 9, .36)), r=.007),
 'chene-vert': dict(gap=.50, T=.26, B=.70, leaf=G('yeuse', .042, (62, 76, 42), (82, 94, 54), vein=.30, fold=.22, curl=.25, under=.2, ucol=(134, 138, 112)), g=dict(node=.0105, pet=.12, lang=.9, tilt=.55, fork=.62, sub=.6, bang=.75, wood=(96, 90, 76)), r=.0019),
 'eucalyptus': dict(gap=.34, T=.52, B=1.3, leaf=G('eucalyptus', .135, (96, 116, 92), (116, 132, 104), vein=.4, fold=.1, curl=.2, falc=.22), g=dict(node=.028, pet=.18, lang=.8, hang=1.1, tilt=.7, fork=.55, sub=.6, bang=.6, sag=.5, wood=(150, 112, 84)), r=.0026),
 'erable-rouge': dict(T=.30, B=.75, leaf=G('palmatum', .056, (78, 100, 44), (98, 112, 50), vein=.3, fold=.12, curl=.2), g=dict(node=.026, opp=1, pet=.5, lang=1.0, hang=.2, tilt=.45, fork=.6, sub=.6, bang=.7, wood=(104, 60, 48)), r=.0019),
 'pin': dict(T=.42, B=1.10, needle=(.105, .0014, (72, 92, 50), (96, 112, 62)), g=dict(node=.05)),
 'cedre': dict(T=.36, B=1.10, needle=(.032, .0011, (72, 92, 72), (100, 118, 96)), g=dict(node=.012), rosette=1),
 'cypres': dict(T=.26, B=.75, scale=((66, 84, 44), .00075, .55), g={}),
 'thuya': dict(T=.24, B=.65, scale=((92, 110, 60), .00085, .72), g={}),
}
def twigs(card, S, R, leaf, big, depth=None):
    size = card.size; g = S['g']; o = np.array([0, .004*size, 0]); up = np.array([0, 1., 0])
    if 'needle' in S:
        L, w, c, c2 = S['needle']; ax = curve(R, o, up, size*.80, .05); card.tube(ax, .006 if big else .0045, .002, lin((104, 78, 54)))
        subs = [(ax, 1.)] if not big else []
        n = (7 if not big else 22) if not S.get('rosette') else (12 if not big else 26)
        for i in range(n):
            t = .06+.9*i/n; q, e = at(ax, t); s = curve(R, q, side(R, e, (i % 2)*np.pi+R.normal()*.55, .85+R.normal()*.12), size*(.36 if big else .30)*(1-.6*t)*(.8+.4*R.random())+.03, .07); card.tube(s, .0028, .0014, lin((112, 86, 58))); subs.append((s, .7))
            if big and not S.get('rosette'):
                for j in range(3): q2, e2 = at(s, .3+.25*j); s2 = curve(R, q2, side(R, e2, (j % 2)*np.pi+R.normal()*.4, .8), size*.12, .07); subs.append((s2, .5))
        for s, k in subs:
            l = np.linalg.norm(np.diff(s, axis=0), axis=1).sum()
            if S.get('rosette'):
                for j in range(int(l/.0105)):
                    q, e = at(s, min(.999, .05+.95*j*.0105/l)); d = side(R, e, R.random()*6.28, 1.0); tip = np.array([q, q+d*.006]); needles(card, tip, 0, L*(.7+.3*R.random()), 24 if not big else 13, w*(1 if not big else 1.5), c, c2, 1.25, .5+.5*R.random())
                    if not big: card.tube(tip, .0012, .0012, lin((100, 80, 56)))
            else: m = int(l*(1500 if not big else 800)); p2 = np.array([at(s, x)[0] for x in np.linspace(.35 if k == 1 else .25, .999, 8)]); needles(card, p2, 0, L, m, w*(1 if not big else 1.7), c, c2, .8, .5+.5*R.random())
        return
    if 'scale' in S:
        c, r, a = S['scale']; ax = curve(R, o, up, size*.72, .04)
        if not big:
            for k in range(3): scales(card, o+np.array([(k-1)*.012, .0, -.01*abs(k-1)]), nrm(np.array([(k-1)*.42, 1, 0])), size*(.92 if k == 1 else .70), r*1.5, 3, c, ang=a)
            for k in range(4): scales(card, np.array([R.normal()*.04*size, size*(.15+.14*k), -.01]), nrm(np.array([(-1)**k*.8, 1, 0])), size*.42, r*1.3, 2, c, ang=a)
        else:
            card.tube(ax, .005, .002, lin((112, 82, 58)))
            for i in range(34): t = .02+.94*i/34; q, e = at(ax, t); sg = 1 if i % 2 else -1; d = side(R, e, (0 if sg > 0 else np.pi)+R.normal()*.5, .75+R.normal()*.1); scales(card, q, d, size*.40*(1-.55*t)*(.8+.4*R.random()), r*1.9, 2, c, nrm(np.array([0, 0, 1.])+R.normal(size=3)*.3), .5+.5*R.random(), a)
        return
    if S.get('hang'):                                                   # saule : fouets pendants, dessines tete en haut de carte
        n = 5 if not big else 17
        for i in range(n):
            x = (i-(n-1)/2)/n*size*.80+R.normal()*.02*size; l = size*(.93-.35*R.random()); shoot(card, leaf, np.array([x*.8, size*.995, R.normal()*.05*size]), np.array([x/size*.25+R.normal()*.05, -1, 0]), l, g, 0 if not big else (R.random() < .4)*1, S['r'], .02)
        return
    dp = depth if depth is not None else (1 if not big else 2)
    shoot(card, leaf, o, up, size*.80, {**g, 'node': g['node']*(1 if not big else 2.5)} if big else g, dp, S['r']*(1 if not big else 1.8), .10 if not big else .06)
    if big:                                                              # comble le tour du houppier de la branchette
        for i in range(5): x = R.normal()*.07*size; shoot(card, leaf, np.array([x, size*(.10+.11*i), -.06*size]), nrm(np.array([(1 if i % 2 else -1)*(.9-.10*i), .55+.12*i, 0])), size*.34*(1-.05*i), g, 1, S['r'], .1, .85)
    if S.get('young') and leaf:                                          # pousses rousses en bout de rameau
        for i in range(4 if not big else 12):
            ax = card.axes[R.integers(len(card.axes))]; c = ax[-1]+[0, 0, .02*size]; d = nrm(ax[-1]-ax[-2]+np.array([0, .1, 0]))
            for j in range(3+R.integers(3)): leaf.put(card, c, side(R, d, j*2.4+R.random(), .25+.65*R.random()), nrm(np.array([0, .2, 1])+R.normal(size=3)*.6), leaf.L*(.34+.40*R.random()), lin(S['young'])*(.55+.6*R.random())*[1, .8+.7*R.random(), 1], .9)
    if S.get('blooms') and leaf:
        for i in range(3 if not big else 14):
            c = np.array([R.normal()*.18*size, size*(.55+.3*R.random()), .06*size])
            for j in range(6): flower(card, c+R.normal(size=3)*.022, .021, S['blooms'], 5, (228, 190, 190), nrm(np.array([0, .2, 1])+R.normal(size=3)*.5))
def bake(card):
    card.flush(); n = card.n; z = card.z.reshape(n, n); cov = (z > -8).astype(np.float32); C = card.c.reshape(n, n, 3); N = card.nr.reshape(n, n, 3); I = card.id.reshape(n, n); Tt = card.tr.reshape(n, n)
    f = (cov == 0) & (cv2.boxFilter(cov, -1, (3, 3)) > .74)                # trous d'echantillonnage isoles
    if f.any():
        w = cv2.boxFilter(cov, -1, (3, 3))+1e-6
        for a in (C, N): b = cv2.boxFilter(a*cov[..., None], -1, (3, 3))/w[..., None]; a[f] = b[f]
        for a in (I, Tt): b = cv2.dilate(a, np.ones((3, 3))); a[f] = b[f]
        z = np.where(f, cv2.dilate(z, np.ones((3, 3))), z); cov[f] = 1
    ao = np.ones((n, n), np.float32)                                      # occlusion entre feuilles d'une meme carte
    for s in (.018, .05, .12): sg = s*n/3; m = cv2.GaussianBlur(cov, (0, 0), sg)+1e-5; zm = cv2.GaussianBlur(np.where(cov > 0, z, 0), (0, 0), sg)/m; ao *= 1-.42*np.clip((zm-z)/(s*card.size*.55)+.0, 0, 1)*np.clip(m*1.3, 0, 1)
    C = C*(.24+.76*ao[..., None])
    d2 = lambda a: cv2.resize(a, (n//2, n//2), interpolation=cv2.INTER_AREA); c1 = d2(cov); w = np.maximum(c1, 1e-5)
    col = d2(C*cov[..., None])/w[..., None]; nn = nrm(d2(N*cov[..., None])/w[..., None]+[0, 0, 1e-5]); ii = d2(I*cov)/w; tt = d2(Tt*cov*ao)/w
    e = c1 < .02
    for sg in (2, 6, 20, 80):                                            # debord de couleur sous l'alpha nul
        k = cv2.GaussianBlur(c1, (0, 0), sg); q = e & (k > .01)
        for a in (col, nn): b = cv2.GaussianBlur(a*c1[..., None], (0, 0), sg)/np.maximum(k, 1e-5)[..., None]; a[q] = b[q]
        for a in (ii, tt): b = cv2.GaussianBlur(a*c1, (0, 0), sg)/np.maximum(k, 1e-5); a[q] = b[q]
        e &= ~q
    col[e] = col[c1 > .5].mean(0) if (c1 > .5).any() else .1; nn[e] = [0, 0, 1]; ii[e] = .5; tt[e] = .5
    return c1, col, nn, ii, tt
def save(name, quads, stat=True):
    """quads : 4 rendus (T0, T1, B0, B1) places en bas-gauche, bas-droite, haut-gauche, haut-droite (v vers le haut)"""
    A = np.zeros((2*Q, 2*Q, 4), np.float32); P = np.zeros((4, 2*Q, 2*Q), np.float32)
    for i, (a, c, n, ii, tt) in enumerate(quads): y, x = (i//2)*Q, (i % 2)*Q; sl = np.s_[y:y+Q, x:x+Q]; A[sl] = np.dstack([c**(1/2.2), a]); P[(0,)+sl] = n[..., 0]*.5+.5; P[(1,)+sl] = n[..., 1]*.5+.5; P[(2,)+sl] = ii; P[(3,)+sl] = tt
    im = np.clip(A[::-1]*255+.5, 0, 255).astype(np.uint8); fa, fb = f'{OUT}/vegetation_{name}_a.webp', f'{OUT}/vegetation_{name}_b.webp'
    Image.fromarray(im).save(fa, quality=74, alpha_quality=70, method=5, exact=True)
    h = [cv2.resize(p, (Q, Q), interpolation=cv2.INTER_AREA)[::-1] for p in P]; Image.fromarray(np.clip(np.vstack([np.hstack(h[:2]), np.hstack(h[2:])])*255+.5, 0, 255).astype(np.uint8)).convert('RGB').save(fb, quality=52, method=5)
    print(name, 'a', os.path.getsize(fa)//1024, 'Ko  b', os.path.getsize(fb)//1024, 'Ko  couverture', [round(float(q[0].mean()), 2) for q in quads], flush=True)
    return im
def species(name):
    S = SP[name]; R = np.random.default_rng(abs(hash_(name))); leaf = Leaf(R, *S['leaf'][0], **S['leaf'][1]) if 'leaf' in S else None; out = []
    for i in range(4):
        big = i > 1; c = Card(S['B'] if big else S['T'], R); c.gap = S.get('gap', .56)*(1 if not big else .95); twigs(c, S, R, leaf, big); out.append(bake(c))
    return save(name, out)
def strip(card, o, d, up, L, W, col, bend=.2, tip=None, idv=1., tr=.7, fold=.25):
    """lame etroite (iris, palme, graminee) : nervures paralleles, pointe facultativement seche"""
    R = card.R; m = max(6, int(L*card.k*1.4)); w = max(4, int(W*card.k*1.6)); v = np.linspace(0, 1, m)[:, None]; u = np.linspace(-1, 1, w)[None]; d = nrm(np.asarray(d, float)); sd = nrm(np.cross(d, up)); nn = np.cross(sd, d); b = R.normal()*bend
    hw = W/2*np.clip(np.minimum(.55+v*1.8, 1)*np.clip((1-v)*2.6, 0, 1)**.7, .02, 1); P = np.asarray(o, float)+(v*L)[..., None]*d+(u*hw+b*L*v*v)[..., None]*sd+(np.abs(u)*W*fold+L*.12*v*v)[..., None]*nn; c = lin(col)*(.75+.5*R.random())*(1+.12*np.sin(u*9))[..., None]*np.ones((m, w, 1))
    if tip is not None: k = np.clip((v-R.uniform(.55, .95))*5, 0, 1)[..., None]; c = c*(1-k)+lin(tip)*k
    card.grid(P, np.clip(c, 0, 1), idv, tr)
def divers():
    R = np.random.default_rng(12); out = []; Z = np.array([0, 0, 1.]); U = np.array([0, 1., 0])
    c = Card(.42, R); leaf = Leaf(R, 'hortensia', .125, (84, 108, 46), (100, 118, 54), vein=.35, fold=.2, curl=.3); shoot(c, leaf, [0, .003, 0], U, .27, dict(node=.045, opp=1, pet=.2, lang=1., fork=.45, sub=.7, bang=.5, along=1., wood=(120, 96, 64)), 1, .003)   # hortensia
    for q in ([0, .31, .03], [-.09, .25, .02], [.10, .26, .02]):
        for i in range(70): v = nrm(R.normal(size=3)*[1, .8, .7]+[0, .2, .8]); flower(c, np.array(q)+v*[.052, .042, .04], .0135, (186, 168, 176) if i % 3 else (164, 150, 178), 4, (190, 190, 130), nrm(v+R.normal(size=3)*.3))
    out.append(bake(c)); c = Card(.40, R); leaf = Leaf(R, 'rosier', .042, (70, 92, 42), (92, 78, 46), vein=.3, fold=.2); rl = lambda l, c, o, d, u, shade=1.: pinna(l, c, o, d, u, shade, 3, .085)
    shoot(c, leaf, [0, .003, 0], U, .30, dict(node=.034, pet=0, lang=.95, fork=.65, sub=.6, bang=.65, wood=(92, 96, 52), put=rl), 1, .0026)                       # rosier
    for ax in [c.axes[0], *c.axes[1:4]]:
        q = ax[-1]+[0, .004, .02]
        for k, n in ((1., 6), (.75, 5), (.5, 5), (.3, 4)): flower(c, q+Z*(1-k)*.012, .034*k, (176, 60, 72), n, None, nrm(np.array([R.normal()*.3, .35, 1])))
    out.append(bake(c)); c = Card(1.2, R); o = np.array([0, .52, 0]); c.tube([[0, 0, 0], [.01, .3, .01], o], .009, .006, lin((112, 122, 62)))                         # palme en eventail
    for i in range(40): a = (i/39-.5)*4.5; L = (.60+.06*R.normal())*(.80+.20*np.cos(a)); strip(c, o, [np.sin(a), np.cos(a), .15+.2*R.random()], Z, min(L, .60/max(.3, abs(np.sin(a))), .66/max(.3, np.cos(a)) if np.cos(a) > 0 else 9), .036, (84, 104, 58), .10, (150, 136, 84) if R.random() < .3 else None, .5+.5*R.random(), .6, .5)
    out.append(bake(c)); c = Card(.80, R)                                                                                                              # touffe d'iris
    for i in range(3): x = R.normal()*.12; p = curve(R, [x, 0, .0], [R.normal()*.12, 1, 0], .50+.14*R.random(), .03); c.tube(p, .0035, .0022, lin((146, 126, 84))); [strip(c, at(p, t)[0], [R.normal(), 1.2, .3], Z, .05, .016, (150, 128, 82), .2, idv=0., tr=.3) for t in (.6, .78, .97)]
    for i in range(46): x = R.normal()*.12; a = x*2.2+R.normal()*.22; strip(c, [np.clip(x, -.26, .26), 0, .10*R.normal()], [np.clip(a, -.55, .55), 1, .15*R.normal()], nrm([R.normal()*.7, 0, 1]), .30+.36*R.random(), .026+.012*R.random(), (86, 112, 66) if i % 5 else (112, 128, 70), .16, (168, 146, 92) if R.random() < .5 else None, 1, .6)
    out.append(bake(c)); save('divers', out)
def flore():
    """4 x 4 cases de 512 px, unite = largeur d'un quart : paquerette, pissenlit, aigrette, trefle | fleur de trefle, coquelicot, feuilles mortes x 2 | feuilles mortes x 4 | rosette, epi, epi, lavande"""
    R = np.random.default_rng(31); Z = np.array([0, 0, 1.]); cells = {}
    def daisy(c, o):
        for i in range(34): a = i/34*6.283+R.normal()*.06; strip(c, o+np.array([np.cos(a), np.sin(a), 0])*.05, [np.cos(a), np.sin(a), .12], Z, .155+.02*R.normal(), .034, (236, 232, 226), .05, (226, 178, 190) if R.random() < .25 else None, tr=.8, fold=.1)
        for i in range(260): r = .062*np.sqrt(R.random()); a = R.random()*6.283; q = o+[r*np.cos(a), r*np.sin(a), .03+.02*(1-r/.062)]; c.tube([q, q+Z*.004], .0055, .003, lin((222, 172, 34)))
    def dandelion(c, o):
        for k in range(5):
            for i in range(44): a = R.random()*6.283; strip(c, o+Z*k*.012, [np.cos(a), np.sin(a), .1+.25*k], Z, (.20-.032*k)*(.85+.3*R.random()), .020, (232, 184, 30), .06, tr=.7, fold=.1)
    def clock(c, o):
        for i in range(330): v = nrm(R.normal(size=3)); e = o+v*.17; c.tube([o+v*.02, e], .0012, .0010, lin((190, 188, 176))); [c.tube([e, e+nrm(v*.7+nrm(R.normal(size=3)))*.030], .0011, .0008, lin((226, 226, 220))) for _ in range(5)]
        c.tube([o, o+Z*.01], .026, .02, lin((120, 104, 70)))
    def clover(c, o, n=3):
        lf = Leaf(R, 'folioles', .19, (72, 108, 46), (88, 122, 54), vein=.3, fold=.10, curl=.1, wave=.01); lf.M = [master('trefle', R) for _ in range(3)]
        for i in range(n): a = i/n*6.283+.4+R.normal()*.08; lf.put(c, o, [np.cos(a), np.sin(a), .05], Z, .19, idv=1.)
    def clofl(c, o):
        for i in range(150): v = nrm(R.normal(size=3)+[0, 0, .7]); strip(c, o+v*.05, v+R.normal(size=3)*.15, Z, .085, .022, (214, 200, 200) if i % 3 else (206, 172, 184), .1, tr=.7)
    def poppy(c, o):
        for i in range(4): flower(c, o+Z*.01*i, .205, (190, 36, 22), 2, None, nrm(np.array([R.normal()*.25, R.normal()*.25, 1])))
        c.tube([o+Z*.05, o+Z*.09], .030, .026, lin((60, 70, 40))); [c.tube([o+Z*.07, o+[.055*np.cos(a), .055*np.sin(a), .08]], .003, .005, lin((30, 24, 30))) for a in np.linspace(0, 6.2, 26)]
    def dead(shape, col, col2, L):
        def f(c, o): lf = Leaf(R, shape, L, col, col2, vein=.25, fold=.45*R.random()+.15, curl=.9, wave=.10, n=1, veincol=(150, 110, 70)); a = R.random()*6.28; d = np.array([np.cos(a), np.sin(a), 0]); c.tube([o-d*L*.62, o-d*L*.5], .003, .003, lin((90, 66, 44))); lf.put(c, o-d*L*.5, d, Z, L, idv=1.)
        return f
    def rosette(c, o):
        lf = Leaf(R, 'laurier', .2, (78, 104, 48), (92, 114, 56), vein=.3, fold=.2, curl=.3)
        for i in range(11): a = i*2.4; lf.put(c, o, [np.cos(a), np.sin(a), .15+.05*i], Z, .22-.010*i, idv=1.)
    def spike(col, loose):
        def f(c, o):
            b = o-[0, .235, 0]; p = curve(R, b, [R.normal()*.08, 1, 0], .45, .03); c.tube(p, .0032, .0018, lin((150, 142, 84)))
            for i in range(26 if loose else 90):                         # panicule legere, ou epi serre effile
                t = .55+.44*R.random(); q, e = at(p, t); k = 1.15-(t-.55)/.45
                if not loose: strip(c, q, side(R, e, R.random()*6.28, .28), Z, .036*(.5+.5*k), .008, col, .1, idv=.0, tr=.4); continue
                b = q+side(R, e, R.random()*6.28, .85)*.085*k*(.5+.5*R.random()); c.tube([q, (q+b)/2+[0, .006, 0], b], .0011, .0008, lin(col))
                for _ in range(4): strip(c, q+(b-q)*(.45+.55*R.random()), side(R, e, R.random()*6.28, .5), Z, .020, .006, col, .1, idv=.0, tr=.4)
        return f
    def lavender(c, o):
        for i in range(9): x = (i-4)*.022; p = curve(R, o+[x*.5, -.235, 0], [x*5+R.normal()*.06, 1, 0], .30+.14*R.random(), .02); c.tube(p, .0024, .0016, lin((118, 134, 96))); [strip(c, q, side(R, e, R.random()*6.28, .5), Z, .024, .011, (112, 92, 158) if R.random() < .8 else (142, 124, 182), .1, idv=0., tr=.4) for q, e in [at(p, .68+.32*R.random()) for _ in range(34)]]
    SHAPE['trefle'] = chaikin([(0, 0), (.16, .20), (.36, .52), (.40, .80), (.24, .97), (.06, .97), (0, .92)], 2)
    F = [daisy, dandelion, clock, clover, clofl, poppy, dead('platane', (150, 112, 62), (132, 88, 50), .40), dead('platane', (170, 136, 74), (120, 84, 52), .42), dead('chene', (134, 92, 54), (112, 76, 46), .42), dead('deltoide', (182, 150, 60), (160, 126, 56), .38), dead('noisetier', (160, 122, 60), (128, 86, 48), .38), dead('prunus', (156, 84, 44), (176, 130, 58), .40), rosette, spike((158, 144, 92), 1), spike((140, 134, 84), 0), lavender]; out = []
    for q in range(4):
        c = Card(1., R)
        for k in range(4): i = (q//2*2+(k//2))*4+(q % 2)*2+(k % 2); F[i](c, np.array([(k % 2)*.5-.25, (k//2)*.5+.25, 0.]))
        out.append(bake(c))
    save('flore', out)
hash_ = lambda s: sum((i+7)*ord(ch)*131 for i, ch in enumerate(s))
def bare(name, src, fine):
    """rameaux nus d'hiver, memes quarts que les planches feuillues"""
    R = np.random.default_rng(hash_(name)); out = []; S = SP[src]
    for i in range(4):
        big = i > 1; c = Card(S['B'] if big else S['T'], R); g = {**S['g'], 'bud': .006 if not fine else .004, 'fork': .75, 'along': 1.}; k = 1.5 if not big else 2.4
        shoot(c, None, np.array([0, .003, 0]), np.array([0, 1., 0]), c.size*.86, {**g, 'node': c.size*(.060 if fine else .085)}, 2 if not big else 3, c.size*(.0062 if not fine else .0048), .1)
        if S.get('balls') and not fine:
            for j in range(3 if not big else 7): ax = c.axes[R.integers(len(c.axes))]; q = ax[-1]; e = q-[R.normal()*.01, .07, 0]; c.tube([q, e], .0009, .0009, lin((110, 90, 60))); m = np.linspace(-1, 1, 170); X, Y = np.meshgrid(m, m); rr = X*X+Y*Y; M = rr < 1; Z = np.sqrt(np.clip(1-rr, 0, 1)); N = nrm(np.dstack([X, Y, Z])+R.normal(size=(170, 170, 3))*.25); c.add(e+.013*np.dstack([X, Y, Z]), N, lin((112, 88, 54))*(.7+.5*R.random((170, 170, 1))), 0., 0., M)
        out.append(bake(c))
    save(name, out)
def coverage():
    """echelle d'alpha par niveau de mipmap et par quart : la surface feuillue reste constante au loin -> vegetation_planches.json"""
    o = {}
    for f in sorted(os.listdir(OUT)):
        if not (f.startswith('vegetation_') and f.endswith('_a.webp')) or 'ecorce' in f: continue
        a = np.asarray(Image.open(f'{OUT}/{f}'))[::-1, :, 3].astype(np.float32)/255; r = []
        for q in range(4):
            x = a[(q//2)*Q:(q//2)*Q+Q, (q % 2)*Q:(q % 2)*Q+Q]; c0 = (x > .5).mean(); l = []
            for k in range(1, 8): x = x.reshape(x.shape[0]//2, 2, -1, 2).mean((1, 3)); t = np.quantile(x, 1-min(c0*1.03, .98)); l.append(round(float(np.clip(.5/max(t, .04), 1, 9)), 3))
            r.append(l)
        o[f[11:-7]] = r
    json.dump(o, open(f'{OUT}/vegetation_planches.json', 'w'), separators=(',', ':')); print('couverture :', len(o), 'planches')
if __name__ == '__main__':
    todo = sys.argv[1:] or [*SP, 'ramilles', 'ramilles-fines', 'divers', 'flore']
    def one(n):
        t = time.time(); {'divers': divers, 'flore': flore, 'ramilles': lambda: bare(n, 'platane', 0), 'ramilles-fines': lambda: bare(n, 'chene', 1)}.get(n, lambda: species(n))(); print('   ', n, round(time.time()-t, 1), 's', flush=True)
    import multiprocessing as mp; mp.set_start_method('fork'); cv2.setNumThreads(1); ps = []
    for n in todo:
        while sum(p.is_alive() for p in ps) >= 8: time.sleep(.2)
        ps.append(mp.Process(target=one, args=(n,))); ps[-1].start()
    [p.join() for p in ps]
    coverage()
