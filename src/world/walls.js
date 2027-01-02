// Murs, murets, soutenements, clotures et portails releves (pipeline/walls.py -> public/data/walls.json). Fusionnes en quelques blocs, matiere des facades.
// API : { covers(x, z, 'mur'|'haie'), passage(x, z, r), hedges, group, stats }. passage : vrai si un objet de rayon r gene un portail. covers : le releve fait foi ici, ne pas poser de mur OSM ni de haie automatique.
import * as THREE from 'three';
import { L, M, Block, hex, makeMaterial } from './buildings_mesh.js';
import { MUR } from './buildings_custom_site.js';
import { SANS_REMBLAI } from './ground_niveau.js';
const H = s => hex(parseInt(s, 16)), CAP = { b: [.025, .07], d: [.04, .05] }, FLOU = { gr: 0, ri: 1 };
const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]), mix = (a, b, t) => a + (b - a) * t;
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
const pairs = f => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
/** normales d'onglet aux sommets d'une ligne brisee (fermee si les deux bouts coincident) */
function mitre(P) { const n = P.length, closed = n > 3 && len(P[0], P[n - 1]) < .05, u = (s, t) => { const l = len(s, t) || 1; return [-(t[1] - s[1]) / l, (t[0] - s[0]) / l]; }; return P.map((p, i) => { const a = i ? P[i - 1] : closed ? P[n - 2] : null, b = i < n - 1 ? P[i + 1] : closed ? P[1] : null, n0 = a ? u(a, p) : u(p, b), n1 = b ? u(p, b) : n0, k = Math.max(.4, 1 + n0[0] * n1[0] + n0[1] * n1[1]); return [(n0[0] + n1[0]) / k, (n0[1] + n1[1]) / k]; }); }
/** stations d'un mur, tous les `pas` metres au plus : position, normale d'onglet, sommet, abscisse ; une liste par troncon */
function stations(P, Y, pas) { const N = mitre(P); let s0 = 0; return P.slice(1).map((b, i) => { const a = P[i], l = len(a, b), n = Math.max(1, Math.ceil(l / pas)), o = []; for (let k = 0; k <= n; k++) { const t = k / n; o.push({ x: mix(a[0], b[0], t), z: mix(a[1], b[1], t), nx: mix(N[i][0], N[i + 1][0], t), nz: mix(N[i][1], N[i + 1][1], t), y: Y ? mix(Y[i], Y[i + 1], t) : 0, s: s0 + l * t }); } s0 += l; o.n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; o.d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return o; }); }
/** bande a deux rangs le long d'un troncon : f(station) -> [[x,y,z,u,v,hg,ht], [idem]] ; `dir` donne la face visible */
function band(B, S, nrm, f) { const at = B.n; for (const q of S) for (const v of f(q)) B.v(v[0], v[1], v[2], nrm[0], nrm[1], nrm[2], v[3], v[4], v[5] ?? 9, v[6] ?? 9); const [a, b, c] = [at, at + 2, at + 1].map(i => [B.p[i * 3], B.p[i * 3 + 1], B.p[i * 3 + 2]]), e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], g = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], ok = (e[1] * g[2] - e[2] * g[1]) * nrm[0] + (e[2] * g[0] - e[0] * g[2]) * nrm[1] + (e[0] * g[1] - e[1] * g[0]) * nrm[2] > 0;
  for (let k = 0; k < S.length - 1; k++) { const p = at + k * 2; if (ok) { B.t(p, p + 2, p + 3); B.t(p, p + 3, p + 1); } else { B.t(p, p + 3, p + 2); B.t(p, p + 1, p + 3); } } }
/** barre a section rectangulaire de A a B (bas), demi-largeur r, haute de h ; sans dessous */
function bar(B, a, b, r, h, ends = true) { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, n = [-(b[2] - a[2]) / l * r, (b[0] - a[0]) / l * r], p = (q, s, y) => [q[0] + n[0] * s, q[1] + y, q[2] + n[1] * s]; B.quad(p(a, 1, 0), p(b, 1, 0), p(b, 1, h), p(a, 1, h)); B.quad(p(b, -1, 0), p(a, -1, 0), p(a, -1, h), p(b, -1, h)); B.quad(p(a, 1, h), p(b, 1, h), p(b, -1, h), p(a, -1, h)); if (ends) { B.quad(p(a, -1, 0), p(a, 1, 0), p(a, 1, h), p(a, -1, h)); B.quad(p(b, 1, 0), p(b, -1, 0), p(b, -1, h), p(b, 1, h)); } }
/** poteau vertical oriente selon d, demi-cotes r (long) et w (travers) */
function post(B, x, z, d, r, y0, y1, top = true, w = r) { const c = [[-r, -w], [r, -w], [r, w], [-r, w]].map(([u, v]) => [x + d[0] * u - d[1] * v, z + d[1] * u + d[0] * v]); for (let i = 0; i < 4; i++) { const p = c[(i + 1) % 4], q = c[i]; B.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [0, -y1 * M, len(p, q) * M, -y0 * M]); } if (top) B.quad(...[3, 2, 1, 0].map(i => [c[i][0], y1, c[i][1]])); }
/** grillage et panneaux rigides : fils blancs sur fond transparent, teintes par sommet ; 1 m de large, hauteur entiere de la cloture */
function meshTex() { const W = 512, c = document.createElement('canvas'); c.width = W; c.height = 2 * W; const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 1.9; g.beginPath(); const m = W / 16; for (let i = -W; i < 2 * W; i += m) { g.moveTo(i, 8); g.lineTo(i + W - 16, W - 8); g.moveTo(i, W - 8); g.lineTo(i + W - 16, 8); } g.stroke(); g.lineWidth = 3; g.beginPath(); for (const y of [10, W / 2, W - 10]) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
  g.lineWidth = 3; g.beginPath(); for (let i = 0; i < 20; i++) { g.moveTo((i + .5) * W / 20, W + 6); g.lineTo((i + .5) * W / 20, 2 * W - 6); } g.stroke(); g.lineWidth = 5; g.beginPath(); for (const y of [.03, .1, .36, .43, .66, .73, .97]) { g.moveTo(0, W + y * W); g.lineTo(W, W + y * W); } g.stroke();
  const d = g.getImageData(0, 0, W, 2 * W); for (let i = 0; i < d.data.length; i += 4) d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), W, 2 * W, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t; }

export async function create(ctx) {
  const D = await fetch(ctx.baseUrl + 'data/walls.json').then(r => r.ok ? r.json() : null).catch(() => null); if (!D) { console.warn('[walls] walls.json manquant : lancer pipeline/walls.py'); return { covers: () => false, passage: () => false, hedges: [] }; }
  const mat = ctx.modules.buildings?.meshes?.[0]?.material || (await makeMaterial(ctx)).material, t0 = performance.now(), group = new THREE.Group(); group.name = 'murs'; ctx.scene.add(group);
  const G = ctx.groundHeight, solid = [], T = { p: [], n: [], u: [], c: [], i: [] }, lines = D.murs.map(m => ({ m, P: pairs(m.p) }));
  // blocs : deux colonnes en x, quantiles en z
  const total = lines.reduce((s, l) => s + l.m.p.length, 0), nb = Math.max(1, Math.min(5, Math.round(total / 900))), nc = nb > 3 ? 2 : 1, nr = Math.round(nb / nc), blocks = Array.from({ length: nc * nr }, () => new Block()), ord = lines.slice().sort((a, b) => a.P[0][0] - b.P[0][0]), q = Math.ceil(ord.length / nc);
  for (let c = 0; c < nc; c++) ord.slice(c * q, c * q + q).sort((a, b) => a.P[0][1] - b.P[0][1]).forEach((l, k, a) => { l.B = blocks[c * nr + Math.min(nr - 1, k * nr / a.length | 0)]; });
  const block = (P, e, id, h) => { for (let i = 1; i < P.length; i++) { const p = P[i - 1], r = P[i], l = len(p, r); if (l < .02) continue; const x = -(r[1] - p[1]) / l * e, z = (r[0] - p[0]) / l * e; solid.push({ id, holes: [], h, ring: [[p[0] + x, p[1] + z], [r[0] + x, r[1] + z], [r[0] - x, r[1] - z], [p[0] - x, p[1] - z]] }); } };

  /** grillage, panneaux, lames ou garde-corps pose sur `Y` (sommet du mur) ou sur le sol */
  const fence = (B, P, Y, k, h, col) => {
    const c = H(col), S = stations(P, Y, k === 'gc' ? 1.6 : 2.4), at = s => Y ? s.y : G(s.x, s.z) + .04;
    S.forEach((R, si) => { const d = R.d; R.forEach((s, j) => {
      if (j || !si) { B.mat(L.METAL, c); post(B, s.x, s.z, d, k === 'la' ? .035 : .022, at(s) - (Y ? .02 : .35), at(s) + h + (k === 'gc' ? 0 : .03)); }
      if (!j) return; const p = R[j - 1], a = [p.x, at(p), p.z], b = [s.x, at(s), s.z], l = len([p.x, p.z], [s.x, s.z]), up = (q, v) => [q[0], q[1] + v, q[2]];
      if (k === 'gc') { B.mat(L.METAL, c); bar(B, up(a, h - .045), up(b, h - .045), .026, .045); bar(B, up(a, .09), up(b, .09), .014, .028, false); const n = Math.max(2, Math.round(l / .13)); for (let i = 1; i < n; i++) { const t = i / n, y = mix(a[1], b[1], t); post(B, mix(p.x, s.x, t), mix(p.z, s.z, t), d, .0085, y + .1, y + h - .04, false); } }
      else if (k === 'la') { B.mat(L.LAMES, c); bar(B, up(a, .05), up(b, .05), .018, h - .05, false); }
      else { const o = T.p.length / 3, v0 = (FLOU[k] + 1) / 2, C = c.map(v => Math.pow(v / 255, 2.2)); for (const [w, u, v] of [[a, p.s, v0 - .004], [b, s.s, v0 - .004], [up(b, h), s.s, v0 - .496], [up(a, h), p.s, v0 - .496]]) { T.p.push(...w); T.n.push(R.n[0], 0, R.n[1]); T.u.push(u, v); T.c.push(...C); } T.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    }); });
  };
  const mur = (B, m, P) => {
    const e = m.e / 2, cap = m.cap && CAP[m.cap[0]], ch = cap ? cap[1] : 0, S = stations(P, m.y, 4), lay = MUR[m.m] ?? L.ENDUIT, col = H(m.c), seed = Math.abs(P[0][0] * 7.31 + P[0][1] * 3.77) % 1, uo = seed * 7;
    for (const R of S) for (const s of R) { s.g = [1, -1].map(k => G(s.x + s.nx * k * (e + .12), s.z + s.nz * k * (e + .12))); s.b = Math.min(...[1, -1].flatMap(k => [.4, 1.3].map(d => G(s.x + R.n[0] * k * d, s.z + R.n[1] * k * d))), ...s.g, s.y) - .55; s.w = s.y - ch; }
    B.mat(lay, col, seed); S.forEach((R, i) => {
      for (const k of [1, -1]) band(B, R, [R.n[0] * k, 0, R.n[1] * k], s => { const x = s.x + s.nx * e * k, z = s.z + s.nz * e * k, u = (s.s + uo) * M, g = s.g[k > 0 ? 0 : 1]; return [[x, s.b, z, u, -s.b * M, s.b - g, s.w - s.b], [x, s.w, z, u, -s.w * M, s.w - g, 0]]; });
      if (!cap) band(B, R, [0, 1, 0], s => [[s.x + s.nx * e, s.w, s.z + s.nz * e, (s.s + uo) * M, 0], [s.x - s.nx * e, s.w, s.z - s.nz * e, (s.s + uo) * M, 2 * e * M]]);
    });
    const ends = [[S[0][0], S[0].d, -1], [S.at(-1).at(-1), S.at(-1).d, 1]], face = (s, d, k, w, y0, y1) => { const p = [s.x + s.nx * w * k, s.z + s.nz * w * k], r = [s.x - s.nx * w * k, s.z - s.nz * w * k], A = [p[0], y0, p[1]], C = [r[0], y1, r[1]]; B.quad(A, [r[0], y0, r[1]], C, [p[0], y1, p[1]], [0, -y1 * M, 2 * w * M, -y0 * M], (y0 + y1) / 2 - s.g[0], 9); };
    for (const [s, d, k] of ends) face(s, d, k, e, s.b, s.w);
    if (cap) { const w = e + cap[0], br = m.cap[0] === 'b', under = S.some(R => R.some(s => s.w - Math.min(...s.g) > 1.5)); B.mat(br ? L.BRICK : L.LISSE, H(m.cap[1]), seed);
      for (const R of S) { band(B, R, [0, 1, 0], s => { const u = (s.s + uo) * M; return br ? [[s.x + s.nx * w, s.y, s.z + s.nz * w, .02, u], [s.x - s.nx * w, s.y, s.z - s.nz * w, .02 + 2 * w * M, u]] : [[s.x + s.nx * w, s.y, s.z + s.nz * w, u, 0], [s.x - s.nx * w, s.y, s.z - s.nz * w, u, 2 * w * M]]; });
        for (const k of [1, -1]) { band(B, R, [R.n[0] * k, 0, R.n[1] * k], s => { const x = s.x + s.nx * w * k, z = s.z + s.nz * w * k, u = (s.s + uo) * M; return br ? [[x, s.w, z, .02, u], [x, s.y, z, .02 + ch * M, u]] : [[x, s.w, z, u, ch * M], [x, s.y, z, u, 0]]; }); if (under) band(B, R, [0, -1, 0], s => [[s.x + s.nx * e * k, s.w, s.z + s.nz * e * k, s.s * M, 0], [s.x + s.nx * w * k, s.w, s.z + s.nz * w * k, s.s * M, .02]]); } }
      for (const [s, d, k] of ends) face(s, d, k, w, s.w, s.y); }
    if (m.s) fence(B, P, m.y, m.s[0], m.s[1], m.s[2]);
  };
  for (const { m, P, B } of lines) {
    if (m.t === 'mur') mur(B, m, P); else if (m.t !== 'haie') fence(B, P, null, m.t, m.h, m.c);
    if (m.k) block(P, Math.max(.1, m.e / 2), 'mur_' + m.id, m.t === 'mur' ? Math.max(.3, Math.max(...m.y.map((y, i) => y - G(...P[i]))) - .9) : .6); else if (m.t === 'haie') block(P, .25, 'haie_' + m.id, .9);
  }
  // --- portails : piliers, un ou deux vantaux pleins ou a barreaux ; ouverts vers l'interieur (a l'oppose de la rue)
  for (const g of D.portails) { const [a, b] = pairs(g.p), l = len(a, b), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], B = blocks[0], y = Math.max(G(...a), G(...b)) + .04, c = H(g.k), s = (g.r[0] - (a[0] + b[0]) / 2) * -d[1] + (g.r[1] - (a[1] + b[1]) / 2) * d[0] > 0 ? -1 : 1;
    for (const p of [a, b]) { B.mat(MUR[g.m] ?? L.ENDUIT, H(g.c)); post(B, p[0], p[1], d, .19, Math.min(G(...p), y) - .5, y + g.h + .12, false); B.mat(L.LISSE, [196, 188, 174]); post(B, p[0], p[1], d, .23, y + g.h + .11, y + g.h + .18); }
    const W = l - .42, n = g.n, bars = g.k !== '7a5a3e'; for (let k = 0; k < n; k++) { const h0 = k ? [b[0] - d[0] * .21, b[1] - d[1] * .21] : [a[0] + d[0] * .21, a[1] + d[1] * .21], sg = k ? -1 : 1, o = g.o ? [-d[1] * s, d[0] * s] : [d[0] * sg, d[1] * sg], w = W / n - .015, at = (u, v) => [h0[0] + o[0] * u, y + v, h0[1] + o[1] * u], e = [h0, [h0[0] + o[0] * w, h0[1] + o[1] * w]];
      B.mat(L.METAL, c); post(B, ...[at(.03, 0)].flatMap(p => [p[0], p[2]]), o, .03, y + .03, y + g.h); post(B, ...[at(w - .03, 0)].flatMap(p => [p[0], p[2]]), o, .03, y + .03, y + g.h); for (const v of [.05, g.h * .5, g.h - .09]) bar(B, at(.06, v), at(w - .06, v), .022, .06, false);
      if (bars) { const m = Math.max(3, Math.round(w / .13)); for (let i = 1; i < m; i++) { const p = at(.03 + (w - .06) * i / m, 0); post(B, p[0], p[2], o, .009, y + g.h * .5 + .04, y + g.h - .08, false); } } B.mat(bars ? L.LISSE : L.LAMES, c); bar(B, at(.06, .1), at(w - .06, .1), .012, g.h * (bars ? .5 : 1) - (bars ? .08 : .18), false);
      block(e, .06, 'portail', .4); } }
  for (const B of blocks) if (B.m) { const o = B.mesh(mat); o.name = 'murs'; group.add(o); B.p = B.nr = B.uv = B.c = B.a = B.f = B.i = null; }
  if (T.i.length) { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', 'p', 3], ['normal', 'n', 3], ['uv', 'u', 2], ['color', 'c', 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(T[a], n)); g.setIndex(T.i); const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: meshTex(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: .55, metalness: .1 })); o.receiveShadow = true; o.name = 'grillages'; group.add(o); }

  // --- remblais : la grille du terrain (2 m) fait un talus la ou il y a une paroi ; derriere le mur, le sol haut est prolonge a plat, matiere du terrain
  const ground = ctx.modules.ground?.group?.children, half = ctx.data.meta.coreHalf, tiles = new Map();
  for (const { m } of lines) if (m.r && !ctx.pic?.remplace.has(m.id) && !SANS_REMBLAI.has(m.id)) {
    const S = []; for (let i = 0; i < m.r.length; i += 6) { const [x, z, nx, nz, y, dm] = m.r.slice(i, i + 6); let d = .3; while (d < dm && G(x + nx * d, z + nz * d) < y - .02) d += .15; d = d > .3 ? Math.min(d, dm) : 0; const g = G(x + nx * d, z + nz * d); S.push({ x, z, nx, nz, d, y, o: d ? Math.max(y, Math.min(g, y + .3)) : y, f: d && dm > 4.5 && g < y - .06 ? .9 : 0 }); }
    if (!S.some(s => s.d)) continue;
    const key = Math.min(3, (S[0].z + half) / (half / 2) | 0) + '_' + Math.min(3, (S[0].x + half) / (half / 2) | 0), t = tiles.get(key) || tiles.set(key, { p: [], i: [] }).get(key), at = t.p.length / 3;
    for (const s of S) { t.p.push(s.x, s.y, s.z, s.x + s.nx * s.d, s.o, s.z + s.nz * s.d); const x = s.x + s.nx * (s.d + s.f), z = s.z + s.nz * (s.d + s.f); t.p.push(x, s.f ? G(x, z) - .02 : s.o - .05, z); }
    for (let k = 0; k < S.length - 1; k++) for (const j of S[k].d || S[k + 1].d ? [0, 1] : []) { const a = at + k * 3 + j, b = a + 3, n = S[k].nx * (S[k + 1].z - S[k].z) - S[k].nz * (S[k + 1].x - S[k].x); n < 0 ? t.i.push(a, a + 1, b, b, a + 1, b + 1) : t.i.push(a, b, a + 1, b, b + 1, a + 1); }
    const ring = [...S.map(s => [s.x, s.z]), ...S.slice().reverse().map(s => [s.x + s.nx * s.d, s.z + s.nz * s.d])];
    ctx.platforms?.add({ ring, height: (x, z) => { let b = 1e9, y = -99; for (let k = 1; k < S.length; k++) { const p = S[k - 1], r = S[k], dx = r.x - p.x, dz = r.z - p.z, w = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1))), e = Math.hypot(x - p.x - dx * w, z - p.z - dz * w); if (e < b) { b = e; y = mix(p.y, r.y, w) + (mix(p.o, r.o, w) - mix(p.y, r.y, w)) * Math.min(1, e / Math.max(.1, mix(p.d, r.d, w))); } } return y; } });
  }
  for (const [key, t] of tiles) { const src = ground?.find(o => o.name.startsWith(`terrain_${key}_`) && /_0_\d$/.test(o.name)); if (!src) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3)); g.setIndex(t.i); g.computeVertexNormals(); const o = new THREE.Mesh(g, src.material); o.receiveShadow = true; o.name = 'remblais'; group.add(o); }
  group.traverse(o => { o.matrixAutoUpdate = false; });
  ctx.collision.add(solid);

  // --- ce que le releve remplace
  const near = new Map(), CELL = 10, put = (a, b, w) => { for (let i = Math.floor((Math.min(a[0], b[0]) - 3) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + 3) / CELL); i++) for (let j = Math.floor((Math.min(a[1], b[1]) - 3) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + 3) / CELL); j++) { const k = i * 4096 + j; (near.get(k) || near.set(k, []).get(k)).push([a, b, w]); } };
  for (const { P, m } of lines) for (let i = 1; i < P.length; i++) put(P[i - 1], P[i], m.t === 'haie' || m.t === 'mur' ? 2.5 : 1.8);
  const rings = [...D.zone]; for (const f of D.faux) { if (f.length > 3 && len(f[0], f.at(-1)) < .5) rings.push(f); f.forEach((p, i) => put(f[i - 1] || p, p, 2)); }
  const covers = (x, z) => rings.some(r => inside(r, x, z)) || !!near.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL))?.some(([a, b, w]) => segD(x, z, a, b) < w);
  // passage des portails : toute la largeur, 4 m cote rue et 3 m cote jardin
  const passages = D.portails.map(g => { const [a, b] = pairs(g.p), l = len(a, b), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; return { a, l, ux, uz, s: (g.r[1] - a[1]) * ux - (g.r[0] - a[0]) * uz < 0 ? -1 : 1 }; });
  const passage = (x, z, r = 0) => passages.some(({ a, l, ux, uz, s }) => { const dx = x - a[0], dz = z - a[1], u = dx * ux + dz * uz, v = (dz * ux - dx * uz) * s; return u > -r && u < l + r && v > -3 - r && v < 4 + r; });
  const hedges = D.haies.map(h => { const p = []; for (let i = 0; i < h.p.length; i += 3) p.push(h.p[i], h.p[i + 1], Math.max(.6, Math.min(4.5, h.p[i + 2] - G(h.p[i], h.p[i + 1]) + .1))); return { w: h.w, c: h.c, p }; });
  const stats = { ms: Math.round(performance.now() - t0), murs: lines.length, tris: group.children.reduce((s, o) => s + (o.geometry?.index.count || 0) / 3, 0), appels: group.children.length }; console.info('[walls]', D.source, JSON.stringify(stats));
  return { covers, passage, hedges, group, stats, data: D };
}
