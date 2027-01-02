"""python tools/impression/eglise_solide.py <eglise.json> <dossier> : solide etanche de l'eglise, une teinte par triangle (metres, y en haut).
Chaque triangle visible devient un prisme enfonce dans la matiere, chaque pave reste plein ; un noyau obtenu par remplissage bouche l'interieur. Suite : eglise_3mf.py
Dependances en plus de requirements.txt : manifold3d, trimesh, scikit-image, embreex, networkx"""
import json, sys, time
import numpy as np, shapely, trimesh
from manifold3d import Manifold, Mesh, OpType, CrossSection
from scipy import ndimage
from shapely.geometry import Polygon
from shapely.ops import unary_union
from skimage.measure import marching_cubes
src, out = sys.argv[1:3]; t0 = time.time(); D = json.load(open(src)); dire = lambda *a: print(f'{time.time()-t0:5.1f}s', *a, flush=True)
ROLES = ['brique', 'tuile', 'pierre', 'sombre']; EP = .42
def role(b, l, c):
    lum = .3 * c[0] + .59 * c[1] + .11 * c[2]
    if b == 'K':
        if l in (0, 1, 18): return 'brique'
        if l in (13, 19, 33): return 'sombre'
        if l == 11: return 'pierre'
        if l == 17: return 'sombre' if lum < 70 else 'pierre' if c[0] > 200 else 'tuile'
        return 'tuile'
    if l in (4, 5, 6, 10): return 'pierre'
    if l in (7, 8): return 'tuile'
    if l == 9: return 'tuile' if abs(c[0] - 0x3b) < 3 and abs(c[1] - 0x2c) < 3 else 'sombre' if lum < 75 else 'brique'
    return 'brique'
T = np.array([t['p'] for t in D['tri']], float); R = np.array([ROLES.index(role(t['b'], t['l'], t['c'])) for t in D['tri']])
T[..., 1] = np.where(np.abs(T[..., 1] - D['bas']) < .02, 27, T[..., 1])                                   # clocher prolonge jusque sous le socle
N = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); L = np.linalg.norm(N, axis=1); ok = L > 1e-6; T, R, N = T[ok], R[ok], N[ok] / L[ok][:, None]
BF = np.array([[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]])
solides = [[] for _ in ROLES]; faces = [T]
def solide(V, F, r):
    V = np.asarray(V, float); vol = np.einsum('ij,ij->i', V[F[:, 0]], np.cross(V[F[:, 1]], V[F[:, 2]])).sum()
    if vol < 0: F = F[:, ::-1]
    if abs(vol) < 1e-8: return
    m = Manifold(Mesh(V.astype(np.float32), F.astype(np.uint32)))
    if m.is_empty(): return
    solides[r].append(m); faces.append(V[F])
for b in D['boites']: solide(b['p'], BF, ROLES.index(b['role']) if 'role' in b else ROLES.index(role(b['b'], b['l'], b['c'])))
def plan(c): a = np.array(c, float); return CrossSection([a if (a[:, 0] * np.roll(a[:, 1], -1) - np.roll(a[:, 0], -1) * a[:, 1]).sum() > 0 else a[::-1]])
for l in D['lames']:                                                                                     # contour plan extrude de part et d'autre
    c, n = np.array(l['c']), np.array(l['n']); e = np.cross([0, 1, 0], n); o = c[0]; m = plan(np.c_[(c - o) @ e, c[:, 1] - o[1]]).extrude(2 * l['d']).transform(np.c_[e, [0, 1, 0], n, o - n * l['d']])
    assert m.volume() > 0; solides[ROLES.index(l['role'])].append(m); q = m.to_mesh(); faces.append(np.asarray(q.vert_properties)[:, :3][np.asarray(q.tri_verts)].astype(float))
dire('paves et lames', [len(s) for s in solides])
# epaisseur : EP, ou moins si la matiere s'arrete avant (bandeaux, moulures)
tout = np.concatenate(faces); scene = trimesh.Trimesh(tout.reshape(-1, 3), np.arange(len(tout) * 3).reshape(-1, 3), process=False); G = T.mean(1); ep = np.full(len(T), EP); NF = scene.face_normals
for w in (0, .75):
    for k in range(3 if w else 1):
        o = G * (1 - w) + T[:, k] * w - N * .004; pt, ir, it = scene.ray.intersects_location(o, -N, multiple_hits=True); d = np.linalg.norm(pt - o[ir], axis=1) + .004
        bon = (np.einsum('ij,ij->i', NF[it], -N[ir]) > .2) & (d > .012); np.minimum.at(ep, ir[bon], d[bon])
toit = (R == 1) & (N[:, 1] > .5); ep[toit] = .36; ep = np.maximum(ep, .03); dire('epaisseurs', np.percentile(ep, [5, 25, 50]).round(3))
PF = np.array([[0, 1, 2], [3, 5, 4], [0, 3, 4], [0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 3], [2, 3, 0]])
for t, n, e, r in zip(T, N, ep, R):
    i = t[:, 1].argmax(); o = np.delete(t, i, 0)
    if min(abs(t[i, 1] - y) for y in (83, 70, 54.4)) < .01 and np.ptp(o[:, 1]) < .01 and t[i, 1] - o[0, 1] > 2:  # pans de fleche : pleins jusqu'a l'axe, un prisme ressortirait a la pointe
        solides[r].append(Manifold.hull_points(np.r_[t, [[t[i, 0], o[0, 1], t[i, 2]]]].astype(np.float32))); continue
    m = Manifold(Mesh(np.r_[t, t - n * e].astype(np.float32), PF.astype(np.uint32)))
    if not m.is_empty(): solides[r].append(m)
dire('prismes', [len(s) for s in solides])
RING = Polygon(D['anneau'])
# ressaut entre deux bas toits : la scene laisse un vide sous le plus haut, ferme ici par un mur
hauteur = lambda t, n, x, z: t[0, 1] - ((x - t[0, 0]) * n[0] + (z - t[0, 2]) * n[2]) / n[1]
bt = [(Polygon(t[:, [0, 2]]), t, n) for t, n, q in zip(T, N, R) if q == 1 and n[1] > .5 and 35 < t[:, 1].mean() < 46]
for q, t, n in bt:
    for i in range(3):
        a, b = t[i], t[(i + 1) % 3]; l = np.hypot(*(b - a)[[0, 2]]); c = (a + b) / 2
        if l < 1.2: continue
        d = np.array([(b - a)[2], 0, -(b - a)[0]]) / l; d = -d if np.dot((t.mean(0) - c), d) > 0 else d; e = c + d * .25; pe = shapely.Point(e[0], e[2])
        if not RING.buffer(-.1).contains(pe): continue
        v = [hauteur(t2, n2, e[0], e[2]) for q2, t2, n2 in bt if q2.contains(pe)]
        if v and .5 < c[1] - max(v) < 6:
            k = d * .42; w = np.array([a, b, b - k, a - k]); h = w - [0, c[1] - max(v) + 1.5, 0]; solide(np.r_[h, w - [0, .05, 0]], BF, 0); dire('mur de ressaut', a.round(1), b.round(1))
# l'emprise que rien ne couvre (invisible du sol dans la scene) est fermee dans le plan du toit le plus proche
plat = (np.abs(N[:, 1]) > .2) & (T[..., 1].min(1) > 35); couv = unary_union([Polygon(t[:, [0, 2]]).buffer(.02) for t in T[plat]]); pans = [(Polygon(t[:, [0, 2]]), t, n) for t, n, q in zip(T, N, R) if q == 1 and n[1] > .5]
for g in getattr(Polygon(D['anneau']).difference(couv).buffer(-.03).buffer(.03), 'geoms', []):
    if g.area < .02: continue
    _, t, n = min(pans, key=lambda q: (round(q[0].distance(g), 1), q[1][:, 1].mean())); g = g.buffer(.12, join_style=2); h = lambda x, z: t[0, 1] - ((x - t[0, 0]) * n[0] + (z - t[0, 2]) * n[2]) / n[1] - .03
    for z_, e0, e1, r_ in ((g, 0, .36, 1), (g.intersection(RING.buffer(-.02)), .3, 3, 0)):                    # tuile, puis maconnerie jusqu'au mur
        m = plan(z_.exterior.coords[:-1]).extrude(1).warp_batch(lambda v: np.c_[v[:, 0], h(v[:, 0], v[:, 1]) - np.where(v[:, 2] > .5, e0, e1), v[:, 1]]); q = m.to_mesh(); solide(np.asarray(q.vert_properties)[:, :3].astype(float), np.asarray(q.tri_verts).astype(int), r_)
    dire('toit comble', round(g.area, 2), 'm2 a', round(float(h(g.centroid.x, g.centroid.y)), 1))
# un coin du bas toit sud traverse la facade ouest dans la scene : coupe au nu du mur
A, R_ = np.array([-20, -110.51]), np.array([-.7229, .6910]); nf = np.array([-.6910, -.7229]); o = A - R_ - nf * .32
coin = Manifold.cube((27, 4, 11)).transform(np.array([[R_[0], nf[0], 0, o[0]], [0, 0, 1, 36.95], [R_[1], nf[1], 0, o[1]]])); solides[1] = [m - coin if not (m ^ coin).is_empty() else m for m in solides[1]]
# socle : terrain reel, 2,5 m autour du batiment et du parvis
S = D['sol']; H = np.array(S['y']).reshape(S['NZ'], S['NX']); emp = unary_union([Polygon(D['anneau']).buffer(.3)] + [Polygon(p).buffer(.1) for p in D['parvis']] + [Polygon([(-18.5, -69.6), (-11.4, -76), (-4.5, -69.6), (-11.4, -62.8)])]); zone = emp.buffer(9).buffer(-6.5).simplify(.05); zone = Polygon(zone.exterior)
H = ndimage.gaussian_filter(H, 1.2); gx, gz = S['X0'] + np.arange(S['NX']) * S['PAS'], S['Z0'] + np.arange(S['NZ']) * S['PAS']; X, Z = np.meshgrid(gx, gz); din = shapely.contains_xy(zone, X, Z); base = float(np.floor((H[din].min() - .8) * 20) / 20); dire('socle', 'base', base, 'sol', H[din].min(), H[din].max())
nz, nx = H.shape; id_ = np.arange(nz * nx).reshape(nz, nx); q = np.stack([id_[:-1, :-1], id_[1:, :-1], id_[1:, 1:], id_[:-1, 1:]], -1).reshape(-1, 4); haut = np.r_[q[:, [0, 1, 2]], q[:, [0, 2, 3]]]; n = nz * nx
bord = np.r_[id_[0, :], id_[1:, -1], id_[-1, -2::-1], id_[-2:0:-1, 0]]; bs = np.c_[bord, np.roll(bord, -1)]; V = np.r_[np.c_[X.ravel(), H.ravel(), Z.ravel()], np.c_[X.ravel(), np.full(n, base - 1), Z.ravel()]]
F = np.r_[haut, haut[:, ::-1] + n, np.c_[bs[:, 0], bs[:, 1], bs[:, 1] + n], np.c_[bs[:, 0], bs[:, 1] + n, bs[:, 0] + n]]; tm = trimesh.Trimesh(V, F, process=False); F = F if tm.volume > 0 else F[:, ::-1]; champ = Manifold(Mesh(V.astype(np.float32), F.astype(np.uint32)))
coupe = plan(zone.exterior.coords[:-1]).extrude(80).transform(np.array([[1, 0, 0, 0], [0, 0, 1, base - 1], [0, 1, 0, 0]], float))
if coupe.volume() < 0: raise SystemExit('socle retourne')
socle = champ ^ coupe; assert not socle.is_empty(), (champ.status(), coupe.status()); solides[2].append(socle); dire('socle', round(socle.volume()))
# noyau : tout ce que l'exterieur n'atteint pas, en retrait de 15 cm
P = .1; lo = np.array([gx[0] + 2, base - 1, gz[0] + 2]); dim = np.array([int(62 / P), int((87 - base) / P) + 10, int(68 / P)]); occ = np.zeros(dim, bool)
aire = np.concatenate([T, *[f for f in faces[1:]]]); e1, e2 = aire[:, 1] - aire[:, 0], aire[:, 2] - aire[:, 0]; lm = np.maximum(np.linalg.norm(e1, axis=1), np.maximum(np.linalg.norm(e2, axis=1), np.linalg.norm(e1 - e2, axis=1))); nb = np.ceil(lm / (P * .6)).astype(int) + 1
for k in np.unique(nb):
    s = nb == k; i, j = np.meshgrid(np.arange(k + 1), np.arange(k + 1)); g = (i + j) <= k; u, v = i[g] / k, j[g] / k
    for c in np.array_split(np.nonzero(s)[0], max(1, s.sum() * len(u) // 4000000 + 1)):
        p = aire[c, 0][:, None] + e1[c][:, None] * u[None, :, None] + e2[c][:, None] * v[None, :, None]; ix = np.floor((p.reshape(-1, 3) - lo) / P).astype(int); ix = ix[((ix >= 0) & (ix < dim)).all(1)]; occ[ix[:, 0], ix[:, 1], ix[:, 2]] = True
cx, cz = lo[0] + (np.arange(dim[0]) + .5) * P, lo[2] + (np.arange(dim[2]) + .5) * P; CX, CZ = np.meshgrid(cx, cz, indexing='ij'); hs = ndimage.map_coordinates(H, [(CZ - gz[0]) / S['PAS'], (CX - gx[0]) / S['PAS']], order=1, mode='nearest'); cy = lo[1] + (np.arange(dim[1]) + .5) * P
sous = (cy[None, :, None] < hs[:, None, :]) & shapely.contains_xy(zone, CX, CZ)[:, None, :]; occ |= sous; dire('voxels', dim)
# interieur : ce que l'exterieur n'atteint pas une fois les joints bouches a 30 cm, puis regonfle jusqu'aux parois sans ressortir par les fentes
gros = ndimage.binary_dilation(occ, iterations=3); lab, _ = ndimage.label(~gros); dedans = ~gros & (lab != lab[0, -1, 0]); del lab, gros
# et tout ce qui est sous les toits, a 90 cm de leur bord : des fentes subsistent entre le haut des murs et les pans
for haute in (True, False):
    g = [(q, t, n) for q, t, n in pans if (t[:, 1].mean() > 46) == haute]; zone_ = unary_union([q.buffer(.02) for q, _, _ in g]).buffer(-.9).intersection(RING.buffer(-.55) if haute else RING); top = np.full(CX.shape, -9.)
    for q, t, n in g: k = shapely.contains_xy(q.buffer(.05), CX, CZ); top[k] = np.maximum(top[k], (t[0, 1] - ((CX - t[0, 0]) * n[0] + (CZ - t[0, 2]) * n[2]) / n[1])[k])
    dedans |= (cy[None, :, None] < top[:, None, :] - .1) & shapely.contains_xy(zone_, CX, CZ)[:, None, :] & (cy[None, :, None] > base)
bas_ = RING.buffer(-.6).difference(Polygon([A + R_ * u + nf * d for u, d in ((-2, 2), (27, 2), (27, -1.8), (-2, -1.8))])); dedans |= (cy < 38)[None, :, None] & (cy > base)[None, :, None] & shapely.contains_xy(bas_, CX, CZ)[:, None, :]
dedans &= ~occ; dedans = ndimage.binary_dilation(dedans, iterations=5, mask=~occ); dire('interieur', round(dedans.sum() * P ** 3), 'm3'); dehors = ~(occ | dedans)
dist = ndimage.distance_transform_edt(~dehors, return_indices=False).astype(np.float32) * P; del occ, dedans, dehors; dire('distances'); dist = np.pad(dist[::2, ::2, ::2], 1); v, f, *_ = marching_cubes(dist, .24); v = (v - 1) * 2 * P + lo + P / 2; tm = trimesh.Trimesh(v, f, process=False); f = f if tm.volume > 0 else f[:, ::-1]; noyau = Manifold(Mesh(v.astype(np.float32), f.astype(np.uint32))); dire('noyau', noyau.status(), noyau.num_tri(), round(noyau.volume()), 'm3')
# union par teinte puis globale, l'identifiant d'origine garde la teinte de chaque triangle
U = [Manifold.batch_boolean(s, OpType.Add).as_original() for s in solides]; dire('union par teinte', [u.num_tri() for u in U]); noyau = noyau.as_original(); ids = {u.original_id(): i for i, u in enumerate(U)}; ids[noyau.original_id()] = 0
E = Manifold.batch_boolean([*U, noyau], OpType.Add).trim_by_plane((0, 1, 0), base); dire('union', E.status(), E.num_tri(), round(E.volume()), 'm3')
dire('union', E.num_tri())
# ce qui commencerait dans le vide (coins de debords, culots) recoit un petit corbeau a 45 degres, pour imprimer sans supports
from shapely.ops import nearest_points
def couche(m, z):
    g = Polygon()
    for l in m.slice(z).to_polygons(): g = g.symmetric_difference(Polygon(l).buffer(0))
    return g.buffer(-.02).buffer(.02)
for tour in range(3):
    Z = E.transform(np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0]], float)); pas = .04; av = couche(Z, base + pas / 2); coins = []; piles = [av]
    for k in range(1, int((86.6 - base) / pas)):
        z = base + (k + .5) * pas; g = couche(Z, z)
        for i in getattr(g, 'geoms', [g]):
            if i.area < .002 or i.intersects(av.buffer(.01)): continue
            for n_ in range(2, 60):                                                                      # descend jusqu'a trouver un appui a moins de 45 degres
                if n_ > len(piles): break
                b = piles[-n_]; gros_ = [q for q in getattr(b, 'geoms', [b]) if q.area > .3]
                if not gros_: break
                b = unary_union(gros_); d = i.distance(b)
                if d <= n_ * pas * 1.05 + .02:
                    x = nearest_points(b, i)[0]; c = np.array(i.centroid.coords[0]); v = np.array(x.coords[0]) - c; v /= max(np.hypot(*v), 1e-6); o = np.array(x.coords[0]) + v * .12; w = .12; pts = [(*q, z + pas) for q in np.array(i.simplify(.02).exterior.coords)[:-1]] + [(o[0] + a_ * w, o[1] + b_ * w, z - n_ * pas + c_) for a_ in (-1, 1) for b_ in (-1, 1) for c_ in (-.12, .0)]
                    coins.append(Manifold.hull_points(np.array(pts, np.float32))); break
        av = g; piles.append(g); piles = piles[-60:]
    dire('tour', tour, 'corbeaux', len(coins))
    if not coins: break
    K_ = Manifold.batch_boolean(coins, OpType.Add).transform(np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0]], float)).as_original(); ids[K_.original_id()] = 0; E = E + K_
C = E.decompose(); C.sort(key=lambda c: -abs(c.volume())); dire('composantes', len(C), [(round(c.volume(), 3), [round(x, 1) for x in c.bounding_box()]) for c in C[:8]])
m = C[0].to_mesh(); V, F = np.asarray(m.vert_properties)[:, :3].astype(float), np.asarray(m.tri_verts).astype(int); lot = np.zeros(len(F), int); ri = np.asarray(m.run_index) // 3
for a, b, o in zip(ri[:-1], ri[1:], m.run_original_id): lot[a:b] = ids.get(int(o), 0)
mf, mt = np.asarray(m.merge_from_vert).astype(int), np.asarray(m.merge_to_vert).astype(int); red = np.arange(len(V)); red[mf] = mt; F = red[F]; u, F = np.unique(F, return_inverse=True); V = V[u]; F = F.reshape(-1, 3)
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
E2 = np.r_[F[:, :2], F[:, 1:]]; nc, lab = connected_components(coo_matrix((np.ones(len(E2)), (E2[:, 0], E2[:, 1])), shape=(len(V),) * 2)); vol = np.bincount(lab[F[:, 0]], np.einsum('ij,ij->i', V[F[:, 0]], np.cross(V[F[:, 1]], V[F[:, 2]])) / 6, nc); garde = lab[F[:, 0]] == vol.argmax(); dire('cavites internes retirees', nc - 1, 'volume', round(vol.sum() - vol.max(), 3), 'm3'); assert (np.delete(vol, vol.argmax()) < 0).all()
F, lot = F[garde], lot[garde]; u, F = np.unique(F, return_inverse=True); V = V[u]; F = F.reshape(-1, 3)
np.savez(out + '/solide.npz', V=V, F=F, lot=lot, base=base, roles=ROLES); ar = trimesh.Trimesh(V, F, process=False); dire('fini', len(F), 'triangles, etanche', ar.is_watertight, 'coques', ar.body_count, {r: round(float(ar.area_faces[lot == i].sum())) for i, r in enumerate(ROLES)}, 'bornes', ar.bounds.round(2).tolist())
