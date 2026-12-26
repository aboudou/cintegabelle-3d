// Petits outils de modelisation : surfaces par sections successives, fusion avec attributs par sommet.
import * as THREE from 'three';
const C = Math.cos, S = Math.sin;
/** section elliptique (super-ellipse n) dans le plan horizontal : centre [x,y,z], demi-axes rx, rz */
export const ringY = (seg, x, y, z, rx, rz, n = 2) => Array.from({ length: seg }, (_, i) => { const a = i / seg * 2 * Math.PI, c = C(a), s = S(a), e = 2 / n; return [x + rx * Math.sign(c) * Math.abs(c) ** e, y, z + rz * Math.sign(s) * Math.abs(s) ** e]; });
/** section dans le plan vertical transversal (axe z) */
export const ringZ = (seg, x, y, z, rx, ry, n = 2) => Array.from({ length: seg }, (_, i) => { const a = i / seg * 2 * Math.PI, c = C(a), s = S(a), e = 2 / n; return [x + rx * Math.sign(c) * Math.abs(c) ** e, y + ry * Math.sign(s) * Math.abs(s) ** e, z]; });
/** peau tendue entre des sections de meme nombre de points. o : closed (sections fermees), caps, flip, skip(i,j) pour percer, region(i,j) */
export function loft(rings, o = {}) {
  const n = rings[0].length, closed = o.closed !== false, P = [], I = [], F = []; rings.forEach(r => r.forEach(p => P.push(...p))); const m = closed ? n : n - 1, tri = (a, b, c, f) => { I.push(a, o.flip ? c : b, o.flip ? b : c); F.push(f); };
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m; j++) { if (o.skip?.(i, j)) continue; const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n, f = o.region ? o.region(i, j) : 0; tri(a, c, b, f); tri(b, c, d, f); }
  if (o.caps) for (const e of [0, rings.length - 1]) { const r = rings[e], k = P.length / 3; P.push(...[0, 1, 2].map(q => r.reduce((s, p) => s + p[q], 0) / n)); for (let j = 0; j < m; j++) { const a = e * n + j, b = e * n + (j + 1) % n; e ? tri(a, k, b, o.capRegion ?? 0) : tri(b, k, a, o.capRegion ?? 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); g.userData.F = F; return g;
}
export function box(x0, x1, y0, y1, z0, z1) { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g; }
export function tube(a, b, r, seg = 6, r2 = r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), seg, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return g; }
export function ball(x, y, z, rx, ry, rz, a = 8, b = 6) { const g = new THREE.SphereGeometry(1, a, b); g.scale(rx, ry, rz); g.computeVertexNormals(); g.translate(x, y, z); return g; }
/** accumulateur : chaque triangle recoit des attributs constants */
export class Mesher {
  constructor(attrs) { this.attrs = attrs; this.p = []; this.n = []; this.x = Object.fromEntries(Object.keys(attrs).map(k => [k, []])); }
  add(g, vals, mirror) {
    const idx = g.index ? g.index.array : null, P = g.attributes.position.array, N = g.attributes.normal.array, cnt = idx ? idx.length : P.length / 3, F = g.userData.F;
    for (const s of mirror ? [1, -1] : [1]) for (let t = 0; t < cnt; t += 3) for (const q of s > 0 ? [0, 1, 2] : [0, 2, 1]) { const v = idx ? idx[t + q] : t + q; this.p.push(P[v * 3] * s, P[v * 3 + 1], P[v * 3 + 2]); this.n.push(N[v * 3] * s, N[v * 3 + 1], N[v * 3 + 2]); for (const k in this.attrs) { let w = vals[k]; if (typeof w === 'function') w = w({ s, f: F ? F[t / 3] : 0 }); if (w === undefined) w = this.attrs[k] === 1 ? 0 : new Array(this.attrs[k]).fill(0); Array.isArray(w) ? this.x[k].push(...w) : this.x[k].push(w); } }
    return this;
  }
  build() {                                     // re-indexe les sommets identiques
    const names = Object.keys(this.attrs), map = new Map(), I = [], O = { position: [], normal: [] }; names.forEach(k => O[k] = []);
    for (let i = 0; i < this.p.length / 3; i++) { const a = [...this.p.slice(i * 3, i * 3 + 3), ...this.n.slice(i * 3, i * 3 + 3)], e = names.map(k => this.x[k].slice(i * this.attrs[k], (i + 1) * this.attrs[k])), key = a.map(v => Math.round(v * 2e3)).join() + e.join('|'); let k = map.get(key); if (k === undefined) { k = map.size; map.set(key, k); O.position.push(a[0], a[1], a[2]); O.normal.push(a[3], a[4], a[5]); names.forEach((q, j) => O[q].push(...e[j])); } I.push(k); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(O.position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(O.normal, 3)); names.forEach(k => g.setAttribute(k, new THREE.Float32BufferAttribute(O[k], this.attrs[k]))); g.setIndex(I); return g;
  }
}
