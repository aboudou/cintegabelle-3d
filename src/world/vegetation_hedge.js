// Haies : coeur plein ondule a paroi de feuilles en relief (toutes distances) + rameaux feuillus instancies par troncons de 1 m pres de la camera.
import * as THREE from 'three';
import { rng, BK, S } from './vegetation_grow.js';
export const KINDS = [['photinia', 'haie_photinia', 1], ['laurier', 'haie_laurier', 0], ['thuya', 'haie_thuya', 0], ['arbuste', 'haie_mixte', 1], ['laurier', 'haie_laurier', 1]];
export function makeHedges(ctx, list, group, mats) {
  const p = [], n = [], u = [], d = [], c = [], idx = [], segs = new Map(), R = rng(77), prof = [[-1, 0], [-1.04, .5], [-.98, .84], [-.72, .97], [.72, .97], [.98, .84], [1.04, .5], [1, 0]], v3 = new THREE.Vector3();
  for (const h of list) {
    // points resserres tous les metres pour un volume souple
    const q = []; for (let i = 0; i + 2 < h.p.length; i += 3) { if (i) { const l = Math.hypot(h.p[i] - h.p[i - 3], h.p[i + 1] - h.p[i - 2]), k = Math.max(1, Math.round(l / 1.5)); for (let s = 1; s < k; s++) q.push([0, 1, 2].map(e => h.p[i - 3 + e] + (h.p[i + e] - h.p[i - 3 + e]) * s / k)); } q.push([h.p[i], h.p[i + 1], h.p[i + 2]]); }
    // haie contre un mur : l'axe recule cote jardin pour que volume et rameaux ne traversent pas la paroi
    const HR = Math.min(.95, h.w * .5 + .14), street = (x, z) => /chaussee|trottoir|passage/.test(ctx.modules.ground?.surfaceType?.(x, z) || '');
    q.forEach((o, i) => { const [ax, az] = ctx.collision.resolve(o[0], o[1], HR), mv = Math.hypot(ax - o[0], az - o[1]); if (mv < .02) return; if (mv < HR - .2) { o[0] = ax; o[1] = az; return; }
      const e = q[Math.max(0, i - 1)], f = q[Math.min(q.length - 1, i + 1)], l = Math.hypot(f[0] - e[0], f[1] - e[1]) || 1, nx = -(f[1] - e[1]) / l, nz = (f[0] - e[0]) / l, A = street(o[0] + nx * 1.3, o[1] + nz * 1.3), B = street(o[0] - nx * 1.3, o[1] - nz * 1.3); if (A !== B) { const k = A ? -HR : HR; o[0] += nx * k; o[1] += nz * k; } });
    const m = q.length; if (m < 2) continue; const r = R(), kd = h.photinia ? 0 : r < .34 ? 1 : r < .62 ? 2 : r < .84 ? 3 : 4, layer = BK[KINDS[kd][1]], rt = [.84 + R() * .22, .87 + R() * .2, .82 + R() * .18], tint = h.c || rt, free = KINDS[kd][2], ph = R() * 9; let prev = null, len = 0;
    for (let i = 0; i < m; i++) {
      const [x, z, hh] = q[i], a = q[Math.max(0, i - 1)], b = q[Math.min(m - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, end = i === 0 || i === m - 1, w = h.w * .40 * (end ? .82 : 1), y = ctx.groundHeight(x, z) - .1; if (i) len += Math.hypot(x - q[i - 1][0], z - q[i - 1][1]);
      const ring = []; let v = 0; prof.forEach(([s, t], k) => { const j = 1 + .06 * Math.sin(len * 1.9 + k * 1.3 + ph) + .05 * Math.sin(len * .7 + k + ph * 2) + (free ? .05 * Math.sin(len * 3.7 - k) : 0), py = t * hh * (.97 + (free ? .045 : .012) * Math.sin(len * 1.3 + k * .9 + ph)); if (k) v += Math.hypot((s - prof[k - 1][0]) * w, (t - prof[k - 1][1]) * hh); p.push(x + nx * s * w * j, y + py, z + nz * s * w * j); const up = t > .9 ? 1.2 : t > .7 ? .5 : .12, ln = Math.hypot(s, up); n.push(nx * s / ln, up / ln, nz * s / ln, .58 + .4 * Math.min(1, t * 1.15)); u.push(len / 1.1, v / 2.2); d.push(layer, 0, 0, 0); c.push(...tint); ring.push(p.length / 3 - 1); });
      if (prev) for (let k = 0; k < prof.length - 1; k++) idx.push(prev[k], ring[k], prev[k + 1], prev[k + 1], ring[k], ring[k + 1]);
      if (end) { const e = i ? 1 : -1, o = p.length / 3, r0 = ring[0] * 3; ring.forEach(g => { const X = p[g * 3], Y = p[g * 3 + 1], Z = p[g * 3 + 2]; p.push(X, Y, Z); n.push(dx / l * e, .2, dz / l * e, .42 + .5 * Math.min(1, (Y - y) / hh)); u.push(((X - p[r0]) * nx + (Z - p[r0 + 2]) * nz) / 1.1, (Y - y) / 2.2); d.push(layer, 0, 0, 0); c.push(...tint); }); for (let k = 1; k < prof.length - 1; k++) e > 0 ? idx.push(o, o + k, o + k + 1) : idx.push(o, o + k + 1, o + k);
        const X = x + dx / l * e * -.05, Z = z + dz / l * e * -.05; seg({ x: X, z: Z, y, h: hh, w: h.w * .80, l: h.w * .8, yaw: -Math.atan2(dz, dx) + Math.PI / 2, c: tint, k: kd, r: R(), cap: 1 }); }
      if (i) { const g = q[i - 1], X = (x + g[0]) / 2, Z = (z + g[1]) / 2; seg({ x: X, z: Z, y: ctx.groundHeight(X, Z) - .1, h: (hh + g[2]) / 2, w: h.w * .86, l: Math.hypot(x - g[0], z - g[1]), yaw: -Math.atan2(z - g[1], x - g[0]) + (R() < .5 ? Math.PI : 0), c: tint, k: kd, r: R() }); }
      prev = ring;
    }
  }
  function seg(s) { const k = Math.floor(s.x / 20) * 4096 + Math.floor(s.z / 20); (segs.get(k) || segs.set(k, []).get(k)).push(s); }
  // un maillage par quartier de 250 m : invisible hors champ
  const tri = new Map(); for (let k = 0; k < idx.length; k += 3) { const a = idx[k] * 3, key = Math.floor(p[a] / 250) * 64 + Math.floor(p[a + 2] / 250); (tri.get(key) || tri.set(key, []).get(key)).push(idx[k], idx[k + 1], idx[k + 2]); }
  for (const t of tri.values()) { const map = new Map(), P = [], N = [], T = [], D = [], K = [], I = t.map(i => { let j = map.get(i); if (j === undefined) { map.set(i, j = map.size); for (let e = 0; e < 3; e++) { P.push(p[i * 3 + e]); K.push(c[i * 3 + e]); } for (let e = 0; e < 4; e++) { N.push(Math.round(Math.max(-1, Math.min(1, n[i * 4 + e])) * 127)); D.push(d[i * 4 + e]); } T.push(u[i * 2], u[i * 2 + 1]); } return j; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aNor', new THREE.BufferAttribute(new Int8Array(N), 4, true)); g.setAttribute('normal', g.attributes.aNor); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('aDat', new THREE.BufferAttribute(new Uint8Array(D), 4, true)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mats.color); m.customDepthMaterial = mats.depth; m.castShadow = m.receiveShadow = true; m.name = 'haies'; group.add(m); }
  for (const a of [p, n, u, d, c, idx]) a.length = 0; tri.clear();   // brouillons rendus
  return { near(cx, cz, r, o = []) { for (let i = Math.floor((cx - r) / 20); i <= Math.floor((cx + r) / 20); i++) for (let j = Math.floor((cz - r) / 20); j <= Math.floor((cz + r) / 20); j++) { const l = segs.get(i * 4096 + j); if (l) for (const s of l) o.push(s); } return o; } };
}
