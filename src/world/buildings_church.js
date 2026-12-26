// Eglise Notre-Dame (XVe-XVIIIe s., MH 1984). Cotes relevees dans le MNS LiDAR : coursive 49,5 ; octogone 48,6 -> 65,5 ; fleche ~83 (altitudes - 190).
// Corps : buildings_church_body.js ; facade ouest et parvis : buildings_church_west.js ; trace, marche et collisions : buildings_church_parvis.js ; ici le clocher.
import { L, M, hex, Face, Block } from './buildings_mesh.js';
import { buildBody } from './buildings_church_body.js';
import { buildWest, buildParvis } from './buildings_church_west.js';
import { churchMaterial } from './buildings_church_mat.js';
import { install } from './buildings_church_parvis.js';
const BR = [216, 204, 196], ST = hex(0xcdbfa4), DK = hex(0x1c1816), IR = hex(0x2b2b2d), N8 = Math.PI / 8;
export function buildChurch(B, c, ctx, S) {
  const g = c.g, G = ctx.groundHeight, ground = (F, u) => { const p = F.P(u, 0, .3); return G(p[0], p[2]); };
  const poly = (F, ct, holes = [], d = 0, lay = L.BRICK_OLD, col = BR, y0 = 30, y1 = 90) => { const all = [...ct, ...holes.flat()]; B.mat(lay, col); B.poly(all.map(p => F.P(p[0], p[1], d)), ct, [F.nx, 0, F.nz], all.map(p => [p[0] * M, -p[1] * M]), all.map(p => [p[1] - y0, y1 - p[1]]), holes); };
  /** couronne entre deux contours de meme nombre de points, a la profondeur d */
  const ring = (F, a, b, d, closed = false) => { for (let k = closed ? 0 : 1; k < a.length; k++) { const i = k, j = (k + 1) % a.length; if (!closed && k === 0) continue; B.quad(F.P(a[i][0], a[i][1], d), F.P(b[i][0], b[i][1], d), F.P(b[j][0], b[j][1], d), F.P(a[j][0], a[j][1], d)); } };
  const tube = (F, o, d0, d1, all = true) => { for (let k = all ? 0 : 1; k < o.length; k++) { const a = o[k], b = o[(k + 1) % o.length]; B.quad(F.P(b[0], b[1], d0), F.P(a[0], a[1], d0), F.P(a[0], a[1], d1), F.P(b[0], b[1], d1)); } };
  /** baie a ressauts concentriques ; renvoie le contour du trou */
  const stepped = (F, cx, y0, w, h, arc, n, sw, sd, fill) => { const O = k => F.outline(cx, y0, w - 2 * sw * k, h - sw * k, arc === null ? 0 : Math.max(0, arc > w / 2 + .01 ? arc * (1 - 2 * sw * k / w) : arc - sw * k), 0, w > 1.2 ? 14 : 8); const hole = O(0); return [hole, () => { B.mat(L.BRICK, BR); for (let k = 0; k < n; k++) { tube(F, O(k), -sd * (k + 1), -sd * k); if (k < n - 1) { ring(F, O(k + 1), O(k), -sd * (k + 1)); } } fill(O(n - 1), -sd * n + .02, cx, y0, w - 2 * sw * (n - 1), h - sw * (n - 1)); }]; };
  // ---- nef, chevet, chapelles, facade ouest et parvis : maconneries dans un bloc a part (materiau procedural), toits et vitraux dans le bloc commun
  install(ctx); const Q = new Block(); buildBody(B, Q, c, ctx); buildWest(Q, B); buildParvis(Q, ctx);
  const me = Q.mesh(churchMaterial(ctx)); me.name = 'eglise'; ctx.scene.add(me);
  // ---- clocher ----
  const C = [-11.4, -69.6], q = Math.atan2(.72, .69), y0 = G(C[0] + 3, C[1] + 5) - 2;
  const side = (cx, cz, a, ap, w) => { const nx = Math.cos(a), nz = Math.sin(a), rx = nz, rz = -nx; return new Face(B, cx + nx * ap - rx * w / 2, cz + nz * ap - rz * w / 2, rx, rz); };
  const prism = (cx, cz, n, ap, ph, fn) => { const w = 2 * ap * Math.tan(Math.PI / n); for (let k = 0; k < n; k++) fn(side(cx, cz, ph + k * 2 * Math.PI / n, ap, w), w, k); };
  const cap = (cx, cz, n, ap, ph, y, lay = L.LISSE, col = ST) => { const R = ap / Math.cos(Math.PI / n), p = Array.from({ length: n }, (_, k) => [cx + R * Math.cos(ph + (k + .5) * 2 * Math.PI / n), cz + R * Math.sin(ph + (k + .5) * 2 * Math.PI / n)]); B.mat(lay, col); B.poly(p.map(v => [v[0], y, v[1]]), p, [0, 1, 0], p.map(v => [v[0] * M, v[1] * M])); };
  /** parapet en encorbellement sur petits arcs */
  const arcade = (F, w, n, ya, yb_, d, r) => { const e = d * Math.tan(Math.PI / (n.f || 4)), a = -e, b = w + e, s = (b - a) / n.n, ct = [[b, yb_], [a, yb_]], und = []; for (let k = 0; k < n.n; k++) { const m = a + s * (k + .5), pts = []; for (let t = 0; t <= 6; t++) { const h = Math.PI - t * Math.PI / 6; pts.push([m + Math.cos(h) * r, ya + Math.sin(h) * r]); } und.push(pts); ct.push([a + s * k, ya - .35], [m - r, ya - .35], ...pts, [m + r, ya - .35]); if (k === n.n - 1) ct.push([b, ya - .35]); }
    const o = ct.filter((p, i) => { const z = ct[(i + 1) % ct.length]; return Math.hypot(p[0] - z[0], p[1] - z[1]) > .003; }).reverse(); poly(F, o, [], d, L.BRICK, BR); B.mat(L.BRICK, BR);
    for (const p of und) for (let t = 0; t < 6; t++) B.quad(F.P(p[t][0], p[t][1], 0), F.P(p[t][0], p[t][1], d), F.P(p[t + 1][0], p[t + 1][1], d), F.P(p[t + 1][0], p[t + 1][1], 0)); for (let k = 0; k <= n.n; k++) { const u = a + s * k, h = s / 2 - r; if (h > .02) { F.box(Math.max(a, u - h), ya - .35, Math.min(b, u + h), ya + .02, 0, d - .005, 'bs'); F.box(Math.max(a, u - h * .8), ya - .6, Math.min(b, u + h * .8), ya - .35, 0, d * .55, 'fbs'); } }
    B.mat(L.LISSE, ST); F.box(a, yb_, b, yb_ + .1, d - .36, d + .05); B.mat(L.BRICK, BR); const I = new Face(B, ...[0, 2].map(i => F.P(w, 0, d - .32)[i]), -F.rx, -F.rz); I.rect(-e, ya + .3, w + e, yb_, 0); };
  const HB = 4.5;                                                                                                // base carree
  prism(C[0], C[1], 4, HB, q, (F, w, k) => { const holes = [], later = []; const gd = Math.max(y0 + 2, ground(F, w / 2)); if (k === 0 || k === 3) { const a = stepped(F, w / 2, gd + 1.2, 1.3, 2.4, .65, 2, .15, .2, (o, d) => { B.mat(L.LISSE, DK); F.fill(o, d); }); holes.push(a[0]); later.push(a[1]); } for (const y of [41, 45.2]) { const a = stepped(F, w / 2 + .4, y, .34, 1, .17, 1, .05, .4, (o, d) => { B.mat(L.LISSE, DK); F.fill(o, d); }); holes.push(a[0]); later.push(a[1]); }
    poly(F, [[0, y0], [w, y0], [w, 48.8], [0, 48.8]], holes, 0, L.BRICK_OLD, BR, gd); later.forEach(f => f()); // la coursive s'arrete contre le toit de la nef : rien au nord-est, 70 % de la face nord-ouest
    if (k === 2) { const p = F.P(w * .3, 0); arcade(new Face(B, p[0], p[2], F.rx, F.rz), w * .7, { n: 6, f: 4 }, 47.4, 49.6, .38, .36); } else if (k !== 3) arcade(F, w, { n: 9, f: 4 }, 47.4, 49.6, .38, .36); });
  cap(C[0], C[1], 4, HB + .35, q, 48.75, L.GRAVIER, hex(0xb59a80));
  const stages = [[48.7, 54.3, 3.86], [54.3, 59.8, 3.74], [59.8, 65.4, 3.62]];
  stages.forEach(([a, b, ap], s) => prism(C[0], C[1], 8, ap, q, (F, w, k) => { const lv = (o, d) => { if (s === 0) { B.mat(L.LISSE, DK); F.fill(o, d); } else { B.mat(L.PERSIENNE, hex(0x55483c)); F.fill(o, d); } };
    const h = 3.7, st = stepped(F, w / 2, a + (s ? 1.0 : 1.15), 1.72, h, .86, 3, .17, .2, lv); poly(F, [[0, a], [w, a], [w, b], [0, b]], [st[0]], 0, L.BRICK, BR, 20, b + .1); st[1](); const e = Math.tan(N8);
    B.mat(L.GENOISE, BR); F.rect(-.1 * e, b - .42, w + .1 * e, b - .25, .1, [0, 0, w * M, 1]); B.mat(L.BRICK, BR); F.box(-.2 * e, b - .25, w + .2 * e, b, 0, .2, 'ftb'); B.mat(L.LISSE, ST); F.box(0, a + (s ? .88 : 1.03), w, a + (s ? 1 : 1.15), 0, .06, 'ftb');
    if (s === 2) arcade(F, w, { n: 4, f: 8 }, 64.75, 66.1, .24, .26); if (s === 1 && (k === 0 || k === 2 || k === 6)) S.clock(new Face(B, ...[0, 2].map(i => F.P(0, 0, .04)[i]), F.rx, F.rz), w / 2, a + 3.3, .92); }));
  cap(C[0], C[1], 8, 3.75, q, 65.5, L.GRAVIER, hex(0xb59a80));
  // fleche a crochets
  const ap0 = 2.72, ys = 65.4, yt = 83, w0 = 2 * ap0 * Math.tan(N8); prism(C[0], C[1], 8, ap0, q, (F, w, k) => { B.mat(L.BRICK, BR); const n = [F.nx * .988, .152, F.nz * .988], P = [F.P(0, ys), F.P(w, ys), [C[0], yt, C[1]]]; B.poly(P, [[0, 0], [w, 0], [w / 2, yt - ys]], n, [[0, 0], [w * M, 0], [w / 2 * M, -(yt - ys) * M]]);
    const at = (u, y) => { const t = (y - ys) / (yt - ys), p = F.P(u * (1 - t) + w / 2 * t, y); return [p[0] * 1 + (C[0] - (C[0] + F.nx * ap0)) * t, y, p[2] - F.nz * ap0 * t]; };
    B.mat(L.BRICK, [206, 190, 176]); for (let j = 1; j < 12; j++) { const y = ys + j * 1.36, p = at(0, y), a = q + (k + (0)) * Math.PI / 4 + N8, ex = p[0] - C[0], ez = p[2] - C[1], l = Math.hypot(ex, ez), f = new Face(B, p[0], p[2], ez / l, -ex / l); f.box(-.07, y - .06, .07, y + .16, -.1, .17); }
    B.mat(L.LISSE, DK); for (let j = 0; j < 4; j++) if ((j + k) % 2) { const y = ys + 2 + j * 2.7, r = .16, p = (u, v) => { const z = at(w / 2 + u / (1 - (y - ys) / (yt - ys)), y + v); return [z[0] + F.nx * .015, z[1], z[2] + F.nz * .015]; }; B.quad(p(-r, -.2), p(r, -.2), p(r, .2), p(-r, .2)); } });
  const post = (y, h, r, lay, col) => prism(C[0], C[1], 6, r, 0, (F, w) => { B.mat(lay, col); F.box(0, y, w, y + h, 0, .001, 'f'); }); post(82.3, .5, .2, L.LISSE, ST); post(82.75, .34, .24, L.METAL, IR); cap(C[0], C[1], 6, .24, 0, 83.09, L.METAL, IR); post(83, 3, .035, L.METAL, IR);
  { const F = new Face(B, C[0], C[1], .72, -.69), R = new Face(B, C[0], C[1], -.72, .69); for (const f of [F, R]) { B.mat(L.METAL, IR); f.rect(-.55, 84.7, .55, 84.77, .036); f.rect(-.03, 84.2, .03, 85.3, .04); } for (const f of [F, R]) { B.mat(L.METAL, hex(0x8a6a35)); const sg = f === F ? 1 : -1, co = [[-.35, 85.75], [-.1, 85.6], [.15, 85.6], [.28, 85.85], [.4, 85.95], [.27, 86.08], [.12, 85.86], [-.12, 85.84], [-.4, 86.12]].map(p => [p[0] * sg, p[1]]); B.poly(co.map(p => f.P(p[0], p[1], .01)), co, [f.nx, 0, f.nz], co); } }
  // tourelles d'escalier
  const turret = (cx, cz, n, ap, a, b, top, ph, win) => { prism(cx, cz, n, ap, ph, (F, w, k) => { const h = [], l = []; if (w > .6) for (const y of win) if ((k + y | 0) % 3 === 0) { const s = stepped(F, w / 2, y, .3, .7, 0, 1, .05, .3, (o, d) => { B.mat(L.LISSE, DK); F.fill(o, d); }); h.push(s[0]); l.push(s[1]); } poly(F, [[0, a], [w, a], [w, b], [0, b]], h, 0, L.BRICK_OLD, BR, y0 + 2, b + .3); l.forEach(f => f()); const e = Math.tan(Math.PI / n) * .13; B.mat(L.BRICK, BR); F.box(-e, b - .25, w + e, b, 0, .13, 'ftb');
      const nn = Math.hypot(top - b, ap), v = [F.nx * (top - b) / nn, ap / nn, F.nz * (top - b) / nn]; B.mat(L.BRICK, [208, 194, 180]); B.poly([F.P(-e, b, .13), F.P(w + e, b, .13), [cx, top, cz]], [[0, 0], [w, 0], [w / 2, top - b]], v, [[0, 0], [w * M, 0], [w / 2 * M, -(top - b) * M]]); }); };
  turret(-7.25, -69.35, 12, 1.12, 47, 66.9, 70, 0, [51, 57, 62]); turret(-16.7, -68.5, 8, 1.5, y0, 51.6, 54.4, q, [40, 45, 49]);
}
