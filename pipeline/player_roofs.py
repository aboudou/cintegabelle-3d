"""Point le plus haut de chaque batiment (LiDAR) pour le mode survol -> src/player/roofs.json (meme ordre que buildings.json)."""
import json, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..')
mns = np.load(f'{HERE}/raw/mns_core.npy'); B = json.load(open(f'{ROOT}/public/data/buildings.json')); s = 2; H = (mns.shape[0]-1)//4; out = []
def inside(r, x, z):
    c = np.zeros(x.shape, bool); j = len(r)-1
    for i in range(len(r)):
        if r[i][1] != r[j][1]: c ^= ((r[i][1] > z) != (r[j][1] > z)) & (x < (r[j][0]-r[i][0])*(z-r[i][1])/(r[j][1]-r[i][1])+r[i][0])
        j = i
    return c
for q in B:
    a = np.array(q['ring']); lo = np.maximum(((a.min(0)+H)*s).astype(int), 0); hi = np.minimum(((a.max(0)+H)*s).astype(int)+2, mns.shape[0]-1)
    c, l = np.arange(lo[0], hi[0]+1), np.arange(lo[1], hi[1]+1); X, Z = np.meshgrid(c/s-H, l/s-H); v = mns[np.ix_(l, c)][inside(q['ring'], X, Z)]
    out.append(round(max(float(v.max())-190 if v.size else 0, q['gmax']+(q['h'] or 3)), 1))
dst = f'{ROOT}/src/player/roofs.json'; old = json.load(open(dst)) if os.path.exists(dst) else None
json.dump(out, open(dst, 'w'), separators=(',', ':')); print(len(out), 'identique' if out == old else 'ecart max', '' if out == old or not old else max(abs(a-b) for a, b in zip(out, old)))
