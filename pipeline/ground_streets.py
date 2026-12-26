"""Voirie relevee a la main sur le PCRS 5 cm (pipeline/corrections/streets.json, a defaut streets_centre.json) et regularisation du terrain sous la voirie."""
import json, os
import numpy as np, shapely, shapely.ops
from shapely import geometry as G
from fetch import HERE, RAW, HALF
C = os.path.join(HERE, 'corrections')
KEYS = ('chaussees', 'trottoirs', 'places', 'stationnement', 'marquages', 'escaliers', 'caniveaux', 'vert_public', 'arbres_publics', 'sans_trottoir', 'piscines')
FILE = next((n for n in ('streets.json', 'streets_centre.json') if os.path.exists(f'{C}/{n}')), None)
def load():
    d = json.load(open(f'{C}/{FILE}')) if FILE else {}
    return {k: d.get(k, []) for k in KEYS}
def poly(e): return shapely.make_valid(G.Polygon(e['ring'], e.get('holes') or []))
def union(L): return shapely.unary_union([poly(e) for e in L]) if L else G.Polygon()
CENTRE = G.box(-160, -260, 120, 120)                                              # secteur releve en entier
def surveyed(d):
    """emprise ou le releve remplace l'ancienne methode : le centre, et 6 m autour de toute surface relevee ailleurs"""
    u = shapely.unary_union([union(d[k]) for k in ('chaussees', 'trottoirs', 'places')])
    return shapely.unary_union([CENTRE, u.difference(CENTRE).buffer(6)]) if not u.is_empty else G.Polygon()
def stair_zone(d): return shapely.unary_union([G.LineString(e['pts']).buffer(e['largeur'] / 2, cap_style='flat') for e in d['escaliers']]) if d['escaliers'] else G.Polygon()

# ---------- soutenements : pied des parois (walls_terrain.json) et remblais poses par src/world/walls.js
WT, WM = os.path.join(HERE, 'walls_terrain.json'), os.path.join(HERE, 'ground_walls.json'); WJ = os.path.join(HERE, '..', 'public', 'data', 'walls.json')
def bands():
    """bandes a abaisser. walls.py ne liste que les bosses du terrain COURANT : une fois aplanies elles disparaissent de sa liste, d'ou cette memoire (ground_walls.json), purgee des murs qui ont bouge."""
    if not os.path.exists(WT) or not os.path.exists(WJ): return []
    M = {m['id']: G.LineString(np.reshape(m['p'], (-1, 2))) for m in json.load(open(WJ))['murs'] if len(m['p']) >= 4}; key = lambda b: (b['mur'], *np.round(np.mean(b['poly'], 0) * 2).astype(int)); out = {}
    for b in (json.load(open(WM)) if os.path.exists(WM) else []) + json.load(open(WT)):
        if b['mur'] in M and .05 < M[b['mur']].distance(G.LineString(b['poly'][:2])) < .4: out[key(b)] = b
    out = list(out.values()); json.dump(out, open(WM, 'w'), separators=(',', ':')); return out
class Fill:
    """hauteur des remblais derriere les soutenements, meme calcul que src/world/walls.js"""
    def __init__(self, ground):
        self.W, P, L = [], [], []
        for m in (json.load(open(WJ))['murs'] if os.path.exists(WJ) else []):
            if 'r' not in m: continue
            st = []
            for x, z, nx, nz, y, dm in np.reshape(m['r'], (-1, 6)):
                gr = lambda d: float(ground(x + nx * d, z + nz * d)); d = .3
                while d < dm and gr(d) < y - .02: d += .15
                d = min(d, dm) if d > .3 else 0.; st.append((x, z, nx, nz, d, y, max(y, min(gr(d), y + .3)) if d else y))
            st = np.array(st)
            if not st[:, 4].any(): continue
            q = G.Polygon([*st[:, :2], *(st[:, :2] + st[:, 2:4] * st[:, 4:5])[::-1]]).buffer(0); self.W.append(st); P.append(q); L.append(G.LineString(st[:, :2]).buffer(max(.1, m['e'] / 2 - .02), cap_style='flat'))
        self.P = P; self.zone = shapely.unary_union(P) if P else G.Polygon(); self.lines = shapely.unary_union(L) if L else G.Polygon()
        self.Q = [q.buffer(.03) for q in P]; self.zoneq = shapely.unary_union(self.Q) if P else G.Polygon()
        for q in [*P, *self.Q, self.zoneq]: shapely.prepare(q)
        shapely.prepare(self.zone)
    def __call__(self, x, z, edge=False):                                          # edge : bord compris (maillage coupe au ras du remblai)
        x, z = np.asarray(x, float), np.asarray(z, float); out = np.full(x.shape, -99.)
        if not self.P: return out
        hit = np.nonzero(shapely.contains_xy(self.zoneq if edge else self.zone, x.ravel(), z.ravel()))[0]; o = out.ravel(); X, Z = x.ravel()[hit], z.ravel()[hit]
        for st, q in zip(self.W, self.Q if edge else self.P):
            i = np.nonzero(shapely.contains_xy(q, X, Z))[0]
            if not len(i): continue
            p, r_ = st[:-1], st[1:]; d = r_[:, :2] - p[:, :2]; w = np.clip(((X[i, None] - p[:, 0]) * d[:, 0] + (Z[i, None] - p[:, 1]) * d[:, 1]) / np.maximum((d ** 2).sum(1), 1e-9), 0, 1)
            e = np.hypot(X[i, None] - p[:, 0] - d[:, 0] * w, Z[i, None] - p[:, 1] - d[:, 1] * w); k = e.argmin(1); a = np.arange(len(i)); w, e = w[a, k], e[a, k]; m = lambda c: p[k, c] * (1 - w) + r_[k, c] * w
            o[hit[i]] = np.maximum(o[hit[i]], m(5) + (m(6) - m(5)) * np.minimum(1, e / np.maximum(.1, m(4))))
        return o.reshape(x.shape)

def smooth(core, mnt, alt0, roads, blds, lam=6., flat=(), mns=None):
    """core (pas 2 m) regularise sous la voirie : moindres carres sur les points LiDAR eloignes des murs + rigidite de plaque. Le reste ne bouge pas."""
    import scipy.sparse as sp, scipy.sparse.linalg as sl
    from ground_parcel import ROAD, WALK, CONCRETE, CHECK
    LOCK = []; d = load(); n = core.shape[0]; B = shapely.unary_union([G.Polygon(b['ring'], b.get('holes') or []).buffer(0) for b in blds]); shapely.prepare(B)
    Z = surveyed(d); L = [(r, G.LineString([p[:2] for p in r['pts']])) for r in roads]
    old = shapely.unary_union([l.buffer((r['width'] or 3) / 2 + .5) for r, l in L if not r['bridge'] and r['soft'] is False]).difference(Z)
    St = shapely.unary_union([old, union(d['chaussees']), union(d['trottoirs']), union(d['places']), stair_zone(d), *[G.Polygon(p).buffer(0) for p in [*ROAD, WALK, *CONCRETE, CHECK]]])
    br = shapely.unary_union([l.buffer((r['width'] or 5) / 2 + 2.5, cap_style='flat') for r, l in L if r['bridge']]); St = St.difference(br).buffer(.6).difference(br); shapely.prepare(St)
    # noeuds dont une maille touche la voirie
    g = np.arange(n) * 2. - HALF; X, Y = np.meshgrid(g, g); near = shapely.dwithin(St, shapely.points(X, Y), 2.9) if hasattr(shapely, 'dwithin') else shapely.distance(St, shapely.points(X, Y)) < 2.9
    j, i = np.nonzero(near); box = shapely.box(g[i] - 2, g[j] - 2, g[i] + 2, g[j] + 2); T = np.zeros((n, n), bool); T[j, i] = shapely.intersects(St, box); T[[0, -1]] = 0; T[:, [0, -1]] = 0
    for ring, _, fade in flat: T &= ~shapely.contains_xy(G.Polygon(ring).buffer(1), X, Y)
    BD = bands(); HN, LN, alt_ = np.zeros((n, n), bool), np.zeros((n, n), bool), np.full((n, n), 1e9); WLs = []
    for q_ in BD:                                                                 # sommets des triangles qui touchent la bande : cote haut (a descendre) ou cote bas
        pl = np.array(q_['poly']); bp = G.Polygon(pl).buffer(-.08); ax = pl[1] - pl[0]; ln = np.hypot(*ax); inw = (pl[3] - pl[0]) / max(np.hypot(*(pl[3] - pl[0])), 1e-9); u_ = ax / max(ln, 1e-9); WLs.append([pl[0] - inw * .15 - u_ * .25, pl[1] - inw * .15 + u_ * .25])
        if bp.is_empty: continue
        x0, z0, x1, z1 = bp.bounds
        for a_ in range(int((x0 + HALF) // 2), int((x1 + HALF) // 2) + 1):
            for b_ in range(int((z0 + HALF) // 2), int((z1 + HALF) // 2) + 1):
                for V in (((0, 0), (1, 0), (0, 1)), ((1, 0), (0, 1), (1, 1))):
                    if not bp.intersects(G.Polygon([(g[a_ + p_], g[b_ + v_]) for p_, v_ in V])): continue
                    for p_, v_ in V:
                        c0 = np.array([g[a_ + p_], g[b_ + v_]]) - pl[0] + inw * .15; y_ = q_['alt'][0] + (q_['alt'][1] - q_['alt'][0]) * np.clip((c0 * u_).sum() / max(ln, 1e-9), 0, 1); J_, I_ = b_ + v_, a_ + p_
                        if (c0 * inw).sum() < 0: HN[J_, I_] = True; alt_[J_, I_] = min(alt_[J_, I_], y_)
                        else: LN[J_, I_] = True; alt_[J_, I_] = min(alt_[J_, I_], y_)
    # escaliers releves : le terrain dessous est une rampe reguliere (profil LiDAR dans l'axe)
    SN, sy = np.zeros((n, n), bool), np.zeros((n, n))
    for e in d['escaliers']:
        l = G.LineString(e['pts'])
        if l.length < 8: continue
        v_ = np.linspace(0, l.length, int(l.length / .5) + 1); q_ = shapely.get_coordinates(shapely.line_interpolate_point(l, v_)); y_ = np.array([np.median([mnt[min(max(int(round(z + HALF + b_)), 0), mnt.shape[0] - 1), min(max(int(round(x + HALF + a_)), 0), mnt.shape[1] - 1)] for a_ in (-.4, 0, .4) for b_ in (-.4, 0, .4)]) for x, z in q_]) - alt0
        up_ = y_[-1] > y_[0]; y_ = y_ if up_ else y_[::-1]; k_ = np.exp(-.5 * (np.arange(-8, 9) / 4) ** 2); k_ /= k_.sum(); y_ = np.maximum.accumulate(np.convolve(np.r_[2 * y_[0] - y_[8:0:-1], y_, 2 * y_[-1] - y_[-2:-10:-1]], k_, 'valid')); y_ = y_ if up_ else y_[::-1]
        ar = l.buffer(e['largeur'] / 2 + .3, cap_style='flat'); J_, I_ = np.nonzero(shapely.dwithin(ar, shapely.points(X, Y), 2.9)); t_ = shapely.intersects(ar, shapely.box(g[I_] - 2, g[J_] - 2, g[I_] + 2, g[J_] + 2)); J_, I_ = J_[t_], I_[t_]; pr = shapely.line_locate_point(l, shapely.points(g[I_], g[J_])); ins = (pr > .3) & (pr < l.length - .3)
        SN[J_[ins], I_[ins]] = True; sy[J_[ins], I_[ins]] = np.interp(pr[ins], v_, y_)
    T |= HN | LN | SN; T[[0, -1]] = 0; T[:, [0, -1]] = 0; HN &= ~SN; j, i = np.nonzero(T)
    WLs += [np.reshape(m_['r'], (-1, 6))[:, :2] for m_ in (json.load(open(WJ))['murs'] if os.path.exists(WJ) else []) if 'r' in m_ and len(m_['r']) > 6]           # toute paroi coupe la rigidite, avec ou sans bande
    WL = shapely.unary_union([G.LineString(q_) for q_ in WLs]) if WLs else G.LineString(); shapely.prepare(WL)
    cross = lambda ja, ia, jb, ib: shapely.intersects(WL, shapely.linestrings(np.stack([np.stack([g[ia], g[ja]], 1), np.stack([g[ib], g[jb]], 1)], 1))) if len(ja) else np.zeros(0, bool)
    joined = lambda ja, ia, jb, ib: (cross(ja, ia, jb, ib) == (HN[ja, ia] != HN[jb, ib])) & (SN[ja, ia] == SN[jb, ib])          # rigidite entre deux noeuds : meme cote de la paroi, noeuds descendus comptes en bas
    inb = np.zeros((n, n), bool); inb[j, i] = shapely.contains_xy(B, g[i], g[j]); idx = -np.ones((n, n), int); idx[T] = np.arange(T.sum()); m = int(T.sum()); base = core - alt0
    # mesures : grille LiDAR a 1 m, dans la voirie, a l'ecart des murs
    h = np.arange(mnt.shape[0]) * 1. - HALF; bx = np.repeat(np.repeat(T, 2, 0), 2, 1)[:mnt.shape[0], :mnt.shape[1]]; b2 = np.zeros(mnt.shape, bool); b2[:bx.shape[0], :bx.shape[1]] = bx
    b2 |= np.roll(b2, 1, 0) | np.roll(b2, 1, 1); q, p = np.nonzero(b2); x, z = h[p], h[q]; ok = shapely.contains_xy(St, x, z); q, p, x, z = q[ok], p[ok], x[ok], z[ok]
    db = shapely.distance(B, shapely.points(x, z)); w = np.interp(db, [.6, .9, 1.5], [.02, .15, 1.]); v = mnt[q, p] - alt0
    u, t = (x + HALF) / 2, (z + HALF) / 2; a, b = np.minimum(np.floor(u).astype(int), n - 2), np.minimum(np.floor(t).astype(int), n - 2); fu, ft = u - a, t - b; low = fu + ft <= 1
    N = np.stack([np.where(low, b, b + 1) * n + np.where(low, a, a + 1), b * n + a + 1, (b + 1) * n + a], 1); K = np.stack([np.where(low, 1 - fu - ft, fu + ft - 1), np.where(low, fu, 1 - ft), np.where(low, ft, 1 - fu)], 1)
    fid = idx.ravel()[N]; keep = (fid >= 0) | (K < 1e-9); ok = keep.all(1); fid, K, w, v = np.maximum(fid[ok], 0), K[ok], w[ok], v[ok]; M = len(v); A = sp.csr_matrix((K.ravel(), (np.repeat(np.arange(M), 3), fid.ravel())), (M, m))
    # abouts de pont : la rue arrive au niveau du tablier (MNS), le terrain passe juste dessous sur les 3 premiers metres
    top = lambda x_, z_: float(np.median(mns[int(round((z_ + HALF) * 2)) - 1:int(round((z_ + HALF) * 2)) + 2, int(round((x_ + HALF) * 2)) - 1:int(round((x_ + HALF) * 2)) + 2])) - alt0
    for r_, l_ in L:
        if not r_['bridge'] or mns is None: continue
        for e0 in (0, 1):
            P0, P1 = [np.array(l_.interpolate(v_, normalized=False).coords[0][:2]) for v_ in ((0, 3) if e0 == 0 else (l_.length, l_.length - 3))]
            if np.abs(np.r_[P0, P1]).max() > HALF - 6: continue
            ax = (P1 - P0) / 3; nx_ = np.array([-ax[1], ax[0]]); y0 = top(*P0); out_ = P0 - ax * 4; ji = tuple(np.round((out_ + HALF)).astype(int)); print('   about', np.round(P0), 'tablier %.2f terrain a 4 m %.2f' % (y0, mnt[ji[1], ji[0]] - alt0))
            if abs(y0 - (mnt[ji[1], ji[0]] - alt0)) > 1.0: continue
            hw = (r_['width'] or 5) / 2 + 1.2; d0 = (X - P0[0]) * ax[0] + (Y - P0[1]) * ax[1]; d1 = np.abs((X - P0[0]) * nx_[0] + (Y - P0[1]) * nx_[1])
            sel = (d0 > -2.2) & (d0 < 2.6) & (d1 < hw + 1.5); base[sel] = y0 - .03
            LOCK.append((sel, y0 - .03))
    Nk = N[ok]; ps = np.stack([x[ok], z[ok]], 1); good = np.ones(len(ps), bool)      # mesure valable pour un triangle seulement si elle est du meme cote que ses sommets
    for c_ in range(3): v3 = Nk[:, c_]; good &= shapely.intersects(WL, shapely.linestrings(np.stack([ps, np.stack([g[v3 % n], g[v3 // n]], 1)], 1))) == HN.ravel()[v3]; good &= ~SN.ravel()[v3]
    w = np.where(good, w, 0)
    # rappel vers le terrain d'origine : faible, plus faible encore sous les batiments
    dn = shapely.distance(St, shapely.points(X[T], Y[T])); r0 = np.where(inb[T], .001, np.where(dn > .5, .02, .004)); b0 = base[T]
    sd = (HN | LN)[T] & (alt_[T] < 1e8); b0 = np.where(sd, alt_[T], b0); r0 = np.where(sd, .02, r0); st_ = SN[T]; b0 = np.where(st_, sy[T], b0); r0 = np.where(st_, 20., r0)
    for sel, _ in LOCK: r0[sel[T]] = 40.
    R, c = [], 0
    for dj, di in ((0, 1), (1, 0)):
        s = np.zeros((n, n), bool); s[1:-1, 1:-1] = T[1:-1, 1:-1] & T[1 - dj:n - 1 - dj, 1 - di:n - 1 - di] & T[1 + dj:n - 1 + dj or None, 1 + di:n - 1 + di or None]; J, I = np.nonzero(s); c_ = joined(J - dj, I - di, J, I) & joined(J, I, J + dj, I + di); J, I = J[c_], I[c_]; k = len(J)
        R.append(sp.csr_matrix((np.tile([1., -2., 1.], k), (np.repeat(np.arange(k), 3), np.stack([idx[J - dj, I - di], idx[J, I], idx[J + dj, I + di]], 1).ravel())), (k, m)))
    s = T[:-1, :-1] & T[1:, :-1] & T[:-1, 1:] & T[1:, 1:]; J, I = np.nonzero(s); c_ = joined(J, I, J, I + 1) & joined(J, I, J + 1, I) & joined(J, I + 1, J + 1, I + 1) & joined(J + 1, I, J + 1, I + 1); J, I = J[c_], I[c_]; k = len(J); R.append(1.4 * sp.csr_matrix((np.tile([1., -1., -1., 1.], k), (np.repeat(np.arange(k), 4), np.stack([idx[J, I], idx[J + 1, I], idx[J, I + 1], idx[J + 1, I + 1]], 1).ravel())), (k, m)))
    R = sp.vstack(R); Q = lam * (R.T @ R) + sp.diags(r0); sol = b0
    for _ in range(3):                                                            # poids robustes : murets, voitures, perrons mal classes
        e = A @ sol - v; ww = w / (1 + (e / .12) ** 2) if _ else w; W = A.T @ sp.diags(ww); sol = sl.splu((Q + W @ A).tocsc(), permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0., options=dict(SymmetricMode=True)).solve(W @ v + r0 * b0)
    out = core.copy(); out[T] = sol + alt0
    for sel, y_ in LOCK: out[sel] = y_ + alt0
    print('   pied des soutenements :', len(BD), 'bandes,', int(HN.sum()), 'noeuds hauts descendus, max %.2f m' % (core - out)[HN].max() if HN.any() else 0)
    dd = sol - base[T]; vis = ~inb[T] & (dn < .01) & ~(HN | LN | SN)[T]
    print('voirie lissee :', FILE, m, 'noeuds ; ecart sous la voirie (cm) p50/p95/max', *np.round(np.percentile(np.abs(dd[vis]) * 100, [50, 95, 100]), 1))
    big = np.abs(out - core) * vis_(T, vis); J, I = np.nonzero(big > .6); print('   ecarts > 60 cm :', len(J), sorted({(int(g[i_] // 20 * 20), int(g[j_] // 20 * 20)) for i_, j_ in zip(I, J)})[:40]); return out
def vis_(T, v): m = np.zeros(T.shape); m[T] = v; return m

# ---------- marquages : (formes blanches, formes jaunes, passages [(centre, sens de la rue, sens du passage)])
def _dir(p, q): v = np.subtract(q, p).astype(float); return v / max(np.hypot(*v), 1e-9)
def _quad(c, u, n, a, b): return G.Polygon([c - u * a - n * b, c + u * a - n * b, c + u * a + n * b, c - u * a + n * b])
def dashes(l, on, off, w):
    out, s = [], 0.
    while s < l.length - .05: out.append(shapely.ops.substring(l, s, min(s + on, l.length)).buffer(w / 2, cap_style='flat')); s += on + off
    return out
def marks(d):
    out, cross, yellow = [], [], []
    for e in d['marquages']:
        k, p = e['type'], [np.array(q, float) for q in e['pts']]; l = G.LineString(p); g = []
        if k == 'passage':
            u = _dir(p[0], p[-1]); n = np.array([-u[1], u[0]]); m = max(1, int(e.get('bandes') or 5)); cross.append(((p[0] + p[-1]) / 2, n, u)); pas = np.hypot(*(p[-1] - p[0])) / m
            g = [_quad(p[0] + u * pas * (i + .5), u, n, .25, e.get('largeur', 2.5) / 2) for i in range(m)]
        elif k == 'axe': g = dashes(l, *(e.get('motif') or [3, 1.33]), .12)
        elif k in ('axe_continu', 'rive'): g = [l.buffer(.06 if k == 'axe_continu' else .08, cap_style='flat')]
        elif k == 'cedez': g = dashes(l, .5, .5, .5)
        elif k == 'stop': g = [l.buffer(.25, cap_style='flat')]
        elif k == 'ligne_transversale': g = [l.buffer(e.get('largeur', .5) / 2, cap_style='flat')]
        elif k == 'dents':
            for s in np.arange(.3, l.length - .2, .75): c = np.array(l.interpolate(s).coords[0]); u = _dir(c, l.interpolate(s + .1).coords[0]); n = np.array([-u[1], u[0]]); g.append(G.Polygon([c - u * .3 - n * .35, c + u * .3 - n * .35, c + n * .45]))
        elif k == 'fleche':
            u = _dir(p[0], p[-1]); n = np.array([-u[1], u[0]]); tip = p[-1]; sd = {'gauche': -1, 'droite': 1}.get(e.get('sens'), 0)
            if not sd: g = [G.LineString([p[0], tip - u * .9]).buffer(.08, cap_style='flat'), G.Polygon([tip, tip - u * 1.1 + n * .32, tip - u * 1.1 - n * .32])]
            else: c = tip - u * .8; b = c + n * sd * .55; g = [G.LineString([p[0], c, b]).buffer(.08, cap_style='flat', join_style='mitre'), G.Polygon([b + n * sd * .7, b + u * .4, b - u * .4])]
        elif k == 'zebra' and len(p) > 2:
            z = G.Polygon(p).buffer(0); r = z.minimum_rotated_rectangle
            if e.get('plein') or r.geom_type != 'Polygon' or z.geom_type != 'Polygon': g = [z]
            else:
                c = np.asarray(r.exterior.coords); a = c[1] - c[0] if np.hypot(*(c[1] - c[0])) > np.hypot(*(c[2] - c[1])) else c[2] - c[1]; L = np.hypot(*a); a = a / L; dg = np.array([a[0] - a[1], a[0] + a[1]]) * .7071; m = np.array(z.centroid.coords[0])
                g = [z.exterior.buffer(.07).intersection(z)] + [G.LineString([m + a * s - dg * 30, m + a * s + dg * 30]).buffer(.2, cap_style='flat').intersection(z) for s in np.arange(-L, L, 1.3)]
        (yellow if e.get('teinte') == 'jaune' else out).extend(g)
    return out, yellow, cross
COLORS = dict(bleu=0, vert=1, jaune=2, rose=3, lie_de_vin=4)
def painted(d):
    """places de stationnement et motifs : (blanc, [(couleur, forme)])"""
    white, col = [], []
    for e in d['stationnement']:
        if e.get('reel') is False: continue
        q = G.Polygon(e['pts']).buffer(0); edge = q.exterior.buffer(.05, join_style='mitre'); t = e.get('type'); a, b, c, f = [np.array(p, float) for p in e['pts']]
        if t in ('pmr', 'recharge'): col.append((COLORS.get(e.get('teinte'), 0 if t == 'pmr' else 1), q.difference(edge))); white.append(edge)
        elif t == 'bus': k = max(2, int(np.hypot(*(b - a)) / 3)); col += [(2, edge), (2, G.LineString([(a + (b - a) * i / k) if i % 2 else (f + (c - f) * i / k) for i in range(k + 1)]).buffer(.06).intersection(q))]
        elif t == 'livraison': col.append((2, shapely.unary_union([edge, G.LineString([a, c]).buffer(.05), G.LineString([b, f]).buffer(.05)])))
        else: white.append(edge)
    for e in d['places']:
        m = e.get('motif')
        if not m: continue
        if m['type'] == 'losange':
            for r in ('sommets', 'carre'):
                if r in m: q = G.Polygon(m[r]).buffer(0); col.append((3, q.difference(q.buffer(-m.get('bande', .45), join_style='mitre'))))
            c = np.array(m['centre'], float); R = m.get('etoile_rayon', 2.) * .62; st = G.Polygon([c + (R if i % 2 == 0 else R * .55) * np.array([np.cos(v), np.sin(v)]) for i, v in enumerate(np.arange(8) * np.pi / 4)]); col.append((3, st.difference(st.buffer(-.18, join_style='mitre'))))
        elif m['type'] == 'allee': col.append((COLORS.get(m.get('teinte'), 4), G.LineString(m['axe']).buffer(m.get('largeur', 1) / 2, cap_style='flat')))
    return white, col
TINTS = {n: i for i, n in enumerate(('gris', 'beige', 'rougeatre', 'rouge', 'gris_fonce', 'clair', 'rose', 'brun', 'lie_de_vin', 'galets'))}
