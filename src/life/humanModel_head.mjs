// Tete en surface implicite. Repere local en millimetres : x lateral, y haut (0 = axe des yeux), f avant (0 = axe des oreilles).
import { su, ss, si, sph, ell, cap, chain, table, clamp, mix, sst, bump, sqrt, abs, min, max, sin, cos, hypot, PI, atan2, fbm } from './humanModel_geo.mjs';
export const HEAD0 = { w: 1, cranW: 1, cranL: 1, faceW: 1, lower: 1, jaw: 1, jawY: 0, chin: 1, chinF: 0, cheek: 0, bone: 1, brow: 1, eye: 1, eyeX: 31.2, tilt: 1.6, open: 1, hood: 0, noseL: 1, noseW: 1, noseF: 1, hump: 0, tipUp: 0, lip: 1, lipW: 1, ear: 1, earOut: 1, neck: 1, adam: 1, age: 0, kid: 0, sag: 0, fore: 0, smile: 1, browY: .6, asym: .6 };
export const EYE = { R: 12.4, L: 14.1, y: 0, f: 70.5 };
export function makeHead(opt) {
  const p = { ...HEAD0, ...opt }, K = p.kid, ex = p.eyeX * (1 - .03 * K), ey = 0, ef = EYE.f - 3 * K, er = EYE.R, lr = EYE.L, g = {};
  // face : sections horizontales [y, demi-largeur, avancee avant (depuis f=20), demi-profondeur arriere]
  const face = table([[-122, 12, 38, 20], [-114, 25, 52, 28], [-104, 30, 62, 34], [-92, 36 + 2 * p.jaw, 64.5, 38], [-78, 42.5 + 3 * p.jaw, 67, 40], [-62, 48.5 + 3 * p.jaw, 68.5, 40], [-46, 54.5 + 2 * p.jaw, 67, 40], [-30, 61.5, 63.5, 40], [-14, 64.5, 62, 42], [2, 66, 64, 46], [18, 66.5, 71, 50], [34, 65, 72, 56], [50, 60, 67, 60], [70, 50, 56, 55], [90, 34, 38, 40]].map(([y, a, b, c]) => [y, a * p.faceW, b, c]));
  const o = new Float64Array(3), eyeO = {};
  // ouverture des paupieres : bords superieur et inferieur en fonction de x (0 = centre de l'oeil, + = vers la tempe)
  const HW = 14.3 * p.eye, lidU = x => { const s = clamp((x + .6) / HW, -1, 1), q = 1 - Math.pow(abs(s), 2.25); return (4.7 * p.open * p.eye) * q * (1 - .1 * s) + p.tilt * x / HW - p.hood * sst(-.2, 1, s) * 1.8 * q; }, lidD = x => { const s = clamp((x + .6) / HW, -1, 1), q = 1 - Math.pow(abs(s), 2.05); return -(5.1 * p.eye * (.55 + .45 * p.open)) * q * (1 + .12 * s) + p.tilt * x / HW; };
  const lips = { y0: -69.5 - 1.5 * p.age, w: 24.5 * p.lipW };
  const mouthY = x => { const s = abs(x) / lips.w; return lips.y0 + p.smile * 3.2 * s * s - .9 * bump(x, 0, 6) + .4 * bump(abs(x), 8, 5) - p.sag * 2 * s * s; }, mouthF = x => 95.4 - 14.4 * Math.pow(abs(x) / 24.5, 2.05);
  const NF = p.noseF, tipY = -35.5 * p.noseL + 3 * p.tipUp, tipF = 86 + 17.5 * NF, alaY = -41 * p.noseL + 1.2 * p.tipUp, aw = 12.3 * p.noseW, nasF = 86 - 2.5 * K;
  const neckT = table([[-215, 70, 62, 66, 0], [-190, 62, 56, 62, 0], [-165, 57, 50, 60, 0], [-140, 55, 48, 58, 0], [-110, 54, 49, 58, 0], [-80, 54, 48, 60, 0], [-40, 50, 40, 58, 0]].map(([y, a, b, c, d]) => [y, a * p.neck, b * p.neck, c * mix(1, p.neck, .7), d])), no = new Float64Array(4);
  const neckC = y => -14 + (y + 60) * .13;                                      // axe du cou, incline vers l'arriere en descendant
  function F(x0, y, f) {
    x0 += p.asym * (.7 * bump(y, -70, 25) - .5 * bump(y, -36, 16)); const x = abs(x0), sx = x0; let d;
    if (K) y = y < 0 ? y * (1 + .27 * K) : y * (1 - .02 * K); if (p.lower !== 1 && y < -8) y = -8 + (y + 8) / mix(1, p.lower, sst(-8, -30, y));
    const fw = 1 / p.w, X = x * fw;
    // crane : ovoide, front redresse
    d = ell(X, y, f, 0, 30, -6, 74.5 * p.cranW, 86, 96 * p.cranL); d = su(d, ell(X, y, f, 0, 44 + 4 * K, 26, 60, 52, 65.5 + 2.2 * K + p.fore), 26); d = su(d, ell(X, y, f, 0, -14, -50, 56, 50, 42), 32);
    // masse du visage
    face(y, o); { const u = X / o[0], v = (f - 20) / (f > 20 ? o[1] : o[2]), l = Math.pow(Math.pow(u, 2.2) + Math.pow(abs(v), 2.2), 1 / 2.2), r = hypot(X, f - 20); let e = l < 1e-6 ? -20 : r * (1 - 1 / l); if (e < 0) e = max(e, (l - 1) * min(o[0], o[1])); const h = y > 90 ? y - 90 : y < -122 ? -122 - y : 0; if (h) e = e > 0 ? hypot(e, h) : max(e, h); d = su(d, e, 14); }
    // machoire et menton
    d = su(d, chain(X, y, f, [[58 * p.faceW, -30, 4, 8], [(45 + 3 * p.jaw) * p.faceW, -65 + p.jawY, 13, 8 + p.jaw], [24 + 3 * p.jaw, -95, 53, 9 + p.jaw], [11, -105.5, 69, 10]], 14), 16);
    d = su(d, ell(X, y, f, 0, -102, 71.5 + p.chinF, 14.5 + 3 * p.jaw, 13 * p.chin, 15.5), 13); if (p.jaw > .6) d = su(d, sph(X, y, f, 8, -105, 77 + p.chinF, 7), 8);
    // pommettes, joues, arcades
    d = su(d, ell(X, y, f, 46 * p.faceW, -21 + 2 * K, 56, 16, 13, 17 + 2.5 * p.bone), 20);
    d = su(d, ell(X, y, f, 47 * p.faceW, -48, 25, 12 + 1.5 * p.jaw + p.cheek, 26, 19), 18);                                                                  // masseter
    d = su(d, ell(X, y, f, 34, -50 - 3 * p.sag, 54, 19 + 3 * p.cheek + 1.5 * K, 27, 23.5 + 3 * p.cheek + 2 * K), 26);
    d = su(d, chain(X, y, f, [[9, 17.5 + p.browY, 83 + 1.4 * p.brow, 6.5], [28, 20.5 + p.browY, 78.8 + 2 * p.brow, 6.5], [47, 14.5 + p.browY, 62.5 + 1.3 * p.brow, 6]], 6), 11);
    // orbites
    d = ss(d, ell(X, y, f, ex - .5, -1.5, 91.5, 18, 11.5, 15), 9); d = ss(d, ell(X, y, f, 15.5, 3, 92, 7, 8, 7.8), 8);
    // paupieres : coque autour du globe, fente en amande
    const lx = X - ex, ly = y - ey, lf = f - ef, le = hypot(lx, ly, lf), sg = le - lr; let hoodY = 0;
    if (le < 45) {
      let lid = sg; const bag = p.age * .9 + .25; lid = su(lid, ell(X, y, f, ex + 1, -11.5, 70 + bag, 13.5, 6, 11), 5);           // poche sous l'oeil
      d = su(d, lid, 4.2); if (p.hood) d = su(d, ell(X, y, f, ex + 5, 10.5 - 2.5 * p.hood, 70, 16, 6.5, 13), 5);
      // pli palpebral
      { const cy = lidU(lx) + 3.6 + 1.2 * (1 - p.hood), a = hypot((y - cy) * .85, sg - .6); if (abs(lx) < 16) d += .85 * Math.exp(-a * a / 1.7) * sst(16, 9, abs(lx)); }
      const U = lidU(lx), D = lidD(lx), in2 = max(y - U, D - y, abs(lx + .6) - HW); const slit = max(in2, -lf); d = ss(d, slit, .9); d = max(d, -(le - er + .15));   // cavite du globe
      // caroncule
      d = su(d, sph(X, y, f, ex - 12.6 * p.eye, -.9 - p.tilt * .8, ef + 8.2, 2.1), 1.2);
    }
    // nez
    { const n = 1 + .12 * K; let q = chain(X, y, f, [[0, 9, nasF - 2.5, 5.2], [0, -8, 88.5 + 3.4 * NF + 3.5 * p.hump, 5 * p.noseW], [0, -24 * p.noseL, 91 + 8.5 * NF + 1.6 * p.hump, 6 * p.noseW], [0, tipY, tipF - 8.4, 8.3 * mix(1, p.noseW, .6) * n]], 9);
      q = su(q, chain(X, y, f, [[6, 2, 79, 4.5], [11 * p.noseW, -26 * p.noseL, 82, 6.5], [aw, alaY + 3, 85, 5]], 6), 9);
      q = su(q, ell(X, y, f, 3.8, tipY - .5, tipF - 8.2, 6.2, 7, 7.4), 6); q = su(q, ell(X, y, f, aw - 1.4, alaY, 86.5, 5.6, 6.8, 9.3), 5.5); q = su(q, cap(X, y, f, 0, tipY - 5, tipF - 9, 0, alaY - 6, 88, 3.6, 4), 3.5);
      d = su(d, q, 8); { const a = hypot((X - aw - 5.2) * .9, (y - alaY - 1.5) * .42, (f - 83) * .45); d += .9 * Math.exp(-a * a / 3.2); }                     // sillon de l'aile
      d = ss(d, ell(X, y - (X - 6) * -.25, f, 6.3 * mix(1, p.noseW, .6), alaY - 6.6, 92.5, 3.1, 4.6, 5.2), 2.4); }
    // bouche
    if (y < -40 && y > -100 && f > 40) {
      d = su(d, ell(X, y, f, 0, -68, 58, 31, 25, 31.6), 14); const my = mouthY(sx), s = X / lips.w, t = p.lip * (1 - .28 * p.age), mf = mouthF(X * 24.5 / lips.w);
      const tp = sqrt(max(0, 1 - s * s)), up = (4.5 * t * tp + .8) , lo = (5.8 * t * tp + .7), bow = 1.1 * bump(X, 5.2, 4) - .9 * bump(X, 0, 2.6);
      if (X < lips.w + 8) { const xc = min(X, lips.w), fu = mf - 3.3 - .2 * t, fl = mf - 4.6 - .3 * t, dx = X - xc; const Lu = hypot(dx, (y - my - up * .62 - bow * .6) * 1.02, (f - fu)) - up * .98 - .5, Ll = hypot(dx * .9, (y - my + lo * .72), (f - fl)) - lo * .93; d = su(d, Lu, 2); d = su(d, Ll, 2.2);
        const gr = hypot((y - my) * 1., (f - mf - .5) * .42), end = sst(lips.w + 3.5, lips.w - 3, X); d += 2.1 * Math.exp(-gr * gr / .75) * end; d += .9 * bump(X, lips.w + 2, 3) * Math.exp(-((y - my + .6) ** 2) / 9) * sst(60, 74, f); }
      // philtrum, sillon mentonnier
      d += .95 * Math.exp(-X * X / 5.5) * sst(-49, -52, y) * sst(-64, -59, y) - .5 * bump(X, 4.6, 1.8) * sst(-49, -53, y) * sst(-65, -59, y); d += 1.6 * bump(y, -86.5, 5) * sst(24, 4, X) * sst(60, 76, f);
    }
    // sillon nasogenien et ptose
    { const t = clamp((-38 - y) / 34), cx = 17.5 + 15 * t + 3 * t * t, a = (X - cx) * .8; const w = sst(-34, -44, y) * sst(-84, -64, y) * sst(45, 62, f); if (w) d += (.45 + 1.7 * p.age + .5 * p.cheek - .45 * K) * w * (Math.exp(-a * a / 4) - .55 * bump(X, cx + 6, 5)); }
    if (p.age > .3) { const a = X - 27 - (y + 84) * -.12; d += 1.3 * (p.age - .3) * Math.exp(-a * a / 7) * sst(-76, -82, y) * sst(-106, -96, y) * sst(35, 50, f); d = su(d, ell(X, y, f, 36, -90, 44, 13, 12 + 6 * p.sag, 15), 14); }
    // cou, sterno-cleido-mastoidiens, larynx
    { neckT(y, no); const c = neckC(y), v = (f - c), b = v > 0 ? no[1] : no[2], l = hypot(x / no[0], v / b), r = hypot(x, v); let e = l < 1e-6 ? -40 : r * (1 - 1 / l); if (e < 0) e = max(e, (l - 1) * 40); if (y > -40) e = e > 0 ? hypot(e, y + 40) : max(e, y + 40); if (y < -215) e = max(e, -215 - y);
      e = su(e, cap(x, y, f, 54 * mix(p.neck, 1, .5), -36, -9, 14, -205, neckC(-205) + 46 * p.neck, 9, 6), 16); if (p.adam > 0) e = su(e, ell(x, y, f, 0, -143, neckC(-143) + no[1] - 3.5, 8, 11, 6 * p.adam), 8); if (p.sag) e = su(e, chain(x, y, f, [[5, -106, 56, 8 + 3 * p.sag], [7, -138, 22, 9]], 8), 16);
      d = su(d, e, (12 + 10 * p.cheek) * (f > c ? 1 : 1 + 1.6 * sst(0, -40, f - c))); }
    // oreille
    { const E = p.ear, a0 = .2, ax = X - 71 * p.cranW, ay = y + 9, af = f + 6; if (hypot(ax, ay, af) < 60) {
      const out = .42 * p.earOut, c = cos(out), s = sin(out), rf = af * c + ax * s, rn = -af * s + ax * c + 2;        // rn : normale au pavillon (vers l'exterieur), rf : vers l'avant
      const ca = cos(a0), sa = sin(a0), a = (rf * ca + ay * sa) / E, b = (-rf * sa + ay * ca) / E, n = rn / E, bw = b > -12 ? 1 : mix(1, .62, sst(-12, -30, b)); const A = (a + 11.5) / (17.5 * bw), B = b / 31, r = hypot(A, B), ph = atan2(B, A);
      const dish = 4.5 * r * r, sheet = max(abs(n - dish) - 1.5, (r - 1) * 17); let e = sheet;
      const rim = hypot((r - .93) * 17.5, n - dish - 1.2) - (b > -16 ? 2.7 : 2.2) - .4 * sst(10, 26, b); const front = sst(.15, -.3, A) + sst(.35, .7, B); e = su(e, rim + (1 - clamp(front)) * 3.2, 1.6);
      const an = hypot((r - .56) * 17.5 - 1.2 * sin(ph * 1.5), n - dish - 1.6) - 2.3; e = su(e, an + 4 * sst(-.1, .5, A) + 3 * sst(-.45, -.75, B), 2);
      e = su(e, ell(a, b, n, -11, -25.5, 3.4, 7.2, 8, 2.9), 3); e = su(e, ell(a, b, n, 1.5, -5.5, 4, 3, 5.5, 3.4), 2.4);     // lobule, tragus
      e = ss(e, ell(a, b, n, -7, -4, 4.5, 7.5, 9.5, 6.5), 2); e *= E; d = su(d, e, 2.6); } }
    return d;
  }
  // position des globes et utilitaires de peinture
  const eyeP = [ex * p.w, K ? 0 : 0, ef]; return { F, p, eye: eyeP, er, lr, lidU, lidD, mouthY, lips, tipY, alaY, aw, HW, neckC, yc: y => K ? (y < 0 ? y * (1 + .27 * K) : y * (1 - .02 * K)) : p.lower !== 1 && y < -8 ? -8 + (y + 8) / mix(1, p.lower, sst(-8, -30, y)) : y };
}
