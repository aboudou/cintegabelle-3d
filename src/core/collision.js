// Collisions 2D contre les emprises de batiments (hachage spatial 10 m).
/** emprises qui comptent un auvent ouvert : sommets a ignorer au sol (mairie, cote cour) ; ses piliers sont ajoutes par buildings_ecole.js */
const AUVENTS = { BATIMENT0000000348056471: [1, 2] };
export function makeCollision(buildings) {
  const S = 10, cells = new Map(), key = (i, j) => i * 4096 + j, put = (i, j, v) => { const k = key(i, j); (cells.get(k) || cells.set(k, { e: [], b: [] }).get(k))[v.length ? 'e' : 'b'].push(v); };
  const add = list => { for (const b of list) {
    const xs = b.ring.map(p => p[0]), zs = b.ring.map(p => p[1]);
    for (let i = Math.floor(Math.min(...xs) / S); i <= Math.floor(Math.max(...xs) / S); i++) for (let j = Math.floor(Math.min(...zs) / S); j <= Math.floor(Math.max(...zs) / S); j++) put(i, j, b);
    for (const r of [b.ring, ...b.holes]) r.forEach((p, n) => { const q = r[(n + 1) % r.length], e = [p[0], p[1], q[0], q[1]];
      for (let i = Math.floor((Math.min(p[0], q[0]) - 1) / S); i <= Math.floor((Math.max(p[0], q[0]) + 1) / S); i++) for (let j = Math.floor((Math.min(p[1], q[1]) - 1) / S); j <= Math.floor((Math.max(p[1], q[1]) + 1) / S); j++) put(i, j, e); });
  } };
  add(buildings.map(b => AUVENTS[b.id] ? Object.assign(Object.create(b), { ring: b.ring.filter((_, i) => !AUVENTS[b.id].includes(i)), plein: b }) : b));
  const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const at = (x, z) => cells.get(key(Math.floor(x / S), Math.floor(z / S)));
  const buildingAt = (x, z) => { const b = at(x, z)?.b.find(b => inRing(b.ring, x, z) && !b.holes.some(h => inRing(h, x, z))); return b?.plein || b || null; };
  /** repousse un cercle de rayon r (< 1 m) hors des murs ; renvoie [x,z] */
  const resolve = (x, z, r) => { for (let k = 0; k < 3; k++) for (const [ax, az, bx, bz] of at(x, z)?.e || []) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), ex = x - ax - dx * t, ez = z - az - dz * t, d = Math.hypot(ex, ez);
      if (d < r && d > 1e-6) { x += ex / d * (r - d); z += ez / d * (r - d); } } return [x, z]; };
  return { buildingAt, resolve, add };   // add([{ id, ring, holes:[], h }]) : murs, clotures... a appeler avant la creation du joueur
}
