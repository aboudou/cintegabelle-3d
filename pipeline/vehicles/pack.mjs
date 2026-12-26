// Ecriture compacte des maillages (lue par src/life/carModels.js).
const oct = v => Math.max(-127, Math.min(127, Math.round(v * 127)));
/** ordonne les triangles pour le cache de sommets (balayage simple) et supprime les sommets inutiles ; ecrit positions 16 bits, normales 8 bits, attributs */
export function pack(o, ao, Q = 5000) {
  const map = new Int32Array(o.r.length).fill(-1), I = []; let n = 0; for (const i of o.i) { if (map[i] < 0) map[i] = n++; I.push(map[i]); } const P = new Int16Array(n * 3), N = new Int8Array(n * 4), A = new Uint8Array(n * 4), D = new Uint16Array(n); for (let i = 0; i < map.length; i++) { const k = map[i]; if (k < 0) continue; for (let c = 0; c < 3; c++) { P[k * 3 + c] = Math.round(o.p[i * 3 + c] * Q); N[k * 4 + c] = oct(o.n[i * 3 + c]); } A[k * 4] = o.r[i]; A[k * 4 + 1] = o.w[i]; A[k * 4 + 2] = o.v[i]; A[k * 4 + 3] = Math.round((ao ? ao[i] : 1) * 255); D[k] = Math.round(Math.max(0, Math.min(1, o.g[i])) * 65535); }
  const big = n > 65535, idx = big ? new Uint32Array(I) : new Uint16Array(I); return { n, t: I.length / 3, big, bufs: [P, N, A, D, idx] };
}
