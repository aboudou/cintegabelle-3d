// Points de vue : ou se placer, et vers ou regarder, pour bien voir un lieu.
import { fold } from './names.js';
export function makeVisits(ctx) {
  const { data, collision } = ctx, P = ctx.modules.player, toward = (x, z, tx, tz) => Math.atan2(tx - x, z - tz);
  /** distance libre (m) depuis (x, z) dans la direction yaw */
  const openness = (x, z, yaw, max = 60) => { for (let d = 1; d < max; d += 1) if (collision.buildingAt(x + Math.sin(yaw) * d, z - Math.cos(yaw) * d)) return d; return max; };
  const roadAt = (x, z, max = 1e9) => { let b = null, bd = max; for (const r of data.roads) for (let i = 1; i < r.pts.length; i++) { const p = r.pts[i - 1], q = r.pts[i], dx = q[0] - p[0], dz = q[2] - p[2], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - p[0] - dx * t, z - p[2] - dz * t); if (d < bd) { bd = d; b = { r, d, yaw: Math.atan2(dx, -dz) }; } } return b; };
  /** cap agreable en arrivant quelque part : le long de la rue, du cote le plus degage */
  const yawAt = (x, z) => { const r = roadAt(x, z, 14); const c = r ? [r.yaw, r.yaw + Math.PI] : Array.from({ length: 12 }, (_, i) => i * Math.PI / 6); return c.map(y => [y, openness(x, z, y)]).sort((a, b) => b[1] - a[1])[0][0]; };
  /** meilleur point de vue depuis une rue, a environ `want` metres, sans batiment devant */
  const viewOf = (tx, tz, want = 20) => {
    const own = collision.buildingAt(tx, tz); let best = null, bs = 1e9;
    for (const r of data.roads) for (const p of r.pts) { const x = p[0], z = p[2], d = Math.hypot(tx - x, tz - z); if (d < 5 || d > want * 2.5 + 15 || !P.nav.reachable(x, z)) continue;
      const a = toward(x, z, tx, tz); let hit = d, bad = false; for (let q = .5; q < d; q += .7) { const b = collision.buildingAt(x + Math.sin(a) * q, z - Math.cos(a) * q); if (b) { if (b === own) hit = q; else if (!own || q < d - 4) bad = true; break; } }
      const s = Math.abs(hit - want) + (bad ? 200 : 0) + (hit < 5 ? 30 : 0); if (s < bs) { bs = s; best = [x, z]; } }
    const [x, z] = best && bs < 200 ? best : P.nav.nearest(tx, tz); return { x, z, yaw: toward(x, z, tx, tz) };
  };
  // Enseignes posees par le module batiments : on se place face a la bonne facade
  const SIGN = [[/^(la )?mairie/i, 'MAIRIE'], [/boulangerie/i, 'BOULANGERIE'], [/boucherie/i, 'BOUCHERIE'], [/pharmacie/i, 'PHARMACIE'], [/sup.rette/i, 'ALIMENTATION'], [/coiffure/i, 'COIFFURE'], [/cr.dit agricole/i, 'BANQUE'], [/poste/i, 'LA POSTE'], [/gendarmerie/i, 'GENDARMERIE'], [/pompiers/i, 'CENTRE DE SECOURS'], [/coll.ge/i, 'COLLÈGE'], [/maternelle/i, 'ÉCOLE MATERNELLE'], [/^.cole .l.mentaire|calandreta/i, 'ÉCOLE'], [/g.rard/i, 'GÉRARD'], [/f.tes/i, 'SALLE DES FÊTES']];
  const facing = (name, x, z) => {
    const w = SIGN.find(q => q[0].test(name))?.[1]; if (!w) return null; let s = null, bd = 60; for (const q of ctx.modules.buildings?.shops || []) { const d = Math.hypot(q.x - x, q.z - z); if ((q.name === w || w === 'GÉRARD' && q.name?.includes(w)) && d < bd) { bd = d; s = q; } } if (!s) return null;
    for (const d of [14, 12, 10, 8, 6.5, 5, 3.8]) { const a = s.x + s.nx * d, b = s.z + s.nz * d; if (!P.nav.reachable(a, b)) continue; let free = true; for (let q = .8; q < d; q += .5) if (collision.buildingAt(s.x + s.nx * q, s.z + s.nz * q)) { free = false; break; } if (!free) continue;
      const [px, pz] = P.nav.nearest(a, b); if (Math.hypot(px - a, pz - b) < 3) return { x: px, z: pz, yaw: toward(px, pz, s.x, s.z), pitch: Math.min(.25, Math.max(-.1, Math.atan2(s.y - ctx.surfaceHeight(px, pz) - 1.7, d) * .6)) }; } return null;
  };
  const LIST = [
    { name: 'La mairie', at: [-66, -186], want: 17, pitch: .1 }, { name: 'L’église Notre-Dame', go: [-18.1, -35.6], face: [-11.5, -69.5], pitch: .5 }, { name: 'La boulangerie', go: [-57, -180], face: [-51.8, -169.1] },
    { name: 'Le pont sur l’Ariège', go: [117, 175.4], face: [20, 60], pitch: .06 }, { name: 'La berge, au pied du pont', go: [119, 150], face: [76, 141], pitch: .06 }, { name: 'La gare et son TER', go: [-972, 794], face: [-1005, 745], pitch: .03 }, { name: 'Le moulin du Calvaire', go: [32, -29], face: [41.7, -40], pitch: .12 },
    { name: 'La table d’orientation', go: [72, 21], face: [160, 150], pitch: -.08 }, { name: 'Le monument aux morts', at: [-95.8, -142.2], want: 14 }, { name: 'Le parc Rivals', go: [-186, 31] }];
  const resolve = v => {
    const c = v.at || v.face, f = facing(v.name, c?.[0], c?.[1]); if (f) return f;
    if (v.go) { const [x, z] = P.nav.nearest(...v.go); return { x, z, yaw: v.face ? toward(x, z, ...v.face) : yawAt(x, z), pitch: v.pitch }; }
    return { ...viewOf(...v.at, v.want), pitch: v.pitch };
  };
  return { LIST, resolve, viewSpot: s => { const v = LIST.find(q => fold(q.name).includes(fold(s.name))); return v ? resolve(v) : facing(s.name, s.x, s.z) || { ...viewOf(s.x, s.z, 15), pitch: .05 }; }, yawAt, roadAt };
}
