"""Telecharge les donnees ouvertes brutes (IGN Geoplateforme + OSM) dans pipeline/raw."""
import json, os, io, sys, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from pyproj import Transformer
Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__)); RAW = os.path.join(HERE, 'raw')
E0, N0 = 580900, 6247000          # origine locale (Lambert-93)
HALF, OUT = 1000, 3000            # demi-cotes : zone detaillee / lointain
to_ll = Transformer.from_crs(2154, 4326, always_xy=True)
UA = {'User-Agent': 'town3d/0.1'}
def get(url, data=None, tries=4):
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, data=data, headers=UA), timeout=90).read()
        except Exception as e:
            err = e
    raise err
def wms(layer, bbox, w, h, fmt):
    q = dict(SERVICE='WMS', VERSION='1.3.0', REQUEST='GetMap', LAYERS=layer, STYLES='', CRS='EPSG:2154',
             BBOX=','.join(map(str, bbox)), WIDTH=w, HEIGHT=h, FORMAT=fmt)
    return get('https://data.geopf.fr/wms-r/wms?' + urllib.parse.urlencode(q))
def grid(name, layer, half, step):
    """grille float32 (ligne 0 = nord), noeuds a -half..+half inclus, pas=step"""
    n = int(2*half/step) + 1; out = np.zeros((n, n), np.float32); T = 1000; jobs = []
    for r in range(0, n, T):
        for c in range(0, n, T):
            h, w = min(T, n-r), min(T, n-c)
            x0 = E0-half+(c-.5)*step; y1 = N0+half-(r-.5)*step
            jobs.append((r, c, h, w, (x0, y1-h*step, x0+w*step, y1)))
    def run(j):
        r, c, h, w, b = j
        a = np.array(Image.open(io.BytesIO(wms(layer, b, w, h, 'image/geotiff')))); out[r:r+h, c:c+w] = a
    list(POOL2.map(run, jobs)); np.save(f'{RAW}/{name}.npy', out)
    ok = out[out > -100]; return f'{name} {out.shape} min {ok.min():.1f} max {ok.max():.1f} trous {(out<=-100).sum()}'
def ortho(name, x0, y1, size, px):
    b = (E0+x0, N0+y1-size, E0+x0+size, N0+y1); open(f'{RAW}/{name}.jpg', 'wb').write(wms('HR.ORTHOIMAGERY.ORTHOPHOTOS', b, px, px, 'image/jpeg')); return name
def wfs(t, half):
    lo, la = to_ll.transform([E0-half, E0+half], [N0-half, N0+half]); feats = []; start = 0
    while True:
        q = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES='BDTOPO_V3:'+t, OUTPUTFORMAT='application/json', SRSNAME='EPSG:2154',
                 COUNT=5000, STARTINDEX=start, BBOX=f'{la[0]},{lo[0]},{la[1]},{lo[1]},urn:ogc:def:crs:EPSG::4326')
        d = json.loads(get('https://data.geopf.fr/wfs/ows?' + urllib.parse.urlencode(q))); feats += d['features']; start += 5000
        if len(d['features']) < 5000: break
    json.dump(feats, open(f'{RAW}/{t}.json', 'w')); return f'{t} {len(feats)}'
def osm():
    lo, la = to_ll.transform([E0-1200, E0+1200], [N0-1200, N0+1200]); b = f'({la[0]},{lo[0]},{la[1]},{lo[1]})'
    q = f'[out:json][timeout:60];(way{b};node{b}[~"."~"."];);out geom tags;'
    r = get('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': q}).encode()); open(f'{RAW}/osm.json', 'wb').write(r); return f'osm {len(json.loads(r)["elements"])}'
POOL2 = ThreadPoolExecutor(6)
if __name__ == '__main__':
    P = ThreadPoolExecutor(8); fs = []; L = 'IGNF_LIDAR-HD_%s_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93'
    fs += [P.submit(grid, 'mnt_core', L % 'MNT', HALF, 1), P.submit(grid, 'mns_core', L % 'MNS', HALF, .5), P.submit(grid, 'mnh_core', L % 'MNH', HALF, .5),
           P.submit(grid, 'mnt_far', 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES', OUT, 10), P.submit(osm)]
    for t in 'batiment troncon_de_route zone_de_vegetation haie surface_hydrographique troncon_de_voie_ferree'.split(): fs.append(P.submit(wfs, t, 1500))
    for r in range(4):
        for c in range(4): fs.append(P.submit(ortho, f'ortho_{r}_{c}', -HALF+c*HALF/2, HALF-r*HALF/2, HALF/2, 2048))
    fs.append(P.submit(ortho, 'ortho_far', -OUT, OUT, 2*OUT, 4096))
    for f in fs:
        try: print(f.result(), flush=True)
        except Exception as e: print('ECHEC', repr(e)[:200], flush=True)
