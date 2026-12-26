// Roues : pneu sculpte, jante ajouree (voile decoupe dans une surface de revolution), disque, etrier. Axe = x, face exterieure vers +x.
import { Out, meshSurf, fdN, rev, rbox, rpoly, seg, rmin, rmax, min, max, abs, sin, cos, PI, lerp, clamp, ss, loft, atan2, hypot, curve, sqrt } from './geo.mjs';
import { REG } from '../../src/life/carRegions.js';
const smin = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); };
// dessins : distance signee de la matiere dans un secteur ; x lateral, y radial, en fraction du rayon de jante
const DES = {
  y5: { n: 5, f: (x, y) => { x = abs(x); return smin(seg(x, y, 0, .15, .02, .5) - .075, seg(x, y, .02, .48, .235, .98) - lerp(.05, .042, y), .05); } },
  dix: { n: 10, f: (x, y) => abs(x) - lerp(.052, .046, y) },
  turbine: { n: 8, f: (x, y) => { const c = .26 * (y - .25) ** 1.4 - .03; return abs(x - (y > .25 ? c : -.03)) - lerp(.06, .13, clamp((y - .2) / .8)); } },
  aero: { n: 5, f: (x, y) => { const h = max(abs(x - .06 * (y - .6)) - lerp(.03, .1, y), .46 - y); return -max(h, y - .9); }, lisse: 1 },
  double5: { n: 5, f: (x, y) => { x = abs(x); return min(seg(x, y, .055, .1, .15, 1) - .045, 1); } },
  fin: { n: 20, f: (x, y) => abs(x) - lerp(.024, .042, y) },
  tole: { n: 8, f: (x, y) => { const h = hypot((x) * 1, (y - .74) * .8) - .075; return -h; }, lisse: 1, tole: 1 },
  enjoliveur: { n: 7, f: (x, y) => { x = abs(x); return min(seg(x, y, 0, .1, .0, 1) - lerp(.12, .2, y), 1); }, lisse: 1 },
  six: { n: 6, f: (x, y) => smin(abs(x) - lerp(.1, .075, y), max(abs(abs(x) - .02) - .3 * (y - .55), .7 - y), .06) },
};
export function wheel({ R, w, rim = .67, designs = ['y5'], lod, gris }) {
  const o = new Out(), nr = lod.name, k = nr === 'near' ? 48 : nr === 'mid' ? 14 : nr === 'moy' ? 9 : 8, rr = R * rim, h = R - rr, hx = w / 2;
  // pneu
  const g = .006, tread = nr === 'near' ? [[-hx + .024, R - .0015], ...[-.3, -.1, .1, .3].flatMap(t => [[t * w - .006, R], [t * w - .0045, R - g], [t * w + .0045, R - g], [t * w + .006, R]]), [hx - .024, R - .0015]] : [[-hx + .024, R - .001], [hx - .024, R - .001]];
  const side = s => nr === 'near' ? [[s * (hx - .012), rr - .004], [s * (hx - .001), rr + h * .1], [s * (hx + .004), rr + h * .32], [s * (hx + .004), rr + h * .5], [s * (hx + .0025), rr + h * .53], [s * (hx + .001), rr + h * .7], [s * (hx - .008), rr + h * .9]] : nr !== 'low' ? [[s * (hx - .01), rr - .004], [s * (hx + .004), rr + h * .4], [s * (hx - .008), rr + h * .9]] : [[s * hx, rr]];
  o.soup(rev([...side(-1), ...tread, ...side(1).reverse()], k), REG.pneu, nr === 'near' ? 32 : 62);
  if (nr === 'low') { o.set({ v: 0 }); o.soup(rev([[hx - .004, rr + .002], [hx - .002, 1e-4]], k), REG.metal, 60); return o; }
  // tonneau
  o.soup(rev([[hx - .006, rr + .003], [hx - .001, rr - .004], [hx - .008, rr - .012], [hx - .035, rr - .017], [-hx + .02, rr - .03]], k), REG.jante, 40);
  // voile : meme construction pour chaque jeu, seul un des deux est affiche
  if (designs[0] === designs[1]) designs = [designs[0]]; designs.forEach((d, i) => { const D = DES[d], n = D.n, half = PI / n, src = new Out(), Rm = rr - .008, off = D.lisse ? .012 : .02, dish = curve([[0, off + .012], [.2, off + .012, .03], [.34, off + .03, .1], [.75, off + .012], [1, .008]]), P = (a, r) => ({ x: hx - dish(r / rr) + (D.lisse ? 0 : .003 * cos(a * n)), y: r * cos(a), z: r * sin(a), a, rr: r }), hub = .2;
    const f = q => { const x = q.rr * sin(q.a) / rr, y = q.rr * cos(q.a) / rr; let s = D.f(x, y); if (!D.lisse || D.n === 7) { s = smin(s, hypot(x, y) - hub, .06); s = smin(s, .945 - hypot(x, y), .04); } return s * rr; };
    const L = { name: nr, tol: nr === 'near' ? .0018 : .01, ang: nr === 'near' ? 30 : 60, eps: nr === 'near' ? .0014 : .006, hmin: nr === 'near' ? .01 : .04, hmax: nr === 'near' ? .09 : .3, walls: true, dec: nr === 'near' ? { tol: .0012, tolB: .0007, ang: 5 } : { tol: .02, tolB: nr === 'moy' ? .022 : .012, ang: 50 } }, dk = i ? REG.janteN : REG.jante;
    meshSurf({ P, N: fdN(P, 5e-4), us: nr === 'near' ? [-half, -half / 2, 0, half / 2, half] : [-half, 0, half], vs: nr === 'near' ? [.012, .06, .1, .16, .21, Rm] : [.012, .07, .14, Rm], cuts: [f, q => q.rr - .034, ...(nr === 'near' && !D.tole ? [q => hypot(q.rr * sin(q.a - half * 0), q.rr * cos(q.a) - .058) - .0085] : [])], cls: q => { if (f(q) > 0) return 'trou'; if (q.rr < .034) return 'cache'; if (nr === 'near' && !D.tole && hypot(q.rr * sin(q.a), q.rr * cos(q.a) - .058) < .0085) return 'ecrou'; return 'voile'; }, look: { trou: { hole: true, lip: D.lisse ? .012 : .03, lipId: D.lisse ? REG.janteN : dk }, voile: { id: gris ? REG.metal : D.tole ? REG.janteN : i && D.lisse ? REG.jante : REG.jante, depth: 0 }, cache: { id: REG.noir, depth: -.002 }, ecrou: { id: REG.metal, depth: .008, skirt: REG.noir } }, lod: L, out: src, glass: src });
    o.set({ v: designs.length > 1 ? i + 1 : 0 }); for (let q = 0; q < n; q++) { const a = q * 2 * half, c = cos(a), s = sin(a), rt = p => [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; o.copy(src, rt, rt); } o.soup(rev([[hx - dish(0) + .002, .012], [hx - dish(0) + .003, 1e-4]], 16), REG.noir, 40); });
  o.set({ v: 0 }); const xd = -.0; if (nr !== 'near') { o.soup(rev([[xd + .012, rr * .8], [xd + .012, .001]], k), REG.disque, 30); return o; } o.soup(rev([[xd - .012, rr * .8], [xd + .012, rr * .8], [xd + .012, rr * .42], [xd + .035, rr * .38], [xd + .035, 1e-3]], k), REG.disque, 30); o.soup(rev([[xd - .012, rr * .3], [xd - .012, rr * .8]], k), REG.disque, 30); return o;
}
/** etrier : ne tourne pas avec la roue */
export function caliper(R, rim, front) { const rr = R * rim, T = [], a0 = front ? .1 : PI - .1, R0 = rr * .52, R1 = rr * .88; const sec = a => { const c = cos(a), s = sin(a), p = (x, r) => [x, r * s, r * c]; return [p(.045, R0), p(.05, (R0 + R1) / 2), p(.042, R1 - .006), p(.03, R1), p(-.03, R1), p(-.04, R1 - .01), p(-.04, R0)]; }; const A = Array.from({ length: 7 }, (_, i) => a0 - .55 + i / 6 * 1.1); T.push(...loft(A.map(sec), { caps: true, flip: true })); return T; }
