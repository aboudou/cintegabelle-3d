// Croissance des arbres (sans dependance a three : tourne dans des workers).
// Charpente par colonisation de l'espace dans l'enveloppe de l'espece, sections par le modele des tuyaux, rameaux poses par phyllotaxie,
// puis cartes de rameaux feuillus orientees par la ramification. Trois niveaux de detail issus du MEME squelette.
export const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** planches : ordre des couches ; T et B = taille reelle (m) des quarts rameau et branchette (pipeline/vegetation_tex.py) ; aut = couleur d'automne (lineaire), ever = persistant */
export const SHEETS = [
  ['platane', .72, 1.9, [.30, .19, .045]], ['chene', .42, 1.15, [.24, .115, .032]], ['peuplier', .46, 1.3, [.46, .33, .035]], ['erable', .40, 1.15, [.46, .24, .03]], ['fruitier', .36, .95, [.40, .13, .025]], ['arbuste', .36, .95, [.36, .24, .04]],
  ['saule', .62, 1.5, [.40, .33, .07]], ['olivier', .32, .80], ['photinia', .40, .95], ['laurier', .42, .95], ['laurier-rose', .46, 1.05], ['buis', .20, .50], ['robinier', .50, 1.20, [.42, .30, .04]], ['sumac', .72, 1.5, [.46, .055, .018]], ['chene-vert', .26, .70], ['eucalyptus', .52, 1.3],
  ['erable-rouge', .30, .75, [.36, .018, .016]], ['pin', .42, 1.10], ['cedre', .36, 1.10], ['cypres', .26, .75], ['thuya', .24, .65], ['ramilles', 1, 1], ['ramilles-fines', 1, 1], ['divers', .42, 1.2, [.40, .16, .03]], ['flore', 1, 1]].map(([name, T, B, aut]) => ({ name, T, B, aut }));
export const S = Object.fromEntries(SHEETS.map((s, i) => [s.name, i]));
export const BARKS = ['platane', 'chene', 'peuplier', 'saule', 'pin', 'lisse', 'tetard', 'haie_photinia', 'haie_laurier', 'haie_thuya', 'haie_mixte'], BK = Object.fromEntries(BARKS.map((s, i) => [s, i]));
const hump = (pk, sh = .6) => t => { const a = t < pk ? t / pk * .5 : .5 + (t - pk) / (1 - pk) * .5; return Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, a)))), sh); };
// H, R : taille canonique ; base : debut du houppier ; tr : rayon du tronc ; lead : part du houppier ou la fleche reste dominante ; A : attracteurs ; up : tropisme vertical ; k : densite de feuillage
export const SPECS = [
  { sp: 0, H: 20, R: 6, base: .24, tr: .42, prof: hump(.46, .55), lead: .30, A: 620, up: .10, leaf: 'platane', bark: 'platane', k: 1.15, lobes: 5 },
  { sp: 0, H: 21, R: 6.4, base: .20, tr: .48, prof: hump(.52, .5), lead: .12, A: 640, up: .14, leaf: 'platane', bark: 'platane', k: 1.1, lobes: 4 },
  { sp: 0, H: 7.5, R: 2.7, base: .32, tr: .14, prof: hump(.45, .5), lead: .1, A: 330, up: .12, leaf: 'platane', bark: 'platane', k: 1.2, lobes: 3 },
  { sp: 1, H: 27, R: 4.6, base: .13, tr: .42, prof: hump(.36, .62), lead: .82, A: 720, up: .42, leaf: 'peuplier', bark: 'peuplier', k: 1.0, lobes: 4 },
  { sp: 1, H: 26, R: 5.2, base: .20, tr: .46, prof: hump(.48, .55), lead: .5, A: 680, up: .28, leaf: 'peuplier', bark: 'peuplier', k: .95, lobes: 5 },
  { sp: 2, H: 11, R: 4.6, base: .26, tr: .34, prof: hump(.62, .5), lead: .1, A: 420, up: .10, leaf: 'saule', bark: 'saule', k: 1, droop: 1, lobes: 4 },
  { sp: 2, H: 10, R: 4.3, base: .22, tr: .30, prof: hump(.55, .5), lead: 0, A: 400, up: .06, leaf: 'saule', bark: 'saule', k: 1, droop: 1, lobes: 3 },
  { sp: 3, H: 13, R: 4.7, base: .18, tr: .30, prof: hump(.5, .5), lead: .15, A: 520, up: .04, leaf: 'chene', bark: 'chene', k: 1, lobes: 5, wob: 1.5 },
  { sp: 3, H: 12, R: 4.7, base: .14, tr: .31, prof: hump(.42, .45), lead: 0, A: 520, up: .0, leaf: 'chene', bark: 'chene', k: 1, lobes: 4, wob: 1.9 },
  { sp: 3, H: 22, R: 5.4, base: .22, tr: .38, prof: hump(.56, .5), lead: .3, A: 640, up: .12, leaf: 'chene', bark: 'chene', k: .95, lobes: 5, wob: 1.4 },
  { sp: 4, H: 9, R: 1.15, base: .02, tr: .11, prof: t => Math.pow(Math.sin(Math.PI * Math.min(1, .16 + t * .84)), .5) * (1 - .32 * t), cone: 'cypres', leaf: 'cypres', bark: 'saule' },
  { sp: 5, H: 11, R: 4.3, base: .56, tr: .26, prof: t => Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, t - .12) / .88, 2.4)), .55) * Math.min(1, .55 + t * 3), lead: .2, A: 420, up: .05, leaf: 'pin', bark: 'pin', k: .9, lobes: 5, flat: 1 },
  { sp: 5, H: 11.5, R: 3.4, base: .40, tr: .24, prof: hump(.36, .6), lead: .8, A: 420, up: .06, leaf: 'pin', bark: 'pin', k: .85, lobes: 3 },
  { sp: 6, H: 4.6, R: 2.0, base: .27, tr: .085, prof: hump(.5, .5), lead: 0, A: 300, up: .12, leaf: 'fruitier', bark: 'lisse', k: .9, lobes: 4, wob: 1.4 },
  { sp: 6, H: 4.4, R: 1.9, base: .24, tr: .08, prof: hump(.58, .5), lead: 0, A: 300, up: .18, leaf: 'fruitier', bark: 'lisse', k: .85, lobes: 3, wob: 1.2 },
  { sp: 7, H: 2.2, R: 1.2, base: .0, tr: .028, prof: hump(.42, .42), stems: 7, A: 240, up: .15, leaf: 'arbuste', bark: 'lisse', k: 1.05, lobes: 4 },
  { sp: 7, H: 2.2, R: 1.15, base: .0, tr: .026, prof: hump(.5, .42), stems: 6, A: 240, up: .2, leaf: 'fruitier', bark: 'lisse', k: 1, lobes: 3 },
  { sp: 8, H: 12, R: 3.4, base: .07, tr: .26, prof: t => Math.pow(1 - t, .82) * .97 + .03, lead: 1, A: 640, up: -.03, leaf: 'cedre', bark: 'chene', k: 1.1, tiers: 13 },
  { sp: 9, H: 9.5, R: 3.4, base: .22, tr: .18, prof: hump(.44, .5), lead: .15, A: 440, up: .12, leaf: 'erable', bark: 'lisse', k: 1, lobes: 4 },
  { sp: 9, H: 17, R: 4.7, base: .2, tr: .30, prof: hump(.5, .5), lead: .3, A: 560, up: .16, leaf: 'erable', bark: 'saule', k: .95, lobes: 5 },
  // --- especes de jardin (vegetation_custom.json)
  { sp: 10, k: 'olivier', H: 4.4, R: 2.0, base: .10, tr: .16, prof: hump(.5, .42), lead: 0, A: 420, up: .25, leaf: 'olivier', bark: 'saule', kf: 1, lobes: 4, wob: 1.8 },
  { sp: 11, k: 'photinia', H: 2.6, R: 1.1, base: .0, tr: .03, prof: hump(.5, .36), stems: 6, A: 260, up: .25, leaf: 'photinia', bark: 'lisse', kf: 1.25, lobes: 3 },
  { sp: 12, k: 'boule', H: 1.35, R: 1, cone: 'boule', leaf: 'buis', bark: 'lisse' },
  { sp: 13, k: 'robinier', H: 6.2, R: 2.2, base: .24, tr: .09, prof: hump(.55, .5), lead: .1, A: 380, up: .22, leaf: 'robinier', bark: 'chene', kf: .8, lobes: 4 },
  { sp: 14, k: 'erable-rouge', H: 1.8, R: 1.05, base: .10, tr: .022, prof: hump(.6, .45), stems: 5, A: 260, up: .02, leaf: 'erable-rouge', bark: 'lisse', kf: .9, lobes: 3 },
  { sp: 15, k: 'cepee', H: 4.6, R: 1.9, base: .10, tr: .05, prof: hump(.6, .5), stems: 4, A: 320, up: .3, leaf: 'fruitier', bark: 'lisse', kf: .5, lobes: 4 },
  { sp: 16, k: 'hortensia', H: 1, R: .56, cone: 'touffe', quad: 0, n: 13, tr: .007, leaf: 'divers', bark: 'lisse' },
  { sp: 17, k: 'iris', H: .72, R: .34, cone: 'iris', leaf: 'divers', bark: 'lisse' },
  { sp: 18, k: 'laurier-rose', H: 3.4, R: 2, base: 0, tr: .03, prof: hump(.55, .4), stems: 9, A: 360, up: .3, leaf: 'laurier-rose', bark: 'lisse', kf: 1.1, lobes: 4 },
  { sp: 19, k: 'chene-vert', H: 7, R: 2.7, base: .16, tr: .16, prof: hump(.48, .42), lead: .1, A: 460, up: .1, leaf: 'chene-vert', bark: 'chene', kf: 1, lobes: 4 },
  { sp: 20, k: 'olivier-tige', H: 6, R: 2.9, base: .26, tr: .085, prof: hump(.5, .45), stems: 6, A: 440, up: .3, leaf: 'olivier', bark: 'lisse', kf: .85, lobes: 5 },
  { sp: 21, k: 'eucalyptus', H: 12, R: 3.4, base: .16, tr: .2, prof: hump(.55, .5), lead: .4, A: 440, up: .3, leaf: 'eucalyptus', bark: 'platane', kf: .8, lobes: 5 },
  { sp: 22, k: 'tetard', H: 3.7, R: 2.05, cone: 'tetard', tr: .13, leaf: 'platane', bark: 'tetard' },
  { sp: 23, k: 'sumac', H: 2.8, R: 1.3, cone: 'sumac', tr: .06, leaf: 'sumac', bark: 'lisse' },
  { sp: 24, k: 'palmier', H: 3.3, R: 1.15, cone: 'palmier', tr: .11, leaf: 'divers', bark: 'saule' },
  { sp: 25, k: 'rosier', H: 1.6, R: .7, cone: 'touffe', quad: 1, n: 12, tr: .008, leaf: 'divers', bark: 'lisse' },
  { sp: 22, k: 'tetard2', H: 3.7, R: 2.05, cone: 'tetard', tr: .14, leaf: 'platane', bark: 'tetard' }
];
export const SEED = i => 11 + i * 7;
// ---------- petits vecteurs
const len = a => Math.hypot(a[0], a[1], a[2]), nz = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const perp = d => nz(cross(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0]));
const around = (d, phi, ang) => { const a = perp(d), b = cross(d, a), c = Math.cos(phi), s = Math.sin(phi); return nz(add(add(add([0, 0, 0], d, Math.cos(ang)), a, c * Math.sin(ang)), b, s * Math.sin(ang))); };
class Buf { constructor(T, n) { this.T = T; this.a = new T(n); this.n = 0; } push(...v) { if (this.n + v.length > this.a.length) { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; } for (const x of v) this.a[this.n++] = x; } done() { return this.a.slice(0, this.n); } }
const s8 = x => Math.round(Math.max(-1, Math.min(1, x)) * 127), u8 = x => Math.round(Math.max(0, Math.min(1, x)) * 255);
/** bois : pos f32x3, nor i8x4 (w occlusion), uv f32x2, dat u8x4 (couche, rang d'apparition, bois mince) */
class Wood {
  constructor() { this.p = new Buf(Float32Array, 6000); this.nr = new Buf(Int8Array, 8000); this.u = new Buf(Float32Array, 4000); this.d = new Buf(Uint8Array, 8000); this.i = new Buf(Uint32Array, 20000); this.nv = 0; }
  v(p, n, u, v, ao, layer, rank) { this.p.push(p[0], p[1], p[2]); this.nr.push(s8(n[0]), s8(n[1]), s8(n[2]), s8(ao)); this.u.push(u, v); this.d.push(layer, u8(rank), 0, 0); return this.nv++; }
  /** tube : anneaux de repere transporte, rayon variable, relief optionnel shape(theta, k, longueur) */
  tube(pts, rad, sides, layer, ao = 1, rank = 0, shape = null, aoTop = ao) {
    const r0 = rad[0], reps = Math.max(1, Math.round(r0 * 6.283 / 1.1)), vs = reps * .5 / (r0 * 6.283); let A = null, L = 0, prev = 0;
    for (let k = 0; k < pts.length; k++) {
      const T = nz(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)])); A = A ? nz(add(A, T, -dot(A, T))) : perp(T); const B = cross(T, A); if (k) L += len(sub(pts[k], pts[k - 1])); const base = this.nv, a0 = ao + (aoTop - ao) * k / Math.max(1, pts.length - 1);
      for (let s = 0; s <= sides; s++) { const t = s / sides * 6.28319, c = Math.cos(t), z = Math.sin(t), n = [A[0] * c + B[0] * z, A[1] * c + B[1] * z, A[2] * c + B[2] * z], r = rad[k] * (shape ? shape(s === sides ? 0 : t, k, L) : 1); this.v(add(pts[k], n, r), n, s / sides * reps, L * vs, a0, layer, rank); }
      if (k) for (let s = 0; s < sides; s++) this.i.push(prev + s, prev + s + 1, base + s, prev + s + 1, base + s + 1, base + s); prev = base;
    }
  }
  blob(c, rx, ry, seg, layer, ao, us = 1, bump = null) {
    const rows = Math.max(3, seg >> 1), o = this.nv; for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const a = i / seg * 6.28319, b = j / rows * Math.PI, n = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)], q = bump ? bump(n) : 1; this.v([c[0] + n[0] * rx * q, c[1] + n[1] * ry * q, c[2] + n[2] * rx * q], n, i / seg * Math.max(1, Math.round(rx * 6.28 / 1.1 * us)), (1 - j / rows) * ry * 3.14 / 2.2 * us, ao, layer, 0); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const p = o + j * (seg + 1) + i, q = p + seg + 1; this.i.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  normals() { const n = new Float32Array(this.nv * 3), P = this.p.a, I = this.i.a; for (let k = 0; k < this.i.n; k += 3) { const [a, b, c] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3], e = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], f = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], q = cross(e, f); for (const v of [a, b, c]) { n[v] += q[0]; n[v + 1] += q[1]; n[v + 2] += q[2]; } } return n; }
  done() { return { pos: this.p.done(), nor: this.nr.done(), uv: this.u.done(), dat: this.d.done(), idx: this.i.done() }; }
}
/** feuillage : ancre f32x3, decalage i16x4 (metres / 4 ; w = masse), uv u16x2, normale de houppier i8x4 (w occlusion), dat u8x4 (couche, rang, phase, drapeaux) */
class Leaves {
  constructor(n = 20000) { this.p = new Buf(Float32Array, n * 3); this.o = new Buf(Int16Array, n * 4); this.u = new Buf(Uint16Array, n * 2); this.nr = new Buf(Int8Array, n * 4); this.d = new Buf(Uint8Array, n * 4); this.i = new Buf(Uint32Array, n * 6); this.nv = 0; }
  /** a : ancre (pied du rameau) ; up, side ; w, h : taille ; quad : 0 T0, 1 T1, 2 B0, 3 B1 ; nx, ny : subdivisions ; hang : la carte pend sous l'ancre */
  card(a, up, side, w, h, quad, N, ao, layer, rank, phase, { nx = 1, ny = 1, bend = 0, fold = 0, mir = 0, hang = 0, flag = 0, soft = null } = {}) {
    const n = cross(side, up), o = this.nv, x0 = quad & 1 ? .5 : 0, y0 = quad > 1 ? .5 : 0; if (n[0] * N[0] + n[1] * N[1] + n[2] * N[2] < 0) { side = [-side[0], -side[1], -side[2]]; n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, x = (u - .5) * w, y = (v - (hang ? 1 : 0)) * h, z = -bend * h * v * v - fold * w * Math.abs(u - .5) * 2, q = [side[0] * x + up[0] * y + n[0] * z, side[1] * x + up[1] * y + n[1] * z, side[2] * x + up[2] * y + n[2] * z];
      this.p.push(a[0], a[1], a[2]); this.o.push(...q.map(e => Math.round(Math.max(-1, Math.min(1, e / 4)) * 32767)), Math.round((hang ? 1 - v : v) * 32767)); const e = .003; this.u.push(Math.round((x0 + (mir ? 1 - u : u) * (.5 - 2 * e) + e) * 65535), Math.round((y0 + v * (.5 - 2 * e) + e) * 65535)); const m = soft ? soft([a[0] + q[0], a[1] + q[1], a[2] + q[2]], N, ao) : null; m ? this.nr.push(s8(m[0]), s8(m[1]), s8(m[2]), s8(m[3])) : this.nr.push(s8(N[0]), s8(N[1]), s8(N[2]), s8(ao)); this.d.push(layer, u8(rank), u8(phase), flag); this.nv++; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = o + j * (nx + 1) + i, q = p + nx + 1; this.i.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  done() { return { pos: this.p.done(), off: this.o.done(), uv: this.u.done(), nor: this.nr.done(), dat: this.d.done(), idx: this.i.done() }; }
}
// ---------- charpente
function skeleton(o, R) {
  const X = [], par = [], rs = () => R() - .5, bb = o.base * o.H, SH = SHEETS[S[o.leaf]], pad = SH.B * .55, Rm = Math.max(o.R * .45, o.R - pad), top = o.H - pad * (o.droop ? .4 : .8), ch = top - bb, D = Math.max(.07, Math.cbrt(ch * Rm * Rm) / 9.5);
  const add1 = (p, q) => { X.push(p); par.push(q); return X.length - 1; }, ph = Array.from({ length: 6 }, () => R() * 6.283), lob = (a, t) => 1 + (o.lobes ? .13 * Math.sin(a * o.lobes + ph[0] + t * 3) + .10 * Math.sin(a * 2 + ph[1] - t * 4) + .07 * Math.sin(a * 7 + ph[2] + t * 9) : 0);
  // attracteurs : plus nombreux pres de l'enveloppe, en etages pour le cedre
  const At = []; let guard = 0; while (At.length < o.A && guard++ < o.A * 30) { let t = R(); const q = o.prof(t); if (R() > .25 + .75 * q) continue; if (o.tiers) t = Math.min(.99, (Math.floor(t * o.tiers) + .5 + rs() * .22) / o.tiers); const a = R() * 6.283, r = Rm * o.prof(t) * lob(a, t) * Math.pow(R(), .40); At.push([Math.cos(a) * r, bb + ch * t + (o.tiers ? -r * .10 : 0), Math.sin(a) * r]); }
  const tips = [];
  if (o.stems) for (let i = 0; i < o.stems; i++) { const a = i / o.stems * 6.283 + rs(), s = o.tr * (o.k === 'olivier-tige' ? 5 : 3.2); let k = add1([Math.cos(a) * s * R(), -.05, Math.sin(a) * s * R()], -1), d = nz([Math.cos(a) * .28, 1, Math.sin(a) * .28]), p = X[k]; const n = Math.max(2, Math.round((bb + ch * .22) / D)); for (let j = 0; j < n; j++) { d = nz([d[0] + rs() * .22, d[1], d[2] + rs() * .22]); p = add(p, d, D); k = add1(p, k); } tips.push(k); }
  else { let k = add1([0, -.12, 0], -1), p = X[0], d = [rs() * .08, 1, rs() * .08]; const yt = bb + ch * Math.max(.06, o.lead || 0), w = (o.wob || 1) * .10; while (p[1] < yt) { d = nz([d[0] * .86 + rs() * w - p[0] * .03, 1, d[2] * .86 + rs() * w - p[2] * .03]); p = add(p, d, D); k = add1(p, k); } tips.push(k); }
  const n0 = X.length, near = new Int32Array(At.length).fill(-1), nd = new Float32Array(At.length).fill(1e9), dead = new Uint8Array(At.length), dk = D * 1.55, di = D * 9, lowY = o.stems ? -1 : bb - D * 1.5;
  const relax = i => { const p = X[i]; if (p[1] < lowY) return; for (let a = 0; a < At.length; a++) if (!dead[a]) { const q = At[a], d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2; if (d < nd[a]) { nd[a] = d; near[a] = i; if (d < dk * dk) dead[a] = 1; } } };
  for (let i = 0; i < n0; i++) relax(i);
  const kids = new Map(); for (let it = 0; it < 110; it++) {
    const g = new Map(); for (let a = 0; a < At.length; a++) if (!dead[a] && nd[a] < di * di * (it < 12 ? 9 : 1)) { const i = near[a], v = nz(sub(At[a], X[i])), e = g.get(i); if (e) { e[0] += v[0]; e[1] += v[1]; e[2] += v[2]; } else g.set(i, v); }
    if (!g.size) break; let grown = 0; for (const [i, v] of g) { const c = kids.get(i) || 0; if (c > 3) continue; const pd = par[i] >= 0 ? nz(sub(X[i], X[par[i]])) : [0, 1, 0], d0 = nz(v), d = nz([d0[0] + pd[0] * .55 + rs() * .30 * (o.wob || 1), d0[1] + pd[1] * .55 + o.up + rs() * .24, d0[2] + pd[2] * .55 + rs() * .30 * (o.wob || 1)]); kids.set(i, c + 1); const j = add1(add(X[i], d, D * (.85 + R() * .3)), i); relax(j); grown++; }
    if (!grown || X.length > 3200) break;
  }
  // sections : somme des sections portees (pipe model)
  const n = X.length, rad = new Float32Array(n), e = 2.35, ch2 = Array.from({ length: n }, () => []); for (let i = 1; i < n; i++) if (par[i] >= 0) ch2[par[i]].push(i);
  for (let i = n - 1; i >= 0; i--) { let s = 0; for (const c of ch2[i]) s += Math.pow(rad[c], e); rad[i] = ch2[i].length ? Math.pow(s + .06, 1 / e) : 1; }
  let r0 = 0; for (let i = 0; i < n; i++) if (par[i] < 0) r0 = Math.max(r0, rad[i]); const tip = Math.min(.009, o.tr * .06), k = Math.log(o.tr / tip) / Math.log(r0); for (let i = 0; i < n; i++) rad[i] = tip * Math.pow(rad[i], k);
  const chains = [], walk = [...X.keys()].filter(i => par[i] < 0).map(i => [i]); while (walk.length) { const c = walk.pop(); for (let i = c[c.length - 1]; ;) { const q = ch2[i]; if (!q.length) break; let b = q[0]; for (const j of q) if (rad[j] > rad[b]) b = j; for (const j of q) if (j !== b) walk.push([i, j]); c.push(b); i = b; } chains.push(c); }
  return { X, par, rad, chains, D, bb, ch, ch2 };
}
/** grille de densite : occlusion et normales de houppier */
function density(pts, area, H, Rr) {
  const N = 22, h = [2.3 * Rr / N, 1.12 * H / N, 2.3 * Rr / N], g = new Float32Array(N ** 3), id = p => { const i = Math.floor(p[0] / h[0] + N / 2), j = Math.floor(p[1] / h[1] + .5), k = Math.floor(p[2] / h[2] + N / 2); return i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N ? -1 : (k * N + j) * N + i; };
  for (const p of pts) { const i = id(p); if (i >= 0) g[i] += area; } const v = h[0] * h[1] * h[2]; for (let i = 0; i < g.length; i++) g[i] /= v;
  const b = new Float32Array(g), t = new Float32Array(g.length); for (let ps = 0; ps < 2; ps++) for (const st of [1, N, N * N]) { for (let i = 0; i < b.length; i++) t[i] = (b[i] * 2 + (b[i - st] || 0) + (b[i + st] || 0)) / 4; b.set(t); }
  const dirs = [[0, 1, 0], [.75, .66, 0], [-.75, .66, 0], [0, .66, .75], [0, .66, -.75], [.7, .05, .7], [-.7, .05, .7], [.7, .05, -.7], [-.7, .05, -.7]].map(nz), st = (h[0] + h[1]) / 2;
  return { ao(p) { let s = 0, w = 0; dirs.forEach((d, q) => { let a = 0; for (let k = 1; k < 14; k++) { const i = id(add(p, d, st * (k - .3))); if (i < 0) break; a += g[i]; } const e = q ? (q < 5 ? 1 : .7) : 1.4; s += e * Math.exp(-a * st * .34); w += e; }); return s / w; },
    grad(p) { const i = id(p); if (i < 0) return [0, 0, 0]; const q = [(b[i - 1] || 0) - (b[i + 1] || 0), (b[i - N] || 0) - (b[i + N] || 0), (b[i - N * N] || 0) - (b[i + N * N] || 0)]; return nz([q[0] / h[0], q[1] / h[1], q[2] / h[2]]); } };
}
const LOW = { nx: 1, ny: 1 };
export function buildTree(o, seed) {
  const R = rng(seed), rs = () => R() - .5, wood = [new Wood(), new Wood(), new Wood()], leaf = [new Leaves(60000), new Leaves(9000), new Leaves(2500)], sh = S[o.leaf], SH = SHEETS[sh], bk = BK[o.bark], T = SH.T, B = SH.B;
  const out = () => { const P = leaf[0].p.a, O = leaf[0].o.a, r = []; let h = 0; for (let i = 0; i < leaf[0].nv; i += 2) { const x = P[i * 3] + O[i * 4] / 8192, y = P[i * 3 + 1] + O[i * 4 + 1] / 8192, z = P[i * 3 + 2] + O[i * 4 + 2] / 8192; r.push(Math.hypot(x, z)); if (y > h) h = y; } r.sort((a, b) => a - b); return { ext: { r: r[Math.floor(r.length * .975)] || o.R, h: h || o.H }, wood: wood.map(w => w.done()), leaf: leaf.map(l => l.done()) }; };
  if (SPECIAL[o.cone]) { SPECIAL[o.cone](o, R, wood, leaf, sh, bk, T, B); return out(); }
  const K = skeleton(o, R), { X, rad, chains, D, bb, ch } = K, kd = o.kf ?? (typeof o.k === 'number' ? o.k : 1);
  // --- rameaux : le long des branches fines, en spirale
  const thin = []; for (let i = 0; i < X.length; i++) if (K.par[i] >= 0 && rad[i] < Math.max(.016, o.tr * .13) && X[i][1] > (o.stems ? .12 : bb * .8)) thin.push(i);
  const RR = Math.max(...thin.map(i => Math.hypot(X[i][0], X[i][2]))) + T, mid = [0, bb + ch * .46, 0], ell = p => Math.hypot((p[0]) / RR, (p[1] - mid[1]) / (ch * .56), p[2] / RR), area = 4 * Math.PI * Math.pow((Math.pow(RR * RR, 1.6) + 2 * Math.pow(RR * ch * .5, 1.6)) / 3, 1 / 1.6);
  const nT = Math.min(9600, Math.max(1000, Math.round(4.7 * kd * area / (T * T)))), per = 4, nTw = Math.round(nT / per), twigs = [];
  for (let q = 0; q < nTw; q++) { const i = thin[(q * 7919 + ((R() * 3) | 0)) % thin.length], p = K.par[i], t = R(), a = mix(X[p], X[i], t), d = nz(sub(X[i], X[p])), out1 = nz([a[0], (a[1] - mid[1]) * .8, a[2]]), end = !K.ch2[i].length && R() < .35; let e = end ? d : around(d, q * 2.39996 + rs(), .5 + R() * .6); e = nz([e[0] + out1[0] * .35, e[1] + out1[1] * .2 + (o.up > .2 ? .30 : .10) - (o.flat ? -.2 : 0), e[2] + out1[2] * .35]); if (o.tiers) e = nz([e[0], e[1] * .3 + .05, e[2]]);
    twigs.push({ a, d: e, l: T * (.7 + R() * .9), rank: R(), ph: R(), q }); }
  const dens = density(twigs.map(w => add(w.a, w.d, w.l * .7)), per * T * T * .5, o.H * 1.05, RR + T * .5), nrmAt = p => { const g = dens.grad(p), e = nz([p[0] / RR, (p[1] - mid[1]) / (ch * .5) + .12, p[2] / RR]), b = [g[0] * .75 + e[0] * .75, g[1] * .75 + e[1] * .75 + .12, g[2] * .75 + e[2] * .75]; return nz(b); };
  // normale et occlusion par sommet : le modele du houppier reste continu d'une carte a l'autre
  const soft = (p, N, ao) => { const e = nz([p[0] / RR, (p[1] - mid[1]) / (ch * .5) + .12, p[2] / RR]), m = nz([N[0] * .55 + e[0], N[1] * .55 + e[1], N[2] * .55 + e[2]]); return [m[0], m[1], m[2], Math.min(1, ao * (.72 + .36 * ss(.35, 1.05, ell(p))))]; };
  const put = (L, a, u, w, h, quad, rank, ph, opt, tw = 1) => { if (a[1] < h && u[1] < .2) u = nz([u[0], .2 + .5 * R(), u[2]]); if (a[1] < .05) a = [a[0], .05, a[2]]; const c = add(a, u, h * .5), N = nrmAt(c), f = nz([N[0] * .8 + rs() * tw, N[1] * .6 + .35 + rs() * tw, N[2] * .8 + rs() * tw]); let s = cross(u, f); if (len(s) < .05) s = perp(u); s = nz(s); L.card(a, u, s, w, h, quad, N, dens.ao(c), sh, rank, ph, { mir: R() < .5, soft, ...opt }); };
  if (o.droop) {                                                // saule pleureur : fouets qui pendent en rideau presque jusqu'au sol
    const strand = (L, a, w0, h0, n, ny, rank, ph, quad) => { let p = a; const yaw = R() * 6.283; for (let j = 0; j < n; j++) { const y1 = p[1] - h0 * .60; if (y1 < .5) break; const c = add(p, [0, -h0 * .3, 0]), N = nrmAt(c), s = nz([Math.cos(yaw) + rs() * .4, 0, Math.sin(yaw) + rs() * .4]), k = 1 - .25 * j / n, u = nz([rs() * .10 - N[0] * .10, 1, rs() * .10 - N[2] * .10]); L.card(p, u, s, w0 * k, h0, quad, N, dens.ao(c), sh, rank, ph, { ny, hang: 1, mir: R() < .5, bend: rs() * .05 }); p = add(p, u, -h0 * .52); } };
    const reach = a => 2 + Math.round((.45 + .55 * R()) * Math.max(0, a[1] - 1.0) / (B * .56) * (.35 + .65 * Math.min(1, Math.hypot(a[0], a[2]) / RR)));
    twigs.slice(0, 900).forEach(w => { const e = add(w.a, w.d, w.l * .5); strand(leaf[0], e, B * .44, B * 1.05, reach(e), 2, w.rank, w.ph, R() < .3 ? (R() * 2) | 0 : 2 + ((R() * 2) | 0)); }); twigs.slice(0, 460).forEach(w => strand(leaf[1], add(w.a, w.d, w.l * .5), B * .58, B * 1.3, Math.ceil(reach(w.a) * .8), 1, w.rank, w.ph, 2 + ((R() * 2) | 0))); twigs.slice(0, 230).forEach(w => strand(leaf[2], add(w.a, w.d, w.l * .4), B * .95, B * 1.7, Math.ceil(reach(w.a) * .65), 1, w.rank, w.ph, 2 + ((R() * 2) | 0)));
  } else {
    for (const w of twigs) { const e = add(w.a, w.d, w.l), m = add(mix(w.a, e, .5), [0, .06 * w.l, 0]); w.e = e; w.m = m;
      for (let j = 0; j < per; j++) { const t = [.98, .72, .46, .2][j], p = t > .5 ? mix(m, e, t * 2 - 1) : mix(w.a, m, t * 2), u = j ? around(w.d, (w.q + j) * 2.4 + rs() * .5, .75 + rs() * .3) : w.d, z = T * (.88 + .44 * R()); put(leaf[0], add(p, u, -.03 * z), nz([u[0], u[1] + (o.up > 0 ? .1 : 0), u[2]]), z, z, (R() * 2) | 0, w.rank * .8 + .2 * R(), w.ph, { ny: 2, bend: .10 + R() * .28 }, .95); } }
    const n1 = Math.min(5600, Math.round(Math.max(320, 4.7 * kd * area / (T * T * 1.7)))), n2 = Math.min(twigs.length, Math.round(Math.max(110, 4.4 * kd * area / (B * B * .82))));
    for (let i = 0; i < n1; i++) { const w = twigs[i % twigs.length], z = T * 1.38 * (.78 + .44 * R()), k = i < twigs.length ? 0 : 1 + ((i / twigs.length) | 0), t = [.95, .5, .2, .7][k % 4], u = k ? around(w.d, i * 2.4 + rs(), .8) : w.d; put(leaf[1], add(add(w.a, w.d, w.l * t), u, -.12 * z), u, z, z, (R() * 2) | 0, (w.rank * .7 + .3 * R()), w.ph, {}, .95); }
    for (let i = 0; i < n2; i++) { const w = twigs[i], z = B * .90 * (.78 + .44 * R()); put(leaf[2], add(w.a, w.d, -.10 * z), w.d, z, z, 2 + ((R() * 2) | 0), w.rank, w.ph, {}, .8); }
  }
  // --- bois
  const root = o.stems ? 0 : 1, lobN = 5 + ((R() * 3) | 0), lp = R() * 6.28, knot = Array.from({ length: 5 }, () => [R() * 6.28, bb * (.25 + R() * .7), .05 + R() * .07]);
  chains.forEach((c, ci) => {
    const trunk = !ci && root || (K.par[c[0]] < 0), r1 = rad[c[1] ?? c[0]], P = [], Q = []; c.forEach((i, k) => { P.push(X[i]); Q.push(!k && !trunk ? Math.min(rad[c[1]] * 1.18, rad[i]) : rad[i]); });
    if (trunk && root) {                                         // empattement et contreforts racinaires, anneaux serres en bas
      const P2 = [], Q2 = []; for (let k = 0; k < P.length; k++) { const m = k < 5 ? 4 : 2; if (k < P.length - 1) for (let s = 0; s < m; s++) { P2.push(mix(P[k], P[k + 1], s / m)); Q2.push(Q[k] + (Q[k + 1] - Q[k]) * s / m); } else { P2.push(P[k]); Q2.push(Q[k]); } }
      const fl = o.tr * 2.4, shape = det => (t, k) => { const y = Math.max(0, P2[k][1]), f = Math.exp(-y / fl * 1.5), b = Math.pow(.5 + .5 * Math.cos(lobN * t + lp + Math.sin(t * 2 + lp) * .7), 1.6); let q = 1 + f * (.16 + .62 * b) + .035 * Math.sin(3 * t + y * 1.3 + lp) + .025 * Math.sin(5 * t - y * 2.1); if (det) for (const n of knot) { const a = Math.atan2(Math.sin(t - n[0]), Math.cos(t - n[0])) * Q2[k], e = (a * a + (y - n[1]) ** 2) / (n[2] * n[2] * 2); if (e < 6) q += .16 * Math.exp(-e); } return q; };
      wood[0].tube(P2, Q2, 26, bk, .62, 0, shape(1), .8); const every = (n, a) => a.filter((_, k) => k % n === 0 || k === a.length - 1); { const a = every(2, P2), b = every(2, Q2), s = shape(0); wood[1].tube(a, b, 11, bk, .62, 0, (t, k) => s(t, Math.min(P2.length - 1, k * 2)), .8); } { const a = every(4, P2), b = every(4, Q2); wood[2].tube(a, b, 6, bk, .62, 0, (t, k) => k ? 1 : 1.35, .8); }
      for (let q = 0; q < lobN; q++) { const a = (q * 6.283 - lp) / lobN + rs() * .3, L = o.tr * (2.2 + R() * 1.6), pts = [0, .35, .7, 1].map(t => [Math.cos(a + t * rs() * .5) * (o.tr * .7 + L * t), .10 * o.tr / .3 * (1 - t) - .16 * t, Math.sin(a + t * rs() * .5) * (o.tr * .7 + L * t)]); wood[0].tube(pts, [o.tr * .36, o.tr * .26, o.tr * .15, o.tr * .06], 7, bk, .5); }
      return;
    }
    const ao0 = .45 + .5 * dens.ao(P[0]), ao1 = .45 + .55 * dens.ao(P[P.length - 1]), sides = r1 > .12 ? 12 : r1 > .05 ? 8 : r1 > .02 ? 5 : 4; let G = P, H = Q; if (r1 > .03) { G = []; H = []; for (let k = 0; k < P.length - 1; k++) { G.push(P[k], add(mix(P[k], P[k + 1], .5), [rs(), rs(), rs()], D * .07)); H.push(Q[k], (Q[k] + Q[k + 1]) / 2); } G.push(P[P.length - 1]); H.push(Q[Q.length - 1]); }
    wood[0].tube(G, H, sides, bk, ao0, 0, null, ao1); if (r1 > .014 || c.length > 7 || o.stems) wood[1].tube(P, Q, r1 > .1 ? 7 : r1 > .04 ? 5 : 3, bk, ao0, 0, null, ao1);
    if (r1 > Math.max(.035, o.tr * .14)) { const a = P.filter((_, k) => k % 3 === 0 || k === P.length - 1), b = Q.filter((_, k) => k % 3 === 0 || k === P.length - 1); wood[2].tube(a, b, 3, bk, ao0, 0, null, ao1); }
  });
  if (!o.droop) for (const w of twigs) { const r = Math.min(.008, T * .013); wood[0].tube([w.a, w.e], [r, r * .35], 3, bk, .8, w.rank * .9 + .05); }
  return out();
}
// ---------- formes particulieres
const SPECIAL = {
  iris(o, R, wood, leaf, sh) { for (let l = 0; l < 3; l++) { const N = [9, 5, 2][l]; for (let i = 0; i < N; i++) { const a = i * 2.39996 + R(), r = o.R * .75 * Math.sqrt(R()) * (l < 2 ? 1 : .3), s = [Math.cos(a), 0, Math.sin(a)], w = o.H * (l === 2 ? 1.15 : .85); leaf[l].card([Math.cos(a * 2) * r, -.02, Math.sin(a * 2) * r], nz([Math.cos(a * 2) * .22, 1, Math.sin(a * 2) * .22]), s, w, o.H * (.85 + R() * .25), 3, nz([Math.cos(a * 2) * .5, .8, Math.sin(a * 2) * .5]), .8 + R() * .2, sh, i / N, R(), { ny: l ? 1 : 3, bend: .16, flag: 1 }); } } },
  touffe(o, R, wood, leaf, sh, bk) {                               // hortensia, rosier : tiges et rameaux fleuris
    const T = o.quad ? .40 : .42; for (let i = 0; i < o.n; i++) { const a = i * 2.39996, t = Math.sqrt((i + .5) / o.n), e = [Math.cos(a) * o.R * .72 * t, o.H * (1 - .34 * t * t) - T * .72, Math.sin(a) * o.R * .72 * t], b = [e[0] * .22, 0, e[2] * .22], m = add(mix(b, e, .5), [0, .03, 0]), d = nz([e[0] * .7, o.H * .8, e[2] * .7]), N = nz([e[0] / o.R, .8, e[2] / o.R]), rk = i / o.n; for (let l = 0; l < 3; l++) { if (l === 2 && i % 2) continue; if (l < 2) wood[l].tube([b, m, e], [o.tr, o.tr * .8, o.tr * .5], l ? 3 : 5, bk, .6); const n = [2, 1, 1][l], z = T * [1, 1.15, 1.5][l] * (.85 + R() * .25); for (let q = 0; q < n; q++) { const y = R() * 6.28 + q * 1.57, s = nz(cross(d, [Math.cos(y), .2, Math.sin(y)])); leaf[l].card(q ? mix(b, e, .45) : e, q ? around(d, y, .6) : d, s, z, z, o.quad, N, .7 + .3 * t, sh, rk, R(), { nx: l ? 1 : 2, ny: l ? 1 : 2, bend: .12, fold: .08, mir: R() < .5 }); } } } },
  palmier(o, R, wood, leaf, sh, bk) {
    const y = o.H * .60, P = [0, .25, .5, .75, 1].map(t => [.03 * Math.sin(t * 5), y * t, .02 * Math.cos(t * 4)]), Q = [1.25, 1.05, 1, 1.1, 1.2].map(k => k * o.tr); for (let l = 0; l < 3; l++) { wood[l].tube(P, Q, [14, 8, 5][l], bk, .7, 0, l ? null : (t, k) => 1 + .10 * Math.sin(t * 7 + k * 2)); const N = [38, 24, 12][l]; for (let i = 0; i < N; i++) { const t = i / N, a = i * 2.39996, el = 1.35 - 2.25 * t, d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], z = o.R * [1, 1.05, 1.3][l] * (.94 + R() * .14), s = [-Math.sin(a), 0, Math.cos(a)]; leaf[l].card([0, y, 0], d, s, z, z, 2, nz([d[0] * .6, .7, d[2] * .6]), .45 + .55 * (1 - t), sh, i / N, R(), { nx: l ? 1 : 4, ny: l > 1 ? 1 : 4, bend: .20 + .1 * t, fold: .10, flag: 1 }); } } },
  boule(o, R, wood, leaf, sh, bk, T) {                             // buis taille : volume plein, petites feuilles en surface
    const cy = o.H * .48, bump = n => 1 + .025 * Math.sin(n[0] * 7 + 1) * Math.sin(n[2] * 6) + .02 * Math.sin(n[1] * 9); for (let l = 0; l < 3; l++) { wood[l].blob([0, cy, 0], o.R * .90, o.H * .46, [28, 16, 9][l], BK.haie_mixte, .55, 1.6, bump); const N = [2400, 420, 110][l], z0 = l ? .5 * [0, .62, 1.0][l] : T * 1.0; for (let i = 0; i < N; i++) { const u = 1 - 1.86 * (i + R()) / N, a = i * 2.39996, s = Math.sqrt(1 - u * u), n = [s * Math.cos(a), u, s * Math.sin(a)], q = bump(n), up = nz([n[0] + (R() - .5) * 1.3, n[1] + (R() - .5) * 1.3 + .3, n[2] + (R() - .5) * 1.3]), sd = nz(cross(up, [R() - .5, R() - .5, R() - .5])), z = z0 * (.8 + R() * .4); leaf[l].card(add([n[0] * o.R * .93 * q, cy + n[1] * o.H * .48 * q, n[2] * o.R * .93 * q], up, -z * .5), up, sd, z, z, (l ? 2 : 0) + ((R() * 2) | 0), nz([n[0] / o.R, n[1] / (o.H * .5) + .1, n[2] / o.R]), .5 + .5 * ss(-.8, .6, u), sh, R(), R(), { mir: R() < .5 }); } } },
  cypres(o, R, wood, leaf, sh, bk, T, B) {                          // colonne d'Italie : palmettes dressees serrees sur un coeur sombre
    const lob = a => 1 + .07 * Math.sin(a * 3 + 1) + .05 * Math.sin(a * 7), y0 = .25; for (let l = 0; l < 3; l++) { wood[l].tube([[0, -.05, 0], [0, y0, 0], [0, o.H * .5, 0]], [o.tr * 1.3, o.tr, o.tr * .5], [10, 6, 4][l], bk, .6); const M = [16, 9, 5][l], P = [], Q = []; for (let k = 0; k <= M; k++) { const t = k / M; P.push([0, y0 + (o.H * .95 - y0) * t, 0]); Q.push(Math.max(.02, o.R * .72 * o.prof(t) * (k ? 1 : .5))); } wood[l].tube(P, Q, [14, 9, 6][l], BK.haie_thuya, .42, 0, t => lob(t));
      const N = [6200, 760, 170][l], z0 = [T * 1.25, B, B * 1.9][l]; for (let i = 0; i < N; i++) { const t = (i + R()) / N, a = i * 2.39996 + R(), r = o.R * o.prof(t) * lob(a) * (.80 + .2 * R()) - z0 * .16, c = Math.cos(a), s = Math.sin(a), z = z0 * (.75 + .5 * R()) * (1 - .3 * t), up = nz([c * .30 + (R() - .5) * .3, 1, s * .30 + (R() - .5) * .3]), sd = nz([-s + (R() - .5) * .9, (R() - .5) * .2, c + (R() - .5) * .9]); leaf[l].card([c * r, y0 + (o.H * .985 - y0) * t - z * .45, s * r], up, sd, z * .9, z * 1.1, (l ? 2 : 0) + ((R() * 2) | 0), nz([c, .22, s]), .62 + .38 * R(), sh, R(), R(), { ny: l > 1 ? 1 : 2, bend: -.06, mir: R() < .5 }); } } },
  tetard(o, R, wood, leaf, sh, bk) {                               // platane ou murier taille en tete-de-chat : moignons noueux, longs rejets l'ete, nu l'hiver
    const rs = () => R() - .5, fy = o.H * .54, tk = Array.from({ length: 4 }, () => [R() * 6.28, fy * (.2 + R() * .7), .035 + R() * .03]), P = [-.05, .06, .14, .3, .5, .72, .9, 1].map((t, i) => [.03 * Math.sin(t * 6 + 1), fy * t, .025 * Math.cos(t * 5)]), Q = [1.75, 1.42, 1.18, 1.03, .96, .98, 1.12, 1.28].map(k => k * o.tr), lp = R() * 6;
    for (let l = 0; l < 3; l++) wood[l].tube(P, Q, [22, 10, 6][l], bk, .75, 0, l > 1 ? null : (t, k) => { let q = 1 + (k < 3 ? .20 * (3 - k) / 3 * Math.cos(5 * t + lp) : 0) + .04 * Math.sin(3 * t + k); for (const n of tk) { const a = Math.atan2(Math.sin(t - n[0]), Math.cos(t - n[0])) * Q[k]; q += .28 * Math.exp(-(a * a + (P[k][1] - n[1]) ** 2) / (n[2] * n[2] * 3)); } return q; });
    const heads = [], arms = 6; for (let k = 0; k < arms; k++) { const a = k / arms * 6.283 + rs() * .5, up = .15 + R() * .55, A = [0, .22, .45, .7, 1].map((t, i) => [Math.cos(a + (i ? rs() * .2 : 0)) * o.R * .80 * t, fy - .05 + (o.H * .80 - fy) * up * Math.pow(t, .75) + (i ? rs() * .07 : 0), Math.sin(a + (i ? rs() * .2 : 0)) * o.R * .80 * t]), r = o.tr * .62, W = [r, r * .84, r * .74, r * .62, r * .58]; for (let l = 0; l < 3; l++) wood[l].tube(A, W, [10, 6, 4][l], bk, .7, 0, l ? null : (t, i) => 1 + .09 * Math.sin(t * 3 + i * 2.1)); heads.push([A[4], a, r * .58]);
      for (let j = 0; j < 4; j++) { const t = .34 + .6 * (j + .5) / 4, i = Math.min(3, Math.floor(t * 4)), s = mix(A[i], A[i + 1], t * 4 - i), q = a + (j % 2 ? 1 : -1) * (.6 + R() * .6), m = .16 + R() * .32, e = add(s, [Math.cos(q) * m, m * (.35 + R() * .7), Math.sin(q) * m]); for (let l = 0; l < 3; l++) if (l < 2 || j % 2) wood[l].tube([s, add(mix(s, e, .5), [0, -.02, 0]), e], [r * .46, r * .38, r * .42], [7, 5, 3][l], bk, .7); heads.push([e, q, r * .42, j % 2 ? 0 : 1]); } }
    heads.forEach(([p, a, r, thin], hi) => {                             // tetes : amas de cicatrices de taille, puis chicots de quelques centimetres
      for (let q = 0; q < 6; q++) { const d = nz([rs(), rs() + .25, rs()]); wood[0].blob(add(p, d, r * .75), r * (.75 + R() * .5), r * (.65 + R() * .4), 8, bk, .6, 3); } wood[1].blob(p, r * 1.5, r * 1.3, 6, bk, .6, 3); if (!thin) wood[2].blob(p, r * 1.6, r * 1.4, 4, bk, .6, 3);
      for (let q = 0; q < 7; q++) { const d = nz([Math.cos(a) * .4 + rs() * 1.5, .5 + R() * .8, Math.sin(a) * .4 + rs() * 1.5]), e = add(p, d, r * 1.3 + .03 + R() * .12); wood[0].tube([add(p, d, r), e], [.0075, .005], 4, bk, .7); if (q < 3) wood[1].tube([add(p, d, r), e], [.009, .006], 3, bk, .7); }
      const T = .72, B = 1.25; for (let l = 0; l < 3; l++) { const n = [17, 6, 2][l], z0 = [T * .95, B * .92, B * 1.45][l]; for (let q = 0; q < n; q++) { const y = q * 2.39996 + hi, el = .15 + R() * 1.1, d = nz([Math.cos(y) * Math.cos(el) + Math.cos(a) * .3, Math.sin(el) * .8, Math.sin(y) * Math.cos(el) + Math.sin(a) * .3]), z = z0 * (.8 + R() * .4), g = l ? 0 : R() * .42, s = nz(cross(d, [rs(), rs() * .8, rs()])), c = add(p, d, g), N = nz([c[0] / o.R * .8 + d[0] * .5, .75 + d[1] * .4, c[2] / o.R * .8 + d[2] * .5]); leaf[l].card(c, d, s, z, z, (l ? 2 : 0) + ((R() * 2) | 0), N, .55 + .45 * ss(-.4, .5, d[1] + g), sh, (q + R()) / n, R(), { nx: l ? 1 : 2, ny: l > 1 ? 1 : 2, bend: .12 + R() * .16, fold: .08, mir: R() < .5, flag: 2 }); } } });
  },
  sumac(o, R, wood, leaf, sh, bk) {                                // sumac de Virginie : charpente en andouillers, epis pourpres persistants
    const rs = () => R() - .5, fk = [.05, o.H * .32, .04], ends = [], tr = o.tr, tube = (P, Q, s) => { for (let l = 0; l < 3; l++) wood[l].tube(P, Q, Math.max(3, s >> l), bk, .8); }; tube([[-.06, -.04, 0], [.02, o.H * .18, .02], fk], [tr * 1.35, tr, tr * .92], 12);
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + .5, m = [Math.cos(a) * o.R * .28, fk[1] + o.H * .1, Math.sin(a) * o.R * .28], e = [Math.cos(a + .3) * o.R * .55, fk[1] + o.H * (.24 + .06 * k), Math.sin(a + .3) * o.R * .55]; tube([fk, m, e], [tr * .8, tr * .62, tr * .48], 9); for (let j = 0; j < 6; j++) { const q = a + .3 + (j - 2.5) * .62 + rs() * .3, r = o.R * (.60 + R() * .40), s = j < 3 ? e : mix(m, e, .45), t = [Math.cos(q) * r, o.H * (.60 + R() * .24), Math.sin(q) * r], md = mix(s, t, .55); md[1] -= o.H * .05; tube([s, md, t], [tr * .38, tr * .28, tr * .20], 6); ends.push(t); } }
    for (const t of ends) { const u = nz([rs() * .35, 1, rs() * .35]), L = .17 + R() * .07; for (let l = 0; l < 3; l++) { const n0 = wood[l].nv; wood[l].tube([0, .12, .3, .55, .8, 1].map(k => add(t, u, L * k)), [.012, .034, .040, .034, .02, .004], [9, 5, 3][l], BK.haie_mixte, .9, 0, l ? null : (a, k) => 1 + .14 * Math.sin(a * 6 + k * 3)); for (let v = n0; v < wood[l].nv; v++) wood[l].d.a[v * 4 + 2] = 255; const n = [6, 3, 2][l], z0 = [.72, .8, 1.05][l]; for (let i = 0; i < n; i++) { const a = R() * 6.283, d = nz([Math.cos(a), .25 + R() * .6, Math.sin(a)]), z = z0 * (.8 + .3 * R()), s = nz(cross(d, [rs() * .6, 1, rs() * .6])); leaf[l].card(t, d, s, z, z, (R() * 2) | 0, nz([d[0] * .6 + t[0] * .4, .8, d[2] * .6 + t[2] * .4]), .7 + R() * .3, sh, (i + R()) / n, R(), { nx: l ? 1 : 2, ny: l > 1 ? 1 : 2, bend: .22, fold: .05, mir: R() < .5, flag: 2 }); } } }
  }
};
/** troncon de haie de 1 m (axe x), hauteur 1,8 m, demi-epaisseur 0,5 : coeur plein + rameaux feuillus. free : haie libre, rameaux qui depassent */
export function hedgeSegment(seed, sheet, free) {
  const R = rng(seed), rs = () => R() - .5, leaf = [new Leaves(6000), new Leaves(1200)], sh = S[sheet], { T, B } = SHEETS[sh], H = 1.8, D = .5;
  for (let l = 0; l < 2; l++) { const z0 = l ? B * .74 : Math.max(.34, T * 1.02), n = Math.round((l ? 3.4 : 5.4) * (2 * H + 2 * D) / (z0 * z0)); for (let i = 0; i < n; i++) { const g = (i + R()) / n * (2 * H + 2 * D), x = rs() * 1.04, side = g < H ? -1 : g > H + 2 * D ? 1 : 0, y = side < 0 ? g : side > 0 ? 2 * H + 2 * D - g : H, zz = side ? side * D : g - H - D, n0 = side ? nz([rs() * .3, .12 + .4 * ss(H * .8, H, y), side]) : nz([rs() * .3, 1, zz * .8]), z = z0 * (.78 + .4 * R()), up = side ? nz([rs() * 1.0, .75 + rs() * .5, side * (.55 + R() * .5)]) : nz([rs() * .9, 1, rs() * .9]), sd = nz(cross(up, [n0[0] + rs() * .9, n0[1] + rs() * .9, n0[2] + rs() * .9])), out = free ? (R() < .14 ? .16 * R() : -.02) : -.05; const q = add([x, y, zz], up, -z * .62 + out); q[1] = Math.max(.06, q[1]); leaf[l].card(q, up, sd, z, z, (l ? 2 : 0) + ((R() * 2) | 0), n0, .62 + .38 * ss(0, H * .8, y), sh, R(), R(), { nx: l ? 1 : 2, ny: l ? 1 : 2, bend: .10, fold: .08, mir: R() < .5 }); } }
  return leaf.map(l => l.done());
}
