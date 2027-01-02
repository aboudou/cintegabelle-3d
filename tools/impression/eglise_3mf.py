"""python tools/impression/eglise_3mf.py <solide.npz> <dossier de sortie> [echelle=200] : projet 3MF peint en 4 couleurs (Creality Print, K2 Plus + CFS), STL d'une seule piece.
Facade tournee vers l'avant du plateau, millimetres, z en haut."""
import json, os, sys, zipfile
from xml.sax.saxutils import escape
import numpy as np
COUL = {'brique': '#C98468', 'tuile': '#7A4B3A', 'pierre': '#E9DFC8', 'sombre': '#2B2B2D'}; CODE = ['', '8', '0C', '1C']   # codes de peinture des emplacements 1 a 4, le 1 etant la base
N = np.array([-.6910, -.7229])                                                                           # normale sortante de la facade ouest (x, z)
def charger(src, ech):
    d = np.load(src); V, F, lot = d['V'], d['F'], d['lot']; k = 1000 / ech; p = np.c_[V[:, 0], -V[:, 2], V[:, 1] - float(d['base'])] * k
    a = -np.pi / 2 - np.arctan2(-N[1], N[0]); c, s = np.cos(a), np.sin(a); p[:, :2] = p[:, :2] @ np.array([[c, s], [-s, c]]); lo, hi = p.min(0), p.max(0); p[:, :2] -= (lo[:2] + hi[:2]) / 2; return p, F, lot
def profil(nom, genre, racine):
    """profil Creality deplie avec ses parents"""
    d = json.load(open(f'{racine}/{genre}/{nom}.json')); b = d.get('inherits'); r = profil(b, genre, racine) if b else {}; r.update(d); return r
def purge(a, b, mini):
    """volume de purge d'une teinte a l'autre (formule des trancheurs Bambu, Orca et Creality), mm3"""
    import colorsys, math
    f = lambda h: [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; A, B = f(a), f(b); lu = lambda c: .3 * c[0] + .59 * c[1] + .11 * c[2]; (h1, s1, v1), (h2, s2, v2) = colorsys.rgb_to_hsv(*A), colorsys.rgb_to_hsv(*B)
    hs = math.hypot(s1 * math.cos(2 * math.pi * h1) - s2 * math.cos(2 * math.pi * h2), s1 * math.sin(2 * math.pi * h1) - s2 * math.sin(2 * math.pi * h2)); hs = min(1.2, hs)
    if lu(B) >= lu(A): l = (lu(B) - lu(A)) ** .7 * 560
    else: l = (lu(A) - lu(B)) * 80; hs = min(.67 * v2 + .33 * v1, hs)
    h = 230 * hs; return round(max(60, math.sqrt(h * h + l * l + h * l)) + mini)
def reglages(racine, couche):
    m = profil('Creality K2 Plus 0.4 nozzle', 'machine', racine); nomp = f'{couche}mm Standard @Creality K2 Plus 0.4 nozzle'; p = profil(nomp, 'process', racine); nomf = 'Hyper PLA @Creality K2 Plus 0.4 nozzle'; f = profil(nomf, 'filament', racine)
    hors = {'type', 'name', 'inherits', 'from', 'instantiation', 'setting_id', 'compatible_printers', 'compatible_printers_condition', 'compatible_prints', 'compatible_prints_condition', 'description', 'renamed_from'}; r = {}
    for d in (m, p): r.update({k: v for k, v in d.items() if k not in hors})
    r.update({k: (v[:1] if isinstance(v, list) else [v]) * 4 for k, v in f.items() if k not in hors | {'filament_id', 'is_custom_defined', 'url'}}); r.setdefault('filament_diameter', ['1.75'] * 4)
    c = list(COUL.values()); mini = int(float(m.get('nozzle_volume', 107) if not isinstance(m.get('nozzle_volume'), list) else m['nozzle_volume'][0]))
    r.update({'name': 'project_settings', 'from': 'project', 'version': '2.0.0.0', 'printer_settings_id': 'Creality K2 Plus 0.4 nozzle', 'print_settings_id': nomp, 'filament_settings_id': [nomf] * 4, 'filament_ids': [f.get('filament_id', '')] * 4, 'filament_colour': c, 'default_filament_colour': c,
              'flush_volumes_matrix': [str(0 if a == b else purge(a, b, mini)) for a in c for b in c], 'flush_volumes_vector': ['140'] * 8, 'flush_multiplier': '1', 'enable_prime_tower': '1', 'wipe_tower_x': ['285'], 'wipe_tower_y': ['285'],
              'enable_support': '0', 'brim_type': 'no_brim', 'sparse_infill_density': '10%', 'sparse_infill_pattern': 'gyroid', 'wall_loops': '2', 'timelapse_type': '0'}); return r
def ecrire(dest, p, F, lot, conf, nom):
    """maillage unique, emplacement 1 par defaut, teintes 2 a 4 en peinture de triangles ; au centre du plateau de 350 mm"""
    sm = ''.join('<vertex x="%.4f" y="%.4f" z="%.4f"/>' % tuple(v) for v in p); pt = [''] + [f' paint_color="{c}"' for c in CODE[1:]]; st = ''.join(f'<triangle v1="{a}" v2="{b}" v3="{c}"{pt[l]}/>' for (a, b, c), l in zip(F.tolist(), lot.tolist()))
    mod = f'''<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="fr" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
<metadata name="Application">BambuStudio-08.00.00.00</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><metadata name="BambuStudio:MmPaintingVersion">0</metadata><metadata name="Title">{escape(nom)}</metadata>
<resources><object id="1" type="model"><mesh><vertices>{sm}</vertices><triangles>{st}</triangles></mesh></object><object id="2" type="model"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources>
<build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 175 175 0" printable="1"/></build></model>'''
    cfg = f'''<?xml version="1.0" encoding="UTF-8"?>
<config><object id="2"><metadata key="name" value="{escape(nom)}"/><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"><metadata key="name" value="{escape(nom)}"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/><metadata key="extruder" value="1"/></part></object>
<plate><metadata key="plater_id" value="1"/><metadata key="plater_name" value=""/><metadata key="locked" value="false"/><model_instance><metadata key="object_id" value="2"/><metadata key="instance_id" value="0"/></model_instance></plate></config>'''
    with zipfile.ZipFile(dest, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
        z.writestr('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        z.writestr('3D/3dmodel.model', mod); z.writestr('Metadata/model_settings.config', cfg); z.writestr('Metadata/project_settings.config', json.dumps(conf, indent=1))
def stl(dest, p, F):
    t = p[F].astype('<f4'); n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-20)[:, None]; a = np.zeros(len(F), np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('c', '<u2')])); a['n'], a['v'] = n, t
    with open(dest, 'wb') as f: f.write(b'Eglise Notre-Dame, Cintegabelle'.ljust(80)); f.write(np.uint32(len(F)).tobytes()); f.write(a.tobytes())
if __name__ == '__main__':
    src, out = sys.argv[1:3]; ech = float(sys.argv[3]) if len(sys.argv) > 3 else 200; couche = sys.argv[4] if len(sys.argv) > 4 else '0.20'; racine = os.environ.get('CREALITY_PROFILS', '/Applications/Creality Print.app/Contents/Resources/profiles/Creality')
    p, F, lot = charger(src, ech); os.makedirs(out, exist_ok=True); nom = f'eglise_cintegabelle_1-{ech:g}'; ecrire(f'{out}/{nom}_4couleurs.3mf', p, F, lot, reglages(racine, couche), nom); stl(f'{out}/{nom}.stl', p, F); print(nom, np.ptp(p, axis=0).round(1), 'mm,', len(F), 'triangles')
