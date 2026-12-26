import * as THREE from 'three';
import { masonryMaterial, deckWoodMaterial } from './ground_shader.js';
// Pont de Cintegabelle. Piles, arches et passerelle en encorbellement relevees sur l'orthophoto et le MNS LiDAR.
// Repere : t = metres depuis la rive du bourg, n = ecart a l'axe (+ = aval, sud-ouest).
const PIERS = [[21.3, 2.7, 1], [57.5, 2.9, 1], [80.9, 2.7, 1], [102.5, 1.7, 0], [129.4, 1.6, 0]], T0 = 2.2, T1 = 157;
export const DECK = { up: -2.4, road0: -1.95, road1: 3.65, wall: 4.1, down: 6.72 };   // cotes du nuage LiDAR : mur amont, chaussee, mur aval, garde-corps de la passerelle
const WOOD = .28;                                                                     // la passerelle de bois est 28 cm sous la chaussee
export function buildBridge(ctx, mineral) {
  const road = ctx.data.roads.find(r => r.bridge && /Clausel/i.test(r.name || '')) || ctx.data.roads.find(r => r.bridge); if (!road) return null;
  let P = road.pts.map(p => [p[0], p[1], p[2]]); if (P[0][1] < P.at(-1)[1]) P.reverse();
  const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2])); const L = S.at(-1);
  const at = t => { let i = 1; while (i < S.length - 1 && S[i] < t) i++; const k = (t - S[i - 1]) / (S[i] - S[i - 1]), a = P[i - 1], b = P[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
  const nor = t => { const a = at(Math.max(t - 5, -1)), b = at(Math.min(t + 5, L + 1)), l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l]; };
  const W = (t, n, y) => { const c = at(t), m = nor(t); return [c[0] + m[0] * n, y, c[2] + m[1] * n]; };
  const gnd = (t, n) => { const w = W(t, n, 0); return ctx.groundHeight(w[0], w[2]); };
  const ends = [gnd(-2.6, 0), gnd(L + 5, 0)];
  const deck = t => t < 0 ? at(0)[1] + (ends[0] - at(0)[1]) * Math.min(1, -t / 2.6) : t > L ? at(L)[1] + (ends[1] - at(L)[1]) * Math.min(1, (t - L) / 5) : at(t)[1];
  // --- maconnerie
  const pos = [], uv = [], att = [], quad = (a, b, c, d, ua, ub, uc, ud, k) => { for (const [p, u] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) { pos.push(...p); uv.push(...u); att.push(k, 0); } };
  const box = (t0, t1, n0, n1, y0, y1, k, dy = null) => { const f = (t, n, y) => W(t, n, y + (dy ? dy(t) : 0)), dt = t1 - t0, dn = n1 - n0, h = y1 - y0;
    quad(f(t0, n0, y0), f(t1, n0, y0), f(t1, n0, y1), f(t0, n0, y1), [t0, y0], [t1, y0], [t1, y1], [t0, y1], k); quad(f(t1, n1, y0), f(t0, n1, y0), f(t0, n1, y1), f(t1, n1, y1), [t1, y0], [t0, y0], [t0, y1], [t1, y1], k);
    quad(f(t0, n1, y1), f(t0, n0, y1), f(t1, n0, y1), f(t1, n1, y1), [t0, dn], [t0, 0], [t1, 0], [t1, dn], k); quad(f(t0, n0, y0), f(t0, n1, y0), f(t1, n1, y0), f(t1, n0, y0), [t0, 0], [t0, dn], [t1, dn], [t1, 0], k);
    quad(f(t0, n1, y0), f(t0, n0, y0), f(t0, n0, y1), f(t0, n1, y1), [n1, y0], [n0, y0], [n0, y1], [n1, y1], k); quad(f(t1, n0, y0), f(t1, n1, y0), f(t1, n1, y1), f(t1, n0, y1), [n0, y0], [n1, y0], [n1, y1], [n0, y1], k); };
  const run = (t0, t1, step, fn) => { const n = Math.max(1, Math.round((t1 - t0) / step)); for (let i = 0; i < n; i++) fn(t0 + (t1 - t0) * i / n, t0 + (t1 - t0) * (i + 1) / n); };
  const nU = -2.95, nD = 4.62, base = -1.2;
  const edges = [[T0, 0], ...PIERS.map(p => [p[0], p[1]]), [T1, 0]], arches = [];
  for (let i = 1; i < edges.length; i++) { const a = edges[i - 1][0] + edges[i - 1][1], b = edges[i][0] - edges[i][1], c = b - a, m = (a + b) / 2, crown = Math.min(deck(a), deck(b), deck(m)) - 1.25, rise = Math.min(c / 2, crown - 3.4); arches.push({ a, b, m, r: c / 2, rise, sp: crown - rise }); }
  const arc = (A, k) => { const g = Math.PI * (1 - k); return [A.m + A.r * Math.cos(g), A.sp + A.rise * Math.sin(g)]; };
  const NA = 40, top = t => deck(t) - .12;
  for (const n of [nU, nD]) {
    const wall = (t0, t1, y0, y1) => { const a = W(t0, n, y0), b = W(t1, n, y1), c = W(t1, n, top(t1)), d = W(t0, n, top(t0)); quad(a, b, c, d, [t0, y0], [t1, y1], [t1, top(t1)], [t0, top(t0)], 0); };
    run(-3.2, T0, 1.2, (a, b) => wall(a, b, base, base)); run(T1, L + 4.5, 1.5, (a, b) => wall(a, b, base, base));
    for (const [t, w] of PIERS) run(t - w, t + w, 1.4, (a, b) => wall(a, b, base, base));
    const s = Math.sign(n), th = .78;
    for (const A of arches) for (let i = 0; i < NA; i++) { const [t0, y0] = arc(A, i / NA), [t1, y1] = arc(A, (i + 1) / NA); wall(t0, t1, y0, y1);
      // archivolte de claveaux en saillie, brique et pierre alternees
      const ex = k => { const g = Math.PI * (1 - k); let nx = Math.cos(g) / A.r, ny = Math.sin(g) / A.rise; const l = Math.hypot(nx, ny); return [nx / l, ny / l]; }, e0 = ex(i / NA), e1 = ex((i + 1) / NA), o = n + s * .07, k = i % 5 === 2 || i === NA - 1 || i === 0 ? 1 : 3;
      const p = [W(t0, o, y0), W(t1, o, y1), W(t1 + e1[0] * th, o, y1 + e1[1] * th), W(t0 + e0[0] * th, o, y0 + e0[1] * th)], len = Math.hypot(t1 - t0, y1 - y0), u0 = i * len; quad(...p, [0, u0], [0, u0 + len], [th, u0 + len], [th, u0], k);
      const i0 = W(t0 + e0[0] * th, n, y0 + e0[1] * th), i1 = W(t1 + e1[0] * th, n, y1 + e1[1] * th); quad(p[3], p[2], i1, i0, [0, u0], [0, u0 + len], [.07, u0 + len], [.07, u0], k); quad(W(t0, n, y0), W(t1, n, y1), p[1], p[0], [0, u0], [0, u0 + len], [.07, u0 + len], [.07, u0], k); }
    run(-3.2, L + 4.5, 2.2, (a, b) => { box(a, b, s > 0 ? n - .02 : n - .11, s > 0 ? n + .11 : n + .02, -.42, -.14, 1, deck); });       // cordon de pierre
  }
  // intrados et joues de piles
  for (const A of arches) { let u = 0; for (let i = 0; i < NA; i++) { const [t0, y0] = arc(A, i / NA), [t1, y1] = arc(A, (i + 1) / NA), l = Math.hypot(t1 - t0, y1 - y0); quad(W(t0, nU, y0), W(t0, nD, y0), W(t1, nD, y1), W(t1, nU, y1), [0, u], [nD - nU, u], [nD - nU, u + l], [0, u + l], 0); u += l; }
    for (const [t, y] of [arc(A, 0), arc(A, 1)]) quad(W(t, nU, base), W(t, nD, base), W(t, nD, y), W(t, nU, y), [0, base], [nD - nU, base], [nD - nU, y], [0, y], 0); }
  // becs triangulaires, socle de pierre, chaperons
  for (const [t, w, river] of PIERS) for (const [n, s] of [[nU, -1], [nD, 1]]) {
    const len = river ? 3.3 : 1.0, hw = w - .15, yb = river ? 6.4 : 8.2, yt = yb + (river ? 1.9 : .8), tip = river ? [t, n + s * len] : null;
    const ring = river ? [[t - hw, n], tip, [t + hw, n]] : [[t - hw + .3, n], [t - hw + .3, n + s * len], [t + hw - .3, n + s * len], [t + hw - .3, n]];
    for (const [y0, y1, k, g] of [[base, 3.4, 1, .16], [3.4, yb - .3, 0, 0], [yb - .3, yb, 1, .12]]) { let u = 0; const R = ring.map(([a, b], i) => [a + (i === 0 ? -g : i === ring.length - 1 ? g : river ? 0 : Math.sign(a - t) * g), b + (i === 0 || i === ring.length - 1 ? 0 : s * g * 1.3)]);
      for (let i = 1; i < R.length; i++) { const l = Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]); quad(W(...R[i - 1], y0), W(...R[i], y0), W(...R[i], y1), W(...R[i - 1], y1), [u, y0], [u + l, y0], [u + l, y1], [u, y1], k); u += l; }
      if (g) for (let i = 1; i < R.length; i++) quad(W(...R[i - 1], y1), W(...R[i], y1), W(t, n, y1), W(t, n, y1), [0, 0], [1, 0], [.5, 1], [.5, 1], 1);
      if (y1 === yb) for (let i = 1; i < R.length; i++) quad(W(...R[i - 1], yb), W(...R[i], yb), W(t, n, yt), W(t, n, yt), [0, 0], [2.5, 0], [1.2, 2], [1.2, 2], 1); } }
  // deux murs de brique identiques, couronnes de pierre : amont, et entre chaussee et passerelle ; pilastres aux extremites
  for (const [a0, a1] of [[nU, DECK.up], [DECK.wall, nD]]) {
  run(-3.2, L + 4.5, 2.2, (a, b) => { box(a, b, a0, a1, -.5, .86, 0, deck); box(a, b, a0 - .06, a1 + .06, .86, 1.0, 1, deck); });
  for (const t of [-3.45, L + 4.75]) { box(t - .32, t + .32, a0 - .08, a1 + .08, -1.4, 1.22, 0, deck); box(t - .4, t + .4, a0 - .15, a1 + .15, 1.22, 1.38, 1, deck); }
  }
  for (const [a0, a1] of [[DECK.up, DECK.road0], [DECK.road1, DECK.wall]]) run(-2.6, L + 4, 2.2, (a, b) => box(a, b, a0, a1, -.1, .12, 1, deck));       // chasse-roues de pierre
  // passerelle aval : poutres et consoles metalliques, plancher de bois, garde-corps
  const nW = 6.8, dw = t => deck(t) - WOOD; run(-3.2, L + 4.5, 2.2, (a, b) => { for (const n of [nD + .12, (nD + nW) / 2, nW - .2]) box(a, b, n - .05, n + .05, -.3, -.07, 2, dw); box(a, b, nW - .02, nW + .04, -.2, .03, 2, dw); for (const y of [.28, .48, .68, .88]) box(a, b, nW - .10, nW - .075, y, y + .025, 2, dw); box(a, b, nW - .125, nW - .05, 1.05, 1.1, 2, dw); });
  run(-3.2, L + 4.5, 1.65, a => box(a - .025, a + .025, nW - .115, nW - .06, -.05, 1.05, 2, dw));
  run(1.5, L - 2, 3.3, a => { const f = (d, n, y) => W(a + d, n, dw(a) + y); for (const d of [-.06, .06]) quad(f(d, nD, -1.25), f(d, nD, -.3), f(d, nW - .1, -.3), f(d, nW - .1, -.45), [0, 0], [0, .85], [2, .85], [2, .7], 2); quad(f(-.06, nD, -1.25), f(.06, nD, -1.25), f(.06, nW - .1, -.45), f(-.06, nW - .1, -.45), [0, 0], [.18, 0], [.18, 2], [0, 2], 2); });
  const wp = [], wu = [], wq = (q, u) => { for (const k of [0, 1, 2, 0, 2, 3]) { wp.push(...q[k]); wu.push(...u[k]); } };
  run(-3.2, L + 4.5, 2, (a, b) => { const y = (t, d) => { const w = W(t, (nD + nW) / 2, 0); return (t < 0 || t > L ? Math.max(dw(t), ctx.groundHeight(w[0], w[2]) + .012) : dw(t)) - d; }, u = [[a, 0], [b, 0], [b, nW - nD], [a, nW - nD]];
    wq([W(a, nD, y(a, 0)), W(a, nW, y(a, 0)), W(b, nW, y(b, 0)), W(b, nD, y(b, 0))], [u[0], u[3], u[2], u[1]]); wq([W(a, nD, y(a, .07)), W(b, nD, y(b, .07)), W(b, nW, y(b, .07)), W(a, nW, y(a, .07))], u); wq([W(a, nW, y(a, .07)), W(b, nW, y(b, .07)), W(b, nW, y(b, 0)), W(a, nW, y(a, 0))], [[a, 0], [b, 0], [b, .07], [a, .07]]); });
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2)); wg.computeVertexNormals();
  const woodMesh = new THREE.Mesh(wg, deckWoodMaterial()); woodMesh.castShadow = woodMesh.receiveShadow = true; woodMesh.name = 'passerelle';
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('att', new THREE.Float32BufferAttribute(att, 2)); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, masonryMaterial()); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'pont';
  // --- chaussee, bordure, trottoir : exactement a bridgeHeight (trottoir +4 cm)
  const dp = [], da = [], dn = [], strip = (n0, n1, h0, h1, k, t0, t1) => { const ts = [...new Set([...S.filter(s => s > t0 && s < t1), t0, t1, ...Array.from({ length: Math.ceil((t1 - t0) / 2) }, (_, i) => t0 + i * 2)])].sort((a, b) => a - b);
    for (let i = 1; i < ts.length; i++) { const a = ts[i - 1], b = ts[i]; if (b - a < 1e-3) continue; const y = (t, n, h) => { const w = W(t, n, 0), d = deck(t) + h; return [w[0], t < 0 || t > L ? Math.max(d, ctx.groundHeight(w[0], w[2]) + .006 + h) : d, w[2]]; };
      const q = [y(a, n0, h0), y(b, n0, h0), y(b, n1, h1), y(a, n1, h1)], u = [a, b, b, a]; for (const j of [0, 2, 1, 0, 3, 2]) { dp.push(...q[j]); da.push(k, k === 5 ? 0 : u[j] * 100 % 60000 + 400); dn.push(0, 1, 0); } } };
  strip(DECK.up - .05, DECK.wall + .05, 0, 0, 5, -2.6, L + 5);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('normal', new THREE.Float32BufferAttribute(dn, 3)); dg.setAttribute('att', new THREE.Float32BufferAttribute(da, 2));
  const dm = new THREE.Mesh(dg, mineral); dm.castShadow = dm.receiveShadow = true; dm.name = 'tablier';
  const lines = []; for (let t = 5; t < L - 6; t += 4.33) for (const [a, b] of [[t, t + 1.5], [t + 1.5, t + 3]]) lines.push([W(a, .79, deck(a) + .006), W(b, .79, deck(b) + .006), W(b, .91, deck(b) + .006), W(a, .91, deck(a) + .006)]);
  const locate = (x, z) => { const a = at(0), b = at(L), dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L; let t = (x - a[0]) * dx + (z - a[2]) * dz; if (t < -3 || t > L + 3) return null; const c = at(Math.max(0, Math.min(L, t))), m = nor(t); return { t, n: (x - c[0]) * m[0] + (z - c[2]) * m[1] }; };
  return { mesh, deckMesh: dm, woodMesh, lines, L, at: (t, n = 0) => W(t, n, deck(t)), locate, piers: PIERS.map(p => p[0]), pierData: PIERS.map(([t, w, r]) => { const c = W(t, (nU + nD) / 2, 0); return [c[0], c[2], w - .1, r]; }), arches };
}

/** ponts secondaires : dalle au niveau exact de bridgeHeight, culees, piles tous les 13 m environ, garde-corps metalliques */
export function buildSmallBridges(ctx, mineral) {
  const pos = [], uv = [], att = [], dp = [], da = [], dn = [], quad = (a, b, c, d, w, h, k) => { const u = [[0, 0], [w, 0], [w, h], [0, h]], q = [a, b, c, d]; for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...q[j]); uv.push(...u[j]); att.push(k, 0); } };
  for (const road of ctx.data.roads) { if (!road.bridge || /Clausel/i.test(road.name || '')) continue;
    const P = road.pts, S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2])); const L = S.at(-1), hw = (road.width || 5) / 2 + 1.2, wide = (road.width || 0) >= 4;
    const at = t => { let i = 1; while (i < S.length - 1 && S[i] < t) i++; const k = (t - S[i - 1]) / (S[i] - S[i - 1]), a = P[i - 1], b = P[i]; return [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * k); }, nor = t => { const a = at(Math.max(t - 3, 0)), b = at(Math.min(t + 3, L)), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l]; };
    const W = (t, n, y) => { const c = at(t), m = nor(t); return [c[0] + m[0] * n, y, c[2] + m[1] * n]; }, deck = t => at(Math.max(0, Math.min(L, t)))[1], low = t => { let y = 1e9; for (let a = -5; a <= 5; a += 1) for (let n = -hw - .5; n <= hw + .5; n += .5) { const w = W(Math.max(0, Math.min(L, t)) + a, n, 0); y = Math.min(y, ctx.groundHeight(w[0], w[2])); } return y - 1.5; };
    const box = (t0, t1, n0, n1, f0, f1, k) => { const y0 = (t, n) => f0(t, n), y1 = (t, n) => f1(t, n), v = (t, n, f) => W(t, n, f(t, n)), h = Math.max(.02, y1(t0, n0) - y0(t0, n0)), l = t1 - t0, w = n1 - n0;
      quad(v(t0, n0, y0), v(t1, n0, y0), v(t1, n0, y1), v(t0, n0, y1), l, h, k); quad(v(t1, n1, y0), v(t0, n1, y0), v(t0, n1, y1), v(t1, n1, y1), l, h, k); quad(v(t0, n1, y0), v(t0, n0, y0), v(t0, n0, y1), v(t0, n1, y1), w, h, k); quad(v(t1, n0, y0), v(t1, n1, y0), v(t1, n1, y1), v(t1, n0, y1), w, h, k); quad(v(t0, n0, y1), v(t1, n0, y1), v(t1, n1, y1), v(t0, n1, y1), l, w, k); quad(v(t0, n0, y0), v(t0, n1, y0), v(t1, n1, y0), v(t1, n0, y0), l, w, k); };
    const d = h => t => deck(t) + h, run = (a, b, s, f) => { const n = Math.max(1, Math.round((b - a) / s)); for (let i = 0; i < n; i++) f(a + (b - a) * i / n, a + (b - a) * (i + 1) / n); }, th = wide ? .75 : .4;
    run(-.4, L + .4, 2, (a, b) => { box(a, b, -hw - .22, hw + .22, d(-th), d(-.03), 1); for (const s of [-1, 1]) { const n0 = s > 0 ? hw - .02 : -hw - .22; box(a, b, n0, n0 + .24, d(-.04), d(.18), 1); const r = s * (hw + .1); for (const h of [.55, 1.0]) box(a, b, r - .03, r + .03, d(h), d(h + .06), 2); box(a - .03, a + .03, r - .03, r + .03, d(.18), d(1.0), 2); } });
    for (const t of [.3, L - .3]) box(t - .5, t + .5, -hw - .3, hw + .3, low, d(-th + .02), 1);
    const n = Math.max(0, Math.round(L / 13.5) - 1); for (let i = 1; i <= n; i++) { const t = L * i / (n + 1); box(t - .4, t + .4, -hw + .5, hw - .5, low, d(-th - .5), 1); box(t - .6, t + .6, -hw - .1, hw + .1, d(-th - .5), d(-th + .02), 1); }
    run(-1.2, L + 1.2, 1.5, (a, b) => { const y = (t, m) => { const w = W(t, m, 0); return [w[0], t < 0 || t > L ? Math.max(ctx.groundHeight(w[0], w[2]) + .006, deck(t) - .05 * Math.max(-t, t - L)) : deck(t), w[2]]; }, q = [y(a, -hw), y(b, -hw), y(b, hw), y(a, hw)]; for (const j of [0, 2, 1, 0, 3, 2]) { dp.push(...q[j]); da.push(5, 0); dn.push(0, 1, 0); } }); }
  if (!pos.length) return null; const mk = (p, a, extra) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('att', new THREE.Float32BufferAttribute(a, 2)); extra(g); return g; };
  const m = new THREE.Mesh(mk(pos, att, g => { g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); }), masonryMaterial()), t = new THREE.Mesh(mk(dp, da, g => g.setAttribute('normal', new THREE.Float32BufferAttribute(dn, 3))), mineral);
  for (const o of [m, t]) o.castShadow = o.receiveShadow = true; m.name = 'petits_ponts'; t.name = 'petits_tabliers'; return [m, t];
}

/** voie ferree (angle sud-ouest) : traverses beton et deux rails poses sur le ballast, qui est peint par la carte de surfaces */
export function buildRail(ctx, lines) {
  const pos = [], uv = [], att = [], box = (c, d, hl, hw, y0, y1, k) => { const n = [-d[1], d[0]], v = (a, b, y) => [c[0] + d[0] * a * hl + n[0] * b * hw, y, c[1] + d[1] * a * hl + n[1] * b * hw], q = (a, b, e, f) => { for (const p of [a, b, e, a, e, f]) { pos.push(...p); uv.push(p[0], p[1] + p[2]); att.push(k, 0); } };
    q(v(-1, 1, y1), v(1, 1, y1), v(1, -1, y1), v(-1, -1, y1)); for (const s of [-1, 1]) { q(...(s > 0 ? [v(-1, 1, y0), v(1, 1, y0), v(1, 1, y1), v(-1, 1, y1)] : [v(1, -1, y0), v(-1, -1, y0), v(-1, -1, y1), v(1, -1, y1)])); q(...(s > 0 ? [v(1, 1, y0), v(1, -1, y0), v(1, -1, y1), v(1, 1, y1)] : [v(-1, -1, y0), v(-1, 1, y0), v(-1, 1, y1), v(-1, -1, y1)])); } };
  for (const l of lines || []) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .1) continue; const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-d[1], d[0]], g = t => ctx.groundHeight(a[0] + d[0] * t, a[1] + d[1] * t);
    for (let t = .3; t < L; t += .6) box([a[0] + d[0] * t, a[1] + d[1] * t], d, .13, 1.25, g(t) - .08, g(t) + .07, 1);
    for (let t = 0; t < L; t += 2) { const e = Math.min(2, L - t), m = t + e / 2, y = Math.max(g(t), g(m), g(t + e)); for (const s of [-.75, .75]) box([a[0] + d[0] * m + n[0] * s, a[1] + d[1] * m + n[1] * s], d, e / 2 + .02, .036, y - .05, y + .22, 2); } }
  if (!pos.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('att', new THREE.Float32BufferAttribute(att, 2)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, masonryMaterial()); m.receiveShadow = true; m.name = 'voie_ferree'; return m;
}
