"""Teintes de sol tirees du PCRS 5 cm (IGN, Licence Ouverte) pour le secteur bati : ombres d'hiver relevees, toits, vehicules et objets effaces, resolution ramenee a 0,24 m.
L'image brute n'est jamais publiee."""
import os
import numpy as np, cv2
from scipy.ndimage import gaussian_filter as gf, binary_dilation
from fetch import RAW, HALF
def mosaic(N=8192):
    f = f'{RAW}/ground_pcrs_{N}.npy'
    if os.path.exists(f): return np.load(f)
    M = np.zeros((8000, 8000, 3), np.uint8)
    for r in range(20):
        for c in range(20):
            im = cv2.imread(f'{RAW}/pcrs/{r}_{c}.jpg')
            if im is not None: M[r*400:(r+1)*400, c*400:(c+1)*400] = cv2.resize(im, (400, 400), interpolation=cv2.INTER_AREA)[..., ::-1]
    M = cv2.resize(M, (N, N), interpolation=cv2.INTER_LINEAR); np.save(f, M); return M
def ground(B, road, pullpush, target, W=4096):
    """B : emprise des batiments (W x W), road : chaussee certaine. -> couleur lineaire du sol, poids de visibilite, poids du secteur bati, mosaique 8192 corrigee des ombres"""
    M = mosaic(); px = 2 * HALF / W; low = cv2.resize(M, (W, W), interpolation=cv2.INTER_AREA).astype(np.float32) / 255; lin = low ** 2.2; ok = low.max(2) > .02
    L = lin @ np.array([.3, .59, .11], np.float32); rb = lin[..., 2] / np.maximum(lin[..., 0], 1e-3); a = L[road & ok]; q = rb[road & ok]
    t = float(cv2.threshold((np.clip(a / .6, 0, 1) ** .5 * 255).astype(np.uint8), 0, 255, cv2.THRESH_OTSU)[0] / 255) ** 2 * .6; lit, dark = np.median(lin[road & ok & (L > t)], 0), np.median(lin[road & ok & (L < t)], 0); tr = (lit[2] / lit[0] + dark[2] / dark[0]) / 2
    print('PCRS chaussee soleil', lit.round(3), 'ombre', dark.round(3), 'seuil', round(t, 3), 'bleu/rouge', round(float(tr), 2))
    # ombre : bleutee et sombre ; le vert sombre au soleil (B/R faible) n'en est pas
    s = 1 / (1 + np.exp(-(np.log(np.maximum(rb, 1e-3)) - np.log(tr)) / .07)) * np.clip((t * 1.35 - L) / (t * .5), 0, 1); s = np.clip(gf(s, .8), 0, 1); k = np.clip((s - .25) / .4, 0, 1)
    gain = np.clip(lit / dark, 1, 7); fx = lin * (1 + (gain - 1) * k[..., None]); fx *= target / lit                  # chaussee au soleil = meme gris que l'orthophoto
    w = ok.astype(np.float32); w[binary_dilation(B, iterations=max(1, round(.45 / px)))] = 0; gy, gx = np.gradient(gf(k, 1.)); w *= np.clip(1 - (np.abs(gx) + np.abs(gy)) * 3, .02, 1)
    mx, mn = fx.max(2), np.maximum(fx.min(2), 1e-3); w[(mx > .62) | ((fx[..., 2] > fx[..., 1] * 1.25) & (fx[..., 2] > fx[..., 0] * 1.35)) | (fx[..., 0] > fx[..., 1] * 1.9) | (mx < .012)] = 0     # blanc brule, bleu, rouge vif : vehicules, baches, tuiles
    base = pullpush(fx, w)
    # objets de 1 a 2 m (voitures, poubelles, mobilier) : ramenes vers la mediane des 4,5 m alentour
    u = (np.clip(base, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8); md = (np.stack([cv2.medianBlur(u[..., i], 9) for i in range(3)], -1).astype(np.float32) / 255) ** 2.2; dl = np.abs(np.log((base + .01) / (md + .01))).max(2); m = np.clip((dl - .22) / .25, 0, 1)[..., None]; base = base * (1 - m) + md * m
    d = cv2.distanceTransform((~B).astype(np.uint8), cv2.DIST_L2, 5) * px; near = np.clip((30 - d) / 9, 0, 1) * ok
    return base, w * (1 - .7 * m[..., 0]), gf(near, 2), (M, k, gain * target / lit)
