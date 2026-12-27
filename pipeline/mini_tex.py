"""Images de la version Économe, et types de sol compacts des deux versions legeres : public/tex/s/. A relancer apres mobile_tex.py ou tout changement de ces images. Pillow suffit.
Seulement les images lourdes qui n'ont pas besoin d'etre fines ; les autres viennent de tex/m et sont reduites au chargement."""
import os, gzip
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
P = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/'); T = P + 'tex/'; S = T + 's/'; os.makedirs(S, exist_ok=True)
L = [('ground_mat.png', T, 2), ('ground_mat_c.png', T, 2), ('ground_surf.png', T + 'm/', 2), ('buildings_alb.webp', T, 2)] + [(f'ground_ortho_{r}_{c}.jpg', T + 'm/', 2) for r in range(4) for c in range(4)]
t = 0
for n, d, k in L:                                            # moyenne exacte : les couches empilees ne debordent pas l'une sur l'autre
    im = Image.open(d + n).convert('RGB'); im = im.resize((im.width // k, im.height // k), Image.BOX); im.save(S + n, **({'optimize': True} if n.endswith('png') else {'quality': 86, 'optimize': True} if n.endswith('jpg') else {'quality': 88, 'method': 4})); t += os.path.getsize(S + n)
# types de sol, sans perte : deux cases de 0,5 m par octet. Le navigateur lirait l'image en 64 Mo ; ici 8. Jamais de reduction : cette carte ecarte les arbres de la chaussee.
im = Image.open(P + 'data/ground_type.png'); b = im.tobytes(); assert im.mode == 'L' and max(b) < 16 and im.width % 2 == 0
with open(S + 'ground_type.bin', 'wb') as f: f.write(gzip.compress(bytes(x | y << 4 for x, y in zip(b[::2], b[1::2])), 9, mtime=0))
t += os.path.getsize(S + 'ground_type.bin')
print(len(L) + 1, 'fichiers,', round(t / 1e6, 1), 'Mo')
