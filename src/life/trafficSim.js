// Simulation de la circulation (sans rendu). Chaque vehicule suit un itineraire portail -> portail.
import { rng, clamp, wrap, resample, obbDist, obbOverlap, curve, pick } from './common.js';
import { route } from './network.js';
import { CY } from '../cyber/etat.js';

export const TYPES = {   // longueur, largeur, hauteur, porte-a-faux avant, empattement, vitesse max (m/s), acceleration
  berline: { len: 4.5, w: 1.8, fo: .88, wb: 2.68, vmax: 30, a: 1.7 }, citadine: { len: 3.9, w: 1.72, fo: .76, wb: 2.48, vmax: 30, a: 1.6 }, suv: { len: 4.42, w: 1.84, fo: .86, wb: 2.68, vmax: 30, a: 1.6 },
  micro: { len: 3.63, w: 1.68, fo: .7, wb: 2.32, vmax: 30, a: 1.6 }, break: { len: 4.6, w: 1.82, fo: .9, wb: 2.7, vmax: 30, a: 1.6 }, crossover: { len: 4.18, w: 1.79, fo: .83, wb: 2.6, vmax: 30, a: 1.6 }, ancienne: { len: 3.72, w: 1.61, fo: .74, wb: 2.42, vmax: 27, a: 1.4 },
  fourgon: { len: 4.7, w: 1.9, fo: .88, wb: 2.9, vmax: 27, a: 1.3 }, electrique: { len: 4.6, w: 1.84, fo: .84, wb: 2.86, vmax: 30, a: 1.7 }, tracteur: { len: 4.1, w: 2.0, fo: .75, wb: 2.45, vmax: 7.2, a: .8 }, bus: { len: 9.2, w: 2.4, fo: 2.1, wb: 4.5, vmax: 22, a: .9 }, velo: { len: 1.75, w: .5, fo: .33, wb: 1.06, vmax: 4.8, a: .8 },
};
const DENS = [[0, .1], [4.5, .05], [6, .3], [7.3, .8], [8, 1], [8.8, .85], [10, .65], [12, .8], [14, .65], [16.3, .8], [17.3, 1], [18.6, 1], [20, .55], [21.5, .3], [23, .16], [24, .1]];
const AROUND = 480, LAT_A = 2.0, BR = 1.7, S0 = 1.7, T = 1.15;

export class TrafficSim {
  constructor(ctx, life, net, opts = {}) {
    Object.assign(this, { ctx, life, net }); this.rnd = rng(opts.seed || 7); this.cars = []; this.max = 32; this.density = 1; this.id = 1; this.acc = 0; this.stats = { spawned: 0, removed: 0, stuckRemoved: 0, maxWait: 0 };
    // passages pietons -> position sur chaque segment
    life.crossings.forEach(c => { c.on = 0; c.wait = 0; });
    for (const s of net.segs) { s.cross = []; for (const c of life.crossings) { let b = 2.6, k = -1; s.P.forEach((p, i) => { const d = Math.hypot(p[0] - c.x, p[1] - c.z); if (d < b) { b = d; k = i; } }); if (k >= 0) s.cross.push({ c, s: s.len * k / (s.P.length - 1) }); } }
    life.look(); this.fill(true);
  }
  target() { return Math.round(this.max * this.density * (CY.on ? .9 : curve(DENS, this.ctx.time.hours))); }   // en 2077 la ville ne dort pas
  fill(initial) { for (let k = 0, n = this.target(); k < n * 6 && this.cars.length < n; k++) this.spawn(true, initial); }

  choose() {
    const h = CY.on ? 12 : this.ctx.time.hours, r = this.rnd(), has = t => this.cars.filter(c => c.type === t).length;
    if (r < .06 && h > 7.5 && h < 19.5 && !has('tracteur')) return 'tracteur'; if (r > .94 && h > 6.4 && h < 20.5 && !has('bus')) return 'bus'; if (r > .84 && r < .92 && h > 7 && h < 20 && has('velo') < 2) return 'velo';
    return pick(this.rnd, ['citadine', 'citadine', 'crossover', 'crossover', 'suv', 'berline', 'break', 'electrique', 'micro', 'fourgon', 'fourgon', 'ancienne']);
  }
  plan(type) {                             // entree -> (etape) -> sortie
    const { net, rnd } = this, wide = type === 'bus', e = pick(rnd, net.entries); if (!e) return null;
    const exits = net.exits.filter(l => l.link !== e.link); let R = null;
    if (!wide && rnd() < .75) { const E = this.life.eye, near = l => { if (!E) return false; const m = l.P[l.P.length >> 1]; return Math.hypot(m[0] - E.x, m[1] - E.z) < 170; }, vias = net.lanes.filter(l => l.next.length && l !== e && !net.entries.includes(l)), close = vias.filter(near), via = pick(rnd, close.length && rnd() < .7 ? close : vias), x = pick(rnd, exits), A = route(net, e, l => l === via, rnd), B = A && route(net, via, l => l === x, rnd); if (B) R = A.concat(B.slice(1)); }
    if (!R) { const x = pick(rnd, exits); R = route(net, e, l => l === x, rnd, { wide }) || (wide ? route(net, e, l => exits.includes(l), rnd, { wide }) : null); }
    return R;
  }
  spawn(mid, initial) {
    const type = this.choose(), R = this.plan(type); if (!R) return false; const T0 = TYPES[type], rnd = this.rnd;
    const start = [], P = []; let s = 0; for (const g of R) { start.push(s); s += g.len; for (let i = P.length ? 1 : 0; i < g.P.length; i++) P.push(g.P[i]); }
    const Q = resample(P, .8), n = Q.length, ds = s / (n - 1), px = new Float32Array(n), pz = new Float32Array(n), vl = new Float32Array(n); Q.forEach((q, i) => { px[i] = q[0]; pz[i] = q[1]; });
    for (let i = 0, k = 0; i < n; i++) { const si = i * ds; while (k < R.length - 1 && start[k + 1] <= si) k++; const g = R[k], a = g.vmax[Math.min(g.vmax.length - 1, Math.round((si - start[k]) / (g.len || 1) * (g.vmax.length - 1)))];
      const u = Math.max(0, i - 3), w = Math.min(n - 1, i + 3), h1 = Math.atan2(pz[i] - pz[u], px[i] - px[u]), h2 = Math.atan2(pz[w] - pz[i], px[w] - px[i]), kap = i > 2 && i < n - 3 ? Math.abs(wrap(h2 - h1)) / (3 * ds) : 0; vl[i] = Math.min(a, T0.vmax, Math.max(1.8, Math.sqrt(LAT_A * (type === 'bus' ? .6 : 1) / Math.max(kap, 1e-4)))); }
    for (let i = n - 2; i >= 0; i--) vl[i] = Math.min(vl[i], Math.sqrt(vl[i + 1] ** 2 + 2 * BR * .8 * ds));
    const c = { id: this.id++, type, T: T0, R, start, px, pz, vl, ds, total: s, len: T0.len, length: T0.len, hl: T0.len / 2, hw: T0.w / 2, s: 0, v: 0, speed: 0, dist: rnd() * 9, seg: 0, held: new Set(), wait: 0, blockedBy: null, steer: 0, brake: 0, ind: 0, seed: rnd(), aggr: .88 + rnd() * .22, x: 0, z: 0, ux: 1, uz: 0, heading: 0, stopped: -1, cross: [] };
    R.forEach((g, i) => g.cross.forEach(q => { const sc = start[i] + q.s; const last = c.cross[c.cross.length - 1]; if (!(last && last.c === q.c && sc - last.s < 8)) c.cross.push({ c: q.c, s: sc }); }));
    let s0 = c.len + .5;
    if (mid) { const L = []; R.forEach((g, i) => { if (g.kind === 'lane' && g.len > c.len + 8) L.push(i); }); const E = this.life.eye; const i = pick(rnd, L); if (i === undefined) return false; s0 = start[i] + c.len + 1 + rnd() * (R[i].len - c.len - 6); if (E?.low) { const q = this.at(c, s0); if (Math.hypot(q[0] - E.x, q[1] - E.z) > AROUND && rnd() < .85) return false; } }
    c.s = s0; while (c.seg < R.length - 1 && start[c.seg + 1] <= s0) c.seg++; this.pose(c);
    if (!initial && this.life.visible(c.x, c.z)) return false;
    if (this.life.player.on && Math.hypot(c.x - this.life.player.x, c.z - this.life.player.z) < 25) return false;
    for (const o of this.cars) if (Math.hypot(o.x - c.x, o.z - c.z) < o.hl + c.hl + 9) return false;
    c.v = this.lim(c) * .8; this.cars.push(c); this.stats.spawned++; return true;
  }
  lim(c) { return c.vl[clamp(Math.floor(c.s / c.ds), 0, c.vl.length - 1)] * (c.type === 'velo' ? 1 : c.aggr); }
  at(c, s) { const u = clamp(s / c.ds, 0, c.px.length - 1.001), i = u | 0, t = u - i; return [c.px[i] + (c.px[i + 1] - c.px[i]) * t, c.pz[i] + (c.pz[i + 1] - c.pz[i]) * t]; }
  pose(c) {
    const { fo, wb } = c.T, f = this.at(c, c.s - fo), r = this.at(c, c.s - fo - wb); let ux = f[0] - r[0], uz = f[1] - r[1]; const m = Math.hypot(ux, uz) || 1; ux /= m; uz /= m;
    const k = wb + fo - c.len / 2; c.x = r[0] + ux * k; c.z = r[1] + uz * k; c.ux = ux; c.uz = uz; c.heading = Math.atan2(ux, -uz);
    const a = this.at(c, c.s - fo - .6), b = this.at(c, c.s - fo + .8), st = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(uz, ux); c.steerT = clamp(wrap(st), -.62, .62);
  }
  remove(c) { this.cars.splice(this.cars.indexOf(c), 1); c.gone = true; this.stats.removed++; }

  /** autorisation d'engagement dans le raccord R[k] */
  grant(c, k) {
    const chain = [c.R[k]]; let j = k; while (j + 2 < c.R.length && c.R[j + 1].len < c.len + 2.5) { j += 2; chain.push(c.R[j]); }
    const big = c.type === 'bus', clash = (x, h, o) => x.conf.has(h) || (big && x.confW.has(h)) || (o.type === 'bus' && h.confW.has(x)), me = c.R[k - 1], dest = c.R[j + 1]; let room = 1e9, coming = 0;
    for (const o of this.cars) {
      if (o === c) continue;
      // seule la premiere voiture de la file peut reserver le carrefour
      if (o.R[o.seg] === me && ![...o.held].some(h => h.from === me) && (c.seg !== k - 1 || o.s - o.start[o.seg] > c.s - c.start[c.seg])) return (c.blockedBy = o, false);
      for (const h of o.held) if (!chain.includes(h) && chain.some(x => clash(x, h, o))) return (c.blockedBy = o, false);
      // place a la sortie
      const oi = o.R.indexOf(dest, Math.max(0, o.seg - 2)); if (oi >= 0) { const rear = o.s - o.len - o.start[oi]; if (o.seg === oi || (o.seg > oi && rear < dest.len)) room = Math.min(room, Math.max(0, rear) + o.v * 1.3); else if (o.seg < oi && [...o.held].some(h => h.to === dest)) coming += o.len + 2; }
    }
    if (coming + c.len + 1.4 > room) return (c.blockedBy = 'sortie', false);
    if (me.stop && c.stopped !== k) return (c.blockedBy = 'stop', false);
    // politesse : qui attend depuis longtemps passe avant les nouveaux arrivants
    for (const o of this.cars) if (o !== c && o.wait > 6 && o.wait > c.wait && o.want && o.blockedBy !== 'sortie' && o.want !== chain[0] && chain.some(x => clash(x, o.want, o))) return (c.blockedBy = o, false);
    if (c.wait < 6) for (const o of this.cars) {
      if (o === c || o.wait > 3.5) continue; const ok = o.seg % 2 ? o.seg + 2 : o.seg + 1; if (ok >= o.R.length) continue; const oc = o.R[ok]; if (o.held.has(oc) || !chain.some(x => clash(x, oc, o))) continue;
      const ol = o.R[ok - 1], d = o.start[ok] - o.s; if (d / Math.max(o.v, 2.5) > 3.6 + c.len / 5) continue;
      let prio = ol.rank < me.rank; if (ol.rank === me.rank) { const A = me.P[me.P.length - 1], B = me.P[Math.max(0, me.P.length - 3)], C = ol.P[ol.P.length - 1], D = ol.P[Math.max(0, ol.P.length - 3)], ax = A[0] - B[0], az = A[1] - B[1], bx = C[0] - D[0], bz = C[1] - D[1], r = (-az * bx + ax * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1); prio = r < -.35 || (Math.abs(r) <= .35 && chain[0].turn < -.5 && oc.turn >= -.5); }
      if (prio) return (c.blockedBy = o, false);
    }
    chain.forEach(x => c.held.add(x)); return true;
  }
  step(dt) {
    const { cars, life } = this, P = life.player; life.vehicles = cars; life.look?.();
    this.acc += dt; if (this.acc > .35) { this.acc = 0; const n = this.target(); if (cars.length < n) for (let k = 0; k < 3 && !this.spawn(!!life.eye?.low || n - cars.length > 3 || this.rnd() < .25); k++); else if (cars.length > n) { const c = cars[Math.floor(this.rnd() * cars.length)]; if (!life.visible(c.x, c.z)) this.remove(c); } }
    for (const c of cars) {
      const v = c.v, brakeD = v * v / (2 * BR), look = brakeD + v * T + 7; let acc = c.T.a * (1 - Math.pow(v / Math.max(.5, this.lim(c)), 4)), gapMin = 1e9; const lim = this.lim(c);
      if (v > lim) acc = Math.max(-3, (lim - v) * 1.6); c.blockedBy = null; c.want = null; let why = null;
      const obstacle = (gap, vo, s0, w) => { const st = s0 + Math.max(0, v * T * (vo > .1 ? 1 : .55) + v * (v - vo) / (2 * Math.sqrt(c.T.a * 2.2))), a = c.T.a * (1 - (st / Math.max(gap, .05)) ** 2) ; if (a < acc) { acc = a; why = w; } if (vo < .2) gapMin = Math.min(gapMin, gap - s0 * .35); else gapMin = Math.min(gapMin, gap + vo * dt - .3); };
      // carrefours
      for (let k = c.seg % 2 ? c.seg : c.seg + 1; k < c.R.length; k += 2) { const d = c.start[k] - c.s; if (d > look) break; const g = c.R[k]; if (c.held.has(g)) continue; if (d < -.3 && k === c.seg) { c.held.add(g); continue; }
        const h = d - c.R[k - 1].hold; if (c.R[k - 1].stop && h < 1.6 && v < .35) c.stopped = k; if (!this.grant(c, k)) { if (h < 3) c.want = g; obstacle(Math.max(h, .02), 0, .5, c.blockedBy); break; } }
      // passages pietons
      for (const q of c.cross) { const d = q.s - 2.3 - c.s; if (d < -.9 || d > look) continue; if (q.c.on > 0 || (q.c.wait > 0 && d > v * v / 5 && c.wait < 5)) { obstacle(Math.max(d, .02), 0, .4, 'passage'); break; } }
      // vehicules, joueur et pietons dans le couloir balaye
      const M = c.hw + .22; let near = null;
      for (const o of cars) if (o !== c && Math.abs(o.x - c.x) < look + 8 && Math.abs(o.z - c.z) < look + 8) (near || (near = [])).push(o);
      const ppl = []; for (const p of life.people) if (Math.abs(p.x - c.x) < 14 && Math.abs(p.z - c.z) < 14 && !p.off) ppl.push(p);
      const pl = P.on && Math.hypot(P.x - c.x, P.z - c.z) < 26;
      if (near || pl || ppl.length) scan: for (let d = .3; d < look; d += d < 12 ? .8 : 1.8) {
        const [x, z] = this.at(c, c.s + d);
        if (near) for (const o of near) if (obbDist(o, x, z) < M) { if (o.yieldTo === c.id) continue; const vo = Math.max(0, o.v * (o.ux * c.ux + o.uz * c.uz)); obstacle(Math.max(.03, d - .25), vo, S0, o); break scan; }
        if (pl && Math.hypot(P.x - x, P.z - z) < c.hw + .65) { obstacle(Math.max(.03, d - .6), 0, 1.6, 'joueur'); break; }
        if (d < 12) for (const p of ppl) if (Math.hypot(p.x - x, p.z - z) < c.hw + .3) { obstacle(Math.max(.03, d - .4), 0, 1.2, 'pieton'); break scan; }
      }
      // gros gabarits : l'arriere coupe les virages, on attend qu'un pieton trop proche soit passe
      if (c.len > 6) for (const p of ppl) if (obbDist(c, p.x, p.z) < .5) { obstacle(.02, 0, .5, 'pieton'); break; }
      c.why = why; acc = clamp(acc, -7.5, c.T.a);
      let nv = Math.max(0, v + acc * dt), mv = Math.min((v + nv) / 2 * dt, Math.max(0, gapMin)); if (mv < (v + nv) / 2 * dt - 1e-6) nv = Math.min(nv, mv / dt);
      if (nv < .05 && acc < 0) { nv = 0; mv = 0; }
      c.brake = acc < -.55 || nv < .15 ? 1 : 0; c.v = c.speed = nv; c.s += mv; c.dist += mv;
      while (c.seg < c.R.length - 1 && c.start[c.seg + 1] <= c.s) c.seg++;
      for (const h of c.held) { const i = c.R.indexOf(h, Math.max(0, c.seg - 4)); if (i < 0 || c.s - c.len > c.start[i] + h.len + .2) c.held.delete(h); }
      this.pose(c); c.steer += (c.steerT - c.steer) * Math.min(1, dt * 7);
      c.ind = 0; const nk = c.seg % 2 ? c.seg : c.seg + 1; if (nk < c.R.length && c.start[nk] - c.s < 28 && Math.abs(c.R[nk].turn) > .5) c.ind = Math.sign(c.R[nk].turn);
      if (nv < .1) { if (why !== 'joueur') c.wait += dt; } else if (nv > .6) c.wait = 0; this.stats.maxWait = Math.max(this.stats.maxWait, c.wait);
      // tres loin du joueur, hors de vue et s'eloignant : la voiture est reprise pour entretenir la circulation du bourg
      const E = life.eye; if (E?.low) { const dx = c.x - E.x, dz = c.z - E.z; if (Math.hypot(dx, dz) > AROUND + 130 && dx * c.ux + dz * c.uz > 0 && !life.visible(c.x, c.z)) { c.dead = true; continue; } }
      // fin de trajet et deblocage, toujours hors de la vue
      if (c.s > c.total - 1.5) { c.endT = (c.endT || 0) + dt; if (!life.visible(c.x, c.z) || c.endT > 15) c.dead = true; }
      else if (c.wait > 40 && !life.visible(c.x, c.z)) { c.dead = true; this.stats.stuckRemoved++; this.onStuck?.(c); }
    }
    for (let i = cars.length - 1; i >= 0; i--) if (cars[i].dead) this.remove(cars[i]);
  }
}
