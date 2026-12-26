// Reseau routier : troncons BD TOPO -> liens (chaines fusionnees) -> voies decalees a droite -> raccords de carrefour.
// Module sans dependance a Three.js : partage par le rendu et par la verification (check.mjs).
import { resample, smooth, polyLen, Grid, segDist, clamp } from './common.js';

// Voies etroites a double sens que les voitures empruntent quand meme, dans un seul sens (axe principal D25).
const FORCE_DIR = { TRONROUT0000000073588120: 1 };
// Rue de la Fontaine : le garde-corps du pont en barre le debouche, les voitures ne l'empruntent pas.
const SKIP = new Set(['TRONROUT0000000073588042']);
const DRIVE = new Set(['Route à 1 chaussée', 'Rond-point']);
export const CAR_HALF = .9;

export function buildNetwork(ctx) {
  const { data } = ctx, HALF = data.meta.coreHalf, LIM = HALF + 60;   // les routes sont coupees un peu au-dela de la zone detaillee
  // --- 1. troncons utilisables
  let E = [];
  for (const r of data.roads) {
    if (!r.car || SKIP.has(r.id) || !DRIVE.has(r.nature) || !r.width) continue;
    let dir = r.oneway; if (FORCE_DIR[r.id]) dir = FORCE_DIR[r.id];
    if (!dir && r.width < 5) continue;             // croisement impossible : on evite
    let pts = r.pts.map(p => [p[0], p[2]]), a = r.a, b = r.b;
    if (r.bridge && /Clausel/i.test(r.name || '') && ctx.mainBridge) { const M = ctx.mainBridge; pts = pts.map(p => { const [t] = M.offset(p[0], p[1]), k = Math.min(1, Math.max(0, Math.min(t, M.L - t) / 14)), q = M.at(Math.max(0, Math.min(M.L, t)), .85 * k); return [q.x, q.z]; }); }   // axe reel de la chaussee
    if (dir === -1) { pts = pts.slice().reverse(); [a, b] = [b, a]; dir = 1; }
    const out = p => Math.max(Math.abs(p[0]), Math.abs(p[1])) > LIM;
    let pa = false, pb = false;
    while (pts.length > 2 && out(pts[0])) { pts.shift(); pa = true; }
    while (pts.length > 2 && out(pts[pts.length - 1])) { pts.pop(); pb = true; }
    if (pa) a = 'P' + r.id + 'a'; if (pb) b = 'P' + r.id + 'b';
    E.push({ a, b, dir, pts, w: Math.min(r.width, 7), speed: r.speed || 30, imp: r.importance, ring: r.nature === 'Rond-point', bridge: r.bridge, name: r.name, id: r.id });
  }
  // portails : extremites hors de la zone detaillee
  const deg = new Map(), inc = (n, e) => (deg.get(n) || deg.set(n, []).get(n)).push(e);
  E.forEach(e => { inc(e.a, e); inc(e.b, e); });
  const endPt = (e, n) => n === e.a ? e.pts[0] : e.pts[e.pts.length - 1];
  const portals = new Set();
  for (const [n, es] of deg) if (es.length === 1) { const p = endPt(es[0], n); if (Math.max(Math.abs(p[0]), Math.abs(p[1])) > HALF - 40) portals.add(n); }
  // --- 2. elagage : ne garder que ce qui est sur un trajet portail -> portail (sans demi-tour)
  let D = []; E.forEach(e => { D.push({ e, from: e.a, to: e.b, rev: false }); if (!e.dir) D.push({ e, from: e.b, to: e.a, rev: true }); });
  const prune = () => {
    const outOf = new Map(); D.forEach(d => (outOf.get(d.from) || outOf.set(d.from, []).get(d.from)).push(d));
    const nxt = d => (outOf.get(d.to) || []).filter(q => q.e !== d.e), F = new Set(), B = new Set(), pred = new Map();
    D.forEach(d => nxt(d).forEach(q => (pred.get(q) || pred.set(q, []).get(q)).push(d)));
    let st = D.filter(d => portals.has(d.from)); st.forEach(d => F.add(d)); while (st.length) for (const q of nxt(st.pop())) if (!F.has(q)) { F.add(q); st.push(q); }
    st = D.filter(d => portals.has(d.to)); st.forEach(d => B.add(d)); while (st.length) for (const q of pred.get(st.pop()) || []) if (!B.has(q)) { B.add(q); st.push(q); }
    const n = D.length; D = D.filter(d => F.has(d) && B.has(d)); return D.length < n;
  };
  while (prune());
  // --- 3. fusion des noeuds de degre 2
  const use = new Map(); D.forEach(d => { const u = use.get(d.e) || use.set(d.e, { e: d.e, f: false, r: false }).get(d.e); d.rev ? u.r = true : u.f = true; });
  let L = [...use.values()].map(u => ({ a: u.e.a, b: u.e.b, f: u.f, r: u.r, ids: [u.e.id], ring: u.e.ring, imp: u.e.imp, w: u.e.w,
    p: u.e.pts.map(p => ({ x: p[0], z: p[1], w: u.e.w, v: u.e.speed, bridge: u.e.bridge, two: u.f && u.r })) }));
  const flip = l => { [l.a, l.b] = [l.b, l.a]; [l.f, l.r] = [l.r, l.f]; l.p.reverse(); };
  for (let again = true; again;) {
    again = false; const at = new Map(); L.forEach(l => { for (const n of [l.a, l.b]) (at.get(n) || at.set(n, []).get(n)).push(l); });
    for (const [n, ls] of at) {
      if (ls.length !== 2 || ls[0] === ls[1] || ls[0].ring !== ls[1].ring || portals.has(n)) continue;
      const [p, q] = ls; if (p.b !== n) flip(p); if (q.a !== n) flip(q);
      if (p.f !== q.f || p.r !== q.r) continue;
      if (p.f && p.r && p.p.length > 6 && q.p.length > 6) { const a = p.p[p.p.length - 6], b = p.p[p.p.length - 1], c = q.p[5], u = Math.atan2(b.z - a.z, b.x - a.x), v = Math.atan2(c.z - b.z, c.x - b.x); if (Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) > .85) continue; }   // coude serre : gere comme un carrefour
      p.b = q.b; p.p = p.p.concat(q.p.slice(1)); p.ids.push(...q.ids); p.imp = Math.min(p.imp, q.imp); L.splice(L.indexOf(q), 1); again = true; break;
    }
  }
  // murs proches des rues, pour ecarter les voies d'un vrai gabarit de voiture (collision.resolve est limite a 1 m)
  const walls = new Grid(6); for (const b of data.buildings) for (const r of [b.ring, ...b.holes]) r.forEach((p, i) => { const q = r[(i + 1) % r.length], Q = resample([p, q], 3); for (let k = 1; k < Q.length; k++) walls.add((Q[k][0] + Q[k - 1][0]) / 2, (Q[k][1] + Q[k - 1][1]) / 2, [...Q[k - 1], ...Q[k]]); });
  const pushOut = (x, z, r) => { for (let k = 0; k < 3; k++) { let bd = r, bx = 0, bz = 0; walls.near(x, z, r + 2, s => { const d = segDist(x, z, s[0], s[1], s[2], s[3]); if (d < bd) { bd = d; const dx = s[2] - s[0], dz = s[3] - s[1], t = clamp(((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); bx = x - s[0] - dx * t; bz = z - s[1] - dz * t; } }); if (bd >= r || bd < 1e-6) break; x += bx / bd * (r - bd); z += bz / bd * (r - bd); } return [x, z]; };
  // --- 4. voies : axe lisse, decale a droite, ecarte des murs, pas de 1 m
  const lanes = [];
  const laneOf = (l, rev) => {
    const src = rev ? l.p.slice().reverse() : l.p, pts = src.map(p => [p.x, p.z]);
    let q = resample(pts, 1); const n = q.length;
    // attributs reechantillonnes par abscisse
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const att = []; for (let i = 0, k = 0; i < n; i++) { const s = cum[cum.length - 1] * i / (n - 1); while (k < cum.length - 2 && cum[k + 1] < s) k++; att.push(src[k + (s - cum[k] > (cum[k + 1] - cum[k]) / 2 ? 1 : 0)]); }
    q = smooth(q, 3);
    // dans les coudes serres, les deux sens s'ecartent un peu : l'arriere des voitures coupe l'interieur du virage
    const bend = i => { const a = q[Math.max(0, i - 5)], b = q[i], c = q[Math.min(n - 1, i + 5)], u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]); return i < 5 || i > n - 6 ? 0 : Math.min(1, Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) / .8); };
    let off = att.map((a, i) => a.two ? a.w / 4 + .55 * bend(i) : 0); off = smooth(off.map(o => [o, 0]), 6).map(o => o[0]);
    let P = q.map((p, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], m = Math.hypot(dx, dz) || 1; return [p[0] - dz / m * off[i], p[1] + dx / m * off[i]]; }); // droite = (-dz, dx)
    for (let k = 0; k < 8; k++) { P = P.map((p, i) => att[i].bridge ? p : pushOut(p[0], p[1], 1.5)); P = smooth(P, k < 6 ? 2 : 1); }
    return { P: resample(P, 1), att, n };
  };
  for (const l of L) for (const rev of [false, true]) if (rev ? l.r : l.f) {
    const { P, att } = laneOf(l, rev);
    lanes.push({ kind: 'lane', link: l, from: rev ? l.b : l.a, to: rev ? l.a : l.b, P, ring: l.ring, imp: l.imp, w: l.w,
      vmax: P.map((_, i) => { const a = att[Math.min(att.length - 1, Math.round(i * (att.length - 1) / Math.max(1, P.length - 1)))]; return speedAt(P[i][0], P[i][1], a.v, l.ring, a.bridge); }) });
  }
  // --- 5. recul a chaque carrefour jusqu'a ce que les voies ne se touchent plus
  const nodes = new Map(); const node = n => nodes.get(n) || nodes.set(n, { id: n, ins: [], outs: [], portal: portals.has(n) }).get(n);
  lanes.forEach(l => { node(l.to).ins.push(l); node(l.from).outs.push(l); });
  const NEAR = 2.35;
  for (const nd of nodes.values()) {
    if (nd.portal) continue; const all = [...nd.ins.map(l => [l, 1]), ...nd.outs.map(l => [l, 0])];
    for (const [l, end] of all) {
      const n = l.P.length, cap = Math.max(1, Math.floor((n - 1) * .4)), at = i => end ? l.P[n - 1 - i] : l.P[i]; let t = Math.min(cap, l.ring ? 2 : 4);
      for (; t < Math.min(cap, 16); t++) { const p = at(t); if (!all.some(([m, e2]) => m !== l && m.link !== l.link && Array.from({ length: Math.min(18, m.P.length) }, (_, i) => e2 ? m.P[m.P.length - 1 - i] : m.P[i]).some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < NEAR))) break; }
      l[end ? 'trimB' : 'trimA'] = t;
    }
  }
  for (const l of lanes) { const a = l.trimA || 0, b = l.trimB || 0, n = l.P.length; l.P = l.P.slice(a, n - b); l.vmax = l.vmax.slice(a, n - b); if (l.P.length < 2) { l.P = [l.P[0], [l.P[0][0] + .01, l.P[0][1]]]; l.vmax = [5, 5]; } }
  // --- 6. raccords (courbes de Bezier) entre voies d'un meme carrefour
  const segs = [...lanes], conns = [];
  const tan = (P, end) => { const n = P.length, k = Math.min(3, n - 1), a = end ? P[n - 1 - k] : P[0], b = end ? P[n - 1] : P[k], m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / m, (b[1] - a[1]) / m]; };
  for (const l of lanes) { l.next = []; l.prev = []; }
  for (const nd of nodes.values()) for (const i of nd.ins) for (const o of nd.outs) {
    if (i.link === o.link && i.link.a !== i.link.b) continue;
    const A = i.P[i.P.length - 1], B = o.P[0], ta = tan(i.P, true), tb = tan(o.P, false), d = Math.hypot(B[0] - A[0], B[1] - A[1]), cos = ta[0] * tb[0] + ta[1] * tb[1];
    if (cos < -.8 && !i.ring) continue;              // epingle impossible
    const h = d * (cos > .5 ? .36 : .5), C = []; const n = Math.max(6, Math.ceil(d * 1.5));
    for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t; C.push([c0 * A[0] + c1 * (A[0] + ta[0] * h) + c2 * (B[0] - tb[0] * h) + c3 * B[0], c0 * A[1] + c1 * (A[1] + ta[1] * h) + c2 * (B[1] - tb[1] * h) + c3 * B[1]]); }
    const P = resample(C, 1), turn = Math.atan2(ta[0] * tb[1] - ta[1] * tb[0], cos);
    const c = { kind: 'conn', node: nd, from: i, to: o, P, turn, vmax: P.map(() => Math.min(i.vmax[i.vmax.length - 1], o.vmax[0])), ring: i.ring || o.ring, conf: new Set() };
    i.next.push(c); (o.prev).push(c); conns.push(c); segs.push(c);
  }
  segs.forEach((s, i) => { s.i = i; s.len = polyLen(s.P); s.cars = []; });
  // vitesse limitee par la courbure
  // --- 7. conflits entre raccords (y compris carrefours voisins)
  const box = c => { let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (const p of c.P) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); d = Math.min(d, p[1]); e = Math.max(e, p[1]); } return [a - 2.4, b + 2.4, d - 2.4, e + 2.4]; };
  conns.forEach(c => c.box = box(c));
  for (let i = 0; i < conns.length; i++) for (let j = i + 1; j < conns.length; j++) {
    const c = conns[i], d = conns[j]; if (c.from === d.from) continue;
    if (c.box[1] < d.box[0] || d.box[1] < c.box[0] || c.box[3] < d.box[2] || d.box[3] < c.box[2]) continue;
    if (c.to === d.from || d.to === c.from) { if (c.node !== d.node) continue; }
    if (c.to === d.to || c.P.some(p => d.P.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.15))) { c.conf.add(d); d.conf.add(c); }
  }
  // zone balayee par un car en virage : son axe s'ecarte de la voie. Sert aux conflits, aux lignes d'arret, aux pietons et au stationnement.
  const swept = []; for (const c of conns) { c.confW = new Set(); c.sw = []; if (!wideOk(c) || Math.abs(c.turn) < .35) continue;
    const P = resample([...c.from.P.slice(-16), ...c.P.slice(1), ...c.to.P.slice(1, 14)], .5); for (let i = 16; i < P.length; i++) { const f = P[i], r = P[Math.max(0, i - 9)], l = Math.hypot(f[0] - r[0], f[1] - r[1]) || 1, ux = (f[0] - r[0]) / l, uz = (f[1] - r[1]) / l; for (let k = -2.4; k <= 6.8; k += 1) c.sw.push([r[0] + ux * k, r[1] + uz * k]); }
    swept.push(...c.sw); for (const d of conns) if (d !== c && d.from !== c.from && d.P.some(p => c.sw.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.4))) c.confW.add(d); }
  for (const l of lanes) { l.hold = 0; const n = l.P.length, S = conns.filter(c => c.from !== l && c.node.ins.includes(l)).flatMap(c => c.sw); if (S.length && l.len > 14) while (l.hold < Math.min(8, n * .4) && S.some(q => Math.hypot(q[0] - l.P[n - 1 - l.hold][0], q[1] - l.P[n - 1 - l.hold][1]) < 2.4)) l.hold++; }
  // --- 8. priorites : panneaux stop OSM, importance de la voie, anneau prioritaire
  const stops = data.osm.filter(o => o.tags.highway === 'stop' || o.tags.highway === 'give_way').map(o => o.pts[0]);
  for (const l of lanes) { l.rank = l.ring ? 0 : l.imp; const e = l.P[l.P.length - 1]; l.stop = !l.ring && stops.some(s => l.P.slice(-14).some(p => Math.hypot(p[0] - s[0], p[1] - s[1]) < 3.2)) && node(l.to).ins.length > 1; if (l.stop) l.rank = 9; l.end = e; }
  // --- 9. index spatial des voies (utile aux pietons, stationnement)
  const grid = new Grid(6); segs.forEach(s => s.P.forEach((p, i) => grid.add(p[0], p[1], { x: p[0], z: p[1], s, i })));
  for (const p of swept) grid.add(p[0], p[1], { x: p[0], z: p[1], s: null, i: 0 });
  const laneDist = (x, z, R = 6) => { let m = R; grid.near(x, z, R, q => { const d = Math.hypot(q.x - x, q.z - z); if (d < m) m = d; }); return m; };
  const usedIds = new Set(L.flatMap(l => l.ids));
  return { links: L, lanes, conns, segs, nodes, portals, laneDist, grid, usedIds, swept,
    entries: lanes.filter(l => portals.has(l.from)), exits: lanes.filter(l => portals.has(l.to)) };
}
/** vitesse autorisee (m/s) : 30 km/h dans le bourg */
function speedAt(x, z, v, ring, bridge) {
  const bourg = x > -345 && x < 330 && z > -345 && z < 125, k = ring ? 18 : bridge ? 40 : bourg ? Math.min(30, Math.max(22, v)) : Math.min(60, Math.max(28, v)); return k / 3.6;
}

/** itineraire : Dijkstra sur les voies, couts perturbes pour varier. from = voie, goal = fonction(voie). Renvoie [voie, raccord, voie...] ou null */
export function route(net, from, goal, rnd, opts = {}) {
  const best = new Map([[from, 0]]), prev = new Map(), q = [[0, from]], done = new Set(), jit = new Map();
  const cost = c => { let j = jit.get(c.to); if (!j) jit.set(c.to, j = .75 + rnd() * .6); return (c.to.len + c.len) * j * (c.to.imp > 4 ? 1.25 : 1) + Math.abs(c.turn) * 6; };
  while (q.length) {
    let bi = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[bi][0]) bi = i; const [d, l] = q.splice(bi, 1)[0]; if (done.has(l)) continue; done.add(l);
    if (l !== from && goal(l)) { const out = [l]; for (let c = prev.get(l); c;) { out.unshift(c.from, c); if (c.from === from) break; c = prev.get(c.from); } return out; }
    for (const c of l.next) { if (opts.wide && !wideOk(c)) continue; const nd = d + cost(c); if (nd < (best.get(c.to) ?? 1e9)) { best.set(c.to, nd); prev.set(c.to, c); q.push([nd, c.to]); } }
  }
  return null;
}
/** gros vehicules : pas de virage serre ni d'anneau */
const wideOk = c => !c.ring && Math.abs(c.turn) < 1.9 && (c.to.w >= 5 || c.to.imp === 4);
