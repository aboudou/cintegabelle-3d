// node tools/impression/eglise_extraire.mjs <sortie.json> : primitives de l'eglise (paves pleins + triangles) hors navigateur, pour l'impression 3D.
// Ne modifie rien a la scene : rejoue buildChurch avec un contexte minimal. Suite : eglise_solide.py
import { readFileSync, writeFileSync } from 'node:fs';
import { makeHeight } from '../../src/core/height.js';
import { Block, Face } from '../../src/world/buildings_mesh.js';
import { describe } from '../../src/world/buildings_facade.js';
import { buildChurch } from '../../src/world/buildings_church.js';
import { FRONT, ud, DES, RAIL, P2, P3, Y } from '../../src/world/buildings_church_parvis.js';
const D = new URL('../../public/data/', import.meta.url), js = n => JSON.parse(readFileSync(new URL(n + '.json', D))), u16 = n => { const b = readFileSync(new URL(n + '.bin', D)); return new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const CHURCH = 'BATIMENT0000000348056761', data = { meta: js('meta'), roads: js('roads'), buildings: js('buildings') }, geo = js('buildings_geo'), i = data.buildings.findIndex(b => b.id === CHURCH);
const boites = [], horloges = [], tri = [];
/** les paves sont gardes pleins au lieu d'etre eclates en faces */
Face.prototype.box = function (u0, y0, u1, y1, d0, d1) { const P = (u, y, d) => this.P(u, y, d); boites.push({ b: this.B === B ? 'K' : 'Q', l: this.B.layer, c: [...this.B.col], k: [u0, y0, u1, y1, d0, d1], p: [P(u0, y0, d0), P(u1, y0, d0), P(u1, y1, d0), P(u0, y1, d0), P(u0, y0, d1), P(u1, y0, d1), P(u1, y1, d1), P(u0, y1, d1)] }); };
const scene = { add(m) { const g = m.geometry, p = g.attributes.position.array, c = g.attributes.aCol.array, a = g.attributes.aAux.array, ix = g.index.array; prendre('Q', p, c, a, ix, ix.length); } };
function prendre(b, p, c, a, ix, n) { for (let t = 0; t < n; t += 3) { const v = [ix[t], ix[t + 1], ix[t + 2]]; if (v[0] === v[1]) continue; tri.push({ b, l: a[v[0] * 4], c: [c[v[0] * 4], c[v[0] * 4 + 1], c[v[0] * 4 + 2]], p: v.map(k => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]) }); } }
const B = new Block(), ctx = { data, scene, quality: 'low', uniforms: { night: { value: 0 } }, ...makeHeight(data.meta, u16('terrain_core'), u16('terrain_far'), data.roads) };
const terrain = ctx.groundHeight, S = { clock: (F, u, y, r) => horloges.push({ p: F.P(u, y, 0), n: [F.nx, 0, F.nz], r }) }, c = describe(data.buildings[i], geo[i], i, undefined); c.old = true; c.wall = c.wall2 = 1; c.col = c.col2 = [255, 246, 238];
buildChurch(B, c, ctx, S); prendre('K', B.p, B.c, B.a, B.i, B.m);
// ---- adaptations a l'echelle : ce qui ferait moins d'une largeur de buse est retire puis remplace par un equivalent plein
const proche = (c, t) => c.every((v, k) => Math.abs(v - t[k]) < 3), dansNiche = P => P.every(p => { const [u, d] = ud(p[0], p[2]); return u > 10.7 && u < 13.3 && d > -.75 && d < -.05 && p[1] > 31.4 && p[1] < 35.4; });
const fin = (b, l, c, P) => { const y0 = Math.min(...P.map(p => p[1])), y1 = Math.max(...P.map(p => p[1]));
  if (b === 'K') return l === 19 || y0 > 82.2 && y1 < 90 && l !== 0;                                      // croix, girouette et leur tige
  if (dansNiche(P)) return true;                                                                         // crucifix et grille
  if (l === 9 && (proche(c, [0x86, 0x30, 0x2c]) || proche(c, [0x23, 0x25, 0x2a]))) return true;           // main courante, plombs de l'oculus
  if (l === 8 && y1 > 30.75) return true;                                                                // garde-corps de bois
  return l === 9 && y0 > 36.43 && y1 < 36.635; };                                                        // modillons
const T2 = tri.filter(t => !fin(t.b, t.l, t.c, t.p) && !(t.b === 'Q' && t.l === 4 && proche(t.c, [255, 255, 252]) && Math.min(...t.p.map(p => p[1])) > 30.49 && Math.max(...t.p.map(p => p[1])) < 31.22)), B2 = boites.filter(t => !fin(t.b, t.l, t.c, t.p)); boites.length = 0; boites.push(...B2);
const W = new Face({ layer: 0, col: [0, 0, 0] }, FRONT.A[0], FRONT.A[1], FRONT.R[0], FRONT.R[1]), pave = (F, role, u0, u1, d0, d1, y0, y1) => { F.box(u0, y0, u1, y1, d0, d1); boites.at(-1).role = role; }, lames = [];
// balustrade : panneau plein et balustres en relief sur ses deux faces
const travee = (a, b, o, axe) => { const n = Math.max(2, Math.round((b - a) / .42)), y0 = Y + .15, y1 = Y + .9, g = (p, q, w) => axe === 'u' ? pave(W, 'pierre', p, q, o - w, o + w, y0, y1) : pave(W, 'pierre', o - w, o + w, p, q, y0, y1); g(a, b, .07); for (let k = 0; k < n; k++) { const t = a + (b - a) * (k + .5) / n; g(t - .11, t + .11, .145); } };
for (let k = 1; k < DES.length; k++) travee(DES[k - 1] + .2, DES[k] - .2, RAIL, 'u'); travee(P2[1] + .2, RAIL - .3, P2[0], 'd'); travee(.02, P3[1] - .2, P3[0], 'd');
pave(W, 'brique', 0, FRONT.LEN, -.1, .15, 36.43, 36.66);                                                 // corniche pleine a la place des modillons
// crucifix adosse au fond de la niche
{ const c = 11.98; pave(W, 'brique', c - .36, c + .36, -.85, -.2, 31.4, 31.9); pave(W, 'sombre', c - .13, c + .13, -.85, -.5, 31.85, 35.35); pave(W, 'sombre', c - .72, c + .72, -.85, -.5, 34.5, 34.78); pave(W, 'pierre', c - .1, c + .1, -.55, -.36, 33.3, 34.95); pave(W, 'pierre', c - .5, c + .5, -.55, -.4, 34.52, 34.72); }
// fleche : boule, croix pattee et coq epaissis
{ const C = [-11.4, -69.6], r = [.72 / .99725, -.69 / .99725], F = new Face({ layer: 0, col: [0, 0, 0] }, C[0], C[1], ...r), G = new Face({ layer: 0, col: [0, 0, 0] }, C[0], C[1], -r[1], r[0]);
  pave(F, 'sombre', -.22, .22, -.22, .22, 81.3, 86); pave(F, 'sombre', -.4, .4, -.4, .4, 81.45, 82.5);
  for (const f of [F, G]) lames.push({ role: 'sombre', d: .22, c: [[0, 83.75], [.8, 84.35], [.8, 84.75], [-.8, 84.75], [-.8, 84.35]].map(p => f.P(p[0], p[1])), n: [f.nx, 0, f.nz] });
  lames.push({ role: 'sombre', d: .2, c: [[0, 85.3], [.45, 85.75], [.75, 86.35], [.5, 86.5], [.2, 86.05], [-.2, 86.05], [-.65, 86.6], [-.85, 86.4], [-.5, 85.75]].map(p => F.P(p[0], p[1])), n: [F.nx, 0, F.nz] }); }
// cadrans : disque clair, aiguilles sombres (10 h 10)
for (const h of horloges) { const f = new Face({ layer: 0, col: [0, 0, 0] }, h.p[0], h.p[2], h.n[2], -h.n[0]), y = h.p[1]; f.nx = h.n[0]; f.nz = h.n[2]; lames.push({ role: 'pierre', d: .4, c: Array.from({ length: 32 }, (_, k) => f.P(Math.cos(k * Math.PI / 16) * h.r, y + Math.sin(k * Math.PI / 16) * h.r, -.3)), n: h.n });
  for (const [a, l] of [[Math.PI * .83, .5], [Math.PI * .17, .72]]) { const [x, z] = [Math.cos(a), Math.sin(a)], w = .075; lames.push({ role: 'sombre', d: .1, c: [[-x * .08 - z * w, -z * .08 + x * w], [-x * .08 + z * w, -z * .08 - x * w], [x * l + z * w, z * l - x * w], [x * l - z * w, z * l + x * w]].map(p => f.P(p[0], y + p[1], .06)), n: h.n }); } }
// terrain nu, rabattu sous le parvis et ses marches ; le clocher et sa tourelle s'arretent a `bas`
const bas = ctx.groundHeight(-8.4, -64.6) - 2, X0 = -56, Z0 = -126, PAS = .5, NX = 150, NZ = 150, dans = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const sol = []; for (let j = 0; j < NZ; j++) for (let k = 0; k < NX; k++) { const x = X0 + k * PAS, z = Z0 + j * PAS; let y = terrain(x, z); for (const q of ctx.parvis.surfaces) for (const [a, b] of [[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]]) if (dans(q.ring, x + a, z + b)) y = Math.min(y, (typeof q.height === 'function' ? q.height(x, z) : q.height) - .15); sol.push(+y.toFixed(3)); }
writeFileSync(process.argv[2], JSON.stringify({ boites, lames, tri: T2, bas, anneau: data.buildings[i].ring, parvis: ctx.parvis.surfaces.map(q => q.ring), sol: { X0, Z0, PAS, NX, NZ, y: sol } }));
console.log(`${boites.length} paves, ${lames.length} lames, ${T2.length} triangles`);
