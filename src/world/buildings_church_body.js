// Corps de l'eglise Notre-Dame : nef, chevet, chapelles nord et contreforts. Toits et egouts releves dans le MNS LiDAR (altitudes - 190),
// murs sur l'emprise cadastrale : chaque mur est reconnu par sa position, jamais par son rang dans l'anneau.
import { L, M, hex, Block } from './buildings_mesh.js';
import { wallFrame, buildRoof } from './buildings_facade.js';
import { offset } from './buildings_custom.js';
import { out } from './buildings_custom_site.js';
import { T } from './buildings_church_mat.js';
import { FRONT, at, ud } from './buildings_church_parvis.js';
import { SHOULDER as SH, kit, bay } from './buildings_church_west.js';
const IR = hex(0x2b2b2d), DK = hex(0x1c1816), TILE = 'a68b7f';
/** pans : y = a x + b z + c */
const PN = [-.1348, .1727, 64.204], PE = [-.2207, .1631, 62.657], PS = [.1779, -.17, 38.777], CA = [-.1925, .1893, 57.54], CB = [-.233, .2149, 58.83], ev = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2];
/** droite commune a deux pans, coupee par la droite p-q */
const meet = (A, B, p, q) => { const f = s => ev(A, s) - ev(B, s), a = f(p), b = f(q), t = a / (a - b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
const three = (a, b, c) => { const [x1, y1, z1] = a, [x2, y2, z2] = b, [x3, y3, z3] = c, d = (x2 - x1) * (z3 - z1) - (x3 - x1) * (z2 - z1), p = ((y2 - y1) * (z3 - z1) - (y3 - y1) * (z2 - z1)) / d, q = ((x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1)) / d; return [p, q, y1 - p * x1 - q * z1]; };
// egouts de la nef : nord, chevet, sud
const E0 = at(2.8, -.52), E1 = [-3.0, -89.3], E2 = [3.75, -77.4], E3 = [3.75, -72.9], E4 = [-.2, -69.2], E5 = [-5.4, -68.6], S0 = at(22.32, -.52), S1 = [-29.4, -88.1], S2 = [-20.5, -79.1], S3 = [-15, -75.2], S4 = [-8.6, -71];
const shift = (p, q, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [-(q[1] - p[1]) / l * d, (q[0] - p[0]) / l * d]; return [[p[0] + n[0], p[1] + n[1]], [q[0] + n[0], q[1] + n[1]]]; };
const NW = [...shift(E0, E1, .5).slice(0, 1), shift(E0, E1, .5)[1], shift(E1, E2, .5)[1]], SW = [shift(S0, S1, -.45)[0], shift(S0, S1, -.45)[1], shift(S1, S2, -.45)[1], shift(S2, S3, -.45)[1], [-8.4, -71.5]];
/** contreforts nord : axe sur le mur de la nef (abscisse depuis E1 ou depuis la facade), sommet en rampant */
const along = (p, q, s) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * s / l, p[1] + (q[1] - p[1]) * s / l]; };
const PIERS = [[along(E0, E1, 9.6), 46.9], [along(E0, E1, 16.8), 45.6], [along(E0, E1, 24.1), 45.9], [along(E1, E2, 5.2), 47]];
const NN = (() => { const l = Math.hypot(E1[0] - E0[0], E1[1] - E0[1]); return [(E1[1] - E0[1]) / l, -(E1[0] - E0[0]) / l]; })();
/** retire du bloc commun le toit generique (ajuste a tort a 45 m sur les chapelles) emis par buildings.js : ses triangles deviennent nuls */
function dropGeneric(K, c) {
  const t = new Block(); buildRoof(t, c); if (!t.n) return; const same = (v, w) => [0, 1, 2].every(e => K.p[(v + w) * 3 + e] === t.p[w * 3 + e]);
  for (let v = 0; v + t.n <= K.n; v++) { if (!same(v, 0) || !same(v, 1) || !same(v, t.n - 1)) continue; for (let i = 0; i < K.m; i += 3) if (K.i[i] >= v && K.i[i] < v + t.n) K.i[i] = K.i[i + 1] = K.i[i + 2] = v; return; }
}
const roofs = (ring, low) => {
  const R0 = meet(PN, PS, at(9, -.52), at(16, -.52)), R3 = meet(PE, PS, [-6, -75.04], [1, -75.04]), V = (() => { const a = [PN[0] - PE[0], PN[1] - PE[1], PN[2] - PE[2]], b = [PN[0] - PS[0], PN[1] - PS[1], PN[2] - PS[2]], d = a[0] * b[1] - a[1] * b[0]; return [(-a[2] * b[1] + a[1] * b[2]) / d, (-a[0] * b[2] + a[2] * b[0]) / d]; })(), Q = meet(PN, PE, E0, E1);
  const h = (p, P) => [p[0], ev(P, p), p[1]], e2 = h(E2, PE), r3 = h(R3, PE), e3 = [E3[0], 49.05, E3[1]], e4 = [E4[0], 48.95, E4[1]], e5 = h(E5, PS), r = [];
  const add = (P, p, t) => r.push([p.flat(), ...P, TILE, t, 3]);
  add(PN, [E0, Q, V, R0], [2, 0, 0, 2]); add(PE, [Q, E1, E2, R3, V], [2, 2, 0, 0, 0]); add(PS, [R0, V, R3, E5, S4, S3, S2, S1, S0], [0, 0, 0, 2, 2, 2, 2, 2, 2]);
  add(three(e2, e3, r3), [E2, E3, R3], [2, 0, 0]); add(three(e3, e4, r3), [E3, E4, R3], [2, 0, 0]); add(three(e4, e5, r3), [E4, E5, R3], [2, 0, 0]);
  // chapelles nord : deux pans continus, egout debordant sur le cadastre
  const o = offset(ring, -.32), big = offset(ring, 0), k = p => o[big.findIndex(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < .05)], north = ring.filter(p => chapel(p)), pts = [[-8.23, -99.7], [-7.97, -100.09], [-3.82, -96.85], [-.76, -93.7], [-2.21, -92.32], [2.17, -87.57], [3.55, -88.77], [4.67, -87.71], [3.46, -86.58], [7.84, -81.83], [4.37, -78.38]].map(p => near(north, p)).map(k).filter(Boolean);
  const cut = pts.findIndex(p => p[0] > 1.5), mid = along(NW[1], NW[2], 5.1), a0 = at(-.32, SH.back + .02), a1 = at(3.35, SH.back + .02);
  const A = [a1, a0, ...pts.slice(0, cut + 1), mid, NW[1]], B = [mid, ...pts.slice(cut), [2.6, -78.2], NW[2]];
  r.push([A.flat(), ...CA, TILE, [3, ...pts.slice(0, cut + 1).map(() => 1), 0, 3, 3], 4], [B.flat(), ...CB, TILE, [0, ...pts.slice(cut + 1).map(() => 1), 2, 3, 3], 5]);
  return [...r, ...low];
};
const side = p => { let m = -1e9; for (const [a, b] of [[NW[0], NW[1]], [NW[1], NW[2]]]) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = (p[0] - a[0]) * (b[1] - a[1]) / l - (p[1] - a[1]) * (b[0] - a[0]) / l; m = m === -1e9 ? d : Math.min(m, d); } return m; };
/** point de l'emprise situe devant les chapelles nord */
const chapel = p => side(p) > .4 && p[1] < -78.1 && ud(p[0], p[1])[1] < .1;
const near = (R, p) => R.reduce((a, q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(a[0] - p[0], a[1] - p[1]) ? q : a, R[0]);
const apse = p => p[0] > -8.6 && p[1] > -78.6 && !chapel(p);
const chapTop = p => (p[0] * .533 + p[1] * .846 > -.69 * .533 - 84.75 * .846 && p[0] > .5 ? ev(CB, p) : ev(CA, p)) - .1;

/** c : description du batiment, K : bloc commun (toits, vitraux), Q : bloc des maconneries de l'eglise */
export function buildBody(K, Q, c, ctx) {
  const g = c.g, G = ctx.groundHeight, H = kit(Q), yb = c.b.gmin - 1.2, up = c.b.ring;
  dropGeneric(K, c);
  // bas toits du flanc sud : pans LiDAR conserves, prolonges jusqu'au mur de la nef
  const cut = [[-36.3, -94.3], [-17, -75]], cl = Math.hypot(19.3, 19.3), low = g.r.filter(r => { let x = 0, z = 0, n = r[0].length / 2; for (let i = 0; i < n; i++) { x += r[0][2 * i] / n; z += r[0][2 * i + 1] / n; } return x - z < 57.6 && r[0].every((_, i) => i % 2 || (r[0][i] - cut[0][0]) * 19.3 / cl - (r[0][i + 1] - cut[0][1]) * 19.3 / cl < 1.2); }).map(r => { const v = r[0].slice(); for (let i = 0; i < v.length; i += 2) if (Math.abs((v[i] - cut[0][0]) - (v[i + 1] - cut[0][1])) / Math.SQRT2 < 1.1 && v[i] < -14) { v[i] += .85; v[i + 1] -= .85; } return [v, r[1], r[2], r[3], 'a68678', r[5].map(t => t === 0 ? 3 : t), 6]; });
  buildRoof(K, { ...c, g: { r: roofs(up, low), s: [], c: [], w: g.w } });
  // sous-face sombre des grands debords de la nef
  Q.mat(T.LISSE, hex(0x3b2c22)); for (const [a, b, P] of [[E0, E1, null], [E1, E2, PE], [S0, S1, PS], [S1, S2, PS], [S2, S3, PS], [S3, S4, PS]]) { const [p, q] = shift(a, b, P === PS ? -.55 : .6), y = s => (P ? ev(P, s) : Math.min(ev(PN, s), ev(PE, s) + .4)) - .2; out(Q, [a[0], y(a), a[1]], [b[0], y(b), b[1]], [q[0], y(b), q[1]], [p[0], y(p), p[1]], [a[0], 60, a[1]]); { const [e, f] = shift(a, b, P === PS ? .015 : -.015); out(Q, [e[0], y(a) - .02, e[1]], [f[0], y(b) - .02, f[1]], [f[0], y(b) + .22, f[1]], [e[0], y(a) + .22, e[1]], [(p[0] + q[0]) / 2, y(a), (p[1] + q[1]) / 2]); } }
  // murs hauts de la nef, avec quelques trous de boulin
  const high = (a, b, y0, y1, out_) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), F = wallFrame(Q, [b[0], b[1], a[0], a[1], [0, y1[1], l, y1[0]], [], 99]).F, flip = (F.nx * out_[0] + F.nz * out_[1]) < 0; const W = flip ? wallFrame(Q, [a[0], a[1], b[0], b[1], [0, y1[0], l, y1[1]], [], 99]).F : F, Y = flip ? [y1[1], y1[0]] : y1; H.wall(W, [[0, y0], [l, y0], [l, Y[1]], [0, Y[0]]], [], 0, T.BRIQUE); Q.mat(T.LISSE, DK); for (let u = 1.3, i = 0; u < l - .6; u += 2.6, i++) { const y = Math.min(...Y) - 1.1 - (i % 2) * 1.7; W.rect(u, y, u + .14, y + .12, .006); } };
  const eN = p => Math.min(ev(PN, p), 60) - .12; high(NW[0], NW[1], 39.5, [eN(E0), ev(PE, E1) - .12], [1, -1]); high(NW[1], NW[2], 39, [ev(PE, E1) - .12, ev(PE, E2) - .12], [1, -1]); high(NW[2], [2.52, NW[2][1] + .2], 39, [49, 49], [1, -1]);
  for (let i = 1; i < SW.length; i++) high(SW[i - 1], SW[i], 39, [ev(PS, SW[i - 1]) - .14, ev(PS, SW[i]) - .14], [-1, 1]);
  // contreforts a glacis au-dessus des chapelles
  for (const [p, y1] of PIERS) { const n = NN, t = [-n[1], n[0]], w = .62, P = (s, d, y) => [p[0] + t[0] * s + n[0] * d, y, p[1] + t[1] * s + n[1] * d], prof = [[-.9, 39], [3.35, 39], [3.35, 41.55], [2.35, 42.1], [.75, y1], [-.9, y1]], o = P(0, 1, 41);
    for (const s of [-w, w]) { const pts = prof.map(q => P(s, q[0], q[1])), sg = s < 0 ? -1 : 1; Q.mat(T.BRIQUE, [250, 246, 244]); Q.poly(pts, prof, [t[0] * sg, 0, t[1] * sg], prof.map(q => [q[0] * M, -q[1] * M])); }
    for (let i = 1; i < 5; i++) { const a = prof[i], b = prof[i + 1]; Q.mat(i === 1 ? T.BRIQUE : T.GLACIS, i === 1 ? [250, 246, 244] : [255, 236, 214]); const e = i === 1 ? 0 : .06; out(Q, P(-w - e, a[0], a[1] + e), P(w + e, a[0], a[1] + e), P(w + e, b[0], b[1] + e), P(-w - e, b[0], b[1] + e), o); } }
  // ---- murs au sol
  const glass = (W, cx, y0, ys, hw, arc) => { const J = wallFrame(K, W.w).F, F = W.F, o = k => bay(F, cx, y0 + k * .05, ys, hw - k, (hw - k) * arc, 16); return [o(0), () => { Q.mat(T.VOUSSOIR, [250, 240, 235]); H.tube(F, o(0), o(0), -.2, 0); H.ring(F, o(.16), o(0), -.2, true); H.tube(F, o(.16), o(.16), -.42, -.2); K.mat(L.VITRAIL, IR, (.37 + cx * .13) % 1); J.fill(o(.16), -.4); Q.mat(T.VOUSSOIR, [250, 240, 235]); H.ring(F, H.arch(o(0)).length ? [[0, 0], ...H.arch(o(0))] : [], [[0, 0], ...H.arch(bay(F, cx, y0, ys, hw + .2, (hw + .2) * arc, 16))], .012, true); Q.mat(T.MARCHE, [235, 230, 220]); H.box(F, cx - hw - .05, cx + hw + .05, -.2, .06, y0 - .09, y0 + .01, 'ftbs'); }]; };
  const facing = w => { const l = Math.hypot(w[2] - w[0], w[3] - w[1]), m = ud((w[0] + w[2]) / 2, (w[1] + w[3]) / 2); return Math.abs(m[1]) < .4 && l > 10 && Math.abs((w[2] - w[0]) * FRONT.N[0] + (w[3] - w[1]) * FRONT.N[1]) < .1 * l; };
  g.w.forEach(w => {
    if (facing(w)) return;                                        // facade ouest : buildings_church_west.js
    const W = wallFrame(Q, w), { F, len } = W; W.w = w; const p0 = [F.x, F.z], p1 = [F.x + F.rx * len, F.z + F.rz * len], c0 = Math.hypot(p0[0] - FRONT.B[0], p0[1] - FRONT.B[1]) < .3, c1 = Math.hypot(p1[0] - FRONT.A[0], p1[1] - FRONT.A[1]) < .3, mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], ch = chapel([mid[0] + F.nx * .05, mid[1] + F.nz * .05]) || c1, ap = !ch && apse(mid);
    let top = []; if (ch) top = [[len, chapTop(p1)], [0, chapTop(p0)]]; else if (ap) top = [[len, 48.95], [0, 48.95]]; else for (let k = W.pr.length - 4; k >= 0; k -= 4) top.push([W.pr[k + 2], W.pr[k + 3] - .05], [W.pr[k], W.pr[k + 1] - .05]);
    const b = -SH.back, i = -SH.inset; let ct = [[0, yb], [len, yb]]; if (c1) { const t = chapTop([F.x + F.rx * (len - b), F.z + F.rz * (len - b)]); ct.push([len, SH.base], [len - i, SH.ledge], [len - i, SH.left], [len - b, SH.left], [len - b, t], [0, chapTop(p0)]); } else if (c0) { const t = W.at(b) - .05; ct.push(...top.filter(q => q[0] > b), [b, t], [b, SH.right], [i, SH.right], [i, SH.ledge], [0, SH.base]); } else ct.push(...top);
    ct = ct.filter((p, k) => { const q = ct[(k + 1) % ct.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > .004; });
    const holes = [], later = [], gr = u => { const p = F.P(u, 0, .3); return G(p[0], p[2]); }, free = (a, z) => W.cv.every(q => q[1] < a || q[0] > z || q[2] > 1.2), n = ch && !c1 ? Math.floor(len / 4.2) : c1 ? 3 : ap && len > 2.7 ? 1 : 0;
    for (let k = 0; k < n; k++) { const u = c1 ? [len - 6.1, len - 10.3, len - 14][k] : len * (k + .5) / n, y = ch ? chapTop([F.x + F.rx * u, F.z + F.rz * u]) : 48.95, hw = ap ? .7 : .55, ys = y - (ap ? 2.6 : 1.75), y0 = Math.max(gr(u) + 3.4, ys - (ap ? 5.6 : 3.1)); if (ys - y0 < 1.2 || !free(u - hw - .3, u + hw + .3) || u < hw + .3 || u > len - hw - .3) continue; const q = glass(W, u, y0, ys, hw, 1.5); holes.push(q[0]); later.push(q[1]); }
    H.wall(F, ct, holes, 0, T.BRIQUE); for (const f of later) f();
    if (ch && len > 1 && !c1) { Q.mat(T.LISSE, hex(0x9a6a54)); const a = chapTop(p0), z = chapTop(p1); if (Math.abs(a - z) < .5) { const y = Math.min(a, z) - .22; H.box(F, 0, len, 0, .1, y, y + .1, 'fbt'); H.box(F, 0, len, 0, .2, y + .1, y + .2, 'fbt'); } }
  });
}
