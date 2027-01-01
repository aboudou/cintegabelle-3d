import { onRailway } from './ground_rail.js';
// Vegetation : arbres reels releves par le LiDAR IGN (pipeline/vegetation.py), haies, bois lointains, herbes.
// Niveaux : L0 (3 a 6 arbres, chaque rameau), L1, L2, puis imposteurs octaedriques. Transitions par taille des rameaux, sans tramage.
import * as THREE from 'three';
import { LITE, MINI } from '../core/lite.js';
import { gpuTools, loadSheets, rng } from './vegetation_tex.js';
import { SPECS, SHEETS, BARKS } from './vegetation_grow.js';
import { U, leafMaterials, woodMaterials } from './vegetation_mat.js';
import { makeBaker, impostorMaterials } from './vegetation_imp.js';
import { Batch, leafGeometry, woodGeometry } from './vegetation_inst.js';
import { makeGrass } from './vegetation_grass.js';
import { makeHedges, KINDS } from './vegetation_hedge.js';

const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
/** geometries fabriquees par des workers (repli : fil principal) */
function grow(jobs) {
  const n = MINI ? 1 : LITE ? 2 : Math.min(6, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)), out = new Array(jobs.length); let i = 0, left = jobs.length;
  return new Promise((ok, ko) => { const slow = async () => { const m = await import('./vegetation_grow.js'); jobs.forEach((j, k) => { out[k] ||= j.hedge ? m.hedgeSegment(...j.hedge) : m.buildTree(m.SPECS[j.i], m.SEED(j.i)); }); ok(out); }; let dead = false;
    for (let w = 0; w < n; w++) { let k; try { k = new Worker(new URL('./vegetation_worker.js', import.meta.url), { type: 'module' }); } catch { return slow(); } const next = () => i < jobs.length ? k.postMessage({ ...jobs[i], id: i++ }) : k.terminate(); k.onerror = () => { k.terminate(); if (!dead) { dead = true; slow().catch(ko); } }; k.onmessage = ({ data }) => { out[data.id] = data.r; if (!--left) ok(out); next(); }; next(); } });
}
export async function create(ctx) {
  const { scene, camera, renderer, groundHeight, uniforms, quality } = ctx, low = quality === 'low', base = ctx.baseUrl + 'data/vegetation_', TEX = ctx.texUrl, lite = ctx.lite, json = u => fetch(u).then(r => r.json());
  const G = gpuTools(renderer), grown = grow([...SPECS.map((_, i) => ({ i })), ...KINDS.map(([s, , free], k) => ({ hedge: [40 + k, s, !!free] }))]), scales = json(ctx.baseUrl + 'tex/vegetation_planches.json').catch(() => null);
  const sheets = scales.then(sc => loadSheets(G, TEX, SHEETS.map(s => s.name), lite ? 512 : 2048, lite ? 512 : 2048, { half: low && !lite || MINI, saut: MINI ? 3 : lite ? 2 : low ? 1 : 0, scales: sc, aniso: 2 })), barks = loadSheets(G, TEX, BARKS.map(b => 'ecorce_' + b), lite ? 256 : 1024, lite ? 512 : 2048, { half: low && !lite || MINI, wrap: 'REPEAT', aniso: 8 });
  const [meta, bin, hedges0, custom] = await Promise.all([json(base + 'meta.json'), fetch(base + 'trees.bin').then(r => r.arrayBuffer()), json(base + 'hedges.json'), json(base + 'custom.json').catch(() => ({ gardens: [] }))]);
  // --- jardins releves a la main : ils remplacent les arbres et haies automatiques de leur parcelle
  const gardens = custom.gardens || [], cleared = (x, z) => gardens.some(g => g.clear && inside(g.clear, x, z)), lawns = gardens.flatMap(g => g.lawn || []).map(p => ({ p, a: Math.min(...p.map(q => q[0])), b: Math.max(...p.map(q => q[0])), c: Math.min(...p.map(q => q[1])), d: Math.max(...p.map(q => q[1])) })), lawn = (x, z) => lawns.some(l => x > l.a && x < l.b && z > l.c && z < l.d && inside(l.p, x, z));
  const along = (pts, step, f) => { for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / step)); for (let j = 0; j < n + (i === pts.length - 1 ? 1 : 0); j++) f(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, (b[0] - a[0]) / l, (b[1] - a[1]) / l); } };
  const releve = ctx.modules.walls, hedges = [...(releve?.hedges || [])]; for (const h of hedges0)   // haies relevees avec les murs (walls.js) : elles remplacent les automatiques
    { let p = []; const flush = () => { if (p.length > 6) hedges.push({ ...h, p }); p = []; }; for (let i = 0; i < h.p.length; i += 3) cleared(h.p[i], h.p[i + 1]) || releve?.covers(h.p[i], h.p[i + 1]) ? flush() : p.push(h.p[i], h.p[i + 1], h.p[i + 2]); flush(); }
  for (const g of gardens) for (const h of g.hedges || []) { const p = []; along(h.pts, 1.2, (x, z) => p.push(x, z, h.h)); hedges.push({ w: h.w, c: h.tint, p, photinia: h.k === 'photinia' }); }
  U.uTime = uniforms.time; const group = new THREE.Group(); group.name = 'vegetation'; scene.add(group);

  const NV = SPECS.length, byS = Array.from({ length: 26 }, () => []); SPECS.forEach((o, i) => byS[o.sp].push(i));
  const pick = (sp, h, k) => { const c = byS[sp];
    if (sp === 0) return h < 10.5 ? c[2] : c[k < .5 ? 0 : 1]; if (sp === 3) return h > 16.5 ? c[2] : c[k < .5 ? 0 : 1]; if (sp === 9) return h > 13 ? c[1] : c[0]; if (sp === 7) return c[k < .7 ? 0 : 1]; return c[(k * c.length) | 0]; };
  // --- lecture des arbres
  const KIND = Object.fromEntries([...meta.species.map((s, i) => [s, byS[i][0]]), ...SPECS.map((o, i) => [o.k, i]).filter(o => typeof o[0] === 'string')]), plants = [], RP = rng(77);
  for (const g of gardens) { for (const p of g.plants || []) plants.push(p); for (const b of g.beds || []) { const L = []; along(b.pts, .1, (x, z, tx, tz) => L.push([x, z, tx, tz])); for (let i = 0; i < b.n; i++) { const [x, z, tx, tz] = L[Math.min(L.length - 1, ((i + RP()) / b.n * L.length) | 0)], o = (RP() - .5) * b.w; plants.push({ k: b.k, x: x - tz * o, z: z + tx * o, h: b.h * (.8 + RP() * .4), r: b.r * (.85 + RP() * .3), soft: 1, c: b.c, y: b.y && b.y[0] + (b.y[1] - b.y[0]) * i / b.n }); } } }
  // platanes et muriers tailles en tete-de-chat des places publiques, releves sur la vue aerienne d'hiver
  const pub = ctx.data.treesPublic || [], pubNear = (x, z) => pub.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < 9.6); for (const t of pub) plants.push({ k: 'tetard', x: t.x, z: t.z, h: 4.9 + RP() * .9, r: 2.9 + RP() * .6 });
  const dv = new DataView(bin), nb = meta.nNear + meta.nFar, n = nb + plants.length, trees = [], rec = new Array(n);
  const SPT = [[1.08, 1.06, .95], [1, 1.04, .95], [1.02, 1.04, 1.02], [.97, 1, .95], [1, 1, .92], [1, 1.05, .9], [1.06, 1.08, .92], [1.02, 1.05, .95], [.92, .98, 1.04], [1.05, 1.02, .9]];
  const R = rng(5), surf = ctx.modules.ground?.surfaceType, ROAD = new Set(['chaussee', 'passage', 'eau']), ASPH = new Set(['chaussee', 'passage']);
  /** vrai si le pied est hors route et hors eau, et si le tronc (rayon tr) ne mord pas sur la chaussee */
  const auSec = (x, z, tr) => !ROAD.has(surf(x, z)) && ![[tr, 0], [-tr, 0], [0, tr], [0, -tr]].some(([a, b]) => ASPH.has(surf(x + a, z + b)));
  /** point libre le plus proche, a max metres au plus, sinon null */
  const ecarte = (x, z, tr, max) => { for (let d = .25; d <= max; d += .25) for (let q = 0; q < 16; q++) { const u = x + Math.cos(q * Math.PI / 8) * d, w = z + Math.sin(q * Math.PI / 8) * d; if (auSec(u, w, tr) && !ctx.collision.buildingAt(u, w)) return [u, w]; } return null; };
  const tronc = (v, h) => SPECS[v].stems || SPECS[v].cone && SPECS[v].cone !== 'cypres' ? .3 : Math.max(.08, SPECS[v].tr * h / SPECS[v].H);
  if (surf) for (const p of plants) if (!p.soft && !auSec(p.x, p.z, .12)) { const q = ecarte(p.x, p.z, .12, 1); if (q && Math.abs(groundHeight(...q) - groundHeight(p.x, p.z)) < .4) [p.x, p.z] = q; }   // releves a la main : 1 m au plus, les arbres des places goudronnees restent ou la photo les montre
  const swaps = gardens.flatMap(g => g.respecies || []).map(s => { let b = -1, d = 36; for (let i = 0; i < meta.nNear; i++) { const e = (dv.getInt16(i * 10, true) / 10 - s.x) ** 2 + (dv.getInt16(i * 10 + 2, true) / 10 - s.z) ** 2; if (e < d) { d = e; b = i; } } return [b, KIND[s.k]]; }), swap = new Map(swaps);
  for (let i = 0; i < nb; i++) {
    const o = i * 10; let x = dv.getInt16(o, true) / 10, z = dv.getInt16(o + 2, true) / 10; const h = dv.getUint8(o + 4) / 5, r = dv.getUint8(o + 5) / 20, sp = dv.getUint8(o + 6), k = R(), v = swap.get(i) ?? pick(sp, h, k);
    let ok = !(i < meta.nNear && (cleared(x, z) || pubNear(x, z))); const tr = tronc(v, h);
    if (ok && i < meta.nNear && surf && !auSec(x, z, tr)) { const dessus = ROAD.has(surf(x, z)), q = ecarte(x, z, tr, dessus ? r > 2.6 ? 2.5 : 0 : 1); if (q) [x, z] = q; else if (dessus) ok = false; }
    if (ok && i < meta.nNear && h < 5) [x, z] = ctx.collision.resolve(x, z, Math.min(.95, r * .8));   // arbuste contre un mur : il recule au lieu de le traverser
    if (ok && i < meta.nNear && h < 5 && surf && ROAD.has(surf(x, z))) ok = false;   // ... sauf si le recul le met sur la route
    if (ok && i < meta.nNear && h <= 5 && releve?.passage?.(x, z, r * .6)) ok = false;   // arbuste devant un portail : le LiDAR a pris le portail ou une voiture pour une plante
    if (ok && x < 0 && onRailway(x, z, 1.6)) ok = false;   // voie ferree et quai
    if (!ok) { rec[i] = null; continue; }
    const y = groundHeight(x, z) - .08, c = [7, 8, 9].map((q, j) => Math.min(1.35, Math.max(.72, Math.pow((dv.getUint8(o + q) + 20) / [80, 95, 84][j], .5))) * SPT[sp][j] * (.93 + .14 * R())), s = Math.min(1.35, Math.max(.34, h / 13));
    rec[i] = { x, y, z, h, r, v, s, yaw: R() * 6.283, c };
    if (i < meta.nNear) trees.push({ x, z, r, h, trunk: tr });
  }
  plants.forEach((p, j) => { let v = KIND[p.k]; if (v === undefined) { console.warn('[vegetation] espece inconnue', p.k); rec[nb + j] = null; return; } if (p.k === 'tetard' && j % 2) v = KIND.tetard2;
    const y = (p.y ?? groundHeight(p.x, p.z)) - .04, s = Math.min(1.35, Math.max(.34, p.h / 13)), c = (p.c || [1, 1, 1]).map(q => q * (.94 + .12 * R())); rec[nb + j] = { x: p.x, y, z: p.z, h: p.h, r: p.r, v, s, yaw: R() * 6.283, c }; if (!p.soft && p.k !== 'hortensia') trees.push({ x: p.x, z: p.z, r: p.r, h: p.h, trunk: /^olivier$|boule|photinia|laurier/.test(p.k) ? p.r * .6 : .12 }); });
  const near = [...rec.slice(0, meta.nNear), ...rec.slice(nb)].filter(Boolean), sheetOf = v => SHEETS.find(s => s.name === SPECS[v].leaf), evergreen = v => !sheetOf(v).aut || ['iris', 'palmier'].includes(SPECS[v].cone);

  // --- modeles, lots d'instances
  const leaf = leafMaterials(), wood = woodMaterials(), mats = { leaf, wood, none: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }) };
  const models = await grown, ext = SPECS.map((_, i) => models[i].ext), geo = SPECS.map((_, i) => [0, 1, 2].map(l => low && !l ? null : { leaf: leafGeometry(models[i].leaf[l]), wood: woodGeometry(models[i].wood[l]) })), used = new Uint32Array(NV); for (const t of near) used[t.v]++;
  const CAP = [8, 60, 520], lots = SPECS.map((o, v) => [0, 1, 2].map(l => used[v] && !(low && !l) ? new Batch(group, mats, geo[v][l].leaf, geo[v][l].wood, Math.min(CAP[l], used[v]), `arbre-${o.k?.length ? o.k : o.leaf}-${l}`) : null)), casts = SPECS.map((o, v) => [null, 1, 2].map(l => l && used[v] ? new Batch(group, mats, geo[v][l].leaf, geo[v][l].wood, Math.min(CAP[l] * 1.2 | 0, used[v]), 'ombre-' + o.leaf, true) : null));
  const hgeo = KINDS.map((_, k) => models[NV + k].map(leafGeometry)), hlots = hgeo.map((g, k) => g.map((q, l) => new Batch(group, mats, q, null, l ? 900 : 90, 'haie-' + KINDS[k][0] + l))), hcast = hgeo.map((g, k) => new Batch(group, mats, g[1], null, 160, 'ombre-haie', true)); models.length = 0;
  const hedge = makeHedges(ctx, hedges, group, woodMaterials(true)), all = [...lots.flat(), ...casts.flat(), ...hlots.flat(), ...hcast].filter(Boolean);

  // --- imposteurs (tous les arbres, 1 appel)
  const [sh, bk] = await Promise.all([sheets, barks]); U.uLeafA.value = sh.A; U.uLeafB.value = sh.B; U.uBarkA.value = bk.A; U.uBarkB.value = bk.B; U.uGamma.value = G.bc ? 0 : 1;
  const baker = makeBaker(renderer, G, geo.map(g => g[1]), ext, MINI ? 40 : lite ? 72 : 160), every = SPECS.map((_, i) => i); let season = null;
  const setSeason = () => { const d = ctx.time.day; if (season === d) return; const first = season === null, E = THREE.MathUtils.smoothstep, a = d > 180 ? E(d, 268, 312) : d < 80 ? 1 : 0, w = d > 180 ? 1 - E(d, 292, 338) : E(d, 78, 108), spring = E(d, 85, 105) * (1 - E(d, 125, 150)), o = U.uSeason.value; season = d;
    const same = !first && Math.abs(o.x - a) < .02 && Math.abs(o.y - w) < .02 && Math.abs(o.z - spring) < .05; o.set(a, w, spring); if (!same) baker.bake(first ? every : every.filter(v => !evergreen(v))); };
  setSeason();
  const live = rec.filter(Boolean), M = live.length, aPos = new Float32Array(M * 3), aDim = new Float32Array(M * 4), aTint = new Float32Array(M * 3), aEv = new Float32Array(M * 2);
  live.sort((a, b) => (Math.floor(a.x / 60) - Math.floor(b.x / 60)) || a.z - b.z); live.forEach((t, i) => { aPos.set([t.x, t.y, t.z], i * 3); aDim.set([t.r / .95, t.h, t.v, t.s], i * 4); aTint.set(t.c, i * 3); aEv.set([evergreen(t.v) ? 1 : 0, t.yaw], i * 2); });
  const qg = new THREE.InstancedBufferGeometry(); qg.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); qg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); qg.setIndex([0, 1, 2, 0, 2, 3]);
  qg.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3)); qg.setAttribute('aDim', new THREE.InstancedBufferAttribute(aDim, 4)); qg.setAttribute('aTint', new THREE.InstancedBufferAttribute(aTint, 3)); qg.setAttribute('aEv', new THREE.InstancedBufferAttribute(aEv, 2)); qg.instanceCount = M;
  const im = impostorMaterials(), imp = new THREE.Mesh(qg, im.color); imp.customDepthMaterial = im.depth; imp.frustumCulled = false; imp.castShadow = imp.receiveShadow = true; imp.name = 'arbres-lointains'; group.add(imp);

  // --- choix du niveau par arbre, a chaque image
  const CELL = 40, grid = new Map(); for (const t of near) { const k = Math.floor(t.x / CELL) * 4096 + Math.floor(t.z / CELL); (grid.get(k) || grid.set(k, []).get(k)).push(t); }
  const L0 = low ? 0 : 12.5, L1 = low ? 26 : 38, L2 = low ? 90 : 130, H0 = low ? 0 : 8, H1 = low ? 18 : 62, MAX0 = 4; let l0 = L0; U.uL2.value = L2; const ref = new THREE.Vector3(1e9, 0, 0); let cand = [], hc = []; const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sp = new THREE.Sphere(), Y = new THREE.Vector3(0, 1, 0), fw = new THREE.Vector3(), band = (d, a, b) => Math.min(1, Math.max(0, (d - a) / (b - a)));
  const place = (b, t, f) => { const e = ext[t.v], s = t.r / (e.r * .95), sy = t.h / e.h, ls = Math.pow(Math.sqrt(s * sy), .72); b.put(t.x, t.y, t.z, t.yaw, s, sy, s, ls, t.c, (t.x * 3.17 + t.z * 5.73) % 1 + (t.x * 3.17 + t.z * 5.73 < 0 ? 1 : 0), f); };
  function select() {
    const c = camera.position; if (ref.distanceToSquared(c) > 16) { ref.copy(c); cand = []; const r = L2 * 1.35 + 6; for (let i = Math.floor((c.x - r) / CELL); i <= Math.floor((c.x + r) / CELL); i++) for (let j = Math.floor((c.z - r) / CELL); j <= Math.floor((c.z + r) / CELL); j++) { const l = grid.get(i * 4096 + j); if (l) for (const t of l) if (Math.hypot(t.x - c.x, t.z - c.z) < L2 * t.s + 6) cand.push(t); } hc = hedge.near(c.x, c.z, H1 + 6); const D = t => (t.x - c.x) ** 2 + (t.z - c.z) ** 2; cand.sort((a, b) => D(a) - D(b)); hc.sort((a, b) => D(a) - D(b)); }
    for (const b of all) b.n = 0; for (const b of hcast) b.n0 = -1; camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); camera.getWorldDirection(fw); fw.y = 0; fw.normalize(); const alt = c.y - groundHeight(c.x, c.z), kz = alt > 140 ? 6 : alt > 30 ? 2.6 : 1, Lx = U.uSun.value.x, Ly = U.uSun.value.y, Lz = U.uSun.value.z, late = []; let n0 = 0;
    // distance laterale, vue du soleil, au centre des cascades d'ombre proches (memes boites que sky.js)
    const lat = (x, y, z, h) => { const ax = x - c.x - fw.x * h * .66, ay = y - c.y, az = z - c.z - fw.z * h * .66, q = ax * Lx + ay * Ly + az * Lz; return Math.hypot(ax - q * Lx, ay - q * Ly, az - q * Lz); };
    for (const t of cand) {
      const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, t.y - c.y, dz) / t.s; if (d > L2) continue; if (d < l0) n0++; const B = lots[t.v], K = casts[t.v];
      const hy = t.y + t.h * .5, sr = Math.max(t.r, t.h * .5) * 1.1, l1 = d < 24 ? 1 : 2, sf = 1 - band(d, L2 * .93, L2); if (lat(t.x, hy, t.z, 15 * kz) < 21 * kz + sr) place(K[l1], t, sf); else if (lat(t.x, hy, t.z, 52 * kz) < 74 * kz + sr) late.push(K[2], t, sf);
      sp.center.set(t.x, t.y + t.h * .5, t.z); sp.radius = Math.max(t.r * 1.3, t.h * .56) + .3; if (!fr.intersectsSphere(sp)) continue;
      if (d < l0) place(B[0], t, 1 - band(d, l0 * .88, l0)); if (d > l0 * .76 && d < L1) place(B[1], t, band(d, l0 * .76, l0 * .88) * (1 - band(d, L1 * .92, L1))); if (d > L1 * .83) place(B[2], t, band(d, L1 * .83, L1 * .92) * (1 - band(d, L2 * .93, L2)));
    }
    for (const K of casts) for (const b of K) if (b) b.n0 = b.n; for (let i = 0; i < late.length; i += 3) place(late[i], late[i + 1], late[i + 2]);
    if (L0) { if (n0 > MAX0) l0 = Math.max(4, l0 * .97); else if (n0 < MAX0 - 1) l0 = Math.min(L0, l0 * 1.01); }
    for (const s of hc) { const d = Math.hypot(s.x - c.x, s.z - c.z, s.y - c.y); if (d > H1) continue; const f0 = H0 ? 1 - band(d, H0 * .85, H0) : 0, f1 = (H0 ? band(d, H0 * .7, H0 * .85) : 1) * (1 - band(d, H1 * .7, H1)), y1 = s.h / 1.8; if (d < 30) hcast[s.k].put(s.x, s.y, s.z, s.yaw, s.l, y1, s.w, .95, s.c, s.r, 1); sp.center.set(s.x, s.y + s.h / 2, s.z); sp.radius = s.h * .5 + 1; if (!fr.intersectsSphere(sp)) continue; if (f0 > 0) hlots[s.k][0].put(s.x, s.y, s.z, s.yaw, s.l, y1, s.w, 1, s.c, s.r, f0); if (f1 > 0) hlots[s.k][1].put(s.x, s.y, s.z, s.yaw, s.l, y1, s.w, 1, s.c, s.r, f1); }
    for (const b of all) b.flush();
  }
  const grass = await makeGrass(ctx, group, base, meta, quality, lawn, near.filter(t => !evergreen(t.v) && t.h > 3)), total = { proches: meta.nNear, lointains: meta.nFar, textures: Math.round((sh.bytes + bk.bytes + baker.bytes) / 1e6) + ' Mo' };
  let frame = 0; const tick = () => { const post = ctx.modules.sky?.post; U.uDith.value = post?.opts?.taa ? frame++ % 64 : -1; U.uCam.value.copy(camera.position); U.uSun.value.copy(ctx.time.sunElev > -2 ? ctx.time.sunDir : Y); setSeason(); select(); }; tick();
  return { trees, group, stats: total, update(dt) { tick(); grass.update(dt); } };
}
