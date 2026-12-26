// Simulation des habitants (sans rendu) : trajets, traversees, evitement, pauses, groupes, bancs.
import { CY } from '../cyber/etat.js';
import { rng, clamp, lerp, wrap, curve, pick, obbDist } from './common.js';
import { TYPES } from './trafficSim.js';

const DENS = [[0, .05], [4.5, .02], [6, .1], [7, .35], [7.9, .8], [8.6, .9], [9.5, .85], [12, .9], [13.5, .6], [15.5, .65], [16.4, 1], [17.6, 1], [19, .8], [20.5, .5], [22, .24], [23.2, .1], [24, .05]];
const SKIN = [0xf0c9a8, 0xe6b48f, 0xe9bd9b, 0xd9a27a, 0xf3d2b8, 0xc68a62, 0x8d5a3c, 0x5f3b28];
const HAIR = [0x2b1d14, 0x3c2817, 0x5a3a20, 0x7a5230, 0xa87f4a, 0x1a1513, 0x6b2f1a, 0xc9a56a];
const TOP = [0x2f4a6b, 0x8c2f2f, 0xe8e4da, 0x3f5b45, 0x26282c, 0xb98b4a, 0x6c7f95, 0xc9c4b8, 0x7d3f58, 0x4d6d8f, 0xd8a24a, 0x5b4a3a, 0xa9b7a2, 0x1f3044, 0xc4604a];
const BOT = [0x27344a, 0x35455f, 0x23252a, 0x5a5248, 0x8a7d68, 0x3c4046, 0x4b5a73, 0x1d2430], SHOE = [0x2a2320, 0xe6e4df, 0x4a3324, 0x1a1a1c, 0x8f8a84];
// types : taille, vitesse, bassin (morphologie transmise au modele)
const KIND = { homme: { h: [1.68, 1.88], v: [1.2, 1.5] }, femme: { h: [1.56, 1.74], v: [1.15, 1.45] }, garcon: { h: [1.12, 1.5], v: [1.15, 1.6], kid: 1 }, fille: { h: [1.12, 1.5], v: [1.15, 1.6], kid: 1 }, ancien: { h: [1.62, 1.75], v: [.65, .9], old: 1 }, ancienne: { h: [1.5, 1.62], v: [.6, .85], old: 1 } };
export const POSE = { DEBOUT: 0, ASSIS: 1, VELO: 2 };

export class PedSim {
  constructor(ctx, life, walk, opts = {}) {
    Object.assign(this, { ctx, life, walk }); this.rnd = rng(opts.seed || 11); this.people = []; this.max = 64; this.density = 1; this.acc = 0; this.id = 1; this.stats = { spawned: 0, removed: 0, crossings: 0, maxWait: 0 };
    life.crossings = walk.crossings; life.look?.(); this.pois(); life.people = this.people; this.spots = this.findSpots(); this.benches = this.findBenches(); this.fill();
  }
  target() { return Math.round(this.max * this.density * (CY.on ? .85 : curve(DENS, this.ctx.time.hours))); }
  pois() {
    const P = this.poi = [], add = (k, x, z, R = 30) => { const v = this.walk.nearest(x, z, R); if (v) P.push({ k, x, z, v }); };
    for (const o of this.ctx.data.osm) { const t = o.tags, n = o.pts.length, x = o.pts.reduce((s, p) => s + p[0], 0) / n, z = o.pts.reduce((s, p) => s + p[1], 0) / n;
      if (t.shop || ['pharmacy', 'bank', 'post_office', 'cinema', 'townhall'].includes(t.amenity)) add('commerce', x, z); else if (['school', 'kindergarten'].includes(t.amenity)) add('ecole', ...o.pts[0], 60); else if (['playground', 'park', 'pitch'].includes(t.leisure) || t.amenity === 'community_centre') add('loisir', x, z, 50); else if (t.highway === 'bus_stop' || t.amenity === 'parking') add('transit', x, z); }
    this.homes = this.walk.nodes.filter(v => Math.abs(v.x) < 430 && Math.abs(v.z) < 430 && this.near(v)); this.centre = this.homes.filter(v => v.x > -230 && v.x < 120 && v.z > -290 && v.z < 130);
  }
  /** this.dens : 1 dans le bourg, ~0,1 en pleine campagne (batiments a moins de 150 m)
   *  lieux proches du joueur : la population se concentre la ou on peut la croiser */
  local(R = 150) { const e = this.life.eye; if (!e) return []; if (this.locE && Math.hypot(this.locE.x - e.x, this.locE.z - e.z) < 25) return this.locV; this.locE = { x: e.x, z: e.z }; let b = 0; for (const q of this.ctx.data.buildings) if (Math.hypot(q.ring[0][0] - e.x, q.ring[0][1] - e.z) < R) b++; this.dens = clamp(b / 90, .1, 1); return this.locV = this.walk.nodes.filter(v => Math.hypot(v.x - e.x, v.z - e.z) < R); }
  near(v) { for (let a = 0; a < 8; a++) if (this.ctx.collision.buildingAt(v.x + Math.cos(a * .785) * 4, v.z + Math.sin(a * .785) * 4)) return true; return false; }
  dest(p) {
    const h = this.ctx.time.hours, r = this.rnd(), by = k => this.poi.filter(q => q.k === k), any = k => { const l = by(k); return l.length ? pick(this.rnd, l).v : null; };
    if (KIND[p.kind].kid && ((h > 7.6 && h < 9) || (h > 11.6 && h < 13.6) || (h > 16 && h < 17.8)) && r < .7) return any('ecole');
    if (h > 8 && h < 19.6 && r < .42) return any('commerce'); if (h > 9 && h < 21 && r < .54) return any('loisir'); if (r < .62) return any('transit');
    const loc = this.local(); return pick(this.rnd, loc.length > 6 && this.rnd() < .7 ? loc : r < .88 ? this.centre : this.homes);
  }
  person(kind) {
    const r = this.rnd, k = KIND[kind], u = r(), h = lerp(k.h[0], k.h[1], u), old = !!k.old, fem = kind === 'femme' || kind === 'fille' || kind === 'ancienne', hot = this.ctx.time.day > 130 && this.ctx.time.day < 270;
    const p = { id: this.id++, kind, h, kid: !!k.kid, old, fem, v0: lerp(k.v[0], k.v[1], r()), v: 0, x: 0, z: 0, y: 0, heading: 0, s: 0, lat: 0, latT: 0, phase: r(), amp: 0, wait: 0, state: 'marche', pose: POSE.DEBOUT, seed: r(), gest: 0,
      skin: pick(r, SKIN), hair: old ? pick(r, [0xc8c6c2, 0xa9a7a4, 0xe2e0dc, 0x8b8783]) : pick(r, HAIR), top: pick(r, TOP), bot: pick(r, BOT), shoe: pick(r, SHOE), sleeve: hot ? pick(r, [.35, .35, .4, 1]) : 1, leg: hot && !old ? pick(r, k.kid ? [.5, .5, 1] : [1, 1, 1, .52]) : 1, girth: old ? .95 + r() * .25 : k.kid ? .92 : .9 + r() * .22, style: 0 };
    p.hairS = fem ? pick(r, [1, 2, 2, 1]) : (kind === 'homme' || kind === 'ancien') && r() < (old ? .45 : .12) ? 3 : 0;      // 0 court, 1 carre, 2 long, 3 chauve
    p.skirt = fem && !p.kid && r() < (hot ? .45 : .2) ? 1 : 0; p.hat = !fem && r() < (old ? .45 : .1) ? 1 : 0; p.pack = p.kid ? (r() < .75 ? 1 : 0) : r() < .07 ? 1 : 0;
    const hh = this.ctx.time.hours; p.bag = !p.kid && r() < (hh > 8.5 && hh < 20 ? .28 : .08) ? 1 : 0; p.cane = old && r() < .6 ? 1 : 0; if (p.cane) p.bag = 0; if (p.skirt) p.leg = .2; return p;
  }
  kind() { const h = this.ctx.time.hours, r = this.rnd(), kid = (h > 7.6 && h < 8.8) || (h > 16.2 && h < 18.2) ? .36 : h > 9 && h < 20.5 ? .14 : 0, old = h > 8.5 && h < 19 ? .24 : .05; return r < kid ? pick(this.rnd, ['garcon', 'fille']) : r < kid + old ? pick(this.rnd, ['ancien', 'ancienne']) : pick(this.rnd, ['homme', 'femme']); }

  setPath(p, dest) {
    const a = p.node, b = dest && dest !== a ? dest : null; if (!b) return false; const P = this.walk.path(a, b); if (!P || P.length < 4) return false; const n = P.length, X = P.map(q => q.x), Z = P.map(q => q.z);
    for (let k = 0; k < 2; k++) for (let i = 1; i < n - 1; i++) if (!P[i].c && !P[i - 1].c) { const x = (X[i - 1] + 2 * X[i] + X[i + 1]) / 4, z = (Z[i - 1] + 2 * Z[i] + Z[i + 1]) / 4; if (this.walk.ok(x, z)) { X[i] = x; Z[i] = z; } }
    const S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]));
    p.path = { X, Z, S, C: P.map(q => q.c), L: S[n - 1], lo: [], hi: [] }; p.s = 0; p.i = 0; p.goal = b; p.cross = null; return true;
  }
  /** ecart lateral admissible au point i du trajet */
  room(path, i) {
    if (path.lo[i] !== undefined) return; const { X, Z } = path, n = X.length, a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1, nx = -(Z[b] - Z[a]) / l, nz = (X[b] - X[a]) / l, cr = path.C[i] || path.C[a];
    const go = s => { let o = 0; for (let k = .15; k <= .9; k += .15) { const x = X[i] + nx * k * s, z = Z[i] + nz * k * s; if (cr ? k > .5 : !this.walk.ok(x, z)) break; o = k; } return o; };
    path.hi[i] = go(1); path.lo[i] = -go(-1);
  }
  fill() { this.groups(true); for (let k = 0, n = this.target(); k < n * 8 && this.people.length < n; k++) this.spawn(true); }
  spawn(initial) {
    const p = this.person(this.kind()), rnd = this.rnd; { const loc = this.local(); p.node = pick(rnd, loc.length > 6 && rnd() < .65 * this.dens ? loc : rnd() < .8 ? this.centre : this.homes); } if (!this.setPath(p, this.dest(p))) return false;
    if (initial) p.s = rnd() * Math.min(p.path.L * .7, 60);
    while (p.i < p.path.S.length - 2 && p.path.S[p.i + 1] < p.s) p.i++; if (p.path.C[p.i]) return false; const { X, Z } = p.path; p.x = X[p.i]; p.z = Z[p.i]; p.s = p.path.S[p.i];
    const E = this.life.eye; if (initial && E && Math.hypot(p.x - E.x, p.z - E.z) < 3.5) return false;
    if ((!initial && this.life.visible(p.x, p.z)) || this.people.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 1.2)) return false;
    p.v = p.v0; p.y = this.ctx.surfaceHeight(p.x, p.z); this.people.push(p); this.stats.spawned++;
    // compagnon, ou chien
    const r = rnd(), dogs = this.people.filter(q => q.dog).length, h = this.ctx.time.hours; if (!p.kid && !p.cane && dogs < 2 && (r < .1 || (dogs < 1 && h > 7 && h < 22 && r < .4))) { p.dog = { x: p.x + .6, z: p.z, heading: 0, v: 0, phase: 0, y: p.y, col: pick(rnd, [0x8a5a33, 0x2a2522, 0xd8c6a4, 0x6f6257]), size: rnd() < .5 ? .75 : 1 }; p.bag = 0; }
    else if (r > .74) { const kids = this.kind() === 'garcon' || rnd() < .3, m = this.person(p.kid ? pick(rnd, ['garcon', 'fille', 'femme', 'homme']) : kids && !p.old ? pick(rnd, ['garcon', 'fille']) : p.old ? pick(rnd, ['ancien', 'ancienne']) : pick(rnd, ['homme', 'femme'])); m.lead = p; m.side = rnd() < .5 ? -1 : 1; m.x = p.x; m.z = p.z; m.y = p.y; m.v = p.v; m.off0 = 1; p.v0 = Math.min(p.v0, m.v0); m.i = p.i; m.s = Math.max(0, p.s - .8); p.mate = m; this.placeMate(m, 1); this.people.push(m); }
    return true;
  }
  /** un habitant loin du joueur et hors de vue est repris pour repeupler les environs */
  recycle() { const e = this.life.eye; if (!e || !e.low) return; const far = p => Math.hypot(p.x - e.x, p.z - e.z) > 240, p = pick(this.rnd, this.people); if (p && !p.lead && !p.spot && !p.bench && !p.cross && far(p) && this.people.filter(q => !far(q)).length < this.target() * .7 * (this.local(), this.dens ?? 1) && !this.life.visible(p.x, p.z)) this.remove(p); }
  remove(p) { const i = this.people.indexOf(p); if (i >= 0) { this.people.splice(i, 1); this.stats.removed++; if (p.cross) this.leave(p); if (p.spot) p.spot.n--; if (p.bench) p.bench.busy = false; } if (p.mate) this.remove(p.mate); }
  leave(p) { if (p.cross) { p.cross[p.crossing ? 'on' : 'wait']--; p.cross = null; p.crossing = false; } }

  /** lieux de discussion : espace libre a l'ecart des chemins, pres des commerces et des places */
  findSpots() {
    const out = [], { walk, rnd } = this, seeds = [...this.poi.filter(p => p.k === 'commerce' || p.k === 'ecole').map(p => [p.x, p.z]), [-59, -182], [-75, -188], [-90, -200], [-40, -115], [-20, -100], [-190, -150], [0, 105], [-60, -130]];
    for (const [x, z] of seeds) for (let k = 0; k < 60; k++) { const a = rnd() * 6.28, d = 2 + rnd() * 14, cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d; let good = walk.lane(cx, cz, 5) > 3 && !out.some(s => Math.hypot(s.x - cx, s.z - cz) < 7); for (let i = 0; i < 10 && good; i++) if (!walk.ok(cx + Math.cos(i * .63) * 1.05, cz + Math.sin(i * .63) * 1.05)) good = false; if (good && walk.V.some(v => Math.hypot(v.x - cx, v.z - cz) < .95)) good = false; if (good) { out.push({ x: cx, z: cz, n: 0 }); break; } }
    return out;
  }
  /** bancs OSM ; position et orientation identiques a celles du module mobilier (face a la chaussee la plus proche) */
  findBenches() {
    const W = { Sentier: 1.2, Escalier: 2, Chemin: 2.2, 'Route empierrée': 3 }, F = this.ctx.modules.furniture?.obstacles || [], out = [];
    for (const o of this.ctx.data.osm) { if (o.tags.amenity !== 'bench' || o.t !== 'n') continue; let [x, z] = o.pts[0], bf = 3, f = null; for (const q of F) if (Math.abs(q.r - .7) < .01) { const d = Math.hypot(q.x - x, q.z - z); if (d < bf) { bf = d; f = q; } } if (F.length && !f) continue; if (f) { x = f.x; z = f.z; }
      let m = 1e9, nx = 0, nz = 1; for (const r of this.ctx.data.roads) for (let i = 1; i < r.pts.length; i++) { const p = r.pts[i - 1], q = r.pts[i], dx = q[0] - p[0], dz = q[2] - p[2], t = clamp(((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1), ex = p[0] + dx * t - x, ez = p[2] + dz * t - z, l = Math.hypot(ex, ez), d = l - (r.width || W[r.nature] || 3) / 2; if (d < m) { m = d; nx = ex / (l || 1); nz = ez / (l || 1); } }
      out.push({ x, z, heading: Math.atan2(nx, -nz), busy: false }); }
    return out;
  }
  groups(initial) {
    const h = CY.on ? 19 : this.ctx.time.hours, k = this.density * curve(DENS, h), want = Math.round(k * (h > 9 && h < 12.5 ? 7 : 5)), on = this.spots.filter(s => s.n > 0).length, r = this.rnd;
    if (on < want && this.spots.length) { for (let q = initial ? want - on : 1; q > 0; q--) { const e = this.life.eye, cl = e ? this.spots.filter(q => Math.hypot(q.x - e.x, q.z - e.z) < 140) : [], s = pick(r, cl.length && r() < .6 ? cl : this.spots); if (s.n || (!initial && this.life.visible(s.x, s.z)) || (this.life.player.on && Math.hypot(s.x - this.life.player.x, s.z - this.life.player.z) < 3)) continue; const n = 2 + Math.floor(r() * 2.6), a0 = r() * 6.28, R = n === 2 ? .5 : .68; s.until = h + .3 + r();
        for (let i = 0; i < n; i++) { const p = this.person(this.kind()), a = a0 + i / n * 6.283 + (r() - .5) * .3; p.state = 'parle'; p.x = s.x + Math.cos(a) * R; p.z = s.z + Math.sin(a) * R; p.heading = Math.atan2(s.x - p.x, -(s.z - p.z)); p.y = this.ctx.surfaceHeight(p.x, p.z); p.spot = s; s.n++; this.people.push(p); } } }
    else if (on > want) { const s = pick(r, this.spots.filter(q => q.n > 0)); if (!this.life.visible(s.x, s.z)) for (const p of this.people.filter(q => q.spot === s)) this.remove(p); }
    const hot = h > 9 && h < 20.5; for (const b of this.benches) { if (hot && !b.busy && r() < (initial ? .55 : .02) && (initial || !this.life.visible(b.x, b.z))) { const p = this.person(pick(r, ['ancien', 'ancienne', 'femme', 'homme'])); Object.assign(p, { state: 'assis', pose: POSE.ASSIS, x: b.x, z: b.z, heading: b.heading, bench: b, cane: 0, bag: 0 }); p.y = this.ctx.surfaceHeight(b.x, b.z); b.busy = true; this.people.push(p); } else if (!hot && b.busy && !this.life.visible(b.x, b.z)) { const p = this.people.find(q => q.bench === b); p ? this.remove(p) : b.busy = false; } }
  }
  at(path, s, i) { const { X, Z, S } = path, t = clamp((s - S[i]) / ((S[i + 1] - S[i]) || 1), 0, 1); return [lerp(X[i], X[i + 1], t), lerp(Z[i], Z[i + 1], t), t]; }
  /** la voie est-elle libre pour s'engager ? */
  canCross(c, p) {
    const len = Math.hypot(c.a.x - c.b.x, c.a.z - c.b.z), need = len / p.v0;
    for (const o of this.life.vehicles) { if (Math.abs(o.x - c.x) > 80 || Math.abs(o.z - c.z) > 80) continue; for (let k = 0; k <= 6; k++) if (obbDist(o, lerp(c.a.x, c.b.x, k / 6), lerp(c.a.z, c.b.z, k / 6)) < .5) return false;
      for (const q of o.cross || []) if (q.c === c) { const d = q.s - o.s; if (d < -.5 || d > 70) continue; if (o.v < .4 ? d < 1.7 : d / o.v < need + 1.2 && !(o.v < 2.2 && d > 2)) return false; } }
    return true;
  }
  placeMate(m, k) { const p = m.lead, path = p.path; if (!path) return; this.room(path, p.i); const wide = m.side > 0 ? path.hi[p.i] : -path.lo[p.i], side = wide > .55 ? 1 : 0, back = side ? .05 : .95; let i = p.i, s = p.s - back; while (i > 0 && path.S[i] > s) i--; const [x, z] = this.at(path, s, i), l = path.S[i + 1] - path.S[i] || 1, tx = (path.X[i + 1] - path.X[i]) / l, tz = (path.Z[i + 1] - path.Z[i]) / l; const o = side ? (m.side > 0 ? Math.min(.75 + p.lat, wide) : -Math.min(.75 - p.lat, wide)) : p.lat; const gx = x - tz * o, gz = z + tx * o; return [gx, gz]; }

  step(dt) {
    const { life, rnd } = this, P = life.player, ppl = this.people; this.acc += dt; life.people = ppl; if (!life.vehicles.length) life.look?.();
    if (this.acc > .5) { this.acc = 0; this.groups(); this.recycle(); const n = this.target(); if (ppl.length < n) this.spawn(); else if (ppl.length > n + 2) { const p = pick(rnd, ppl); if (!p.lead && !p.spot && !p.bench && !life.visible(p.x, p.z)) this.remove(p); } }
    for (const p of ppl.slice()) {
      const ox = p.x, oz = p.z; let turn = null;
      if (p.lead) {
        const L = p.lead; if (!L.path) { p.v = 0; continue; } const g = this.placeMate(p); if (!g) continue; let dx = g[0] - p.x, dz = g[1] - p.z; const d = Math.hypot(dx, dz), vm = Math.min(d / dt, L.v + clamp(d * 1.5, 0, .7)); if (d > 5 && !life.visible(p.x, p.z)) { p.x = g[0]; p.z = g[1]; }
        else if (d > .03) { p.x += dx / d * vm * dt; p.z += dz / d * vm * dt; } p.state = L.state === 'pause' ? 'pause' : 'marche'; if (L.v < .05 && d < .4) turn = Math.atan2(L.x - p.x, -(L.z - p.z));
      } else if (p.path) {
        const path = p.path; let want = p.v0;
        if (p.state === 'pause') { p.timer -= dt; want = 0; if (p.look !== undefined) turn = p.look; if (p.timer <= 0) { p.look = undefined; p.state = 'marche'; if (p.s >= path.L - .3) { p.node = p.goal; const over = ppl.length > this.target(); if (over && !life.visible(p.x, p.z)) { this.remove(p); continue; } for (let k = 0; k < 4 && !this.setPath(p, this.dest(p)); k++); } } }
        if (p.state === 'marche') {
          this.room(p.path, p.i); this.room(p.path, Math.min(p.i + 1, p.path.X.length - 1)); const pa = p.path, i = p.i;
          // passage pieton a venir
          const nx = pa.C[i] ? i : pa.C[i + 1] ? i + 1 : -1; if (nx >= 0) { const c = pa.C[nx]; if (p.cross !== c) { this.leave(p); p.cross = c; p.crossing = false; c.wait++; } if (!p.crossing) { const d = pa.S[nx] - p.s; if (d < .35) { if (this.canCross(c, p) || p.wait > 40) { c.wait--; c.on++; p.crossing = true; this.stats.crossings++; } else want = 0; } } } else if (p.cross && p.s > 0) { this.leave(p); }
          // evitement
          const l = pa.S[i + 1] - pa.S[i] || 1, tx = (pa.X[i + 1] - pa.X[i]) / l, tz = (pa.Z[i + 1] - pa.Z[i]) / l; let lat = .2, slow = 1; const lo = Math.min(pa.lo[i], pa.lo[i + 1] ?? 0), hi = Math.min(pa.hi[i], pa.hi[i + 1] ?? 0);
          const dodge = (x, z, r, oth) => { const dx = x - p.x, dz = z - p.z, f = dx * tx + dz * tz, sd = -dx * tz + dz * tx; if (f < -.1 || f > 2.6 || Math.abs(sd) > r + .45) return; const a = p.lat + sd - (r + .32), b = p.lat + sd + (r + .32), opp = oth && oth.path && !oth.lead && Math.cos(oth.heading - p.heading) < -.3; let t = opp ? Math.max(lat, .28) : sd > 0 || b > hi + .05 ? a : b; if (t < lo - .02 && b <= hi + .05) t = b; lat = t; const block = Math.abs(sd) < r + .16 && f < r + .55; if (block && !(oth && p.squeeze > 0)) slow = Math.min(slow, opp ? .25 : oth && oth.v > .3 ? .6 : (lat > lo && lat < hi) ? .3 : 0); };
          for (const q of ppl) if (q !== p && q.lead !== p && q !== p.lead && Math.abs(q.x - p.x) < 3 && Math.abs(q.z - p.z) < 3) dodge(q.x, q.z, .25, q);
          if (P.on && Math.abs(P.x - p.x) < 3 && Math.abs(P.z - p.z) < 3) dodge(P.x, P.z, .35, null);
          p.latT = clamp(lat, lo, hi); want *= slow; p.squeeze = Math.max(0, (p.squeeze || 0) - dt); if (slow < .5 && p.v < .2) { p.jam = (p.jam || 0) + dt; if (p.jam > 1.5) { p.squeeze = 2.5; p.jam = 0; } }
          p.v += clamp(want - p.v, -3.5 * dt, 1.6 * dt); if (want === 0 && p.v < .12) p.v = 0; p.lat += clamp(p.latT - p.lat, -.55 * dt * Math.max(.25, p.v), .55 * dt * Math.max(.25, p.v)); p.s += p.v * dt;
          while (p.i < pa.S.length - 2 && pa.S[p.i + 1] <= p.s) p.i++;
          const j = p.i, [x, z, t] = this.at(pa, p.s, j); this.room(pa, j); const L2 = pa.S[j + 1] - pa.S[j] || 1, ux = (pa.X[j + 1] - pa.X[j]) / L2, uz = (pa.Z[j + 1] - pa.Z[j]) / L2; let gx = x - uz * p.lat, gz = z + ux * p.lat;
          // rejoint le point vise sans a-coup (angles du trajet)
          const ex = gx - p.x, ez = gz - p.z, e = Math.hypot(ex, ez), mv = Math.min(e, (p.v * 1.25 + (p.v > 0 ? .1 : 0)) * dt + (e > 1.2 ? e - 1.2 : 0)); if (e > 1e-5) { p.x += ex / e * mv; p.z += ez / e * mv; }
          if (p.v === 0) p.wait += dt; else p.wait = 0; this.stats.maxWait = Math.max(this.stats.maxWait, p.wait); if (p.wait > 1 && p.cross) turn = Math.atan2(tx, -tz);
          if (p.s >= pa.L - .05) { p.state = 'pause'; p.v = 0; p.timer = 2 + rnd() * (p.old ? 16 : 9); const q = this.poi.find(o => o.v === p.goal); if (q) { p.look = Math.atan2(q.x - p.x, -(q.z - p.z)); p.timer += 5; } this.leave(p); }
          else if (!p.cross && rnd() < dt * (p.old ? .02 : .006) && this.walk.lane(p.x, p.z, 4) > 2 && Math.max(hi, -lo) > .4) { p.state = 'pause'; p.timer = 3 + rnd() * 6; p.v = 0; }
        } else p.v = 0;
      }
      // separation douce : deux corps ne se traversent pas
      if (p.path || p.lead) for (const q of ppl) if (q !== p) { const dx = p.x - q.x, dz = p.z - q.z; if (Math.abs(dx) < .5 && Math.abs(dz) < .5) { const d = Math.hypot(dx, dz) || .01; if (d < .5) { const k = Math.min(.5 - d, 1.1 * dt), sx = -dz / d, sz = dx / d; p.x += (dx / d * .8 + sx * .6) * k; p.z += (dz / d * .8 + sz * .6) * k; } } }
      if (p.pose === POSE.DEBOUT) { const q = this.ctx.collision.resolve(p.x, p.z, .24); p.x = q[0]; p.z = q[1]; if ((p.path || p.lead) && this.ctx.collision.buildingAt(p.x, p.z)) { const w = p.lead || p; if (w.path) { const c = this.at(w.path, w.s, w.i); p.x = c[0]; p.z = c[1]; w.lat = 0; } } }
      const M = this.ctx.mainBridge; if (M && p.x > 25 && p.x < 170 && p.z > 95 && p.z < 225) { const o = M.offset(p.x, p.z); if (o[0] > 0 && o[0] < M.L && o[1] > 2.4 && o[1] < 5.05) { const q = M.at(o[0], 5.05); p.x = q.x; p.z = q.z; } }   // sur le pont, on reste cote passerelle
      const mx = p.x - ox, mz = p.z - oz, d = Math.hypot(mx, mz), sp = d / dt; if (p.state !== 'assis' && p.state !== 'parle') { if (p.lead) p.v = lerp(p.v, sp, Math.min(1, dt * 8)); if (d > .15 * dt && sp > .15) turn = Math.atan2(mx, -mz); if (turn !== null) p.heading = wrap(p.heading + clamp(wrap(turn - p.heading), -4.5 * dt, 4.5 * dt)); }
      p.y = this.ctx.surfaceHeight(p.x, p.z, p.y); if (!p.bench) { const k = this.kerb(p.x, p.z, p.y); p.lift = p.lift === undefined ? k : p.lift + (k - p.lift) * Math.min(1, dt * 9); } // la phase avance avec la distance reelle : le pied pose ne glisse pas
      const cyc = stride(p); p.phase = (p.phase + d / cyc) % 1; p.amp += (clamp(sp / .35, 0, 1) - p.amp) * Math.min(1, dt * 6);
      if (p.dog) this.dog(p, dt);
    }
  }
  /** surepaisseur du trottoir dessine par le module Sol : 4,2 cm, abaisse devant les passages */
  kerb(x, z, y) { const G = this.ctx.modules.ground; if (G?.surfaceType?.(x, z, y) !== 'trottoir') return 0; let k = 1; for (const c of this.life.crossings) { const d = Math.hypot(c.x - x, c.z - z); if (d < 4.4) k = Math.min(k, clamp((d - 3.2) / 1.2, 0, 1) * .75 + .25); } return .042 * k; }
  dog(p, dt) { const D = p.dog, fx = Math.sin(p.heading), fz = -Math.cos(p.heading), sw = p.v < .1 ? 0 : Math.sin(this.ctx.uniforms.time.value * .5 + p.id) * .25; let tx = p.x + fx * (.75 + sw) + fz * -.38, tz = p.z + fz * (.75 + sw) + fx * .38; const q = this.ctx.collision.resolve(tx, tz, .3); if (!this.ctx.collision.buildingAt(q[0], q[1])) [tx, tz] = q; const dx = tx - D.x, dz = tz - D.z, d = Math.hypot(dx, dz), m = Math.min(d, (p.v + clamp(d, 0, 1.2)) * dt); if (d > 3) { D.x = tx; D.z = tz; } else if (d > .12) { D.x += dx / d * m; D.z += dz / d * m; D.v = m / dt; if (D.v > .1) D.heading = wrap(D.heading + clamp(wrap(Math.atan2(dx, -dz) - D.heading), -6 * dt, 6 * dt)); } else D.v = 0; D.phase = (D.phase + D.v * dt / (.62 * D.size)) % 1; D.y = this.ctx.surfaceHeight(D.x, D.z, D.y); }
}
/** longueur d'un cycle de marche (deux pas) selon la taille et l'allure */
export const stride = p => p.h * (p.old ? .48 : .6) * (p.kid ? 1.02 : 1) + .22 * clamp(p.v || p.v0, 0, 1.5);
export { TYPES };
