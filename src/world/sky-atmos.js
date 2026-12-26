// Atmosphere terrestre precalculee en JS (Rayleigh + Mie + ozone + diffusion multiple, d'apres Hillaire 2020).
// Resultat : deux tables 3D (elevation de l'astre x elevation du regard x azimut relatif) lues a la fois par le shader du dome
// et par le JS (ambiance, brouillard, lumiere directe) : tout est donc coherent et continu quand l'heure defile.
import * as THREE from 'three';
const RG = 6360, RT = 6460, H0 = RG + .25, PI = Math.PI;
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BM = 5.2e-3, BMX = 5.9e-3, BO = [.65e-3, 1.881e-3, .085e-3], G = .78;
const dens = h => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
const top = (r, mu) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT));
const hitsGround = (r, mu) => mu < 0 && r * r * (mu * mu - 1) + RG * RG >= 0;
export const NS = 64, NV = 40, NA = 16, EMAX = 72, EMIN = -20;           // astre, vue, azimut
const S0 = -Math.sqrt(-EMIN / EMAX);
const eOf = i => { const s = S0 + (1 - S0) * i / (NS - 1); return Math.sign(s) * s * s * EMAX; };
export const uOf = e => { e = Math.min(EMAX, Math.max(EMIN, e)); const s = Math.sign(e) * Math.sqrt(Math.abs(e) / EMAX); return (s - S0) / (1 - S0); };   // 0..1
export const phaseM = c => { const g2 = G * G; return 3 / (8 * PI) * (1 - g2) * (1 + c * c) / ((2 + g2) * Math.pow(1 + g2 - 2 * G * c, 1.5)); };
export const phaseR = c => 3 / (16 * PI) * (1 + c * c);
export const lum = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;

export function buildAtmosphere() {
  // Transmittance vers l'espace : T[h, mu]
  const TH = 48, TM = 160, T = new Float32Array(TH * TM * 3), muOf = j => { const s = j / (TM - 1) * 2 - 1; return Math.sign(s) * s * s; };
  const trans = (r, mu, out) => {
    if (hitsGround(r, mu)) { out[0] = out[1] = out[2] = 0; return; }
    const d = top(r, mu), n = 48; let a = 0, b = 0, c = 0;
    for (let k = 0; k < n; k++) { const x0 = (k / n) ** 2, x1 = ((k + 1) / n) ** 2, t = d * (x0 + x1) / 2, dt = d * (x1 - x0), D = dens(Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG); a += D[0] * dt; b += D[1] * dt; c += D[2] * dt; }
    for (let k = 0; k < 3; k++) out[k] = Math.exp(-(BR[k] * a + BMX * b + BO[k] * c));
  };
  const tmp = [0, 0, 0];
  // l'indice de hauteur est quadratique (dense pres du sol) ; les rayons sous l'horizon geometrique sont prolonges pour un bord d'ombre doux
  for (let i = 0; i < TH; i++) { const r = RG + .01 + 99.9 * (i / (TH - 1)) ** 2; for (let j = 0; j < TM; j++) { trans(r, muOf(j), tmp); T.set(tmp, (i * TM + j) * 3); } }
  const lookT = (h, mu, out) => {
    const a = Math.sqrt(Math.max(0, Math.min(1, h / 99.9))) * (TH - 1), b = (Math.sign(mu) * Math.sqrt(Math.abs(mu)) + 1) / 2 * (TM - 1), i = Math.min(TH - 2, a | 0), j = Math.min(TM - 2, b | 0), u = a - i, v = b - j, p = (i * TM + j) * 3, q = p + TM * 3;
    for (let k = 0; k < 3; k++) out[k] = (T[p + k] * (1 - v) + T[p + 3 + k] * v) * (1 - u) + (T[q + k] * (1 - v) + T[q + 3 + k] * v) * u;
  };
  // Diffusion multiple isotrope : MS[h, muSoleil]
  const MH = 14, MM = 32, MS = new Float32Array(MH * MM * 3), dirs = [], ND = 32;
  for (let i = 0; i < ND; i++) { const y = 1 - 2 * (i + .5) / ND, p = i * 2.399963, s = Math.sqrt(1 - y * y); dirs.push([s * Math.cos(p), y]); }
  const t3 = [0, 0, 0];
  for (let i = 0; i < MH; i++) for (let j = 0; j < MM; j++) {
    const r = RG + .02 + 60 * (i / (MH - 1)) ** 2, ms = muOf(Math.round(j / (MM - 1) * (TM - 1))), ss = Math.sqrt(1 - ms * ms), L = [0, 0, 0], F = [0, 0, 0];
    for (const [dx, dy] of dirs) {
      const g = hitsGround(r, dy), d = g ? -r * dy - Math.sqrt(Math.max(0, r * r * (dy * dy - 1) + RG * RG)) : top(r, dy), n = 16, Tr = [1, 1, 1];
      for (let k = 0; k < n; k++) {
        const t = d * ((k + .5) / n) ** 2, dt = d * (((k + 1) / n) ** 2 - (k / n) ** 2), rr = Math.sqrt(r * r + t * t + 2 * r * dy * t), D = dens(rr - RG), mus = (r * ms + t * (dx * ss + dy * ms)) / rr; lookT(rr - RG, mus, t3);
        for (let c = 0; c < 3; c++) { const sc = BR[c] * D[0] + BM * D[1], ex = BR[c] * D[0] + BMX * D[1] + BO[c] * D[2], st = Math.exp(-ex * dt), w = Tr[c] * sc * (1 - st) / Math.max(ex, 1e-9); L[c] += w * t3[c] / (4 * PI); F[c] += w; Tr[c] *= st; }
      }
      if (g) { lookT(0, ms, t3); for (let c = 0; c < 3; c++) L[c] += Tr[c] * t3[c] * Math.max(0, ms) * .2 / PI; }
    }
    for (let c = 0; c < 3; c++) MS[(i * MM + j) * 3 + c] = L[c] / ND / (1 - F[c] / ND);
  }
  const lookMS = (h, mu, out) => {
    const a = Math.sqrt(Math.max(0, Math.min(1, h / 60))) * (MH - 1), b = (Math.sign(mu) * Math.sqrt(Math.abs(mu)) + 1) / 2 * (MM - 1), i = Math.min(MH - 2, a | 0), j = Math.min(MM - 2, b | 0), u = a - i, v = b - j, p = (i * MM + j) * 3, q = p + MM * 3;
    for (let k = 0; k < 3; k++) out[k] = (MS[p + k] * (1 - v) + MS[p + 3 + k] * v) * (1 - u) + (MS[q + k] * (1 - v) + MS[q + 3 + k] * v) * u;
  };
  // Tables de ciel. A = Rayleigh (phase incluse) + multiple ; B = Mie sans phase
  const A = new Float32Array(NS * NV * NA * 3), B = new Float32Array(NS * NV * NA * 3), m3 = [0, 0, 0], sunT = new Float32Array(NS * 3), sunTc = new Float32Array(NS * 3);
  const idx = (s, v, a) => (a * NV + v) * NS + s;
  for (let v = 0; v < NV; v++) {
    const el = Math.max(.0015, (v / (NV - 1)) ** 2 * PI / 2), y = Math.sin(el), x = Math.cos(el), d = top(H0, y), n = 26, P = [];
    const od = [0, 0, 0];
    for (let k = 0; k < n; k++) { const x0 = (k / n) ** 1.8, x1 = ((k + 1) / n) ** 1.8, t = d * (x0 + x1) / 2, dt = d * (x1 - x0), rr = Math.sqrt(H0 * H0 + t * t + 2 * H0 * y * t), D = dens(rr - RG), tr = [], w = [];
      for (let c = 0; c < 3; c++) { const ex = BR[c] * D[0] + BMX * D[1] + BO[c] * D[2]; tr[c] = Math.exp(-od[c]) * (1 - Math.exp(-ex * dt)) / Math.max(ex, 1e-9); od[c] += ex * dt; }
      P.push([t, rr, D, tr]); }
    for (let s = 0; s < NS; s++) { const e = eOf(s) * PI / 180, sy = Math.sin(e), sx = Math.cos(e);
      for (let a = 0; a < NA; a++) { const ca = Math.cos(a / (NA - 1) * PI), cos = x * sx * ca + y * sy, pr = phaseR(cos), o = idx(s, v, a) * 3;
        for (const [t, rr, D, tr] of P) { const mus = (H0 * sy + t * cos) / rr; lookT(rr - RG, mus, t3); lookMS(rr - RG, mus, m3);
          for (let c = 0; c < 3; c++) { const r = BR[c] * D[0], m = BM * D[1]; A[o + c] += tr[c] * (r * pr * t3[c] + (r + m) * m3[c]); B[o + c] += tr[c] * m * t3[c]; } }
      } }
  }
  for (let s = 0; s < NS; s++) { const e = eOf(s); trans(H0, Math.sin(Math.max(e, -.9) * PI / 180) + .0085, tmp); const f = THREE.MathUtils.smoothstep(e, -1.1, .25); for (let c = 0; c < 3; c++) sunT[s * 3 + c] = tmp[c] * f;
    lookT(3, Math.sin(e * PI / 180), t3); sunTc.set(t3, s * 3); }
  // Balance des blancs : le soleil a 50 deg est presque blanc
  const ref = Math.round(uOf(50) * (NS - 1)), wb = [0, 1, 2].map(c => Math.pow(lum([...sunT.subarray(ref * 3, ref * 3 + 3)]) / sunT[ref * 3 + c], .8));
  for (const M of [A, B, sunT, sunTc]) for (let i = 0; i < M.length; i++) M[i] *= wb[i % 3];
  // Le modele RVB tire au mauve quand le soleil est bas : correction vers le bleu reel du crepuscule
  for (let s = 0; s < NS; s++) { const k = 1 - THREE.MathUtils.smoothstep(eOf(s), -4, 9), n = 1 - THREE.MathUtils.smoothstep(eOf(s), -5, 1), g = 1 + .18 * k + .13 * n, r = 1 - .14 * k - .2 * n; for (let v = 0; v < NV; v++) for (let a = 0; a < NA; a++) { const i = idx(s, v, a) * 3; A[i] *= r; A[i + 1] *= g; } }
  // Eclairement moyen (sol + facades) -> exposition d'adaptation. Les tables sont stockees deja exposees.
  const H = new Float32Array(NS), X = new Float32Array(NS);
  for (let s = 0; s < NS; s++) { const e = eOf(s) * PI / 180; let sum = 0;
    for (let v = 0; v < NV - 1; v++) { const e0 = (v / (NV - 1)) ** 2 * PI / 2, e1 = ((v + 1) / (NV - 1)) ** 2 * PI / 2, w = (Math.sin(e1) ** 2 - Math.sin(e0) ** 2) / 2 * 2 * PI / NA; for (let a = 0; a < NA; a++) { const i = idx(s, v, a) * 3, ca = Math.cos(a / (NA - 1) * PI), cos = Math.cos(e0) * Math.cos(e) * ca + Math.sin(e0) * Math.sin(e); sum += w * lum([A[i] + B[i] * phaseM(cos), A[i + 1] + B[i + 1] * phaseM(cos), A[i + 2] + B[i + 2] * phaseM(cos)]); } }
    H[s] = sum + (Math.max(0, Math.sin(e)) * .6 + .3 * Math.cos(e)) * lum(sunT.subarray(s * 3, s * 3 + 3)); }
  const Href = H[NS - 1];
  for (let s = 0; s < NS; s++) { X[s] = 5.2 * Math.pow(Math.max(H[s] / Href, 2.5e-5), -.735);
    for (let c = 0; c < 3; c++) { sunT[s * 3 + c] *= X[s]; sunTc[s * 3 + c] *= X[s]; }
    for (let v = 0; v < NV; v++) for (let a = 0; a < NA; a++) for (let c = 0; c < 3; c++) { const i = idx(s, v, a) * 3 + c; A[i] *= X[s]; B[i] *= X[s]; } }
  const tex = M => { const d = new Uint16Array(NS * NV * NA * 4); for (let i = 0; i < NS * NV * NA; i++) { for (let c = 0; c < 3; c++) d[i * 4 + c] = THREE.DataUtils.toHalfFloat(Math.min(6e4, M[i * 3 + c])); d[i * 4 + 3] = 15360; }
    const t = new THREE.Data3DTexture(d, NS, NV, NA); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
  const row = (M, e, out) => { const u = uOf(e) * (NS - 1), i = Math.min(NS - 2, u | 0), f = u - i; for (let c = 0; c < 3; c++) out[c] = M[i * 3 + c] * (1 - f) + M[i * 3 + 3 + c] * f; return out; };
  /** luminance (deja exposee) du ciel dans la direction d, pour un astre de direction l et d'elevation e (deg) ; ajoute k * L a out */
  const add = (d, l, e, k, out) => {
    const u = uOf(e) * (NS - 1), i = Math.min(NS - 2, u | 0), fu = u - i, el = Math.asin(Math.max(0, Math.min(1, d.y))), w = Math.sqrt(el / (PI / 2)) * (NV - 1), j = Math.min(NV - 2, w | 0), fv = w - j;
    const dl = Math.hypot(d.x, d.z) || 1, ll = Math.hypot(l.x, l.z) || 1, ca = Math.max(-1, Math.min(1, (d.x * l.x + d.z * l.z) / dl / ll)), q = Math.acos(ca) / PI * (NA - 1), a = Math.min(NA - 2, q | 0), fa = q - a, cos = d.x * l.x + Math.max(d.y, 0) * l.y + d.z * l.z, pm = phaseM(Math.min(1, cos));
    for (let n = 0; n < 8; n++) { const W = k * (n & 1 ? fu : 1 - fu) * (n & 2 ? fv : 1 - fv) * (n & 4 ? fa : 1 - fa); if (!W) continue; const o = idx(i + (n & 1), j + (n >> 1 & 1), a + (n >> 2)) * 3; for (let c = 0; c < 3; c++) out[c] += W * (A[o + c] + B[o + c] * pm); }
    return out;
  };
  return { texA: tex(A), texB: tex(B), sunColor: (e, o) => row(sunT, e, o), cloudSun: (e, o) => row(sunTc, e, o), add, H, X, eOf };
}
