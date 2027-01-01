// Trottoirs au pied d'un mur de soutenement : la grille de 2 m melange le niveau du jardin et celui de la rue, et le trottoir gondole.
// Les noeuds cote jardin dont une maille touche le trottoir sont mis au niveau de la rue ; le remblai de walls.js tient le jardin derriere le mur.
// preparer() est appele par main.js avant toute lecture d'altitude, suivre() par le module Sol sur les trottoirs et marquages deja poses sur l'ancienne grille.
const ST = 2;
/** mur : ligne [x, z] au dos du trottoir ; rue : +1 si la rue est a droite de la ligne en la suivant, -1 a gauche ; noeuds : [x, z, altitude], prolongement du profil de la rue */
export const LIEUX = [
  { nom: 'rue Escoussieres, mur est', mur: [[-45.69, 75], [-39.93, 87.24], [-36.4, 92.4]], rue: 1,
    noeuds: [[-44, 76, 13.47], [-42, 76, 13.44], [-44, 78, 13.39], [-42, 78, 13.35], [-42, 80, 13.25], [-42, 82, 13.16], [-40, 82, 13.12], [-38, 86, 12.86], [-36, 88, 12.69]] }];
const cle = (x, z) => x + ',' + z;
for (const l of LIEUX) { l.ecart = new Map(); const xs = l.noeuds.map(n => n[0]), zs = l.noeuds.map(n => n[1]); l.boite = [Math.min(...xs) - ST, Math.max(...xs) + ST, Math.min(...zs) - ST, Math.max(...zs) + ST]; }
export function preparer(ctx) {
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
