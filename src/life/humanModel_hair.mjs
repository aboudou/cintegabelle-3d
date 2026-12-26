// Cheveux et barbes : volume implicite (calotte) + meches en rubans qui suivent un champ de direction. Repere tete en millimetres (x, y haut, f avant).
import { su, ss, si, sph, ell, cap, chain, table, clamp, mix, sst, bump, sqrt, abs, min, max, sin, cos, hypot, PI, atan2, exp, noise, rng, grad, surface, filter } from './humanModel_geo.mjs';
// implantation : hauteur de la lisiere selon l'azimut (0 = front, PI = nuque)
const LINE = table([[0, 70], [.3, 68], [.55, 62], [.78, 50], [.95, 26], [1.08, -2], [1.2, -14], [1.32, -6], [1.42, 16], [1.7, 26], [1.95, 12], [2.15, -22], [2.45, -52], [PI, -60]]);
const norm = v => { const l = hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const STYLES = {
  court: { th: (x, y, f, a) => mix(6, 18 - 6 * sst(45, 90, f), sst(35, 90, y)) * (a < 1.9 ? 1 : mix(1, .8, sst(0, -40, y))) , flow: 'avant', len: [26, 44], n: 420, w: 11, lift: 5 },
  raie: { th: (x, y, f) => mix(6, 17 - 5 * sst(45, 90, f), sst(30, 85, y)), flow: 'cote', len: [34, 60], n: 400, w: 12, lift: 3 },
  ras: { th: (x, y) => mix(3.4, 6.5, sst(30, 90, y)), flow: 'avant', len: [9, 15], n: 420, w: 11, lift: 2, rec: 6 },
  crepu: { th: (x, y, f) => mix(8, 15, sst(20, 90, y)) + 2.2 * noise(x / 7, y / 7, f / 7), flow: 'boucle', len: [12, 18], n: 520, w: 10, lift: 4 },
  degarni: { th: (x, y, f) => mix(5, 6, sst(30, 90, y)), flow: 'arriere', len: [18, 30], n: 330, w: 11, lift: 2, rec: 26, thin: 1 },
  couronne: { th: () => 5.5, flow: 'bas', len: [16, 26], n: 260, w: 10, lift: 2, top: 46 },
  carre: { th: (x, y, f, a) => mix(11, 17, sst(20, 90, y)), flow: 'bas', len: [60, 105], n: 420, w: 15, lift: .4, drop: -106, fr: .9 },
  long: { th: (x, y, f, a) => mix(9, 14, sst(20, 90, y)), flow: 'bas', len: [90, 170], n: 460, w: 16, lift: .3, drop: -250, fr: 1.12 },
  ondule: { th: (x, y, f, a) => mix(17, 21, sst(20, 90, y)) + 2.5 * noise(x / 15, y / 15, f / 15), flow: 'onde', len: [70, 120], n: 480, w: 15, lift: 6, drop: -165, fr: 1.0 },
  queue: { th: (x, y, f) => mix(5, 8, sst(20, 90, y)), flow: 'noeud', tie: [0, 42, -101], len: [55, 95], n: 330, w: 12, lift: 1, tail: 1 },
  chignon: { th: (x, y, f) => mix(6, 10, sst(20, 90, y)), flow: 'noeud', tie: [0, 22, -104], len: [50, 85], n: 330, w: 12, lift: 1.5, bun: 1 },
  permanente: { th: (x, y, f) => mix(15, 24, sst(0, 90, y)) + 3.4 * noise(x / 12, y / 12, f / 12), flow: 'boucle', len: [22, 34], n: 560, w: 14, lift: 6, rec: -4 },
  couettes: { th: (x, y, f) => mix(5, 8, sst(20, 90, y)), flow: 'noeuds', tie: [78, 14, -42], len: [45, 80], n: 330, w: 12, lift: 1, pig: 1 },
  garcon: { th: (x, y, f, a) => mix(8, 18, sst(20, 90, y)), flow: 'avant', len: [30, 55], n: 420, w: 12, lift: 6, rec: -8 },
};
/** H : tete (makeHead), hat : fonction hauteur maxi (chapeau) ; bodyF(mm) : obstacle pour les cheveux longs */
export function makeHair(H, name, seed, bodyF, hat) {
  const st = STYLES[name], K = H.p.kid, rec = st.rec || 0, r = rng(seed), C = [4, 104, -42], o1 = [0];
  const line = a => LINE(abs(a), o1)[0] * 1 + (rec > 0 ? rec * bump(a, .62, .42) * 1.1 + rec * .5 * bump(a, 0, .5) : rec);
  const mask = (x, y, f) => { const a = atan2(abs(x), f), wob = 2.2 * noise(a * 14, 3, seed); let m = sst(-1, mix(7, 44, sst(.95, .45, a)), y - line(a) - wob); if (st.top) m *= sst(st.top + 6, st.top - 8, y + 5 * noise(a * 5, 1, 2) + 14 * sst(.9, 1.4, a) - 10); if (st.thin) m *= 1 - .75 * sst(76, 100, y) * sst(-60, -10, f); return m; };
  const kY = H.yc, tie = st.tie, body = bodyF || (() => 99);
  const F = (x, y, f) => { const a = atan2(abs(x), f), h = H.F(x, y, f); let d = h + 1.4 - (st.th(x, y, f, a) + 1.4) * mask(x, y, f); if (hat && y > hat(x, f) - 2) d = max(d, h - 2.2);
    if (st.drop) { // rideau : coque autour du visage et de la nuque
      const lo = st.drop + (st.drop > -200 ? 10 * noise(a * 6, 2, seed) : 14 * noise(a * 5, 7, seed)), t = clamp((30 - y) / (30 - st.drop)), wx = mix(83, st.drop < -200 ? 74 : 90, t) * H.p.w, wf = mix(90, st.drop < -200 ? 84 : 86, t), cf = mix(-8, -26, t), X = x / wx, V = (f - cf) / wf, l = hypot(X, V), rr = hypot(x, f - cf); let e = rr * (1 - 1 / max(l, .05)); const thk = mix(9, st.flow === 'onde' ? 17 : 11, sst(0, .5, t)); const wav = st.flow === 'onde' ? 3 * sin(y / 11 + a * 5) : 1.2 * noise(a * 9, y / 60, 4); e = abs(e - wav) - thk; e = si(e, max(lo - y, y - 45), 9); e = si(e, (st.fr - .3 * sst(.35, .8, t) - a) * 62 + 6 * sst(.0, 1, t) * (st.drop < -200 ? 2.5 : -1), 8); if (st.drop < -120) e = max(e, -(body(x, y, f) - 2)); d = su(d, e, 12); }
    if (st.bun) d = su(d, ell(x, y, f, 0, 26, -119, 31, 29, 25) + 1.6 * sin(atan2(x, y - 26) * 2 + hypot(x, y - 26) / 3.2), 7);
    if (st.tail) { d = su(d, chain(x, y, f, [[0, 42, -100, 11], [0, 36, -124, 15], [2, -10, -138, 19], [4, -70, -132, 17], [2, -128, -118, 5]], 14) + 1.4 * sin(x / 2.4) * .6, 5); }
    if (st.pig) d = su(d, chain(abs(x), y, f, [[78, 14, -42, 9], [92, 4, -46, 14], [96, -36, -40, 15], [90, -88, -28, 4]], 12), 5);
    return d; };
  const flow = (p, n) => { const [x, y, f] = p; let v; const rad = norm([x - C[0], y - C[1], f - C[2]]);
    if (st.flow === 'avant') { const t = sst(40, 85, y); const q = sst(35, 80, f) * t; v = [rad[0] * mix(.5, .35, t) + .55 * q, mix(-1, -.1, t) + .5 * q, mix(f > 0 ? .25 : -.1, .95, t) * (1 - .9 * q)]; v[0] += .45 * noise(x / 16, y / 16, f / 16) + .12; }
    else if (st.flow === 'cote') { const px = -34, t = sst(35, 80, y); const s = x > px ? 1 : -1; v = [s * mix(.25, 1, t), mix(-1, -.12, t), mix(-.25, .25 * s, t)]; }
    else if (st.flow === 'arriere') { const t = sst(35, 80, y); v = [rad[0] * .2, mix(-.8, -.05, t), mix(-.6, -1, t)]; }
    else if (st.flow === 'bas') { const t = sst(35, 95, y); const s = x > -14 ? 1 : -1; v = p[1] < -90 ? [0, -1, 0] : [s * mix(.12, .95, t), -mix(1, .35, t), mix(f > 30 ? -.45 : -.05, f > 20 ? -.3 : rad[2] * .5, t)]; }
    else if (st.flow === 'onde') { const t = sst(35, 95, y); v = [mix(.25, .9, t) * Math.sign(x + 14) + .55 * sin(y / 10 + f / 16), -mix(1, .4, t), rad[2] * .4 + .5 * cos(y / 12 + x / 18)]; }
    else if (st.flow === 'noeud') { const g = tie; v = norm([g[0] - x, g[1] - y, g[2] - f]); if (st.tail && f < -104) v = [noise(y / 20, 1, 2) * .2, -1, .06]; if (st.bun && f < -100) { const a = atan2(x, y - 26); v = [cos(a), -sin(a), .1]; } }
    else if (st.flow === 'noeuds') { const s = x > 0 ? 1 : -1; v = norm([s * tie[0] - x, tie[1] - y, tie[2] - f]); if (abs(x) > 84) v = [0, -1, .15]; }
    else { const a = 6 * noise(x / 13, y / 13, f / 13); v = [rad[0] * .5 + cos(a) * .8, rad[1] * .3 + sin(a) * .8 - .3, rad[2] * .5 + sin(a * 1.7) * .8]; }
    const d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; return norm([v[0] - n[0] * d, v[1] - n[1] * d, v[2] - n[2] * d]); };
  const azU = (x, y, f) => { const a = atan2(x - C[0], f - C[2]); return a / (2 * PI) + .5; };
  /** rubans : { P, N, T(tangente), UV, I } */
  const ribbons = (M, count, width, segs, yMin = -1e9) => { const out = { P: [], N: [], G: [], UV: [], I: [] }, tri = M.T.length / 3, area = new Float64Array(tri); let A = 0; const v = i => [M.P[i * 3], M.P[i * 3 + 1], M.P[i * 3 + 2]]; for (let t = 0; t < tri; t++) { const a = v(M.T[t * 3]), b = v(M.T[t * 3 + 1]), c = v(M.T[t * 3 + 2]), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; A += hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); area[t] = A; }
    for (let q = 0; q < count; q++) { const s = (q + r()) / count * A; let lo = 0, hi = tri - 1; while (lo < hi) { const m = (lo + hi) >> 1; area[m] < s ? lo = m + 1 : hi = m; } const a = v(M.T[lo * 3]), b = v(M.T[lo * 3 + 1]), c = v(M.T[lo * 3 + 2]); let u = r(), w = r(); if (u + w > 1) { u = 1 - u; w = 1 - w; } let p = [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * u + (c[i] - a[i]) * w); if (p[1] < yMin || (p[2] > 45 && p[1] < 30 && abs(p[0]) < 62)) continue;
      out.bad = false; const g0 = grad(F, ...p, .8); if (hat && p[1] > hat(p[0], p[2]) - 6) continue; const L = min(mix(...st.len, r()), st.drop ? max(18, p[1] - st.drop + 16) : 1e3), W = width * mix(.75, 1.25, r()), base = out.P.length / 3, i0 = out.I.length, col = r(), tilt = (r() - .5) * .5, curl = st.flow === 'boucle' ? (r() < .5 ? 1 : -1) * mix(1.2, 2.4, r()) : (r() - .5) * .25; p = p.map((z, i) => z - g0[i] * 3.2); let dir = flow(p, g0);
      for (let i = 0; i <= segs; i++) { const t = i / segs, g = grad(F, ...p, .8), n = [g[0], g[1], g[2]]; let sd = norm([dir[1] * n[2] - dir[2] * n[1], dir[2] * n[0] - dir[0] * n[2], dir[0] * n[1] - dir[1] * n[0]]); sd = norm([0, 1, 2].map(k => sd[k] + n[k] * tilt)); const ww = W * .5 * (t < .2 ? mix(.75, 1, t / .2) : mix(1, .8, t)); for (const e of [-1, 1]) { out.P.push(p[0] + sd[0] * ww * e, p[1] + sd[1] * ww * e, p[2] + sd[2] * ww * e); const m = norm([n[0] + sd[0] * e * .22, n[1] + sd[1] * e * .22, n[2] + sd[2] * e * .22]); out.N.push(...m); out.G.push(...dir); out.UV.push(e * .5 + .5, t, col); } if (i < segs) { const k = base + i * 2; out.I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        const f = flow(p, n), cx = [n[1] * dir[2] - n[2] * dir[1], n[2] * dir[0] - n[0] * dir[2], n[0] * dir[1] - n[1] * dir[0]]; dir = norm([0, 1, 2].map(k => dir[k] * .35 + f[k] * .65 + cx[k] * curl)); const lift = st.lift * (t * t * 1.4 + .25 * (i === 0 ? 3 : 0)) / segs * 2.2, stp = L / segs; p = [0, 1, 2].map(k => p[k] + dir[k] * stp + n[k] * lift); if (p[2] > 40 && p[1] < 48 && abs(p[0]) < 66) { out.bad = true; } const d = F(...p), g2 = grad(F, ...p, .8), want = -2.4 + (i + 1) / segs * (st.lift * .7 + 2.6); const cor = st.drop && p[1] < st.drop + 45 ? 0 : clamp(want - d, -16, 10); p = [0, 1, 2].map(k => p[k] + g2[k] * cor); if (hat && p[1] > hat(p[0], p[2]) - 3) p[1] = hat(p[0], p[2]) - 3; } if (out.bad) { out.P.length = out.N.length = out.G.length = out.UV.length = base * 3; out.I.length = i0; } }
    return out; };
  return { F, mask, st, azU, ribbons, C, flow };
}
/** barbe : volume court sur la machoire, moustache */
export function beardMask(H, kind) { return (x0, y, f) => { const x = abs(x0), my = H.mouthY(x0), a = atan2(x, f); if (f < -2 && y > -40) return 0; const lipOut = hypot(x / 27, (y - my) / (y > my ? 7.2 : 9.5)); let m = 0; const mous = sst(1, 1.25, lipOut) * bump(y, my + 10, 6.5) * sst(35, 25, x) * sst(70, 80, f) * (y > my ? 1 : 0); if (kind === 'moustache') return min(1, mous * 1.6);
  const top = mix(-52, -12, sst(.55, 1.15, a)) - 14 * bump(a, .5, .25), chin = sst(top + 3, top - 7, y) * sst(-134, -122, y) * sst(1.0, 1.25, lipOut) * sst(-6, 8, f); m = max(chin, min(1, mous * 1.5)); if (kind === 'bouc') m *= sst(.55, .4, a); return m; }; }
