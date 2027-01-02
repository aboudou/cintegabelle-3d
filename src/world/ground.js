import * as THREE from 'three';
import { LITE, MINI, jetable } from '../core/lite.js';
import { decouper } from '../core/decoupe.js';
import { U, Q as QUAL, terrainMaterial, farMaterial, mineralMaterial, paintMaterial, ironMaterial } from './ground_shader.js';
import { buildLayers, buildNoise } from './ground_tex.js';
import { refineMineral, buildIron } from './ground_extra.js';
import { buildBridge, buildSmallBridges, DECK } from './ground_bridge.js';
import * as pic from './place_pic.js';
import { suivre, suivreCour, peindreCour, enrobeCour } from './ground_niveau.js';
import { prepareRail, buildRailway, inWest, railSurface } from './ground_rail.js';
/* Sol : terrain (grille exacte), chaussees et chemins (carte de distances), trottoirs et marches (maillages drapes), eau, pont.
   Donnees preparees par pipeline/ground_ortho.py, ground_detail.py puis ground.py. */
export const SURFACE = ['sol', 'chaussee', 'trottoir', 'gravier', 'pave', 'eau', 'herbe', 'parking', 'passage'];
/** au plus n taches a la fois : jamais plus de 4 grandes images decodees en meme temps */
const limiter = n => { let on = 0; const q = [], next = () => { if (on < n && q.length) { on++; const [f, ok, ko] = q.shift(); f().then(ok, ko).finally(() => { on--; next(); }); } }; return f => new Promise((ok, ko) => { q.push([f, ok, ko]); next(); }); };
const flat = (r, g, b, w = 4, h = 4) => { const c = new OffscreenCanvas(w, h), k = c.getContext('2d'); k.fillStyle = `rgb(${r},${g},${b})`; k.fillRect(0, 0, w, h); return c.transferToImageBitmap(); };
/** une seconde chance, puis un repli : une ressource illisible degrade le sol, elle ne le supprime jamais */
const makeLoader = missing => {
  const slot = limiter(MINI ? 2 : 4), get = async (url, o) => { const r = await fetch(url, o); if (!r.ok) throw new Error(r.status + ' ' + url); return r; };
  const twice = async (f, url) => { try { return await slot(() => f(url, {})); } catch { await new Promise(r => setTimeout(r, 600)); return slot(() => f(url, { cache: 'reload' })); } };
  const lost = (url, e) => { missing.push(url); console.warn('[ground] repli pour', url, e.message); };
  const image = async (url, o, fallback) => { try { return await twice(async (u, c) => createImageBitmap(await (await get(u, c)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...o }), url); } catch (e) { lost(url, e); return fallback(); } };
  const geometry = async base => { try { return await twice(async (u, c) => { const [j, b] = await Promise.all([get(u + '.json', c).then(r => r.json()), get(u + '.bin', c).then(r => r.arrayBuffer())]); if (j.bytes !== b.byteLength) throw new Error('json et bin de generations differentes'); return [j, b]; }, base); } catch (e) { lost(base, e); return [null, null]; } };
  return { image, geometry };
};
const tex = (img, srgb, aniso) => { const t = jetable(new THREE.Texture(img)); t.flipY = false; t.premultiplyAlpha = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
/** premier canal d'une image, lu par bandes : 32 Mo de travail au lieu de 128 pour une carte de 4000 px */
const rouge = img => { const w = img.width, h = img.height, b = Math.min(500, h), o = new Uint8Array(w * h), c = new OffscreenCanvas(w, b), g = c.getContext('2d', { willReadFrequently: true }); g.globalCompositeOperation = 'copy'; for (let y = 0; y < h; y += b) { g.drawImage(img, 0, -y); const d = g.getImageData(0, 0, w, Math.min(b, h - y)).data; for (let i = 0, k = y * w; i < d.length; i += 4) o[k++] = d[i]; } return o; };
/** types de sol des versions legeres : deux cases par octet, gzip (pipeline/mini_tex.py) */
const compact = async url => { try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); const b = await r.arrayBuffer(), u = new Uint8Array(b); return u[0] === 0x1f && u[1] === 0x8b ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : u; } catch (e) { console.warn('[ground] repli pour', url, e.message); return new Uint8Array(8); } };
export async function create(ctx) {
  prepareRail(ctx);                                                 // relief abaisse sous la voie, quai et sol de la gare dans groundHeight
  const { scene, data, renderer, baseUrl } = ctx, D = baseUrl + 'data/', X = ctx.texUrl, X0 = baseUrl + 'tex/', XS = MINI ? baseUrl + 'tex/s/' : null, low = ctx.quality === 'low', { coreN: N, coreStep: ST, coreHalf: H, heightScale: hs, heightOffset: ho } = data.meta;
  const aniso = Math.min(low ? 4 : 12, renderer.capabilities.getMaxAnisotropy()), group = new THREE.Group(); group.name = 'sol'; scene.add(group); QUAL.low = low;
  const outer = k => k === 0 || k === 3, tiles = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) tiles.push([r, c]);
  const missing = [], { image, geometry } = makeLoader(missing), small = n => ({ resizeWidth: n, resizeHeight: n, resizeQuality: 'medium' });
  const ortho = ([r, c]) => { const o = ctx.lite ? {} : low || outer(r) || outer(c) ? small(1024) : {}; return image(`${XS || X}ground_ortho_${r}_${c}.jpg`, o, () => image(`${D}ortho/${r}_${c}.jpg`, o, () => flat(118, 122, 92))); };
  const layers = fetch(X0 + 'ground_layers.json').then(r => r.json()).catch(() => ({})).then(m => buildLayers(renderer, (n, c) => image(X + n, {}, () => flat(...c)), m, low, aniso, MINI ? 256 : ctx.lite ? 512 : 0));
  let [orthos, far, surf, mat, surfC, matC, det, type, [geoJ, geoB]] = await Promise.all([Promise.all(tiles.map(ortho)), image(D + 'ortho/far.jpg', small(MINI ? 512 : ctx.lite ? 1024 : 2048), () => flat(118, 122, 92)),
    image((XS || X) + 'ground_surf.png', low && !ctx.lite ? small(2048) : {}, () => flat(0, 0, 0)), image((XS || X0) + 'ground_mat.png', {}, () => flat(110, 60, 200)), image(X + 'ground_surf_c.png', low && !ctx.lite ? small(2048) : {}, () => flat(0, 0, 0)), image((XS || X0) + 'ground_mat_c.png', {}, () => flat(110, 60, 200)),
    image(X + 'ground_noise.webp', {}, () => flat(128, 128, 128, 1024, 9216)), LITE ? compact(baseUrl + 'tex/s/ground_type.bin') : image(D + 'ground_type.png', {}, () => flat(0, 0, 0)), geometry(D + 'ground_geo')]);
  // --- textures
  U.tDet.value = buildNoise(det, aniso); const LY = await layers; U.tA.value = LY.tA; U.tN.value = LY.tN; U.uL.value = LY.info; U.uC.value = LY.rgb;
  const maps = [{ surf: tex(surf, false, 4), mat: tex(mat, false, 2), win: new THREE.Vector3(-H, -H, 2 * H) }, { surf: tex(surfC, false, 4), mat: tex(matC, false, 2), win: new THREE.Vector3(-H / 2, -H / 2, H) }]; U.tMat.value = maps[0].mat; U.tMatC.value = maps[1].mat; U.uTime = ctx.uniforms.time; U.uHalf.value = H;
  // --- terrain central : une geometrie par tuile, variantes eau / escalier separees
  const y = new Float32Array(N * N); for (let i = 0; i < y.length; i++) y[i] = data.terrainCore[i] * hs + ho;
  const nx = (i, j) => (y[j * N + Math.max(i - 1, 0)] - y[j * N + Math.min(i + 1, N - 1)]) / (2 * ST), nz = (i, j) => (y[Math.max(j - 1, 0) * N + i] - y[Math.min(j + 1, N - 1) * N + i]) / (2 * ST);
  const arr = (k, T) => new T(geoB, geoJ.arrays[k][0], geoJ.arrays[k][1]), cells = geoJ && geoJ.arrays.cells[1] === (N - 1) ** 2 ? arr('cells', Uint8Array).slice() : new Uint8Array((N - 1) * (N - 1)); pic.cellules(cells, N, H);
  const river = data.osm.filter(o => ['river', 'stream'].includes(o.tags.waterway)).flatMap(o => o.pts.slice(1).map((q, i) => { const p = o.pts[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0], p[1], q[0], q[1], (q[0] - p[0]) / l, (q[1] - p[1]) / l, o.tags.waterway === 'river' ? 1 : .55]; }));
  const flowAt = (x, z) => { let b = 1e9, f = [0, 0]; for (const s of river) { const dx = s[2] - s[0], dz = s[3] - s[1], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))), ex = x - s[0] - dx * t, ez = z - s[1] - dz * t, d = (ex * ex + ez * ez) / (s[6] === 1 ? 900 : 1); if (d < b) { b = d; f = d < 9 ? [s[4] * s[6], s[5] * s[6]] : [0, 0]; } } return f; };
  /* Chaque tuile est coupee en 4 x 4 blocs de 125 m. Un bloc a deux finesses : 2 m (la grille exacte) pres de la camera et partout ou il y a des
     trottoirs, 4 m au-dela de NEAR (450 m avec trottoirs, en qualite basse seulement). Des jupes de 2,5 m cachent les ecarts entre blocs voisins. */
  const Q4 = (N - 1) / 4, cut = [0, 1, 2, 3, 4].map(k => k === 4 ? Q4 : 2 * Math.floor(k * Q4 / 8)), rang = i => Math.min(3, cut.filter(c => c <= i).length - 1), blocks = [], under = [], NEAR = low ? 180 : 280, urban = new Map();
  if (geoJ) { const p = arr('mineral_pos', Float32Array); for (let k = 0; k < p.length; k += 3) { const i = (p[k] + H) / ST, j = (p[k + 2] + H) / ST, c = Math.min(3, i / Q4 | 0), r = Math.min(3, j / Q4 | 0), key = c * 1000 + r * 100 + rang(i - c * Q4) * 10 + rang(j - r * Q4); urban.set(key, (urban.get(key) || 0) + 1); } }
  tiles.forEach(([r, c], k) => { const T = tex(orthos[k], true, aniso), map = maps[outer(r) || outer(c) ? 0 : 1], mats = ['', 'eau', 'trou'].map(v => terrainMaterial(T, c * H / 2 - H, r * H / 2 - H, v, map));
    for (const [sc, sr] of Array.from({ length: 16 }, (_, q) => [q & 3, q >> 2])) {
      const i0 = c * Q4 + cut[sc], j0 = r * Q4 + cut[sr], VX = cut[sc + 1] - cut[sc] + 1, VZ = cut[sr + 1] - cut[sr] + 1, nv = VX * VZ, edge = 2 * (VX + VZ) - 4, pos = new Float32Array((nv + edge) * 3), nor = new Float32Array((nv + edge) * 3);
      let y0 = 1e9, y1 = -1e9; for (let b = 0, q = 0; b < VZ; b++) for (let a = 0; a < VX; a++, q += 3) { const i = i0 + a, j = j0 + b, u = nx(i, j), w = nz(i, j), l = 1 / Math.hypot(u, 1, w), h = y[j * N + i]; pos[q] = i * ST - H; pos[q + 1] = h; pos[q + 2] = j * ST - H; nor[q] = u * l; nor[q + 1] = l; nor[q + 2] = w * l; if (h < y0) y0 = h; if (h > y1) y1 = h; }
      const rim = []; for (let a = 0; a < VX - 1; a++) rim.push(a); for (let b = 0; b < VZ - 1; b++) rim.push(b * VX + VX - 1); for (let a = VX - 1; a > 0; a--) rim.push((VZ - 1) * VX + a); for (let b = VZ - 1; b > 0; b--) rim.push(b * VX);
      rim.forEach((s, e) => { const q = (nv + e) * 3; pos[q] = pos[s * 3]; pos[q + 1] = pos[s * 3 + 1] - 2.5; pos[q + 2] = pos[s * 3 + 2]; nor[q] = nor[s * 3]; nor[q + 1] = nor[s * 3 + 1]; nor[q + 2] = nor[s * 3 + 2]; });
      const cls = (a, b) => cells[(j0 + b) * (N - 1) + i0 + a], P = new THREE.BufferAttribute(pos, 3), Q = new THREE.BufferAttribute(nor, 3), box = new THREE.Box3(new THREE.Vector3(i0 * ST - H, y0 - 2.5, j0 * ST - H), new THREE.Vector3((i0 + VX - 1) * ST - H, y1, (j0 + VZ - 1) * ST - H)), ball = box.getBoundingSphere(new THREE.Sphere()); let F = null;
      const level = st => { const idx = [[], [], []]; for (let b = 0; b < VZ - 1; b += st) for (let a = 0; a < VX - 1; a += st) { const s = b * VX + a, L = idx[st === 1 ? cls(a, b) : Math.max(cls(a, b), cls(a + 1, b), cls(a, b + 1), cls(a + 1, b + 1))]; L.push(s, s + VX * st, s + st, s + st, s + VX * st, s + VX * st + st); }   // diagonale (i+1,j)-(i,j+1)
        const cx = s => { const a = Math.min(s % VX, VX - 2), b = Math.min(s / VX | 0, VZ - 2); return cls(a, b) === 1 ? 1 : 0; };
        for (let e = 0; e < edge; e += st) { const f = (e + st) % edge, s = rim[e], t = rim[f]; idx[cx(s)].push(s, t, nv + e, t, nv + f, nv + e); }
        return idx.map((L, v) => { if (!L.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setAttribute('normal', Q); g.setIndex(L); g.boundingSphere = ball; g.boundingBox = box;
          if (v === 1) { if (!F) { F = new THREE.BufferAttribute(new Float32Array((nv + edge) * 2), 2); const seen = new Uint8Array(nv + edge); for (const s of L) if (!seen[s]) { seen[s] = 1; const w = flowAt(pos[s * 3], pos[s * 3 + 2]); F.setXY(s, w[0], w[1]); } } g.setAttribute('aFlow', F); }
          if (v === 2 && st === 1) { const f = new THREE.Mesh(g, mats[0]); f.position.y = -.38; f.receiveShadow = true; f.name = 'sous_marches'; under.push(f); }      // fond visible par les jours entre marches et terrain
          const m = new THREE.Mesh(g, mats[v]); m.receiveShadow = true; m.name = `terrain_${r}_${c}_${sc}${sr}_${v}_${st}`; group.add(m); return m; }).filter(Boolean); };
      const full = (urban.get(c * 1000 + r * 100 + sc * 10 + sr) || 0) > 375, fine = level(1); blocks.push({ box, fine, coarse: full && !low ? null : level(2), near: true, min: full ? 450 : NEAR }); } });
  if (under.length) group.add(...under);
  const eye = new THREE.Vector3(), lod = () => { eye.copy(ctx.camera.position); for (const b of blocks) if (b.coarse) { const d = b.box.distanceToPoint(eye); b.near = d < b.min + (b.near ? 25 : 0); for (const m of b.fine) m.visible = b.near; for (const m of b.coarse) m.visible = !b.near; } }; lod();
  // --- lointain : couronne de 300 m au pas de 10 m, 20 m au-dela, jupe contre le terrain central
  { const FN = data.meta.farN, FS = data.meta.farStep, FH = data.meta.farHalf, fy = (i, j) => data.terrainFar[j * FN + i] * hs + ho, c0 = (FH - H) / FS, c1 = FN - 1 - c0, r0 = c0 - 30, r1 = c1 + 30;
    const fh = (i, j) => { if (i >= c0 && i <= c1 && j >= c0 && j <= c1) { const a = (i - c0) * FS / ST, b = (j - c0) * FS / ST; return y[b * N + a] - (a === 0 && inWest(b * ST - H) ? 1.2 : 0); }
      if ((i === r0 || i === r1) && j % 2 && j > r0 && j < r1) return (fy(i, j - 1) + fy(i, j + 1)) / 2; if ((j === r0 || j === r1) && i % 2 && i > r0 && i < r1) return (fy(i - 1, j) + fy(i + 1, j)) / 2; return fy(i, j); };
    const fm = farMaterial(tex(far, true, aniso)), mid = (FN - 1) / 2;
    for (const [sx, sz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const pos = [], nor = [], ix = [], map = new Map(), v = (i, j) => { const k = j * FN + i; let q = map.get(k); if (q === undefined) { map.set(k, q = pos.length / 3); pos.push(i * FS - FH, fh(i, j), j * FS - FH); const a = (fy(Math.max(i - 1, 0), j) - fy(Math.min(i + 1, FN - 1), j)) / 20, b = (fy(i, Math.max(j - 1, 0)) - fy(i, Math.min(j + 1, FN - 1))) / 20, l = Math.hypot(a, 1, b); nor.push(a / l, 1 / l, b / l); } return q; };
      const fill = (s, inside) => { for (let j = sz ? mid : 0; j < (sz ? FN - 1 : mid); j += s) for (let i = sx ? mid : 0; i < (sx ? FN - 1 : mid); i += s) if (inside(i, j)) ix.push(v(i, j), v(i, j + s), v(i + s, j), v(i + s, j), v(i, j + s), v(i + s, j + s)); };
      const ring = (i, j) => i >= r0 && i < r1 && j >= r0 && j < r1; fill(2, (i, j) => !ring(i, j)); fill(1, (i, j) => ring(i, j) && !(i >= c0 && i < c1 && j >= c0 && j < c1));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, fm); m.receiveShadow = true; m.name = 'lointain'; group.add(...decouper(m, 13000)); }
    const K = FS / ST, at = (a, b) => y[b * N + a], top = (a, b) => { const v = a === 0 || a === N - 1, t = v ? b : a, t0 = Math.min(Math.floor(t / K) * K, N - 1 - K), w = (t - t0) / K, h = q => v ? at(a, q) : at(q, b); return v && !a && inWest(b * ST - H) ? at(a, b) - .06 : Math.max(at(a, b), h(t0) * (1 - w) + h(t0 + K) * w); };   // la jupe monte jusqu'a la corde du lointain
    const pos = [], nor = [], ix = []; for (let e = 0; e < 4; e++) for (let i = 0; i < N; i++) { const [a, b] = [[i, 0], [N - 1, i], [N - 1 - i, N - 1], [0, N - 1 - i]][e], q = pos.length / 3; for (const d of [0, 9]) { pos.push(a * ST - H, d ? at(a, b) - d : top(a, b) + .02, b * ST - H); nor.push(0, 1, 0); } if (i) ix.push(q - 2, q - 1, q, q, q - 1, q + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, fm.clone()); m.material.onBeforeCompile = fm.onBeforeCompile; m.material.customProgramCacheKey = fm.customProgramCacheKey; m.material.side = THREE.DoubleSide; group.add(m); }
  // --- trottoirs, marches, peinture
  const drape = (n, up) => { const p0 = suivre(arr(n + '_pos', Float32Array)), [p, ix] = n === 'paint' ? peindreCour(suivreCour(p0), arr(n + '_idx', Uint32Array)) : [p0, arr(n + '_idx', Uint32Array)], g = new THREE.BufferGeometry(), q = new Float32Array(p.length); for (let k = 0; k < p.length; k += 3) { const u = Math.min(Math.max((p[k] + H) / ST, 0), N - 1.001), w = Math.min(Math.max((p[k + 2] + H) / ST, 0), N - 1.001), i = u | 0, j = w | 0, a = u - i, b = w - j, mix = f => (f(i, j) * (1 - a) + f(i + 1, j) * a) * (1 - b) + (f(i, j + 1) * (1 - a) + f(i + 1, j + 1) * a) * b, X_ = mix(nx), Z_ = mix(nz), l = 1 / Math.hypot(X_, 1, Z_); q[k] = X_ * l; q[k + 1] = l; q[k + 2] = Z_ * l; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g; };
  const mineral = mineralMaterial(), paint = paintMaterial(); let fine = null;
  if (geoJ && cells.length) { const mg = drape('mineral'); fine = refineMineral(...pic.mineral(...enrobeCour(mg.attributes.position.array, arr('mineral_att', Uint16Array), mg.index.array, mg.attributes.normal.array))); mg.setAttribute('position', new THREE.BufferAttribute(fine.p, 3)); mg.setAttribute('normal', new THREE.BufferAttribute(fine.nor, 3)); mg.setAttribute('att', new THREE.BufferAttribute(fine.att, 2)); mg.setIndex(new THREE.BufferAttribute(fine.idx, 1)); const mm = new THREE.Mesh(mg, mineral); mm.receiveShadow = true; mm.name = 'trottoirs'; group.add(...decouper(mm, 16000));
  const pm = new THREE.Mesh(drape('paint'), paint); pm.receiveShadow = true; pm.renderOrder = 1; pm.name = 'marquages'; group.add(...decouper(pm, 10000)); }
  const bridge = buildBridge(ctx, mineral);
  if (bridge) { group.add(bridge.mesh, bridge.deckMesh, bridge.woodMesh); const p = [], n = []; for (const q of bridge.lines) for (const j of [0, 2, 1, 0, 3, 2]) { p.push(...q[j]); n.push(0, 1, 0); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); const m = new THREE.Mesh(g, paint); m.receiveShadow = true; group.add(m); }
  buildRailway(ctx, group);
  const petits = buildSmallBridges(ctx, mineral); if (petits) group.add(...petits);
  // --- types de surface (0,5 m)
  const nu = ArrayBuffer.isView(type), TN = nu ? Math.sqrt(type.length * 2) : type.width, types = nu ? type : rouge(type), code = nu ? i => types[i >> 1] >> (i & 1) * 4 & 15 : i => types[i]; det.close?.(); type.close?.();
  /** type du sol en (x,z) : voir SURFACE. Sur le tablier du pont : chaussee ou trottoir. */
  const surfaceType = (x, z, fromY) => { const voie = railSurface(x, z) || pic.type(x, z); if (voie) return voie; if (ctx.bridgeHeight(x, z) !== null && bridge && !(fromY < ctx.bridgeHeight(x, z) - 2)) { const l = bridge.locate(x, z); if (l && Math.abs(l.n) < 7) return l.n > DECK.road1 ? 'trottoir' : 'chaussee'; return 'chaussee'; } if (Math.abs(x) >= H || Math.abs(z) >= H) return 'sol'; return SURFACE[code(Math.floor((z + H) / (2 * H) * TN) * TN + Math.floor((x + H) / (2 * H) * TN))] || 'sol'; };
  if (fine) group.add(buildIron(ctx, fine, surfaceType, ironMaterial()));
  if (bridge) bridge.pierData.forEach(([x, z, w, on], i) => U.uPier.value[i].set(x, z, w, on));
  group.traverse(o => { if (o.isMesh) { o.matrixAutoUpdate = false; o.updateMatrix(); } });
  // reflet du ciel dans l'eau tant que la scene n'a pas de carte d'environnement
  const day = new THREE.Color(.42, .58, .80), dusk = new THREE.Color(.62, .38, .26), night = new THREE.Color(.006, .009, .018), S = THREE.MathUtils.smoothstep;
  const update = () => { lod(); const e = ctx.time.sunElev, k = S(e, -9, 1); U.uSky.value.copy(dusk).lerp(day, S(e, 1, 16)).multiplyScalar(.35 + .65 * S(e, -2, 18)).multiplyScalar(k).add(night); U.uTree.value.setRGB(.030, .042, .016).multiplyScalar(k * (.4 + .9 * S(e, 0, 25))).addScalar(.0008); U.uEnvOff.value = scene.environment ? 0 : 1; U.uSun.value.copy(ctx.time.sunDir); }; update();
  geoB = orthos = null;
  return { update, group, missing, wet: U.uWet, surfaceType, SURFACE, crossings: (geoJ?.crossings || []).map(([x, z, dx, dz]) => ({ x, z, dx, dz })), stairs: geoJ?.stairs || [], bridge: bridge && { length: bridge.L, at: bridge.at, locate: bridge.locate, piers: bridge.piers, deck: DECK } };
}
