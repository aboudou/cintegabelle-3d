// Voitures garees : places et parkings OSM, puis bord de rue la ou la largeur le permet. Resultat : boites orientees fixes.
import { rng, Grid, segDist, inPoly, obbDist, obbOverlap, resample } from './common.js';

export function buildObstacles(ctx) {        // arbres, bancs, murets, clotures : a contourner (pietons) et a ne pas ecraser (stationnement)
  const pt = new Grid(8), sg = new Grid(8);
  for (const o of ctx.data.osm) { const t = o.tags;
    if (o.t === 'n' && (t.natural === 'tree' || t.amenity === 'bench' || t.amenity === 'recycling' || t.amenity === 'waste_basket' || t.barrier === 'bollard' || t.barrier === 'block' || t.historic || t.amenity === 'post_box' || t.man_made === 'street_cabinet' || t.amenity === 'public_bookcase' || t.leisure === 'picnic_table')) pt.add(o.pts[0][0], o.pts[0][1], { x: o.pts[0][0], z: o.pts[0][1], r: t.amenity === 'bench' || t.amenity === 'recycling' ? .8 : t.natural ? .35 : .3 });
    if (o.t === 'w' && (['wall', 'fence', 'retaining_wall', 'hedge'].includes(t.barrier))) addSegs(sg, o.pts);
  }
  for (const h of ctx.data.hedges) for (const r of h.rings) addSegs(sg, r);
  // objets reellement poses par les autres modules, s'ils sont charges avant nous
  for (const f of ctx.modules.furniture?.obstacles || []) pt.add(f.x, f.z, { x: f.x, z: f.z, r: Math.min(f.r, .8) }); for (const t of ctx.modules.vegetation?.trees || []) if (t.trunk) pt.add(t.x, t.z, { x: t.x, z: t.z, r: t.trunk + .05 });
  // eau : aretes rangees par bandes de 4 m (les contours de riviere ont des milliers de points)
  const bands = ctx.data.water.map(w => { const m = new Map(); let x0 = 1e9, x1 = -1e9; for (const r of w.rings) for (let i = 1; i < r.length; i++) { const p = r[i - 1], q = r[i]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); for (let k = Math.floor(Math.min(p[1], q[1]) / 4); k <= Math.floor(Math.max(p[1], q[1]) / 4); k++) (m.get(k) || m.set(k, []).get(k)).push([p, q]); } return { m, x0, x1 }; });
  const wet = (x, z) => bands.some(({ m, x0, x1 }) => { if (x < x0 || x > x1) return false; let c = false; for (const [p, q] of m.get(Math.floor(z / 4)) || []) if ((p[1] > z) !== (q[1] > z) && x < (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]) + p[0]) c = !c; return c; });
  const inWater = (x, z) => wet(x, z) && ctx.bridgeHeight(x, z) === null;
  return { pt, sg, inWater, hit(x, z, r) { let h = false; pt.near(x, z, r + 1, o => { if (Math.hypot(o.x - x, o.z - z) < o.r + r) h = true; }); if (!h) sg.near(x, z, r + 1, s => { if (segDist(x, z, s[0], s[1], s[2], s[3]) < r + .1) h = true; }); return h; } };
}
function addSegs(g, P) { for (let i = 1; i < P.length; i++) { const Q = resample([P[i - 1], P[i]], 4); for (let k = 1; k < Q.length; k++) g.add((Q[k][0] + Q[k - 1][0]) / 2, (Q[k][1] + Q[k - 1][1]) / 2, [Q[k - 1][0], Q[k - 1][1], Q[k][0], Q[k][1]]); } }

/** Voitures garees fixes (lieux connus d'apres photo ou vue aerienne). cap : degres, 0 = nord, 90 = est (sens du capot).
 *  Pour en ajouter : { x, z, cap, type, couleur }. type : micro, citadine, electrique, berline, break, crossover, suv, fourgon, ancienne. Posees sans test de place libre. */
export const FIXES = [
  { x: 147.2, z: -796.1, cap: 226, type: 'electrique', couleur: 0xf1f2f2 },      // bout d'allee, pignon nord-ouest, capot vers la rue
  { x: 143.1, z: -786.55, cap: 10, type: 'micro', couleur: 0x8c0d17 },          // bas de l'allee en beton
  { x: 141.55, z: -768.05, cap: 148, type: 'micro', couleur: 0x6d0d18 },        // place le long de la pelouse
  { x: 126.2, z: -783.9, cap: 36, type: 'citadine', couleur: 0x4c5863 },           // devant le garage en bois
  { x: 159.6, z: -772.6, cap: 200, type: 'suv', couleur: 0x15181c }, { x: 156.3, z: -770.4, cap: 128, type: 'suv', couleur: 0x7c1a20 },   // cour de la maison blanche
];
const GAB = { citadine: [3.9, 1.72], berline: [4.5, 1.8], suv: [4.42, 1.84], fourgon: [4.7, 1.9], electrique: [4.6, 1.84], micro: [3.63, 1.68], break: [4.6, 1.82], crossover: [4.18, 1.79], ancienne: [3.72, 1.61] };

export function buildParked(ctx, net, obst) {
  const rnd = rng(31550), { data, collision } = ctx, out = [], g = new Grid(8), line = new Grid(6);
  for (const r of data.roads) if (r.car) for (const p of resample(r.pts.map(p => [p[0], p[2]]), 1.5)) line.add(p[0], p[1], { x: p[0], z: p[1], w: r.width || 3 });
  const lane = new Grid(6); net.segs.forEach(s => s.P.forEach(p => lane.add(p[0], p[1], p))); net.swept.forEach(p => lane.add(p[0], p[1], p));
  const cross = data.osm.filter(o => /crossing|stop|give_way|bus_stop/.test(o.tags.highway || '')).map(o => ({ x: o.pts[0][0], z: o.pts[0][1], r: o.tags.highway === 'bus_stop' ? 9 : 5.5 }));
  const free = (o, m, lot) => {                     // la boite est-elle libre de tout ?
    if (lot === 'releve') {                          // place vue sur l'image : seuls comptent murs, voitures deja posees et trajectoires
      for (const i of [-1, 0, 1]) for (const j of [-1, 1]) if (collision.buildingAt(o.x + o.ux * i * o.hl - o.uz * j * o.hw, o.z + o.uz * i * o.hl + o.ux * j * o.hw)) return false;
      let k = true; lane.near(o.x, o.z, 7, p => { if (obbDist(o, p[0], p[1]) < 1.05) k = false; }); g.near(o.x, o.z, 7, q => { if (obbOverlap(o, q, .12)) k = false; }); return k; }
    for (let i = -2; i <= 2; i++) for (const j of [-1, 1]) { const a = i / 2 * (o.hl + m), b = j * (o.hw + m), x = o.x + o.ux * a - o.uz * b, z = o.z + o.uz * a + o.ux * b; if (collision.buildingAt(x, z) || obst.inWater(x, z)) return false; if (obst.hit(x, z, .15)) return false; }
    if (collision.buildingAt(o.x, o.z) || obst.hit(o.x, o.z, .9)) return false;
    let ok = true;
    line.near(o.x, o.z, 7, p => { if (obbDist(o, p.x, p.z) < (lot ? 1.25 : p.w / 2 - .12)) ok = false; });
    lane.near(o.x, o.z, 7, p => { if (obbDist(o, p[0], p[1]) < 1.22) ok = false; });
    if (!lot) for (const c of cross) if (obbDist(o, c.x, c.z) < c.r) ok = false;
    g.near(o.x, o.z, 7, q => { if (obbOverlap(o, q, .28)) ok = false; });
    const h = k => ctx.groundHeight(o.x + o.ux * k, o.z + o.uz * k), side = k => ctx.groundHeight(o.x - o.uz * k, o.z + o.ux * k);
    if (Math.abs(h(2) - h(-2)) > .6 || Math.abs(side(1) - side(-1)) > .3) ok = false;
    return ok;
  };
  const TY = ['citadine', 'citadine', 'citadine', 'crossover', 'crossover', 'crossover', 'suv', 'suv', 'berline', 'break', 'electrique', 'micro', 'fourgon', 'ancienne'].map(t => [t, ...GAB[t]]);
  const put = (x, z, ux, uz, m, lot) => { const t = TY[Math.floor(rnd() * TY.length)], o = { type: t[0], x, z, ux, uz, hl: t[1] / 2, hw: t[2] / 2, seed: rnd() }; if (Math.max(Math.abs(x), Math.abs(z)) > data.meta.coreHalf - 10 || !free(o, m, lot)) return false; g.add(x, z, o); out.push(o); return true; };
  // 0. voitures fixes
  for (const f of FIXES) { const a = f.cap * Math.PI / 180, o = { type: f.type, x: f.x, z: f.z, ux: Math.sin(a), uz: -Math.cos(a), hl: GAB[f.type][0] / 2, hw: GAB[f.type][1] / 2, seed: .5, couleur: f.couleur, fixe: true }; g.add(o.x, o.z, o); out.push(o); }
  // 0 bis. places relevees sur la vue aerienne : elles remplacent toute supposition alentour
  const real = (data.parkings || []).filter(s => !/bus|livraison/.test(s.type)).map(s => { const P = s.pts, a = [P[1][0] - P[0][0], P[1][1] - P[0][1]], b = [P[2][0] - P[1][0], P[2][1] - P[1][1]], la = Math.hypot(...a), lb = Math.hypot(...b); return { x: P.reduce((t, q) => t + q[0], 0) / 4, z: P.reduce((t, q) => t + q[1], 0) / 4, d: la > lb ? a : b, l: Math.max(la, lb), type: s.type }; });
  const surveyed = (x, z) => real.some(s => Math.abs(s.x - x) < 38 && Math.abs(s.z - z) < 38);
  for (const s of real) { const f = s.type === 'long' || rnd() < .6 ? 1 : -1; if (rnd() < .66) put(s.x + (rnd() - .5) * .2, s.z + (rnd() - .5) * .2, s.d[0] / s.l * f, s.d[1] / s.l * f, 0, 'releve'); }
  // 1. places tracees
  const spaces = data.osm.filter(o => o.t === 'w' && o.tags.amenity === 'parking_space');
  for (const s of spaces) { const P = s.pts, a = [P[1][0] - P[0][0], P[1][1] - P[0][1]], b = [P[2][0] - P[1][0], P[2][1] - P[1][1]], la = Math.hypot(...a), lb = Math.hypot(...b), d = la > lb ? a : b, l = Math.max(la, lb), f = rnd() < .5 ? 1 : -1;
    const cx = (P[0][0] + P[2][0]) / 2, cz = (P[0][1] + P[2][1]) / 2; if (real.some(q => Math.hypot(q.x - cx, q.z - cz) < 3)) continue; if (rnd() < (s.tags.parking_space ? .25 : .62)) put(cx + (rnd() - .5) * .2, cz + (rnd() - .5) * .2, d[0] / l * f, d[1] / l * f, .02, true); }
  // 2. parkings sans places tracees : rangees en bataille le long du plus grand cote
  for (const p of data.osm.filter(o => o.t === 'w' && o.tags.amenity === 'parking')) {
    const P = p.pts; if (real.some(q => inPoly(P, q.x, q.z))) continue; if (spaces.some(s => inPoly(P, s.pts[0][0], s.pts[0][1])) || P.length < 4) continue;
    let bi = 1, bl = 0; for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (l > bl) { bl = l; bi = i; } }
    const dx = (P[bi][0] - P[bi - 1][0]) / bl, dz = (P[bi][1] - P[bi - 1][1]) / bl, us = P.map(q => (q[0] - P[0][0]) * dx + (q[1] - P[0][1]) * dz), vs = P.map(q => -(q[0] - P[0][0]) * dz + (q[1] - P[0][1]) * dx);
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs); let row = 0;
    for (let v = v0 + 2.8; v < v1 - 2.2; v += row++ % 2 ? 5.2 : 11) for (let u = u0 + 1.6; u < u1 - 1.4; u += 2.55) {
      if (rnd() > .5) continue; const x = P[0][0] + u * dx - v * dz, z = P[0][1] + u * dz + v * dx, f = rnd() < .5 ? 1 : -1, ux = -dz * f, uz = dx * f;
      if ([[2.4, 1], [2.4, -1], [-2.4, 1], [-2.4, -1]].every(([a, b]) => inPoly(P, x + ux * a - uz * b, z + uz * a + ux * b))) put(x, z, ux, uz, .15, true);
    }
  }
  // 3. bord de rue
  for (const r of data.roads) {
    if (!r.car || !r.width || !r.urban || r.bridge || r.nature === 'Rond-point' || (r.width < 5 && !r.oneway)) continue;
    const P = resample(r.pts.map(p => [p[0], p[2]]), 1); if (P.length < 30) continue;
    for (const side of [1, -1]) { let on = false; for (let i = 11; i < P.length - 11; i += 6) {
      if (surveyed(P[i][0], P[i][1])) { on = false; continue; } if (rnd() < .4) on = rnd() < .42; if (!on || rnd() < .15) continue;
      const a = P[i - 2], b = P[i + 2], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, f = r.oneway ? r.oneway : side, off = side * (r.width / 2 + 1.05);
      put(P[i][0] - uz * off, P[i][1] + ux * off, ux * f, uz * f, .3, false);
    } }
  }
  out.grid = g; return out;
}
