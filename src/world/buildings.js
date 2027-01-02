// Batiments de Cintegabelle : toits LiDAR, facades, commerces, eglise. API : { uniforms, meshes, info(id), roofHeight(x,z), shops, stats }
import * as THREE from 'three';
import { Block, makeMaterial, hash, L, hex } from './buildings_mesh.js';
import { describe, buildWalls, buildRoof, roofAt } from './buildings_facade.js';
import { buildCustom, customCollision } from './buildings_custom.js';
import { makeSigns, tagBuildings } from './buildings_signs.js';
import { estVu, construire } from './buildings_ecole.js';
import { WINDMILL } from './windmill.js';
import { FAC } from './buildings_mat.js';
import { makeDetail } from './buildings_detail.js';
import { CY } from '../cyber/etat.js';
import { decouper } from '../core/decoupe.js';
const CHURCH = 'BATIMENT0000000348056761', TOWER = 'BATIMENT0000000348056760';
export async function create(ctx) {
  const { data, scene } = ctx, B = data.buildings, json = u => fetch(ctx.baseUrl + u).then(r => r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : null).catch(() => null);
  const [geo, mat, photos, custom] = await Promise.all([json('data/buildings_geo.json'), makeMaterial(ctx), json('data/buildings_photos.json'), json('data/buildings_custom.json')]), t0 = performance.now(); if (!geo) throw new Error('buildings_geo.json manquant : lancer pipeline/buildings_roofs.py');
  const S = makeSigns(ctx, photos), tags = tagBuildings(ctx, geo); if (photos) for (const id in photos) { const i = B.findIndex(b => b.id === id); if (i >= 0) (tags[i] ||= {}).photo = photos[id]; }
  // 4 x 4 blocs par quantiles : appels equilibres
  const C = B.map(b => { let x = 0, z = 0; for (const p of b.ring) { x += p[0]; z += p[1]; } return [x / b.ring.length, z / b.ring.length]; }), ord = B.map((_, i) => i).sort((a, b) => C[a][0] - C[b][0]), slot = new Uint8Array(B.length), q = Math.ceil(B.length / 4);
  for (let s = 0; s < 4; s++) ord.slice(s * q, s * q + q).sort((a, b) => C[a][1] - C[b][1]).forEach((i, k, a) => { slot[i] = s * 4 + Math.min(3, k * 4 / a.length | 0); });
  const blocks = Array.from({ length: 16 }, () => new Block()), infos = [], items = mat.detail ? [] : null; let churchMod = null; for (const k of blocks) k.items = items;
  B.forEach((b, i) => { const g = geo[i], K = blocks[slot[i]]; if (b.id === TOWER || b.id === WINDMILL) return; const c = infos[i] = describe(b, g, i, tags[i]); if (b.id === CHURCH) { churchMod = [K, c]; c.old = true; c.wall = c.wall2 = 1; c.col = c.col2 = [255, 246, 238]; return; } if (!g.r.length || !g.w.length) return; if (estVu(b.id)) { construire(K, c, ctx, S); return; } const sp = custom?.[b.id]; if (sp?.simple) { const q = sp.simple; c.wall = c.wall2 = L[q.mur || 'ENDUIT']; if (q.teinte) c.col = c.col2 = hex(parseInt(q.teinte.slice(1), 16)); c.blind = q.aveugles; c.baies = q.baies; c.grille = q.grille && hex(parseInt(q.grille.slice(1), 16)); } else if (sp) { if (!sp.toit) buildRoof(K, c); buildCustom(K, c, sp, ctx, S); return; } buildRoof(K, c); buildWalls(K, c, ctx, S); });
  const ch = import.meta.glob('./buildings_church.js'); if (churchMod && ch['./buildings_church.js']) { const K = churchMod[0], n0 = K.n; const { buildChurch } = await ch['./buildings_church.js'](); buildChurch(K, churchMod[1], ctx, S); for (let v = n0; v < K.n; v++) if (!K.f[v * 2 + 1]) K.f[v * 2 + 1] = 99; }   // 99 : l'eglise garde ses murs en 2077
  const meshes = blocks.filter(k => k.m).flatMap(k => { const L = decouper(k.mesh(mat.material), 24000); scene.add(...L); return L; }); meshes.push(...S.finish(scene)); for (const k of blocks) k.p = k.nr = k.uv = k.c = k.a = k.f = k.i = null; if (mat.detail) FAC.upload(); const detail = mat.detail ? makeDetail(ctx, items, mat.detail) : null;
  const tris = meshes.reduce((s, m) => s + m.geometry.index.count / 3, 0), sommets = new Set(meshes.map(m => m.geometry.attributes.position)), stats = { ms: Math.round(performance.now() - t0), tris, verts: [...sommets].reduce((s, p) => s + p.count, 0), meshes: meshes.length }; console.info('[buildings]', JSON.stringify(stats));
  // part des fenetres allumees selon l'heure
  const LIT = [[0, .10], [1, .05], [4, .03], [5.5, .08], [6.5, .28], [7.5, .4], [9, .2], [16, .2], [18, .5], [20, .62], [22, .45], [23, .24], [24, .10]], curve = h => { for (let k = 1; k < LIT.length; k++) if (h <= LIT[k][0]) { const [a, x] = LIT[k - 1], [b, y] = LIT[k]; return x + (y - x) * (h - a) / (b - a); } return .1; };
  const update = () => { const h = ctx.time.hours; mat.U.uLit.value = CY.on ? Math.max(.72, curve(h)) : curve(h); mat.U.uShop.value = CY.on || h > 6.5 && h < 20.5 ? 1 : h < 23.5 && h > 6 ? .42 : .14; S.update(ctx); detail?.update(); };
  return { update, uniforms: mat.U, meshes, stats, detail, material: mat.material, detailMaterial: mat.detail, shops: S.shops, custom: custom || {}, customCollision: () => customCollision(custom || {}), infos, info: id => infos[B.findIndex(b => b.id === id)] || null, roofHeight: (x, z) => { const b = ctx.collision.buildingAt(x, z); const i = b ? B.indexOf(b) : -1; return i < 0 ? null : roofAt(geo[i], x, z); } };
}
