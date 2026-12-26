// Verification hors navigateur, en accelere : node src/life/check.mjs [heure=8] [graine=1] [minutes=10] [x,z du joueur, facultatif]
// Controle : voitures hors batiments, sur la route, sans chevauchement ni blocage > 60 s ; habitants hors batiments et jamais heurtes.
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
import { makeHeight } from '../core/height.js'; import { makeCollision } from '../core/collision.js'; import { makeTime } from '../core/time.js';
import { obbOverlap, obbDist, getLife } from './common.js'; import { setup } from './world.js'; import { PedSim } from './pedSim.js'; import { TrafficSim } from './trafficSim.js';
export function makeCtx(hour = 8) {
  const D = new URL('../../public/data/', import.meta.url), js = n => JSON.parse(fs.readFileSync(new URL(n + '.json', D))), bin = n => { const b = fs.readFileSync(new URL(n + '.bin', D)); return new Uint16Array(b.buffer, b.byteOffset, b.length / 2); };
  const data = Object.fromEntries(['meta', 'roads', 'buildings', 'water', 'vegetation', 'hedges', 'rail', 'osm', 'parkings'].map(n => [n, js(n)])), uniforms = { night: { value: 0 }, time: { value: 0 } };
  const ctx = { data, uniforms, modules: {}, events: new EventTarget(), params: new URLSearchParams(), ...makeHeight(data.meta, bin('terrain_core'), bin('terrain_far'), data.roads), collision: makeCollision(data.buildings), time: makeTime(data.meta, uniforms) };
  ctx.time.setHours(hour); return ctx;
}
export function run(hour, seed, minutes, pos) {
  const ctx = makeCtx(hour), L = getLife(ctx); L.visible = () => false; L.look = () => {}; if (pos) L.eye = { x: pos[0], z: pos[1], fx: 0, fz: -1, pitch: 0, cos: .5, low: true, range: 330 }; setup(ctx);
  const P = new PedSim(ctx, L, L.walk, { seed }), T = new TrafficSim(ctx, L, L.net, { seed }), dt = .05, at = ctx.collision.buildingAt;
  const roads = ctx.data.roads.filter(r => r.car), R = { heure: hour, graine: seed, voitures: T.cars.length, habitants: P.people.length, garees: L.parked.length, controles: 0, voitureBatiment: 0, voitureHorsRoute: 0, voituresChevauchees: 0, voitureGaree: 0, pietonBatiment: 0, pietonHeurte: 0, attenteMax: 0, retireesBloquees: 0 };
  const onRoad = c => { for (const r of roads) { const w = (r.width || 3) / 2 + 1; for (let i = 1; i < r.pts.length; i++) { const p = r.pts[i - 1], q = r.pts[i]; if (Math.abs(p[0] - c.x) > 12 || Math.abs(p[2] - c.z) > 12) continue; const dx = q[0] - p[0], dz = q[2] - p[2], t = Math.max(0, Math.min(1, ((c.x - p[0]) * dx + (c.z - p[2]) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(c.x - p[0] - dx * t, c.z - p[2] - dz * t) < w) return true; } } return false; };
  for (let i = 0; i < minutes * 60 / dt; i++) {
    T.step(dt); P.step(dt); if (i % 4) continue; const C = T.cars; R.controles++;
    for (let a = 0; a < C.length; a++) { const c = C[a]; for (let b = a + 1; b < C.length; b++) if (obbOverlap(c, C[b], -.03)) R.voituresChevauchees++;
      if ([-1, 0, 1].some(u => [-1, 1].some(w => at(c.x + c.ux * u * c.hl - c.uz * w * c.hw, c.z + c.uz * u * c.hl + c.ux * w * c.hw)))) R.voitureBatiment++;
      let g = false; L.parked.grid.near(c.x, c.z, 9, o => { if (obbOverlap(c, o, -.03)) g = true; }); if (g) R.voitureGaree++; if (i % 20 === 0 && !onRoad(c)) { R.voitureHorsRoute++; (R.ou ||= new Set()).add(`${c.type} ${Math.round(c.x / 5) * 5},${Math.round(c.z / 5) * 5}`); } }
    for (const p of P.people) { if (at(p.x, p.z)) R.pietonBatiment++; for (const c of C) if (Math.abs(c.x - p.x) < 9 && Math.abs(c.z - p.z) < 9 && obbDist(c, p.x, p.z) < .15) R.pietonHeurte++; }
  }
  R.attenteMax = +T.stats.maxWait.toFixed(1); R.retireesBloquees = T.stats.stuckRemoved; R.trajets = T.stats.spawned; R.traversees = P.stats.crossings; R.pontsRoute = ctx.data.roads.filter(r => r.bridge).length; if (pos) { const n = (A, d) => A.filter(q => Math.hypot(q.x - pos[0], q.z - pos[1]) < d).length; R.voituresA300m = n(T.cars, 300); R.habitantsA150m = n(P.people, 150); } if (R.ou) R.ou = [...R.ou].slice(0, 8); return R;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { const t = Date.now(), r = run(+(process.argv[2] ?? 8), +(process.argv[3] ?? 1), +(process.argv[4] ?? 10), process.argv[5]?.split(',').map(Number)); r.secondes = (Date.now() - t) / 1000; console.log(JSON.stringify(r)); process.exitCode = r.voitureBatiment + r.voitureHorsRoute + r.voituresChevauchees + r.voitureGaree + r.pietonBatiment + r.pietonHeurte > 0 || (!r.trajets && r.heure > 6) || r.attenteMax > 60 ? 1 : 0; }
