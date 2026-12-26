// Altitude du sol. Triangulation (diagonale (i+1,j)-(i,j+1)) identique a pipeline/prepare.py ET au maillage rendu.
export function makeHeight(meta, core, far, roads) {
  const dec = v => v * meta.heightScale + meta.heightOffset;
  const tri = (g, n, step, half, x, z) => {
    const u = Math.min(Math.max((x + half) / step, 0), n - 1.001), v = Math.min(Math.max((z + half) / step, 0), n - 1.001);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i, h10 = g[k + 1], h01 = g[k + n];
    if (a + b <= 1) return dec(g[k] + (h10 - g[k]) * a + (h01 - g[k]) * b);
    const h11 = g[k + n + 1]; return dec(h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b));
  };
  const H = meta.coreHalf;
  const groundHeight = (x, z) => Math.abs(x) <= H && Math.abs(z) <= H ? tri(core, meta.coreN, meta.coreStep, H, x, z) : tri(far, meta.farN, meta.farStep, meta.farHalf, x, z);
  // Pont sur l'Ariege, cotes du nuage LiDAR : n = ecart a l'axe BD TOPO vu du bourg (+ = aval). Murs a -2,4 et 4,1-4,62 ; passerelle de bois 28 cm plus bas.
  const MAIN = { lo: -2.95, hi: 6.8, wall: [4.1, 4.62], drop: .28 };
  const bridges = roads.filter(r => r.bridge).map(r => { const hw = (r.width || 5) / 2 + 1.2, main = /Clausel/i.test(r.name || ''); return { hw, pts: r.pts, main, lo: main ? MAIN.lo : -hw, hi: main ? MAIN.hi : hw, sg: r.pts[0][1] < r.pts.at(-1)[1] ? -1 : 1 }; });
  const drop = (b, n) => b.main && n > 4.36 ? MAIN.drop : 0;
  /** hauteur du tablier si (x,z) est sur un pont, sinon null */
  const bridgeHeight = (x, z) => {
    for (const b of bridges) for (let i = 1; i < b.pts.length; i++) {
      const p = b.pts[i - 1], q = b.pts[i], dx = q[0] - p[0], dz = q[2] - p[2], l2 = dx * dx + dz * dz || 1;
      const t = ((x - p[0]) * dx + (z - p[2]) * dz) / l2; if (t < -.02 || t > 1.02) continue;
      const n = ((z - p[2]) * dx - (x - p[0]) * dz) / Math.sqrt(l2) * b.sg; if (n >= b.lo && n <= b.hi) return p[1] + (q[1] - p[1]) * t - drop(b, n);
    }
    return null;
  };
  // Raccord de 4 m a chaque about de pont : la grille de 2 m y creuse une marche entre la rue et le tablier.
  const RAMP = 4, ends = bridges.flatMap(b => [[b.pts[0], b.pts[1]], [b.pts.at(-1), b.pts.at(-2)]].map(([p, q], k) => { const l = Math.hypot(p[0] - q[0], p[2] - q[2]), ux = (p[0] - q[0]) / l, uz = (p[2] - q[2]) / l; return { x: p[0], y: p[1], z: p[2], ux, uz, b, sg: k === (b.sg < 0 ? 0 : 1) ? 1 : -1 }; }));
  const rampHeight = (x, z, g) => { for (const e of ends) { const dx = x - e.x, dz = z - e.z, s = dx * e.ux + dz * e.uz, t = dz * e.ux - dx * e.uz, n = t * e.sg; if (s < 0 || s > RAMP || n < e.b.lo || n > e.b.hi) continue;
      const far = groundHeight(e.x + e.ux * RAMP - e.uz * t, e.z + e.uz * RAMP + e.ux * t), y0 = e.y - drop(e.b, n), h = y0 + (far - y0) * s / RAMP; if (h - g < 2.5) return Math.max(g, h); } return g; };
  const mb = bridges.find(b => b.main), mp = mb && (mb.sg < 0 ? mb.pts.slice().reverse() : mb.pts), ms = mp?.reduce((s, p, i) => (s.push(i ? s[i - 1] + Math.hypot(p[0] - mp[i - 1][0], p[2] - mp[i - 1][2]) : 0), s), []);
  /** pont sur l'Ariege : at(t, n) = point du tablier a t metres du bourg ; offset(x, z) = [t, n] ou null */
  const mainBridge = mb && { ...MAIN, L: ms.at(-1), at(t, n = 0) { let i = 1; while (i < ms.length - 1 && ms[i] < t) i++; const p = mp[i - 1], q = mp[i], l = ms[i] - ms[i - 1], k = (t - ms[i - 1]) / l, ux = (q[0] - p[0]) / l, uz = (q[2] - p[2]) / l; return { x: p[0] + (q[0] - p[0]) * k - uz * n, y: p[1] + (q[1] - p[1]) * k, z: p[2] + (q[2] - p[2]) * k + ux * n, ux, uz }; },
    offset(x, z) { let r = null, d = 1e9; for (let i = 1; i < mp.length; i++) { const p = mp[i - 1], q = mp[i], l = ms[i] - ms[i - 1], ux = (q[0] - p[0]) / l, uz = (q[2] - p[2]) / l, a = (x - p[0]) * ux + (z - p[2]) * uz, n = (z - p[2]) * ux - (x - p[0]) * uz, e = Math.hypot(n, Math.max(0, -a, a - l)); if (e < d) { d = e; r = [ms[i - 1] + a, n]; } } return r; } };
  // Terrasses, parvis, quais : surfaces praticables posees au-dessus du terrain. add({ ring:[[x,z]...], height:(x,z)=>y })
  const plats = [], platforms = { list: plats, add(p) { const xs = p.ring.map(q => q[0]), zs = p.ring.map(q => q[1]); plats.push({ ...p, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }); } };
  const platformHeight = (x, z) => { let y = null; for (const p of plats) { if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue; let c = false; const r = p.ring;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
      if (c) { const h = typeof p.height === 'function' ? p.height(x, z) : p.height; if (y === null || h > y) y = h; } } return y; };
  /** sol praticable : tablier du pont sinon terrain. fromY (optionnel) : si on est nettement sous le tablier, renvoie le terrain. */
  const surfaceHeight = (x, z, fromY) => { let g = groundHeight(x, z); if (plats.length) { const h = platformHeight(x, z); if (h !== null && h > g) g = h; } const b = bridgeHeight(x, z); if (b === null) return rampHeight(x, z, g); return fromY !== undefined && fromY < b - 2 ? g : Math.max(b, g); };
  return { groundHeight, bridgeHeight, surfaceHeight, platforms, platformHeight, mainBridge };
}
