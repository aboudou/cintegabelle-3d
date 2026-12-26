"""Acces a pied : les murs de public/data/walls.json coupent-ils une rue, un escalier, une place ? Compare la zone atteignable (marcheur de rayon 0,35 m, pas de 0,25 m) avec et sans murs. usage : walls_check.py [demi-cote]"""
import json, os, sys, collections
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data'); J = lambda n: json.load(open(f'{D}/{n}.json')); B, R, W = J('buildings'), J('roads'), J('walls')
h = float(sys.argv[1]) if len(sys.argv) > 1 else 420; s = 4; n = int(2 * h * s); cx, cz = (-40, -80) if h < 900 else (0, 0); T = lambda p: ((p[0] - cx + h) * s, (p[1] - cz + h) * s); pr = lambda f: [T(f[i:i + 2]) for i in range(0, len(f), 2)]
im = Image.new('L', (n, n), 1); g = ImageDraw.Draw(im)
for b in B: g.polygon([T(p) for p in b['ring']], fill=0)
for w in J('water'): g.polygon([T(p) for p in w['rings'][0]], fill=0)
for r in R:
    if r['bridge']: g.line([T((p[0], p[2])) for p in r['pts']], fill=1, width=int(5 * s))
def reach(im): o = np.array(im) > 0; o = nd.distance_transform_edt(o) > .35 * s; l, _ = nd.label(o); c = T((-52, -160)); k = collections.Counter(l[int(c[1]) - 40:int(c[1]) + 40, int(c[0]) - 40:int(c[0]) + 40].ravel()); k.pop(0, 0); return l == k.most_common(1)[0][0]
a = reach(im); im2 = im.copy(); g = ImageDraw.Draw(im2)
for m in W['murs']:
    if m.get('k') or m['t'] == 'haie': g.line(pr(m['p']), fill=0, width=max(1, round(max(.2, m.get('e', .5)) * s)))
for q in W['portails']:
    if not q['o']: g.line(pr(q['p']), fill=0, width=1)
b = reach(im2); bad = collections.defaultdict(list)
for r in R:
    P = [(p[0], p[2]) for p in r['pts']]
    for p, q in zip(P, P[1:]):
        for t in np.arange(0, 1, .25):
            x, z = p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t; i, j = map(int, T((x, z)))
            if not (8 <= i < n - 8 and 8 <= j < n - 8): continue
            if a[j - 6:j + 7, i - 6:i + 7].any() and not b[j - 6:j + 7, i - 6:i + 7].any(): bad[(r['nature'], r['name'], r['id'][-6:])].append((round(x, 1), round(z, 1)))
print('surface atteignable', a.sum() / s / s, '->', b.sum() / s / s, 'm2 ;', len(bad), 'voies coupees')
for k, v in bad.items(): print(k, len(v), v[0], v[-1])
l, k = nd.label(a & ~b & (nd.distance_transform_edt(~b) > 2)); A = nd.sum(np.ones_like(l), l, range(1, k + 1)) / s / s
for i in np.argsort(-A)[:12]: c = nd.center_of_mass(l == i + 1); print('enclos', round(A[i]), 'm2 vers', round(c[1] / s - h + cx), round(c[0] / s - h + cz))
if len(sys.argv) > 2: Image.fromarray((np.array(im2) * 60 + a * 60 + b * 120).astype('u1')).save(sys.argv[2])
