"""python tools/impression/eglise_controle.py <solide.npz> [echelle=200] [couche=0.2] : etancheite et ilots sans appui (matiere qui commence dans le vide), couche par couche."""
import sys
import numpy as np, shapely
from multiprocessing import Pool
from manifold3d import Manifold, Mesh
from shapely.geometry import Polygon
import eglise_3mf
ech = float(sys.argv[2]) if len(sys.argv) > 2 else 200; h = float(sys.argv[3]) if len(sys.argv) > 3 else .2; p, F, lot = eglise_3mf.charger(sys.argv[1], ech); M = None
def coupe(k):
    global M
    if M is None: M = Manifold(Mesh(p.astype(np.float32), F.astype(np.uint32)))
    g = shapely.Polygon()
    for l in M.slice((k + .5) * h).to_polygons():                                                         # contours orientes : pleins directs, trous indirects
        q = Polygon(l).buffer(0); a = np.asarray(l); s = (a[:, 0] * np.roll(a[:, 1], -1) - np.roll(a[:, 0], -1) * a[:, 1]).sum(); g = g.symmetric_difference(q) if s < 0 else g.union(q) if not g.intersects(q) else g.symmetric_difference(q)
    return g.buffer(-.1).buffer(.1)
if __name__ == '__main__':
    e = np.sort(np.r_[F[:, :2], F[:, 1:], F[:, [2, 0]]], 1); n = np.unique(e, axis=0, return_counts=True)[1]; print('etanche', bool((n == 2).all()), '|', len(F), 'triangles | dimensions', np.ptp(p, axis=0).round(1), 'mm')
    nb = int(np.ceil(p[:, 2].max() / h))
    with Pool(8) as P: C = P.map(coupe, range(nb), chunksize=20)
    il = []
    for k in range(1, nb):
        bas = C[k - 1].buffer(.05)
        for g in getattr(C[k], 'geoms', [C[k]]):
            if g.area > .08 and not g.intersects(bas): c = g.centroid; il.append((k * h, g.area, c.x, c.y))
    vide = [round(k * h, 1) for k in range(nb) if C[k].is_empty]; print('couches vides', vide); print(len(il), 'ilots sans appui, aire totale', round(sum(i[1] for i in il), 1), 'mm2'); q = max(1, len(il) // 40)
    for z, a, x, y in il: print(f'z={z:6.1f} aire={a:6.2f} x={x:7.1f} y={y:7.1f}')
