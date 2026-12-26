"""PCRS raster 5 cm (IGN Geoplateforme) + parcelles cadastrales -> pipeline/raw/pcrs/{r}_{c}.jpg : 20x20 dalles de 100 m, 2000 px, r=0 nord, c=0 ouest."""
import os, json, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from fetch import wms, get, to_ll, RAW, E0, N0, HALF
D = f'{RAW}/pcrs'; os.makedirs(D, exist_ok=True)
def tile(j):
    r, c = j; f = f'{D}/{r}_{c}.jpg'
    if os.path.exists(f): return 0
    x0, y1 = E0-HALF+c*100, N0+HALF-r*100; b = wms('PCRS.LAMB93', (x0, y1-100, x0+100, y1), 2000, 2000, 'image/jpeg')
    if b[:2] != b'\xff\xd8': raise ValueError(b[:200])
    open(f+'.tmp', 'wb').write(b); os.replace(f+'.tmp', f); return len(b)
def parcels():
    lo, la = to_ll.transform([E0-HALF, E0+HALF], [N0-HALF, N0+HALF]); out = []; s = 0
    while True:
        q = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES='CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle', OUTPUTFORMAT='application/json', SRSNAME='EPSG:2154', COUNT=5000, STARTINDEX=s, BBOX=f'{la[0]},{lo[0]},{la[1]},{lo[1]},urn:ogc:def:crs:EPSG::4326')
        d = json.loads(get('https://data.geopf.fr/wfs/ows?'+urllib.parse.urlencode(q)))['features']; out += d; s += 5000
        if len(d) < 5000: break
    json.dump(out, open(f'{RAW}/parcelle.json', 'w')); return len(out)
def cad_bati():
    lo, la = to_ll.transform([E0-HALF, E0+HALF], [N0-HALF, N0+HALF])
    q = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES='CADASTRALPARCELS.PARCELLAIRE_EXPRESS:batiment', OUTPUTFORMAT='application/json', SRSNAME='EPSG:2154', COUNT=5000, BBOX=f'{la[0]},{lo[0]},{la[1]},{lo[1]},urn:ogc:def:crs:EPSG::4326')
    d = json.loads(get('https://data.geopf.fr/wfs/ows?'+urllib.parse.urlencode(q)))['features']; json.dump(d, open(f'{RAW}/cadastre_batiment.json', 'w')); return len(d)
if __name__ == '__main__':
    with ThreadPoolExecutor(10) as P:
        a, b = P.submit(parcels), P.submit(cad_bati); n = err = 0
        for f in [P.submit(tile, (r, c)) for r in range(20) for c in range(20)]:
            try: n += f.result()
            except Exception as e: err += 1; print(repr(e)[:150])
        print('parcelles', a.result(), 'batiments cadastre', b.result(), 'Mo', n//10**6, 'echecs', err)
