// Zone praticable : eau profonde, pont, arbres, voitures, et raster 1 m des endroits reellement accessibles a pied.
export function makeNav(ctx) {
  const { data, collision } = ctx, CORE = data.meta.coreHalf, H = CORE + 80, N = 2 * H, LIM = CORE - 20, R = .35;   // raster un peu plus large que la zone : la gare la deborde a l'ouest
  const EXTRA = [[-1062, 660, -960, 860]];   // [x0, z0, x1, z1] praticable au-dela de LIM : quai de la gare
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = N;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const inside = r => r.some(p => Math.abs(p[0]) < H + 50 && Math.abs(p[1]) < H + 50);
  const trace = rings => { g.beginPath(); for (const r of rings) { r.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); } };
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); g.translate(H, H); g.lineJoin = 'round';
  // Eau : on tolere 1,2 m depuis la rive
  for (const w of data.water) if (inside(w.rings[0])) { trace(w.rings); g.fillStyle = '#000'; g.fill('evenodd'); g.strokeStyle = '#fff'; g.lineWidth = 2.4; g.stroke(); }
  const grab = () => { const d = g.getImageData(0, 0, N, N).data, o = new Uint8Array(N * N); for (let i = 0; i < o.length; i++) o[i] = d[i * 4] > 127 ? 1 : 0; return o; };
  const dry = grab();
  for (const r of data.roads) if (r.bridge) { g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p[0], p[2]) : g.moveTo(p[0], p[2])); g.strokeStyle = '#fff'; g.lineWidth = /Clausel/i.test(r.name || '') ? 13.4 : r.width || 5; g.lineCap = 'round'; g.stroke(); }
  for (const b of data.buildings) { trace([b.ring, ...b.holes]); g.fillStyle = g.strokeStyle = '#000'; g.fill('evenodd'); g.lineWidth = .8; g.stroke(); }
  const free = grab(), open = new Uint8Array(N * N), cell = (x, z) => Math.floor(z + H) * N + Math.floor(x + H);
  // Propagation depuis la place de la mairie : elimine cours fermees et ilots de la riviere
  const start = (() => { for (let r = 0; r < 60; r++) for (let a = 0; a < 6.28; a += .4) { const k = cell(-52 + r * Math.cos(a), -160 + r * Math.sin(a)); if (free[k]) return k; } return 0; })();
  const queue = new Int32Array(N * N); let head = 0, tail = 0; queue[tail++] = start; open[start] = 1;
  while (head < tail) { const k = queue[head++], c = k % N; for (const n of [c ? k - 1 : -1, c < N - 1 ? k + 1 : -1, k - N, k + N]) if (n >= 0 && n < N * N && free[n] && !open[n]) { open[n] = 1; queue[tail++] = n; } }
  canvas.width = canvas.height = 0;

  const inZone = (x, z) => (Math.abs(x) <= LIM && Math.abs(z) <= LIM) || EXTRA.some(e => x >= e[0] && x <= e[2] && z >= e[1] && z <= e[3]);
  /** ramene un point dans la zone praticable */
  const limit = (x, z) => inZone(x, z) ? [x, z] : [Math.max(-LIM, Math.min(LIM, x)), Math.max(-LIM, Math.min(LIM, z))];
  const isDeep = (x, z) => inZone(x, z) && !dry[cell(x, z)];
  const decks = data.roads.filter(r => r.bridge).map(r => ({ hw: (r.width || 5) / 2 + 1.2, pts: r.pts }));
  /** distance au-dela de la bande praticable du pont le plus proche, + 0,35 m (< .35 : bien sur le tablier) */
  const offAxis = (x, z) => { let m = 9; const M = ctx.mainBridge, o = M?.offset(x, z); if (o && o[0] > -4.5 && o[0] < M.L + 4.5 && o[1] > M.lo && o[1] < M.hi) { const [a, b] = o[1] < 4.36 ? [-2.4, M.wall[0]] : [M.wall[1], 6.72]; return .7 - Math.min(o[1] - a, b - o[1]); } for (const b of decks) for (let i = 1; i < b.pts.length; i++) { const p = b.pts[i - 1], q = b.pts[i], dx = q[0] - p[0], dz = q[2] - p[2], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz || 1))); m = Math.min(m, Math.hypot(x - p[0] - dx * t, z - p[2] - dz * t) - b.hw + .7); } return m; };
  /** peut-on se tenir ici, les pieds a la hauteur `feet` ? */
  const standable = (x, z, feet) => {
    if (!inZone(x, z) || collision.buildingAt(x, z)) return false;
    const h = ctx.surfaceHeight(x, z, feet), gr = ctx.groundHeight(x, z), deck = h > gr + .7;
    if (feet !== undefined && h - feet > 1.2) return false;   // pas de saut du sol au tablier
    if (h > gr + .7 || (ctx.bridgeHeight(x, z) !== null && !(feet < h - 1))) return offAxis(x, z) < .35;              // tablier : arret au parapet, extremites libres
    return !isDeep(x, z);
  };

  // --- obstacles ronds : troncs (grille 8 m, construite a la premiere utilisation) et voitures (mobiles)
  let treeSrc = null, treeCells = null;
  const num = (...v) => v.find(n => Number.isFinite(n));
  const treesNear = (x, z) => {
    const src = ctx.modules.vegetation?.trees; if (!src?.length) return [];
    if (src !== treeSrc) { treeSrc = src; treeCells = new Map();
      for (const t of src) { const tx = num(t.x, t[0], t.position?.x), tz = num(t.z, t[2] === undefined ? t[1] : t[2], t.position?.z); if (tx === undefined || tz === undefined) continue;
        const r = Math.min(.6, Math.max(.12, num(t.trunk, t.trunkR, t.rTrunk, .22))), k = Math.floor(tx / 8) * 4096 + Math.floor(tz / 8); (treeCells.get(k) || treeCells.set(k, []).get(k)).push([tx, tz, r]); } }
    const o = [], i = Math.floor(x / 8), j = Math.floor(z / 8); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const c = treeCells.get((i + a) * 4096 + j + b); if (c) o.push(...c); } return o;
  };
  const carsNear = (x, z) => {
    const T = ctx.modules.traffic; if (!T) return []; const o = [];
    for (const list of [T.cars, T.parked]) for (const c of (typeof list === 'function' ? list() : list) || []) { const p = c.position || c.pos || c, cx = num(p.x, p[0]), cz = num(p.z, p[2], p[1]); if (cx === undefined || cz === undefined || Math.abs(cx - x) > 6 || Math.abs(cz - z) > 6) continue;
      const len = num(c.length, c.len, c.hl * 2, 4.2), wid = num(c.width, c.w, c.hw * 2, 1.8), dx = num(c.ux, c.dx, c.dir?.x), dz = num(c.uz, c.dz, c.dir?.z), yaw = num(c.yaw, c.heading, c.rotation?.y);
      const l = dx !== undefined && dz !== undefined ? Math.hypot(dx, dz) || 1 : 1;
      o.push({ x: cx, z: cz, hl: len / 2, hw: wid / 2, ux: dx !== undefined && dz !== undefined ? dx / l : yaw !== undefined ? Math.sin(yaw) : null, uz: dx !== undefined && dz !== undefined ? dz / l : yaw !== undefined ? Math.cos(yaw) : null }); }
    return o;
  };
  /** repousse un cercle de rayon r hors des murs, troncs et voitures */
  const pushOut = (x, z, r = R, feet) => {
    [x, z] = collision.resolve(x, z, r);
    for (const [tx, tz, tr] of treesNear(x, z)) { const dx = x - tx, dz = z - tz, d = Math.hypot(dx, dz), m = tr + r; if (d < m && d > 1e-5) { x = tx + dx / d * m; z = tz + dz / d * m; } }
    if (feet === undefined || feet < ctx.surfaceHeight(x, z, feet) + 1.5) for (const c of carsNear(x, z)) {
      const dx = x - c.x, dz = z - c.z;
      if (c.ux === null) { const d = Math.hypot(dx, dz), m = c.hw + .2 + r; if (d < m && d > 1e-5) { x = c.x + dx / d * m; z = c.z + dz / d * m; } continue; }
      const u = dx * c.ux + dz * c.uz, v = dx * c.uz - dz * c.ux, pu = c.hl + r - Math.abs(u), pv = c.hw + r - Math.abs(v); if (pu <= 0 || pv <= 0) continue;
      const nu = pu < pv ? u + Math.sign(u || 1) * pu : u, nv = pu < pv ? v : v + Math.sign(v || 1) * pv; x = c.x + nu * c.ux + nv * c.uz; z = c.z + nu * c.uz - nv * c.ux; }
    return collision.resolve(x, z, r);
  };
  const clear = (x, z) => { const [a, b] = pushOut(x, z, .5); return Math.hypot(a - x, b - z) < .02; };
  /** point accessible a pied le plus proche */
  const nearest = (x, z) => {
    if (!inZone(x, z)) { x = Math.max(-LIM + 1, Math.min(LIM - 1, x)); z = Math.max(-LIM + 1, Math.min(LIM - 1, z)); }
    for (let r = 0; r < 400; r += r < 30 ? .5 : 2) { const n = r ? Math.max(8, Math.ceil(r * 5)) : 1; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, px = x + r * Math.cos(a), pz = z + r * Math.sin(a); if (inZone(px, pz) && open[cell(px, pz)] && standable(px, pz) && clear(px, pz)) return [px, pz]; } }
    return [-52, -160];
  };
  return { LIM, R, inZone, limit, isDeep, standable, pushOut, nearest, reachable: (x, z) => inZone(x, z) && !!open[cell(x, z)] };
}
