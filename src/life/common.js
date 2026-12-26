// Outils partages par la circulation et les habitants (sans dependance a Three.js).
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const pick = (r, a) => a[Math.floor(r() * a.length)];
export function polyLen(P) { let s = 0; for (let i = 1; i < P.length; i++) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return s; }
/** reechantillonne a pas ~constant ; le dernier point est conserve. Pas exact = longueur/(n-1). */
export function resample(P, step) {
  const L = polyLen(P), n = Math.max(2, Math.round(L / step) + 1), out = [P[0].slice()]; let k = 0, acc = 0;
  for (let i = 1; i < n - 1; i++) { const s = L * i / (n - 1); for (;;) { const d = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]); if (acc + d >= s || k >= P.length - 2) { const t = d ? clamp((s - acc) / d, 0, 1) : 0; out.push([lerp(P[k][0], P[k + 1][0], t), lerp(P[k][1], P[k + 1][1], t)]); break; } acc += d; k++; } }
  out.push(P[P.length - 1].slice()); return out;
}
/** lissage binomial, extremites fixes */
export function smooth(P, it) { for (; it-- > 0;) P = P.map((p, i) => i && i < P.length - 1 ? [(P[i - 1][0] + 2 * p[0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * p[1] + P[i + 1][1]) / 4] : p); return P; }
export class Grid {
  constructor(s) { this.s = s; this.m = new Map(); }
  add(x, z, v) { const k = Math.floor(x / this.s) * 8192 + Math.floor(z / this.s); const c = this.m.get(k); c ? c.push(v) : this.m.set(k, [v]); }
  near(x, z, r, f) { const s = this.s; for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) { const c = this.m.get(i * 8192 + j); if (c) for (const v of c) f(v); } }
}
export function segDist(x, z, a, b, c, d) { const dx = c - a, dz = d - b, t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - a - dx * t, z - b - dz * t); }
export const inPoly = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** distance signee (approx.) d'un point a une boite orientee {x,z,ux,uz,hl,hw} ; < 0 dedans */
export function obbDist(o, x, z) { const dx = x - o.x, dz = z - o.z, a = Math.abs(dx * o.ux + dz * o.uz) - o.hl, b = Math.abs(-dx * o.uz + dz * o.ux) - o.hw; return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b); }
/** recouvrement de deux boites orientees (axes separateurs), marge m */
export function obbOverlap(p, q, m = 0) {
  const dx = q.x - p.x, dz = q.z - p.z;
  for (const [ax, az] of [[p.ux, p.uz], [-p.uz, p.ux], [q.ux, q.uz], [-q.uz, q.ux]]) {
    const r = p.hl * Math.abs(p.ux * ax + p.uz * az) + p.hw * Math.abs(-p.uz * ax + p.ux * az) + q.hl * Math.abs(q.ux * ax + q.uz * az) + q.hw * Math.abs(-q.uz * ax + q.ux * az);
    if (Math.abs(dx * ax + dz * az) > r + m) return false;
  } return true;
}
/** courbe horaire interpolee, points [heure, valeur] couvrant 0..24 */
export function curve(P, h) { for (let i = 1; i < P.length; i++) if (h <= P[i][0]) { const t = (h - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return lerp(P[i - 1][1], P[i][1], t); } return P[P.length - 1][1]; }

// Etat commun aux deux modules, rattache au contexte.
const store = new WeakMap();
export function getLife(ctx) {
  let L = store.get(ctx); if (L) return L;
  L = { vehicles: [], people: [], parked: [], crossings: [], player: { on: false, x: 0, z: 0 }, eye: null };
  store.set(ctx, L);
  // Visible par le joueur ? champ de la camera, distance, puis masquage par les batiments si l'on est a hauteur d'homme.
  L.visible = (x, z, margin = 1) => {
    const e = L.eye; if (!e) return false; const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
    if (d > e.range) return false; if (d < 14) return true;
    if ((dx * e.fx + dz * e.fz) / d < e.cos - .06 * margin && e.pitch > -.9) return false;
    if (e.low) { const n = Math.min(40, Math.floor(d / 3)); for (let i = 1; i < n; i++) if (ctx.collision.buildingAt(e.x + dx * i / n, e.z + dz * i / n)) return false; }
    return true;
  };
  L.look = () => {
    const c = ctx.camera; if (!c) return; const m = c.matrixWorld.elements, fx = -m[8], fy = -m[9], fz = -m[10], h = Math.hypot(fx, fz) || 1e-3, g = ctx.surfaceHeight(c.position.x, c.position.z, c.position.y), up = c.position.y - g;
    L.eye = { x: c.position.x, z: c.position.z, fx: fx / h, fz: fz / h, pitch: Math.asin(clamp(fy, -1, 1)), cos: Math.cos(Math.min(1.5, Math.atan(Math.tan(c.fov * Math.PI / 360) * c.aspect))), low: up < 7, range: up < 7 ? 330 : 650 };
    L.player.on = up > .4 && up < 2.6; L.player.x = c.position.x; L.player.z = c.position.z;
  };
  return L;
}
