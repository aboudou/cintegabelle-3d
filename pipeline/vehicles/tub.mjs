// « Cuve » : surface continue flanc + arrondi + dessus, decrite par ses profils. u : 0 axe avant .. 5 axe arriere ; v : -1 dessous, 0..1 flanc, 1..2 arrondi, 2..3 dessus.
import { lerp, clamp, ss, abs, sin, cos, PI, hypot, max, min, norm, cross, fdN } from './geo.mjs';
export class Tub {
  /** o : X(z,y) demi-largeur ; ZF(x,y) face avant ; ZR(x,y) face arriere ; cf, cr {x,z,n} arrondis en plan ; yb(q) bas ; T(x,z) dessus ; hr, dr (u,z) arrondi ; m ; capA, capB ; yr hauteur de reference */
  constructor(o) { Object.assign(this, o); this.m ??= 2.2; const n = 600; this.S = [0]; let p = this.wall(0, this.yr); for (let i = 1; i <= n; i++) { const q = this.wall(i / n * 5, this.yr); this.S.push(this.S[i - 1] + hypot(q.x - p.x, q.z - p.z)); p = q; } this.len = this.S[n]; this.P = this.P.bind(this); this.N = this.N.bind(this); }
  s(u) { const t = clamp(abs(u) / 5) * 600, i = min(599, t | 0); return lerp(this.S[i], this.S[i + 1], t - i); }
  us(s) { let a = 0, b = 600; while (b - a > 1) { const m = (a + b) >> 1; this.S[m] <= s ? a = m : b = m; } return (a + (s - this.S[a]) / (this.S[b] - this.S[a] || 1)) / 120; }
  ends(y) { const { cf, cr } = this; let z0 = this.ZF(.7, y) + cf.z, z1 = this.ZR(.7, y) - cr.z; for (let i = 0; i < 4; i++) { z0 = this.ZF(this.X(z0, y), y) + cf.z; z1 = this.ZR(this.X(z1, y), y) - cr.z; } return [z0, z1]; }
  wall(u, y) {
    const [z0, z1] = this.ends(y); if (u <= 2) { const c = this.cf, X = this.X(z0, y); if (u <= 1) { const x = u * (X - c.x); return { x, y, z: this.ZF(x, y) }; } const f = (u - 1) * PI / 2, e = 2 / c.n, s = max(sin(f), 0) ** e, k = max(cos(f), 0) ** e, r = 1 - s; let x = X - c.x * r, z = 0; for (let i = 0; i < 4; i++) { z = this.ZF(x, y) + c.z * (1 - k); x = X - c.x * r + (this.X(z, y) - X) * s; } return { x, y, z }; }
    if (u < 3) { const z = lerp(z0, z1, u - 2); return { x: this.X(z, y), y, z }; }
    const c = this.cr, X = this.X(z1, y), w = 5 - u; if (w <= 1) { const x = w * (X - c.x); return { x, y, z: this.ZR(x, y) }; } const f = (w - 1) * PI / 2, e = 2 / c.n, s = max(sin(f), 0) ** e, k = max(cos(f), 0) ** e, r = 1 - s; let x = X - c.x * r, z = 0; for (let i = 0; i < 4; i++) { z = this.ZR(x, y) - c.z * (1 - k); x = X - c.x * r + (this.X(z, y) - X) * s; } return { x, y, z };
  }
  inward(u, y) { const a = this.wall(max(u - .012, 0), y), b = this.wall(min(u + .012, 5), y), l = hypot(b.x - a.x, b.z - a.z) || 1; return [-(b.z - a.z) / l, (b.x - a.x) / l]; }
  edge(u) { let y = this.yr, p; for (let i = 0; i < 3; i++) { p = this.wall(u, y); y = this.T(p.x, p.z); } return { y, z: p.z, x: p.x }; }
  spine(u, E) { const { capA: A, capB: B } = this; if (u <= 2) return lerp(A, A + .1, u / 2); if (u >= 3) return lerp(B - .1, B, (u - 3) / 2); return lerp(A + .1, B - .1, u - 2); }
  P(u, v) {
    if (u < 0) { const p = this.P(-u, v); p.x = -p.x; return p; } if (u > 5) { const p = this.P(10 - u, v); p.x = -p.x; return p; }
    let q; const e = this.edge(u), hr = this.hr(u, e.z), dr = this.dr(u, e.z), yk = e.y - hr;
    if (v >= 0 && v <= 1) { const yb = this.yb(u); q = this.wall(u, lerp(yb, yk, v)); }
    else if (v < 0) { const yb = this.yb(u), b = this.wall(u, yb), n = this.inward(u, yb), t = min(-v, 1), d = .09 * sin(t * PI / 2); q = { x: b.x + n[0] * d, z: b.z + n[1] * d, y: yb + .02 * t }; if (v < -1) { const w = -v - 1; q = { x: lerp(q.x, 0, w), z: lerp(q.z, this.spine(u), w), y: q.y + .02 * w }; } }
    else { const f = min(v - 1, 1) * PI / 2, k = 2 / this.m, S = sin(f) ** k, C = 1 - max(cos(f), 0) ** k, y0 = yk + (e.y - yk) * S, b = this.wall(u, y0), n = this.inward(u, yk), w = max(v - 2, 0); let x = b.x + n[0] * dr * C, z = b.z + n[1] * dr * C; if (w > 0) { x = lerp(x, 0, w); z = lerp(z, this.spine(u, z), w); } const yT = this.T(x, z); q = { x, z, y: v >= 2 ? yT : yk + (yT - yk) * S }; }
    q.s = this.s(u); q.r = this.len - q.s; q.part = this.part; return q;
  }
  N(u, v) { if (v > 2.0005) { const p = this.P(u, v), h = 2e-3; return norm([-(this.T(p.x + h, p.z) - this.T(p.x - h, p.z)) / (2 * h), 1, -(this.T(p.x, p.z + h) - this.T(p.x, p.z - h)) / (2 * h)]); } return fdN(this.P)(u, clamp(v, -1.99, 1.998)); }
  /** v pour une hauteur donnee sur le flanc ou l'arrondi */
  vy(u, y) { let a = 0, b = 2; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; this.P(u, m).y < y ? a = m : b = m; } return (a + b) / 2; }
  /** point a l'abscisse s (depuis l'axe avant ; rear : depuis l'arriere) et hauteur y, enfonce de d */
  at(s, y, d = 0, rear) { const u = this.us(rear ? this.len - s : s), v = this.vy(u, y), p = this.P(u, v), n = this.N(u, v); return { p: [p.x - n[0] * d, p.y - n[1] * d, p.z - n[2] * d], n, u, v }; }
  /** point par x sur la face avant/arriere */
  atX(x, y, d = 0, rear) { let a = rear ? 3 : 0, b = rear ? 5 : 2; for (let i = 0; i < 26; i++) { const m = (a + b) / 2, X = this.wall(m, y).x; (rear ? X > x : X < x) ? a = m : b = m; } const u = (a + b) / 2, v = this.vy(u, y), p = this.P(u, v), n = this.N(u, v); return { p: [p.x - n[0] * d, p.y - n[1] * d, p.z - n[2] * d], n, u, v }; }
  /** point du flanc par z */
  atZ(z, y, d = 0) { let a = 1, b = 4; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; this.wall(m, y).z < z ? a = m : b = m; } const u = (a + b) / 2, v = this.vy(u, y), p = this.P(u, v), n = this.N(u, v); return { p: [p.x - n[0] * d, p.y - n[1] * d, p.z - n[2] * d], n, u, v }; }
}
