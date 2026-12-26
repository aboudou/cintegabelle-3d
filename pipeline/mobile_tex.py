"""Images reduites pour telephones et tablettes : public/tex/<nom> -> public/tex/m/<nom>. A relancer apres tout changement de texture.
Les cartes superposees dans une meme image (normales, trames, atlas) sont reduites par moyenne exacte : aucune fuite d'une case a l'autre."""
import os, re, glob
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
T = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/tex/'); M = T + 'm/'; os.makedirs(M, exist_ok=True)
REGLES = [(r'ground_(enrobe|fissure|fin|sable|galets|herbe|paves|pierre|bois|brique|moellon|feuilles|fonte)_[chn]\.webp', 4), (r'ground_noise\.webp', 2), (r'ground_surf(_c)?\.png', 2),
          (r'ground_ortho_[12]_[12]\.jpg', 2), (r'ground_ortho_.*\.jpg', 4), (r'vegetation_.*_[ab]\.webp', 4), (r'buildings_nrm\.webp', 2), (r'human_tissu_.*\.webp', 4), (r'human_[a-z]\d\.webp', 8 / 3)]
def un(f):
    n = os.path.basename(f); k = next((k for r, k in REGLES if re.fullmatch(r, n)), None)
    if not k: return 0
    im = Image.open(f); w, h = round(im.width / k), round(im.height / k)
    if im.mode == 'RGBA':                                    # couleur ponderee par l'opacite : pas de lisere sombre
        a = np.asarray(im, np.float32); q = a[..., 3:] / 255 + .02; r = lambda x: np.asarray(Image.fromarray(x).resize((w, h), Image.BOX)); al = r(a[..., 3]); p = r(q[..., 0])
        o = np.dstack([r(a[..., c] * q[..., 0]) / p for c in range(3)] + [al]); im = Image.fromarray(np.clip(o + .5, 0, 255).astype(np.uint8))
    else: im = im.convert('RGB').resize((w, h), Image.BOX)
    o = M + n
    if n.endswith('.png'): im.save(o, optimize=True)
    elif n.endswith('.jpg'): im.save(o, quality=84, optimize=True)
    else: im.save(o, quality=86, method=4, exact=True)
    return os.path.getsize(o)
with ThreadPoolExecutor(8) as ex: t = list(ex.map(un, sorted(f for f in glob.glob(T + '*') if os.path.isfile(f))))
print(sum(1 for x in t if x), 'images,', round(sum(t) / 1e6, 1), 'Mo')
