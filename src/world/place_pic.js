// Place Jacques Pic : place plane, allee en contrebas a l'ouest, escaliers, terrasse dallee. Les murs sont dans walls.json (pic_*, esc_*, quai_*).
// La grille de 2 m ne sait pas tenir deux niveaux de part et d'autre d'un mur : elle faisait un talus la ou il y a une marche franche.
// Cotes : PCRS 5 cm (traces, nombre de marches), LiDAR HD (altitudes), OpenStreetMap (trace de l'escalier sous les platanes). Le bas de l'escalier nord, cache par un platane, est deduit.
// preparer() est appele par main.js avant tout placement, mineral() par le module Sol, create() apres les murs.
import * as THREE from 'three';
import { L, M, Block, hex } from './buildings_mesh.js';
const X0 = -122, X1 = -86, Z0 = -208, Z1 = -156, ST = 2, NX = (X1 - X0) / ST + 1, NZ = (Z1 - Z0) / ST + 1;
const inBox = (x, z) => x > X0 && x < X1 && z > Z0 && z < Z1;
/** mur sur la rue d'Occitanie, et muret entre la place et l'allee, jusqu'au pied de l'escalier sud */
const OUT = [[-117.22, -195.39], [-115.89, -188.25], [-112.95, -178], [-109.26, -172.39], [-105.45, -167.37], [-102.35, -164.06]];
const IN = [[-113.2, -196.1], [-112.9, -194.4], [-112.4, -191.6], [-112.2, -188.8], [-111.5, -185.5], [-110.5, -181.4], [-108.8, -177.8], [-106.9, -174.7], [-105, -172], [-103.3, -169.6], [-101.9, -167.4], [-100.58, -165.4], [-100.45, -165.3], [-100.45, -164.06]];
const lire = (T, v) => { if (v <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (v <= T[i][0]) return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * (v - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); return T.at(-1)[1]; };
const xDe = P => { const T = P.map(([x, z]) => [z, x]); return z => lire(T, z); }, xOut = xDe(OUT), xIn = xDe(IN);
/** niveau de l'allee : 10 cm sous le mur de la rue */
const allee = z => lire([[-195.4, 19.9], [-188, 19.85], [-182, 19.68], [-176, 19.45], [-170, 19.42], [-164, 19.5]], z);
const ZS = [...new Set([...OUT, ...IN].map(p => p[1]).filter(z => z >= -195.39 && z <= -164.06))].sort((a, b) => a - b);
const BANDE = [[[-117.22, -195.39], [-114.2, -195.99], [-113.2, -196.1], [xIn(-195.39), -195.39]], ...ZS.slice(1).map((b, i) => { const a = ZS[i]; return [[xOut(a), a], [xIn(a), a], [xIn(b), b], [xOut(b), b]]; })];
/** allee bitumee, du sud jusqu'au pied de l'escalier ouest ; au-dela, massif plante */
const BITUME = -191.3;
/** volees : pied, tete, demi-largeur, altitudes, nombre de hauteurs de marche ; la derniere marche est au niveau haut */
const VOLEES = [
  { nom: 'nord, haut', a: [-106.68, -197.06], b: [-106.47, -195.38], w: 1.1, y0: 19.86, y1: 20.87, n: 6 },
  { nom: 'nord, bas', a: [-112.55, -197.33], b: [-107.7, -198], w: 1.1, y0: 17.2, y1: 19.86, n: 16 },
  { nom: 'nord, arrivee', a: [-113.27, -199.82], b: [-113.27, -198.58], w: 1.2, y0: 16.62, y1: 17.2, n: 4 },
  { nom: 'ouest', a: [-113.98, -190.06], b: [-112.2, -189.84], w: 1.17, y0: 19.86, y1: 20.72, n: 6 },
  { nom: 'sud', a: [-99.15, -165.4], b: [-99.15, -167.5], w: 1.3, y0: 19.7, y1: 20.53, n: 5 }];
const PALIERS = [{ ring: [[-107.72, -196.98], [-105.6, -197.06], [-105.98, -199.3], [-107.72, -199.05]], y: 19.86 }, { ring: [[-112.1, -196.35], [-112.1, -198.64], [-114.47, -198.64], [-114.47, -196]], y: 17.2 }];
/** dalles roses : terrasse nord, et bande au pied du mur de l'escalier */
const DALLES = [[[-105.42, -197.18], [-106.2, -201.3], [-97.97, -202.33], [-94.4, -198.9], [-94.4, -198.45]], [[-113.05, -194.6], [-113.22, -196], [-107.8, -196.75], [-107.68, -195.12]]];
const DALLE = .018;
/** gravier au pied de l'escalier nord et des murs, jusqu'a celui du square */
const GRAVIER = [[[-117.2, -208], [-117.2, -195.45], [-112.1, -196.25], [-112.1, -208]], [[-112.1, -208], [-112.1, -198.49], [-106, -199.42], [-106.3, -208]], [[-106.3, -208], [-106.3, -201.4], [-97.97, -202.41], [-97.97, -208]], [[-121.8, -199.3], [-117.2, -199.3], [-117.2, -201.4], [-121.8, -200.2]]];
const auGravier = (x, z) => GRAVIER.some(r => dans(r, x, z));
const axe = v => { const l = Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1]), d = [(v.b[0] - v.a[0]) / l, (v.b[1] - v.a[1]) / l]; return { l, d, p: (u, s) => [v.a[0] + d[0] * u - d[1] * s, v.a[1] + d[1] * u + d[0] * s] }; };
for (const v of VOLEES) { v.axe = axe(v); const { l, p } = v.axe; v.ring = [p(0, -v.w), p(l, -v.w), p(l, v.w), p(0, v.w)]; }
/** hors de la place, cote bas : ce qui n'est ni allee, ni escalier, ni terrasse. Polygones convexes. */
const DEHORS = [[[-113.3, -196.05], [-107.7, -196.85], [-107.7, -210], [-113.3, -210]], [[-107.8, -196.9], [-105.55, -197.06], [-106.28, -201.4], [-107.8, -201.4]], [[-107.8, -201.4], [-106.28, -201.4], [-97.97, -202.41], [-97.97, -210], [-107.8, -210]], [[-97.97, -202.41], [-94.3, -198.85], [-84, -198.85], [-84, -210], [-97.97, -210]],
  [[-122, -195.39], [-117.22, -195.39], [-113.2, -196.1], [-113.2, -210], [-122, -210]], ...BANDE.slice(1).map(([a, , , d]) => [[-122, a[1]], a, d, [-122, d[1]]]),
  [[-122, -164.06], [-100.45, -164.06], [-100.45, -154], [-122, -154]], [[-100.45, -165.4], [-97.78, -165.4], [-98.02, -161.63], [-100.45, -161.63]], [[-100.45, -161.63], [-98.02, -161.63], [-98.02, -154], [-100.45, -154]], [[-98.02, -161.63], [-93.37, -161.35], [-93.37, -154], [-98.02, -154]], [[-93.37, -161.35], [-89.88, -162.17], [-89.88, -154], [-93.37, -154]]];
const dans = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const distance = (r, x, z) => dans(r, x, z) ? 0 : Math.min(...r.map((p, i) => { const q = r[(i + 1) % r.length], dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t); }));
// --- decoupe : polygone moins un convexe ; points [x, z]
const moitie = (P, a, b, sg) => { const o = [], f = p => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * sg; P.forEach((p, i) => { const q = P[(i + 1) % P.length], u = f(p), v = f(q); if (u >= 0) o.push(p); if ((u > 0 && v < 0) || (u < 0 && v > 0)) { const t = u / (u - v); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); return o; };
export const aire = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
/** reste de decoupe de moins de 1 cm de large : a jeter */
const lame = P => Math.abs(aire(P)) < .01 * Math.max(...P.map((p, i) => { const q = P[(i + 1) % P.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }));
export const garder = P => P.length > 2 && Math.abs(aire(P)) > 1e-4;
const croise = (P, C) => { for (const k of [0, 1]) if (Math.max(...P.map(p => p[k])) <= Math.min(...C.map(p => p[k])) || Math.min(...P.map(p => p[k])) >= Math.max(...C.map(p => p[k]))) return false; return true; };
export function moins(L_, C) { const sg = aire(C) > 0 ? 1 : -1, o = []; for (const P of L_) { if (!croise(P, C)) { o.push(P); continue; } let r = P; const hors = []; for (let i = 0; i < C.length && garder(r); i++) { const a = C[i], b = C[(i + 1) % C.length], h = moitie(r, a, b, -sg); if (garder(h)) hors.push(h); r = moitie(r, a, b, sg); } o.push(...(garder(r) ? hors : [P])); } return o; }
export const inter = (P, C) => { const sg = aire(C) > 0 ? 1 : -1; C.forEach((a, i) => { if (P.length > 2) P = moitie(P, a, C[(i + 1) % C.length], sg); }); return P; };
// --- trois grilles de 2 m : origine (ce que le maillage du sol a suivi), bas (rue, jardins), haut (la place prolongee a plat au-dela de ses bords)
let G0 = null, BAS = null, HAUT = null, VU = null;
const tri = (G, x, z) => { const u = Math.min(Math.max((x - X0) / ST, 0), NX - 1.001), v = Math.min(Math.max((z - Z0) / ST, 0), NZ - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i, p = G[k + 1], q = G[k + NX]; if (a + b <= 1) return G[k] + (p - G[k]) * a + (q - G[k]) * b; const r = G[k + NX + 1]; return r + (q - r) * (1 - a) + (p - r) * (1 - b); };
/** altitudes LiDAR la ou la grille s'en ecartait : pied de l'escalier nord, entree sud de l'allee */
const RECALE = [[-114, -198, 16.95], [-114, -196, 17], [-116, -198, 16.6], [-116, -196, 16.75], [-114, -200, 16.62], [-112, -200, 16.62], [-102, -164, 19.45], [-100, -166, 19.7], [-98, -166, 19.72], [-100, -164, 19.68], [-98, -164, 19.72], [-100, -162, 19.62], [-98, -162, 19.72]];
const marche = (v, x, z) => { const { l, d } = v.axe, u = (x - v.a[0]) * d[0] + (z - v.a[1]) * d[1]; return v.y0 + (v.y1 - v.y0) * Math.min(v.n, Math.max(1, Math.floor(u / l * v.n) + 1)) / v.n; };
/** polygones qui doivent rester convexes pour la decoupe (place_pic_check.mjs) */
export const CONVEXES = { BANDE, DEHORS, DALLES, GRAVIER, VOLEES: VOLEES.map(v => v.ring), PALIERS: PALIERS.map(p => p.ring) };
export { VOLEES, PALIERS, allee };
/** zone : 'haut' (place, terrasse), 'allee', 'bas', ou l'escalier */
function zone(x, z) { for (const v of VOLEES) if (dans(v.ring, x, z)) return v; for (const p of PALIERS) if (dans(p.ring, x, z)) return p; if (BANDE.some(r => dans(r, x, z))) return 'allee'; return DEHORS.some(r => dans(r, x, z)) ? 'bas' : 'haut'; }
function sol(x, z) { const q = zone(x, z); if (q === 'haut') return tri(HAUT, x, z) + (DALLES.some(r => dans(r, x, z)) ? DALLE : 0); if (q === 'allee') return allee(z); if (q === 'bas') return tri(BAS, x, z); return q.axe ? marche(q, x, z) : q.y; }

/** herbe, par mailles de 2 m : une maille a cheval sur un mur ne garde que le niveau de son centre, sinon les brins montent le long du mur. null : maille ordinaire */
const niveau = (x, z) => { if (!inBox(x, z)) return null; const a = Math.floor(x / ST) * ST, b = Math.floor(z / ST) * ST, h = [sol(a, b), sol(a + ST, b), sol(a, b + ST), sol(a + ST, b + ST)], c = sol(a + 1, b + 1); return Math.max(...h, c) - Math.min(...h, c) < .4 ? null : c; };
const herbe = (x, z) => { const c = niveau(x, z); return c === null || Math.abs(sol(x, z) - c) < .15; };
export function preparer(ctx) {
  const { meta, terrainCore: C } = ctx.data, H = meta.coreHalf, at = (i, j) => (Z0 + j * ST + H) / ST * meta.coreN + (X0 + i * ST + H) / ST, dec = v => v * meta.heightScale + meta.heightOffset;
  G0 = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) G0[j * NX + i] = dec(C[at(i, j)]);
  BAS = G0.slice(); for (const [x, z, y] of RECALE) BAS[(z - Z0) / ST * NX + (x - X0) / ST] = y;
  HAUT = G0.slice(); for (let j = 0; j < NZ; j++) for (let i = NX - 1; i >= 0; i--) { const x = X0 + i * ST, z = Z0 + j * ST, k = j * NX + i; if (x > -91) continue; if (z <= -196) HAUT[k] = 20.88; else if (z === -194) HAUT[k] = 20.86; else if (z >= -166 && z <= -160) HAUT[k] = Math.max(G0[k], 20.52); else if (z < -166 && G0[k] < 20.3) HAUT[k] = HAUT[k + 1]; }
  // terrain affiche : passe sous tout ce qui est pose ici
  VU = BAS.slice(); const creux = [...BANDE.map(r => ({ ring: r, y: Math.min(...r.map(p => allee(p[1]))) })), ...PALIERS, ...VOLEES.map(v => ({ ring: v.ring, y: v.y0 }))];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = X0 + i * ST, z = Z0 + j * ST, k = j * NX + i; for (const c of creux) if (distance(c.ring, x, z) < 2.9) VU[k] = Math.min(VU[k], c.y - .12); if (x < -91) VU[k] = Math.min(VU[k], HAUT[k]); if (VU[k] !== G0[k]) C[at(i, j)] = Math.round((VU[k] - meta.heightOffset) / meta.heightScale); }
  const g = ctx.groundHeight, s = ctx.surfaceHeight; ctx.groundHeight = (x, z) => inBox(x, z) ? sol(x, z) : g(x, z); ctx.surfaceHeight = (x, z, f) => inBox(x, z) ? sol(x, z) : s(x, z, f);
  ctx.pic = { niveau, herbe, marches: (x, z, r = 0) => inBox(x, z) && [[0, 0], [r, r], [r, -r], [-r, r], [-r, -r]].some(([a, b]) => typeof zone(x + a, z + b) === 'object'), remplace: new Set(['quai_n', 'quai_o', 'esc_mur_o', 'esc_mur_n', 'esc_mur_n2', 'esc_jardiniere']) };      // murs dont walls.js ne doit plus faire le remblai
}
/** type de sol des marches, des dalles, du gravier et de l'allee (pas d'herbe), null ailleurs */
export const type = (x, z) => { if (!inBox(x, z)) return null; const q = zone(x, z); return typeof q === 'object' || DALLES.some(r => dans(r, x, z)) ? 'pave' : q === 'allee' && z > BITUME ? 'trottoir' : q === 'bas' && auGravier(x, z) ? 'gravier' : null; };
/** plus de trou de terrain sous les anciennes marches */
export function cellules(cells, N, H) { for (let z = Z0; z < Z1; z += ST) for (let x = X0; x < X1; x += ST) { const k = (z + H) / ST * (N - 1) + (x + H) / ST; if (cells[k] === 2) cells[k] = 0; } }
const POSE = { 0: .042, 1: .046, 5: .006, 12: .042, 13: .006, 14: .01 };
/** enrobe et trottoirs deja decoupes : remis au bon niveau, coupes au droit de l'allee et des escaliers, anciennes marches otees */
export function mineral(p, at, ix, nor) {
  const P = [], A = [], N = [], I = [], vu = new Set(), garde = new Uint32Array(ix.length), nv = p.length / 3; let n = 0;
  const trous = [...BANDE, ...VOLEES.map(v => v.ring), ...PALIERS.map(q => q.ring)], pose = (i, l) => { const d = p[i * 3 + 1] - tri(G0, p[i * 3], p[i * 3 + 2]); return d > .06 || d < -.13 ? POSE[l] ?? .01 : d; };
  for (let k = 0; k < ix.length; k += 3) {
    const t = [ix[k], ix[k + 1], ix[k + 2]], T = t.map(i => [p[i * 3], p[i * 3 + 2]]); if (!T.every(q => inBox(...q))) { garde[n++] = t[0]; garde[n++] = t[1]; garde[n++] = t[2]; continue; }
    const l = at[t[0] * 2], c = [0, 1].map(e => (T[0][e] + T[1][e] + T[2][e]) / 3); if (l === 3 || l === 4) continue;
    if (l === 1) { if (trous.some(r => dans(r, ...c))) continue; for (const i of t) if (!vu.has(i)) { vu.add(i); p[i * 3 + 1] = tri(BAS, p[i * 3], p[i * 3 + 2]) + pose(i, l); } garde[n++] = t[0]; garde[n++] = t[1]; garde[n++] = t[2]; continue; }
    let R = [T]; for (const r of trous) R = moins(R, r); if (l === 5 || l === 13) for (const r of GRAVIER) R = moins(R, r); for (const r of DEHORS) R = R.flatMap(q => [...moins([q], r), inter(q, r)]).filter(garder); const lift = l === 12 || l === 0 ? Math.max(...t.map(i => pose(i, l))) : POSE[l] ?? .01;
    for (const q of R) { const m = [0, 1].map(e => q.reduce((s, v) => s + v[e], 0) / q.length), Z = zone(...m), F = Z === 'haut' ? HAUT : BAS, o = nv + P.length / 3; if (Z !== 'haut' && Z !== 'bas') continue; for (const [x, z] of q) { const a = tri(F, x - 1, z) - tri(F, x + 1, z), b = tri(F, x, z - 1) - tri(F, x, z + 1), h = Math.hypot(a, 2, b); P.push(x, tri(F, x, z) + lift, z); N.push(a / h, 2 / h, b / h); A.push(l, at[t[0] * 2 + 1]); } for (let j = 1; j < q.length - 1; j++) aire(q) > 0 ? I.push(o, o + j + 1, o + j) : I.push(o, o + j, o + j + 1); }
  }
  // enrobe de l'allee, par pas d'un metre pour suivre la pente
  let R = BANDE.slice(1).flatMap(([a, b, c, d]) => { const m = Math.max(1, Math.ceil(c[1] - b[1])), e = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; return Array.from({ length: m }, (_, i) => [e(a, d, i / m), e(b, c, i / m), e(b, c, (i + 1) / m), e(a, d, (i + 1) / m)]); });
  for (const r of [[[-122, -210], [-90, -210], [-90, BITUME], [-122, BITUME]], ...VOLEES.map(v => v.ring), ...PALIERS.map(q => q.ring)]) R = moins(R, r);
  for (const q of R) { const o = nv + P.length / 3; for (const [x, z] of q) { P.push(x, allee(z) + POSE[5], z); N.push(0, 1, 0); A.push(5, 0); } for (let j = 1; j < q.length - 1; j++) aire(q) > 0 ? I.push(o, o + j + 1, o + j) : I.push(o, o + j, o + j + 1); }
  // gravier (couche 13, teinte beige), maille par maille : il suit le sol du bas
  for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) for (const t of [[[0, 0], [0, 1], [1, 0]], [[1, 0], [0, 1], [1, 1]]]) for (const r of GRAVIER) { const q0 = inter(t.map(([a, b]) => [X0 + (i + a) * ST, Z0 + (j + b) * ST]), r); if (!garder(q0)) continue; let Q = [q0]; for (const v of trous) Q = moins(Q, v);
    for (const q of Q) { const o = nv + P.length / 3; for (const [x, z] of q) { const a = tri(BAS, x - 1, z) - tri(BAS, x + 1, z), b = tri(BAS, x, z - 1) - tri(BAS, x, z + 1), h = Math.hypot(a, 2, b); P.push(x, tri(BAS, x, z) + POSE[13], z); N.push(a / h, 2 / h, b / h); A.push(13, 1); } for (let k = 1; k < q.length - 1; k++) aire(q) > 0 ? I.push(o, o + k + 1, o + k) : I.push(o, o + k, o + k + 1); } }
  const join = (T, a, b) => { const o = new T(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  return [join(Float32Array, p, P), join(Uint16Array, at, A), join(Uint32Array, garde.subarray(0, n), I), join(Float32Array, nor, N)];
}

export async function create(ctx) {
  const mat = ctx.modules.buildings?.meshes?.[0]?.material, terre = ctx.modules.ground?.group?.children.find(o => o.name.startsWith('terrain_1_1_') && /_0_\d$/.test(o.name))?.material, group = new THREE.Group(); group.name = 'place_pic'; if (!HAUT) return {}; ctx.scene.add(group);
  // --- terre : allee en contrebas, et bord de la place partout ou le terrain a ete abaisse dessous
  if (terre) { const p = [], ix = [], poser = (q, y) => { const o = p.length / 3; for (const [x, z] of q) p.push(x, y(x, z), z); for (let j = 1; j < q.length - 1; j++) aire(q) > 0 ? ix.push(o, o + j + 1, o + j) : ix.push(o, o + j, o + j + 1); };
    const vides = [...VOLEES.map(v => v.ring), ...PALIERS.map(q => q.ring)], percer = R => { for (const r of vides) R = moins(R, r); return R; };
    for (const r of BANDE) for (const q of percer([r])) poser(q, (x, z) => allee(z));
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) { const x = X0 + i * ST, z = Z0 + j * ST, k = j * NX + i; for (const t of [[[0, 0], [0, 1], [1, 0]], [[1, 0], [0, 1], [1, 1]]]) { if (!t.some(([a, b]) => HAUT[k + b * NX + a] - VU[k + b * NX + a] > .006)) continue; let R = percer([t.map(([a, b]) => [x + a * ST, z + b * ST])]); for (const r of [...BANDE, ...DEHORS]) R = moins(R, r); for (const q of R) if (!lame(q)) poser(q, (u, v) => tri(HAUT, u, v)); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const o = new THREE.Mesh(g, terre); o.receiveShadow = true; o.name = 'place_pic_terre'; group.add(o); }
  // --- escaliers de terre cuite et dalles
  if (mat) { const B = new Block(), ton = (c, k) => c.map(v => Math.min(255, v * k)), CUIT = hex(0xa8705c), ROSE = hex(0xc9b0a6), al = (a, b = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
    const plat = (q, y, uv) => { const s = aire(q) > 0 ? [...q].reverse() : q; B.poly(s.map(([x, z]) => [x, y, z]), s, [0, 1, 0], s.map(([x, z]) => uv ? uv(x, z) : [x * M, z * M])); }, cote = (a, b, y0, y1) => B.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]);
    for (const v of VOLEES) { const { l, p } = v.axe, h = (v.y1 - v.y0) / v.n, pied = v.y0 - .5;
      for (let k = 0; k < v.n; k++) { const u0 = l * k / v.n, u1 = l * (k + 1) / v.n, y = v.y0 + h * (k + 1), nez = .025, m = Math.max(1, Math.round(v.w * 2 / .33));
        B.mat(L.LISSE, ton(CUIT, .62), .3); cote(p(u0, v.w), p(u0, -v.w), y - h - .04, y - .03); for (const s of [1, -1]) s > 0 ? cote(p(u1, s * v.w), p(u0, s * v.w), pied, y - .03) : cote(p(u0, s * v.w), p(u1, s * v.w), pied, y - .03);
        for (let j = 0; j < m; j++) { const s0 = -v.w + 2 * v.w * j / m, s1 = -v.w + 2 * v.w * (j + 1) / m; B.mat(L.LISSE, ton(CUIT, .94 + .14 * al(k + v.n, j)), al(j, k)); plat([p(u0 - nez, s0), p(u1, s0), p(u1, s1), p(u0 - nez, s1)], y); cote(p(u0 - nez, s1), p(u0 - nez, s0), y - .035, y); } } }
    for (const q of PALIERS) { B.mat(L.LISSE, CUIT, .5); plat(q.ring, q.y); const r = aire(q.ring) > 0 ? [...q.ring].reverse() : q.ring; B.mat(L.LISSE, ton(CUIT, .62), .3); r.forEach((a, i) => cote(a, r[(i + 1) % r.length], q.y - .8, q.y)); }
    const e = [.991, -.134], f = [.134, .991], T = .5; DALLES.forEach((r, n) => { const U = r.map(p => p[0] * e[0] + p[1] * e[1]), V = r.map(p => p[0] * f[0] + p[1] * f[1]);
      for (let i = Math.floor(Math.min(...U) / T); i * T < Math.max(...U); i++) for (let j = Math.floor(Math.min(...V) / T); j * T < Math.max(...V); j++) for (const [d, y, c] of [[0, .006, ton(ROSE, .62)], [.006, DALLE, ton(ROSE, .95 + .1 * al(i + n, j))]]) { const q = inter([[d, d], [T - d, d], [T - d, T - d], [d, T - d]].map(([a, b]) => { const u = i * T + a, v = j * T + b; return [u * e[0] + v * f[0], u * e[1] + v * f[1]]; }), r); if (!garder(q)) continue; const m = [0, 1].map(k => q.reduce((s, p) => s + p[k], 0) / q.length); B.mat(L.LISSE, c, al(i, j)); plat(q, tri(HAUT, ...m) + y); } });
    const o = B.mesh(mat); o.name = 'place_pic_escaliers'; group.add(o); }
  group.traverse(o => { o.matrixAutoUpdate = false; });
  return { group };
}
