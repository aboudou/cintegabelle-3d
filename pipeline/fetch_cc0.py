"""Textures photographiees CC0 (Poly Haven) -> pipeline/raw/cc0/<nom>/{albedo,normal,arm,height}.jpg (2K). Empreintes md5 verifiees."""
import json, os, hashlib, urllib.request
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); DST = f'{HERE}/raw/cc0'; UA = {'User-Agent': 'texture-fetch/1.0'}
NAMES = 'brick_wall_006 medieval_red_brick ganges_river_pebbles stone_wall painted_plaster_wall concrete_wall_003 white_plaster_02 asphalt_02 asphalt_01 clay_roof_tiles_02 japanese_sycamore jolcham_oak_bark_01 weathered_brown_planks gravelly_sand leafy_grass rock_tile_floor'.split()
MAPS = dict(albedo=('Diffuse', 'diff'), normal=('nor_gl',), arm=('arm',), height=('Displacement', 'disp'))
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90).read()
def one(n):
    f = json.loads(get(f'https://api.polyhaven.com/files/{n}')); os.makedirs(f'{DST}/{n}', exist_ok=True); size = 0; miss = []
    for k, keys in MAPS.items():
        e = next((f[q]['2k']['jpg'] for q in keys if q in f and 'jpg' in f[q].get('2k', {})), None)
        if not e: miss.append(k); continue
        assert e['url'].startswith('https://dl.polyhaven.org/'), e['url']; b = get(e['url']); assert hashlib.md5(b).hexdigest() == e['md5'] and b[:2] == b'\xff\xd8', (n, k)
        open(f'{DST}/{n}/{k}.jpg', 'wb').write(b); size += len(b)
    return n, size, miss
if __name__ == '__main__':
    tot = 0; dims = {}
    info = json.loads(get('https://api.polyhaven.com/assets?t=textures'))
    with ThreadPoolExecutor(6) as P:
        for n, s, m in P.map(one, NAMES): tot += s; dims[n] = dict(taille_m=[round(v/1000, 2) for v in info[n]['dimensions'][:2]], auteurs=list(info[n].get('authors', {})), page=f'https://polyhaven.com/a/{n}'); print(n, round(s/1e6, 1), 'Mo', dims[n]['taille_m'], 'manque '+str(m) if m else '')
    json.dump(dims, open(f'{DST}/index.json', 'w'), indent=1); print('total', round(tot/1e6), 'Mo')
