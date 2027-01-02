// Trottoirs au pied d'un mur de soutenement : la grille de 2 m melange le niveau du jardin et celui de la rue, et le trottoir gondole.
// Les noeuds cote jardin dont une maille touche le trottoir sont mis au niveau de la rue ; le remblai de walls.js tient le jardin derriere le mur.
// preparer() est appele par main.js avant toute lecture d'altitude, suivre() par le module Sol sur les trottoirs et marquages deja poses sur l'ancienne grille.
import * as THREE from 'three';
import { inter, moins, aire, garder } from './place_pic.js';
const ST = 2;
/** mur : ligne [x, z] au dos du trottoir ; rue : +1 si la rue est a droite de la ligne en la suivant, -1 a gauche ; noeuds : [x, z, altitude], prolongement du profil de la rue */
export const LIEUX = [
  { nom: 'rue Escoussieres, mur est', mur: [[-45.69, 75], [-39.93, 87.24], [-36.4, 92.4]], rue: 1,
    noeuds: [[-44, 76, 13.47], [-42, 76, 13.44], [-44, 78, 13.39], [-42, 78, 13.35], [-42, 80, 13.25], [-42, 82, 13.16], [-40, 82, 13.12], [-38, 86, 12.86], [-36, 88, 12.69]] }];
const cle = (x, z) => x + ',' + z;
for (const l of LIEUX) { l.ecart = new Map(); const xs = l.noeuds.map(n => n[0]), zs = l.noeuds.map(n => n[1]); l.boite = [Math.min(...xs) - ST, Math.max(...xs) + ST, Math.min(...zs) - ST, Math.max(...zs) + ST]; }
export function preparer(ctx) { preparerCour(ctx);
  const { meta, terrainCore: C } = ctx.data, H = meta.coreHalf;
  for (const l of LIEUX) for (const [x, z, y] of l.noeuds) { const k = (z + H) / ST * meta.coreN + (x + H) / ST, v = Math.round((y - meta.heightOffset) / meta.heightScale); l.ecart.set(cle(x, z), (v - C[k]) * meta.heightScale); C[k] = v; }
}
/** vrai si (x, z) est du cote rue du mur, a 15 cm pres */
const coteRue = (l, x, z) => { let d = 1e9, s = 0; for (let i = 1; i < l.mur.length; i++) { const [ax, az] = l.mur[i - 1], [bx, bz] = l.mur[i], dx = bx - ax, dz = bz - az, n = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (n * n))), e = Math.hypot(x - ax - dx * t, z - az - dz * t); if (e < d) { d = e; s = (dx * (z - az) - dz * (x - ax)) / n * l.rue; } } return s > -.15; };
/** positions deja drapees : meme correction que la grille, meme diagonale (i+1,j)-(i,j+1). Le jardin (piscine) garde ses cotes. */
export function suivre(p) {
  for (const l of LIEUX) { const [x0, x1, z0, z1] = l.boite, e = (x, z) => l.ecart.get(cle(x, z)) || 0;
    for (let k = 0; k < p.length; k += 3) { const x = p[k], z = p[k + 2]; if (x <= x0 || x >= x1 || z <= z0 || z >= z1 || !coteRue(l, x, z)) continue;
      const i = Math.floor(x / ST) * ST, j = Math.floor(z / ST) * ST, a = (x - i) / ST, b = (z - j) / ST, u = e(i + ST, j), v = e(i, j + ST);
      if (a + b <= 1) { const o = e(i, j); p[k + 1] += o + (u - o) * a + (v - o) * b; } else { const o = e(i + ST, j + ST); p[k + 1] += o + (v - o) * (1 - a) + (u - o) * (1 - b); } } }
  return p;
}

// ---------------- cour derriere la mairie ----------------
// Tenue par un mur 4 m au-dessus du jardin : la grille de 2 m y faisait des creux et l'enrobe suivait le remblai irregulier de walls.js.
/** contour : mairie, annexe, muret, garages, mur du parking, ecole ; le dernier cote, vers la rue, est ouvert */
const COUR = [[-67.9, -191], [-79.78, -203.55], [-78.96, -203.6], [-68.67, -207.3], [-68.66, -207.87], [-67.79, -208.18], [-65.97, -202.9], [-50.52, -208.46], [-52.33, -213.64], [-51.68, -213.88], [-39.05, -218.63], [-36.86, -215.49], [-33.66, -209.01], [-32.77, -209.6], [-60.14, -191.44], [-63.6, -187.4]], MARGE = 2.9, ENROBE = 5, POSE = .006;
/** remblais de walls.js devenus inutiles */
export const SANS_REMBLAI = new Set(['cour_sout', 'cour_sout2']);
/** surface ajustee sur le MNT LiDAR a 50 cm (1 557 points, ecart moyen 1,5 cm) */
const surface = (x, z) => { const u = x + 56, v = z + 203; return 21.3856 + .005402 * u + .018968 * v - .00067180 * u * u + .0000747 * u * v + .0000522 * v * v; };
const dansCour = (x, z) => { if (x < -80 || x > -32 || z < -219 || z > -187) return false; let c = false; for (let i = 0, j = COUR.length - 1; i < COUR.length; j = i++) if ((COUR[i][1] > z) !== (COUR[j][1] > z) && x < (COUR[j][0] - COUR[i][0]) * (z - COUR[i][1]) / (COUR[j][1] - COUR[i][1]) + COUR[i][0]) c = !c; return c; };
const versCour = (x, z) => dansCour(x, z) ? 0 : Math.min(...COUR.map((p, i) => { const q = COUR[(i + 1) % COUR.length], dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t); }));
let ancien = null;                                                  // relief d'origine
/** niveau de la cour : la surface ajustee, raccordee au relief d'origine sur 2,5 m du cote de la rue */
function niveauCour(x, z) { const [a, b] = [COUR.at(-1), COUR[0]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = Math.abs((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / l, t = Math.min(1, d / 2.5), w = t * t * (3 - 2 * t); return surface(x, z) * w + (w < 1 ? ancien(x, z) * (1 - w) : 0); }
function preparerCour(ctx) {
  const { meta, terrainCore: C } = ctx.data, H = meta.coreHalf, N = meta.coreN, X0 = -84, Z0 = -222, NX = 29, NZ = 20, G = new Float32Array(NX * NZ), at = (i, j) => (Z0 + j * ST + H) / ST * N + (X0 + i * ST + H) / ST;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) G[j * NX + i] = C[at(i, j)] * meta.heightScale + meta.heightOffset;
  ancien = (x, z) => { const u = Math.min(Math.max((x - X0) / ST, 0), NX - 1.001), v = Math.min(Math.max((z - Z0) / ST, 0), NZ - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i; return a + b <= 1 ? G[k] + (G[k + 1] - G[k]) * a + (G[k + NX] - G[k]) * b : G[k + NX + 1] + (G[k + NX] - G[k + NX + 1]) * (1 - a) + (G[k + 1] - G[k + NX + 1]) * (1 - b); };
  // terrain affiche : sous l'enrobe de la cour, sans jamais remonter le jardin
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = X0 + i * ST, z = Z0 + j * ST, d = versCour(x, z); if (d > MARGE) continue; const y = niveauCour(x, z) - .03; if (!d || G[j * NX + i] > y) C[at(i, j)] = Math.round((y - meta.heightOffset) / meta.heightScale); }
  const g = ctx.groundHeight, s = ctx.surfaceHeight; ctx.groundHeight = (x, z) => dansCour(x, z) ? niveauCour(x, z) : g(x, z); ctx.surfaceHeight = (x, z, f) => dansCour(x, z) ? Math.max(niveauCour(x, z), ctx.platformHeight?.(x, z) ?? -99) : s(x, z, f);
}
/** marquages peints de la cour, remis au niveau */
export function suivreCour(p) { for (let k = 0; k < p.length; k += 3) if (dansCour(p[k], p[k + 2])) { const d = p[k + 1] - ancien(p[k], p[k + 2]); p[k + 1] = niveauCour(p[k], p[k + 2]) + (d > 0 && d < .06 ? Math.max(d, .014) : .02); } return p; }
/** marquages releves sur photos : places en epi au pied de l'ecole et fleche de sens ; polygones convexes [x, z] */
const PEINTURE = [...[-44.05, -46.3, -48.5, -50.5, -52.7, -55.2].map(x => { const u = (-32.77 - x) / .8332, o = [x - .5529, -209.6 + .5529 * u - .8332], d = [-.77, -.638], P = (t, s) => [o[0] + d[0] * t - d[1] * s, o[1] + d[1] * t + d[0] * s]; return [P(0, -.05), P(4.6, -.05), P(4.6, .05), P(0, .05)]; }),
  [[-58.93, -192.95], [-60.38, -193.16], [-61.35, -195.09]], [[-60.38, -193.16], [-60.35, -191.81], [-62.62, -196.17]], [[-60.38, -193.16], [-62.62, -196.17], [-61.35, -195.09]]];
export function peindreCour(p, ix) {
  const P = [], I = [], n = p.length / 3, PAS = .5; for (const r of PEINTURE) { const X = r.map(q => q[0]), Z = r.map(q => q[1]); for (let x = Math.floor(Math.min(...X) / PAS) * PAS; x < Math.max(...X); x += PAS) for (let z = Math.floor(Math.min(...Z) / PAS) * PAS; z < Math.max(...Z); z += PAS) { const q = inter([[x, z], [x + PAS, z], [x + PAS, z + PAS], [x, z + PAS]], r); if (!garder(q)) continue; const o = n + P.length / 3; for (const [u, v] of q) P.push(u, niveauCour(u, v) + .014, v); for (let j = 1; j < q.length - 1; j++) aire(q) > 0 ? I.push(o, o + j + 1, o + j) : I.push(o, o + j, o + j + 1); } }
  const q = new Float32Array(p.length + P.length), k = new Uint32Array(ix.length + I.length); q.set(p); q.set(P, p.length); k.set(ix); k.set(I, ix.length); return [q, k];
}
/** enrobe de la cour : l'ancien est decoupe au contour et remplace par une nappe au pas d'un metre, jusqu'au pied des murs */
export function enrobeCour(p, at, ix, nor) {
  const P = [], A = [], N = [], I = [], garde = new Uint32Array(ix.length), nv = p.length / 3, V = COUR.map(q => new THREE.Vector2(...q)), T3 = THREE.ShapeUtils.triangulateShape(V, []).map(t => t.map(i => COUR[i])), vu = new Set(); let n = 0;
  const poser = (q, y, l, v) => { const o = nv + P.length / 3; for (const [x, z] of q) { const e = .5, a = y(x - e, z) - y(x + e, z), b = y(x, z - e) - y(x, z + e), h = Math.hypot(a, 1, b); P.push(x, y(x, z), z); N.push(a / h, 1 / h, b / h); A.push(l, v); } for (let j = 1; j < q.length - 1; j++) aire(q) > 0 ? I.push(o, o + j + 1, o + j) : I.push(o, o + j, o + j + 1); };
  for (let k = 0; k < ix.length; k += 3) { const t = [ix[k], ix[k + 1], ix[k + 2]], T = t.map(i => [p[i * 3], p[i * 3 + 2]]), l = at[t[0] * 2]; let touche = false;
    if (T.some(q => q[0] > -80.5 && q[0] < -31.5 && q[1] > -219.5 && q[1] < -186.5)) { if (l !== ENROBE) { const m = [0, 1].map(e => (T[0][e] + T[1][e] + T[2][e]) / 3); if (dansCour(...m)) for (const i of t) if (!vu.has(i)) { vu.add(i); p[i * 3 + 1] = niveauCour(p[i * 3], p[i * 3 + 2]) + .012; } }
      else touche = T3.some(c => garder(inter(T, c))); }
    if (!touche) { garde[n++] = t[0]; garde[n++] = t[1]; garde[n++] = t[2]; continue; }
    let R = [T]; for (const c of T3) R = moins(R, c); const [a, b, c] = t.map(i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]), D = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]) || 1e-9, y = (x, z) => { const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / D, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / D; return a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v; }; for (const q of R) poser(q, y, l, at[t[0] * 2 + 1]); }
  const y = (x, z) => niveauCour(x, z) + POSE; for (let x = -80; x < -32; x++) for (let z = -219; z < -187; z++) for (const c of T3) { const q = inter([[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]], c); if (garder(q)) poser(q, y, ENROBE, 0); }
  const join = (T, a, b) => { const o = new T(a.length + b.length); o.set(a); o.set(b, a.length); return o; }; return [join(Float32Array, p, P), join(Uint16Array, at, A), join(Uint32Array, garde.subarray(0, n), I), join(Float32Array, nor, N)];
}
