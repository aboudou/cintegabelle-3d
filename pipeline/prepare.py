"""raw -> public/data : repere local x=est, y=altitude-ALT0, z=-nord (metres)."""
import json, os, shutil
import numpy as np, shapely
from pyproj import Transformer
from fetch import RAW, HERE, E0, N0, HALF, OUT
DST = os.path.join(HERE, '..', 'public', 'data'); os.makedirs(DST, exist_ok=True)
ALT0 = 190.0
mnt = np.load(f'{RAW}/mnt_core.npy'); mns = np.load(f'{RAW}/mns_core.npy'); far = np.load(f'{RAW}/mnt_far.npy')
core = mnt[::2, ::2]                     # pas 2 m : grille de rendu ET de collision
# zones aplanies : (polygone [x, z], altitude locale, fondu en m). Toutes les mailles touchees par le polygone sont exactement a l'altitude donnee.
FLAT = [([(152.6, -799.6), (163.6, -788.2), (164.35, -788.85), (153.35, -800.25)], 55.05, 2.0),        # allee le long du mur nord-est
        # parvis de l'eglise : terrain sous le dallage, rue ramenee au pied du soutenement (deux paliers), sous les marches
        ([(-23.47, -110.38), (-40.53, -94.07), (-42.12, -95.73), (-25.06, -112.04)], 29.85, .5), ([(-25.13, -116.6), (-40.67, -101.75), (-41.61, -102.72), (-26.06, -117.58)], 29.2, 1.5),
        ([(-42.15, -100.4), (-44.68, -97.98), (-45.37, -98.7), (-42.84, -101.12)], 29.33, 1.), ([(-23.9, -115.2), (-22.9, -115.2), (-22.9, -114.6), (-23.9, -114.6)], 29.2, .3), ([(-22.002, -112.002), (-21.998, -112.002), (-21.998, -111.998), (-22.002, -111.998)], 29.5, .005)]
core = core.copy()
# profil doux sous chaussees, trottoirs et places (la grille de 2 m prend le bruit du LiDAR au pied des murs) : voir ground_streets.py
import ground_streets
_l = lambda n: json.load(open(f'{RAW}/{n}.json')); _p = lambda c: (float(c[0]-E0), float(N0-c[1])); _bf = f'{DST}/buildings.json'
_rd = [dict(width=f['properties']['largeur_de_chaussee'], bridge=f['properties']['position_par_rapport_au_sol'] not in ('0', None), soft=f['properties']['nature'] in ('Sentier', 'Chemin', 'Route empierrée', 'Escalier'), pts=[_p(c) for c in f['geometry']['coordinates']]) for f in _l('troncon_de_route')]
core = ground_streets.smooth(core, mnt, ALT0, [r for r in _rd if any(max(abs(p[0]), abs(p[1])) <= HALF for p in r['pts'])], json.load(open(_bf)) if os.path.exists(_bf) else [dict(ring=[_p(c) for c in q[0]]) for f in _l('batiment') for q in f['geometry']['coordinates']], flat=FLAT, mns=mns)
for ring, alt, fade in FLAT:
    p = shapely.Polygon(ring); x0, z0, x1, z1 = p.buffer(fade + 4).bounds
    for j in range(int((z0+HALF)//2), int((z1+HALF)//2)+2):
        for i in range(int((x0+HALF)//2), int((x1+HALF)//2)+2):
            x, z = i*2-HALF, j*2-HALF; w = max(0., 1-p.distance(shapely.box(x-1.99, z-1.99, x+1.99, z+1.99))/fade); core[j, i] += (alt+ALT0-core[j, i])*w
r2 = lambda v: round(float(v), 2)
def tri(g, step, half, x, z):
    """interpolation triangulaire, diagonale (0,1)-(1,0), identique a src/core/height.js"""
    n = g.shape[0]; u = min(max((x+half)/step, 0), n-1.001); v = min(max((z+half)/step, 0), n-1.001)
    i, j = int(u), int(v); a, b = u-i, v-j; h00, h10, h01, h11 = g[j, i], g[j, i+1], g[j+1, i], g[j+1, i+1]
    return h00+(h10-h00)*a+(h01-h00)*b if a+b <= 1 else h11+(h01-h11)*(1-a)+(h10-h11)*(1-b)
def ground(x, z): return (tri(core, 2, HALF, x, z) if max(abs(x), abs(z)) <= HALF else tri(far, 10, OUT, x, z)) - ALT0
def surf(x, z):                          # MNS (tablier des ponts), mediane 3x3
    c, r = int(round((x+HALF)*2)), int(round((z+HALF)*2)); return float(np.median(mns[max(r-1,0):r+2, max(c-1,0):c+2])) - ALT0
L = lambda c: (r2(c[0]-E0), r2(N0-c[1]))
load = lambda n: json.load(open(f'{RAW}/{n}.json'))
from ground_io import put                # ecriture atomique : une page ouverte ne lit jamais un fichier tronque
dump = lambda n, d: (put(f'{DST}/{n}.json', json.dumps(d, separators=(',', ':'), ensure_ascii=False).encode()), print(n, len(d), os.path.getsize(f'{DST}/{n}.json')//1024, 'Ko'))
inbox = lambda pts, m: any(max(abs(p[0]), abs(p[1])) <= m for p in pts)
for g, n in ((core, 'terrain_core'), (far, 'terrain_far')): put(f'{DST}/{n}.bin', np.clip((g-ALT0+10)*100+.5, 0, 65535).astype('<u2').tobytes())
dump('meta', dict(origin=[E0, N0], alt0=ALT0, coreHalf=HALF, coreN=core.shape[0], coreStep=2, farHalf=OUT, farN=601, farStep=10, heightOffset=-10, heightScale=.01, lat=43.3128, lon=1.5325))
nodes = {}; roads = []
for f in load('troncon_de_route'):
    p = f['properties']; pts = [L(c) for c in f['geometry']['coordinates']]
    if not inbox(pts, HALF): continue
    br = p['position_par_rapport_au_sol'] not in ('0', None)
    d = [pts[0]]                         # densifie a 4 m max
    for a, b in zip(pts, pts[1:]):
        k = max(1, int(np.ceil(np.hypot(b[0]-a[0], b[1]-a[1])/4)))
        d += [(a[0]+(b[0]-a[0])*i/k, a[1]+(b[1]-a[1])*i/k) for i in range(1, k+1)]
    ins = lambda x, z: max(abs(x), abs(z)) < HALF-1
    pts3 = [[r2(x), r2(surf(x, z) if br and ins(x, z) else ground(x, z)), r2(z)] for x, z in d]
    if br:                               # arbres au-dessus du tablier : le MNS depasse la BD TOPO de plusieurs metres -> profil droit entre les deux rives
        zb = [c[2]-ALT0 for c in f['geometry']['coordinates']]
        if max(q[1] for q in pts3) > max(zb)+3:
            y0, y1 = ground(*d[0]), ground(*d[-1]); m = len(pts3)-1
            for i, q in enumerate(pts3): q[1] = r2(max(y0+(y1-y0)*i/m, ground(q[0], q[2])+.05))
    nd = [nodes.setdefault((round(q[0], 1), round(q[1], 1)), len(nodes)) for q in (pts[0], pts[-1])]
    roads.append(dict(id=p['cleabs'], name=p['nom_voie_ban_gauche'] or p['nom_voie_ban_droite'] or p['nom_collaboratif_gauche'], num=p['cpx_numero'], nature=p['nature'],
        width=p['largeur_de_chaussee'], lanes=p['nombre_de_voies'], oneway={'Sens direct': 1, 'Sens inverse': -1}.get(p['sens_de_circulation'], 0), speed=p['vitesse_moyenne_vl'],
        importance=int(p['importance'] or 6), car=p['acces_vehicule_leger'] == 'Libre', private=bool(p['prive']), urban=p['urbain'], bridge=br, a=nd[0], b=nd[1], pts=pts3))
dump('roads', roads)
B = []
for f in load('batiment'):
    p = f['properties']
    for k, poly in enumerate(f['geometry']['coordinates']):
        rings = [[L(c) for c in r[:-1]] for r in poly]
        if not inbox(rings[0], HALF-2): continue
        g = [ground(*q) for q in rings[0]]
        B.append(dict(id=p['cleabs']+(f'_{k}' if k else ''), nature=p['nature'], usage=p['usage_1'], levels=p['nombre_d_etages'], homes=p['nombre_de_logements'], h=p['hauteur'], light=p['construction_legere'],
            walls=p['materiaux_des_murs'], roof=p['materiaux_de_la_toiture'], year=(p['date_d_apparition'] or '')[:4], gmin=r2(min(g)), gmax=r2(max(g)), ring=rings[0], holes=rings[1:]))
# --- corrections relevees sur le PCRS 5 cm, le cadastre et le LiDAR (pipeline/corrections) ; le fichier complet remplace celui du centre
def corrections(B):
    C = os.path.join(HERE, 'corrections'); f = next((f'{C}/{n}' for n in ('buildings_fix.json', 'buildings_fix_centre.json') if os.path.exists(f'{C}/{n}')), None)
    if not f: return B
    d = json.load(open(f)); M = {b['id']: b for b in B}; order = [b['id'] for b in B]
    def setring(b, ring, holes=()):
        g = [ground(*q) for q in ring]; b.update(ring=ring, holes=list(holes), gmin=r2(min(g)), gmax=r2(max(g)))
    for e in d['remove']: M.pop(e['id'], None)
    for e in d['reshape']:
        if e['id'] in M: setring(M[e['id']], e['ring'], e.get('holes', []))
    for e in d['split']:
        src = M.pop(e['id'], None)
        if src is None: continue
        for i, r in enumerate(e['rings']):
            k = e['id']+(f'_s{i}' if i else ''); at = e.get('attrs', [{}]*99)[i]; n = dict(src, id=k, h=at.get('h', src['h']), levels=at.get('levels', src['levels']), light=at.get('light', src['light'])); setring(n, r); M[k] = n; order.append(k)
    for e in d['height']:
        if e['id'] in M: M[e['id']].update(h=e.get('h', M[e['id']]['h']), levels=e.get('levels', M[e['id']]['levels']))
    TOIT = dict(tuile='10', ardoise='20', metal='30', plat='40')
    for e in d['add']:
        n = dict(id=e['id'], nature='Indifférenciée', usage='Résidentiel' if e['kind'] == 'maison' else 'Annexe', levels=e.get('levels'), homes=None, h=e['h'], light=bool(e.get('light')), walls='', roof=TOIT.get(e.get('toit'), ''), year='', kind=e['kind']); setring(n, e['ring']); M[e['id']] = n; order.append(e['id'])
    # annexes deja dessinees d'apres photos (buildings_custom.json) ; toits hors LiDAR (maisons posterieures a 2022) : toit parametrique
    for i in ('PCRS_156_-804', 'PCRS_139_-751', 'PCRS_143_-754'): M.pop(i, None)
    for i in d.get('sans_lidar', []):
        if i in M: M[i]['sans'] = 1
    for b in M.values(): b['h'] = b['h'] or (3.0 if (b['levels'] or 1) < 2 else 5.6)
    for b in M.values():
        if b.get('sans') and b['usage'] == 'Résidentiel': b['h'] = max(b['h'], 2.7*(b['levels'] or 1))
    seen = set(); print('corrections', os.path.basename(f), {k: len(v) for k, v in d.items() if isinstance(v, list)})
    return [M[i] for i in order if i in M and not (i in seen or seen.add(i))]
B = corrections(B)
dump('buildings', B)
def polys(n, props):
    out = []
    for f in load(n):
        g = f['geometry']; cs = g['coordinates']; P = cs if g['type'] == 'MultiPolygon' else [cs] if g['type'] == 'Polygon' else [[cs]] if g['type'] == 'LineString' else [[c] for c in cs]
        for poly in P: out.append(dict({k: f['properties'].get(k) for k in props}, rings=[[L(c) for c in r] for r in poly]))
    return [o for o in out if inbox(o['rings'][0], 1500)]
dump('water', polys('surface_hydrographique', ['nature'])); dump('vegetation', polys('zone_de_vegetation', ['nature'])); dump('hedges', polys('haie', ['hauteur', 'largeur'])); dump('rail', polys('troncon_de_voie_ferree', ['nature']))
t = Transformer.from_crs(4326, 2154, always_xy=True); O = []
for e in load('osm')['elements']:
    if not e.get('tags'): continue
    g = [(e['lon'], e['lat'])] if e['type'] == 'node' else [(q['lon'], q['lat']) for q in e.get('geometry', [])]
    if g: O.append(dict(t=e['type'][0], tags=e['tags'], pts=[L(t.transform(*q)) for q in g]))
dump('osm', [o for o in O if inbox(o['pts'], HALF)])
os.makedirs(f'{DST}/ortho', exist_ok=True)
for n in os.listdir(RAW):
    if n.startswith('ortho'): shutil.copy(f'{RAW}/{n}', f'{DST}/ortho/{n[6:]}')
print('pont:', [(r['name'], [q[1] for q in r['pts']][::5], [r2(ground(q[0], q[2])) for q in r['pts']][::5]) for r in roads if r['bridge']])
print('noms:', sorted({r['name'] for r in roads if r['name']}))
