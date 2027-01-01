// Eclairage public : consoles murales, mats de style et mats routiers poses le long des rues, plus mise en lumiere de l'eglise.
// La lumiere est calculee dans les shaders (sky-chunks.js) depuis une texture : grille -> lampes proches -> occlusion par les facades.
import * as THREE from 'three';
import { Kit, furnitureMaterial } from './furniture_kit.js';
import { skyG, lampTex, LAMP_W, LAMP_CELL, LAMP_GRID, LAMP_VIS } from './sky-chunks.js';
const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

/** Mats fixes releves sur place : { x, z, cap (degres, 0 = nord : direction de la crosse), h }. Poses avant les autres : aucune lampe inventee a moins d'une portee. */
const FIXES = [{ x: 132.0, z: -791.75, cap: 222, h: 4 }, { x: 156.1, z: -777.55, cap: 60, h: 4 }];
/** Troncons sans eclairage public (identifiants BD TOPO) : chemin de Dabiou, de l'immeuble de la residence a l'entree du lotissement. */
const SANS = new Set(['TRONROUT0000000073585375']);
export async function create(ctx) {
  const { data, collision, scene, uniforms, time } = ctx, at = collision.buildingAt, H = data.meta.coreHalf - 8;
  // --- rues, indexees par cases de 20 m
  const roads = data.roads.filter(r => r.car || r.nature === 'Escalier'), wOf = r => r.nature === 'Escalier' ? 2 : r.width || 3, segs = new Map(), kk = (x, z) => Math.floor(x / 20) * 1000 + Math.floor(z / 20);
  for (const r of roads) for (let i = 1; i < r.pts.length; i++) { const p = r.pts[i - 1], q = r.pts[i], s = [p[0], p[2], q[0], q[2], wOf(r) / 2], n = Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / 10) + 1, seen = new Set(); for (let k = 0; k <= n; k++) { const x = p[0] + (q[0] - p[0]) * k / n, z = p[2] + (q[2] - p[2]) * k / n; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) seen.add(kk(x + a * 20, z + b * 20)); } for (const k of seen) (segs.get(k) || segs.set(k, []).get(k)).push(s); }
  /** distance au bord de chaussee le plus proche (negative : sur la chaussee) */
  const edge = (x, z) => { let m = 99; for (const [ax, az, bx, bz, w] of segs.get(kk(x, z)) || []) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t) - w); } return m; };
  const free = (x, z, r) => { if (at(x, z)) return false; const p = collision.resolve(x, z, r); return Math.hypot(p[0] - x, p[1] - z) < 1e-3; };

  // La largeur BD TOPO est souvent plus etroite que l'enrobe dessine, et l'axe decale : la carte des sols fait foi pour les mats.
  const surf = ctx.modules.ground?.surfaceType, ROULE = new Set(['chaussee', 'passage', 'parking', 'eau']), auSec = (x, z, m = .3) => !surf || ![[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].some(([a, b]) => ROULE.has(surf(x + a, z + b)));
  const troncs = new Map(), kt = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4); for (const a of ctx.modules.vegetation?.trees || []) { const k = kt(a.x, a.z); (troncs.get(k) || troncs.set(k, []).get(k)).push(a); }
  const tronc = (x, z) => { for (let a = -4; a < 5; a += 4) for (let b = -4; b < 5; b += 4) for (const q of troncs.get(kt(x + a, z + b)) || []) if (Math.hypot(q.x - x, q.z - z) < q.trunk + .4) return true; return false; };
  /** pied de mat du cote (nx,nz) de l'axe : pres du bord theorique, sinon au premier sol hors chaussee, sans franchir de mur ; null si rien a moins de 5 m */
  const pied = (x, z, nx, nz, w) => { const g0 = ctx.groundHeight(x, z), P = o => [x + nx * (w + o), z + nz * (w + o)], ok = (X, Z) => free(X, Z, .35) && edge(X, Z) >= .4 && ctx.bridgeHeight(X, Z) === null && auSec(X, Z) && !tronc(X, Z) && !ctx.modules.walls?.passage?.(X, Z, .3) && Math.abs(ctx.groundHeight(X, Z) - g0) <= 1.2;
    for (const o of [.75, 1.1, .5]) { const q = P(o); if (ok(...q)) return q; }
    if (surf) for (let o = .6; o < 5; o += .15) { const q = P(o); if (!free(...q, .12)) return null; if (ok(...q)) return q; } return null; };

  // --- implantation
  const lamps = [], cells = new Map(), ck = (x, z) => Math.floor(x / 30) * 1000 + Math.floor(z / 30), near = (x, z, d) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const l of cells.get(ck(x + a * 30, z + b * 30)) || []) if ((l.x - x) ** 2 + (l.z - z) ** 2 < d * d) return true; return false; };
  const put = l => { lamps.push(l); const k = ck(l.x, l.z); (cells.get(k) || cells.set(k, []).get(k)).push(l); };
  const centre = (x, z) => Math.hypot(x + 35, z + 125) < 230;
  /** essaie de poser une lampe pres de l'axe (x,z), tangente (tx,tz), demi-largeur w, cote prefere s */
  const tryAt = (x, z, tx, tz, w, s, major, gap, mode) => {
    const old = centre(x, z), nx = -tz * s, nz = tx * s;
    if (near(x, z, gap)) return false;
    // facade proche : console murale
    let wall = 0; if (mode === 'mur') for (let d = w * .6; d < w + 2.6; d += .15) if (at(x + nx * d, z + nz * d)) { wall = d; break; }
    if (wall) { const b = at(x + nx * wall, z + nz * wall); if (b.h >= 4.6 && !b.light) {
        // normale reelle du mur : arete la plus proche
        let best = 9, n = null; for (let i = 0; i < b.ring.length; i++) { const p = b.ring[i], q = b.ring[(i + 1) % b.ring.length], dx = q[0] - p[0], dz = q[1] - p[1], L2 = dx * dx + dz * dz, X = x + nx * wall, Z = z + nz * wall, t = ((X - p[0]) * dx + (Z - p[1]) * dz) / L2, L = Math.sqrt(L2); if (t * L < .5 || (1 - t) * L < .5) continue; const cx = p[0] + dx * t, cz = p[1] + dz * t, e = Math.hypot(X - cx, Z - cz); if (e < best) { best = e; let a = -dz / L, c = dx / L; if (a * (x - cx) + c * (z - cz) < 0) { a = -a; c = -c; } n = [cx, cz, a, c]; } }
        if (n && best < .4 && n[2] * -nx + n[3] * -nz > .75 && !at(n[0] + n[2] * .35, n[1] + n[3] * .35)) { const arm = old ? .85 : 1.1, g = ctx.surfaceHeight(n[0] + n[2] * arm, n[1] + n[3] * arm), y = g + Math.min(old ? 4.7 : 5.6, b.h - .5); put({ x: n[0] + n[2] * arm, y, z: n[1] + n[3] * arm, ax: n[0], az: n[1], yaw: Math.atan2(-n[3], n[2]), type: old ? 0 : 1, ground: g }); return true; } } }
    if (mode === 'mur') return false;
    // sinon mat au bord de la chaussee
    const q = pied(x, z, nx, nz, w); if (q) { const [X, Z] = q, g = ctx.groundHeight(X, Z), modern = !old && major, h = old ? 4.1 : modern ? 7.2 : 5.4, arm = old ? 0 : modern ? 1.3 : .7;
      put({ x: X - nx * arm, y: g + h, z: Z - nz * arm, ax: X, az: Z, yaw: Math.atan2(nz, -nx), type: old ? 2 : modern ? 4 : 3, ground: g }); return true; }
    return false;
  };
  /** cote ou poser un mat : celui qui a un trottoir, sinon le cote habituel s */
  const cote = (x, z, tx, tz, w, s) => { if (!surf) return s; const T = k => { const q = pied(x, z, -tz * k, tx * k, w); return !!q && surf(...q) === 'trottoir'; }; return !T(s) && T(-s) ? -s : s; };
  for (const f of FIXES) { const a = f.cap * Math.PI / 180, g = ctx.groundHeight(f.x, f.z), ux = Math.sin(a), uz = -Math.cos(a); put({ x: f.x + ux * .4, y: g + f.h, z: f.z + uz * .4, ax: f.x, az: f.z, yaw: Math.atan2(-uz, ux), type: 5, ground: g }); }
  /** lampadaire OpenStreetMap tombe sur la chaussee : ramene au bord s'il est a moins de 1,5 m, sinon laisse ou il est */
  const recale = (x, z) => { if (!auSec(x, z, 0)) for (let d = .25; d <= 1.5; d += .25) for (let k = 0; k < 16; k++) { const X = x + Math.cos(k * Math.PI / 8) * d, Z = z + Math.sin(k * Math.PI / 8) * d; if (auSec(X, Z, .2) && free(X, Z, .3)) return [X, Z]; } return [x, z]; };
  for (const o of data.osm) if (o.tags.highway === 'street_lamp') { const [x, z] = recale(...o.pts[0]); if (!free(x, z, .3)) continue; const g = ctx.groundHeight(x, z), t = centre(x, z) ? 2 : 3; put({ x, y: g + (t === 2 ? 4.1 : 5.4), z, ax: x, az: z, yaw: 0, type: t, ground: g }); }
  // les rues les plus importantes d'abord, pour qu'elles gardent un rythme regulier
  for (const r of [...roads].sort((a, b) => a.importance - b.importance || (a.name || '~').localeCompare(b.name || '~'))) {
    if (!r.urban || r.private || r.bridge || !/chauss|Rond|Escalier/.test(r.nature)) continue;
    const w = wOf(r) / 2, major = w >= 2.4 || r.importance <= 4, n0 = lamps.length; let s = hash(r.pts[0][0] | 0, 3) > .5 ? 1 : -1, acc = 0;
    for (let i = 1; i < r.pts.length; i++) { const p = r.pts[i - 1], q = r.pts[i], L = Math.hypot(q[0] - p[0], q[2] - p[2]); if (L < .01) continue; const tx = (q[0] - p[0]) / L, tz = (q[2] - p[2]) / L;
      for (let d = 1.5 - acc % 1.5; d < L; d += 1.5) { const x = p[0] + tx * d, z = p[2] + tz * d; if (Math.abs(x) > H || Math.abs(z) > H) continue; const gap = centre(x, z) ? 22 : major ? 29 : 27; const late = w < 2.4 ? 3 : 0;   // rues etroites : on attend une facade avant de se rabattre sur un mat
        if (tryAt(x, z, tx, tz, w, s, major, gap, 'mur') || tryAt(x, z, tx, tz, w, -s, major, gap + 1.5, 'mur')) continue;
        if (near(x, z, gap + late)) continue; const c = cote(x, z, tx, tz, w, s); tryAt(x, z, tx, tz, w, c, major, gap + late, 'mat') || tryAt(x, z, tx, tz, w, -c, major, gap + late + 2.5, 'mat'); } acc += L; }
    if (SANS.has(r.id)) lamps.length = n0;   // retirees apres coup : leur place reste prise dans « cells », les rues voisines gardent leurs lampes
  }
  // Pont sur l'Ariege : sept candelabres sur le mur qui separe la chaussee de la passerelle (vue aerienne)
  if (ctx.mainBridge) for (const t of [20, 39.6, 60.6, 80.6, 100.7, 120.9, 140.9]) { const q = ctx.mainBridge.at(t, 4.36), g = q.y + 1; put({ x: q.x, y: g + 4.1, z: q.z, ax: q.x, az: q.z, yaw: 0, type: 2, ground: g }); }
  // Autres ponts : candelabres des deux cotes
  for (const r of data.roads) if (r.bridge && r.car && !/Clausel/i.test(r.name || '')) { let acc = 8, s = 1; for (let i = 1; i < r.pts.length; i++) { const p = r.pts[i - 1], q = r.pts[i], L = Math.hypot(q[0] - p[0], q[2] - p[2]); acc += L; if (acc < 25) continue; const nx = -(q[2] - p[2]) / L * s, nz = (q[0] - p[0]) / L * s, o = (r.width || 5) / 2 + .95, x = q[0] + nx * o, z = q[2] + nz * o; if (near(x, z, 16)) continue; const g = ctx.bridgeHeight(q[0], q[2]) ?? q[1]; put({ x, y: g + 4.1, z, ax: x, az: z, yaw: 0, type: 2, ground: g }); acc = 0; s = -s; } }
  for (const l of lamps) l.delay = hash(l.x, l.z);

  // --- projecteurs de l'eglise : au pied des murs exterieurs, visant l'edifice
  const floods = [], eg = data.buildings.filter(b => b.nature === 'Eglise' && Math.hypot(b.ring[0][0] + 10, b.ring[0][1] + 85) < 60);
  for (const b of eg) for (let i = 0; i < b.ring.length; i++) { const p = b.ring[i], q = b.ring[(i + 1) % b.ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 2) continue; for (let d = Math.min(L / 2, 5); d < L; d += 11) { const x = p[0] + (q[0] - p[0]) * d / L, z = p[1] + (q[1] - p[1]) * d / L; let nx = -(q[1] - p[1]) / L, nz = (q[0] - p[0]) / L; if (at(x + nx * .4, z + nz * .4) === b) { nx = -nx; nz = -nz; }
      for (const o of [6.5, 5, 3.5]) { const X = x + nx * o, Z = z + nz * o; let ok = true; for (let k = .5; k <= o + .3; k += .5) if (at(x + nx * k, z + nz * k)) ok = false; if (!ok || floods.some(f => Math.hypot(f.x - X, f.z - Z) < 8)) continue; floods.push({ x: X, y: ctx.groundHeight(X, Z) + .35, z: Z, az: Math.atan2(-nz, -nx), tall: b.h > 25 }); break; } } }

  // clocher : projecteurs poses sur les toits voisins
  for (const b of eg) if (b.h > 25) { const n = b.ring.length, cx = b.ring.reduce((a, p) => a + p[0], 0) / n, cz = b.ring.reduce((a, p) => a + p[1], 0) / n, rb = Math.max(...b.ring.map(p => Math.hypot(p[0] - cx, p[1] - cz)));
    for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * Math.PI + .4, X = cx + Math.cos(a) * (rb + 9), Z = cz + Math.sin(a) * (rb + 9), o = at(X, Z); if (o === b) continue; floods.push({ x: X, y: o ? o.gmin + o.h + .5 : ctx.groundHeight(X, Z) + .35, z: Z, az: a + Math.PI, tall: true }); } }

  // --- texture de lumiere ; neons (mode 2077) : [{ x, y, z, R, I, c: [r, v, b] }], teinte codee dans le 3e nombre
  const pack = c => c.reduce((s, v) => s * 256 + Math.max(1, Math.min(255, Math.round(v * 255))), 0), FROID = pack([.62, .95, 1]), SODIUM = pack([1, .58, .22]);
  const bake = neons => {
    const nCells = LAMP_GRID * LAMP_GRID, per = 2 + LAMP_VIS / 4, slots = Math.floor(LAMP_W / per), row0 = Math.ceil(nCells * 2 / LAMP_W), all = [...lamps, ...floods, ...(neons || [])], nF = lamps.length + floods.length, hT = row0 + Math.ceil(all.length / slots), T = new Float32Array(LAMP_W * hT * 4).fill(-1), grid = Array.from({ length: nCells }, () => []);
    all.forEach((l, n) => {
      const base = (row0 + Math.floor(n / slots)) * LAMP_W + n % slots * per, o = base * 4, isN = n >= nF, isF = !isN && n >= lamps.length, R = isN ? l.R : l.R = isF ? (l.tall ? 46 : 34) : l.type === 4 ? 30 : 27;
      T.set([l.x, l.y - (isF ? 0 : .12), l.z, isN ? 0 : isF ? .35 : l.delay * .7], o); T.set(isN ? [R, l.I, pack(l.c), 0] : isF ? [R, l.tall ? 1500 : 480, l.az, 1] : [R, [85, 95, 75, 95, 160, 80][l.type], neons ? (centre(l.x, l.z) || l.delay > .5 ? FROID : SODIUM) : 0, 0], o + 4);
      const pas = isN ? .45 : .3; if (isN && l.libre) T.fill(R, o + 8, o + 8 + LAMP_VIS); else if (!isF) for (let a = 0; a < LAMP_VIS; a++) { const c = Math.cos(a / LAMP_VIS * 2 * Math.PI), s = Math.sin(a / LAMP_VIS * 2 * Math.PI); let d = .2; for (; d < R; d += pas) { const b = at(l.x + c * d, l.z + s * d); if (b && b.gmin + b.h > l.y - 1.5) break; } T[o + 8 + a] = d; }
      const i0 = Math.floor((l.x - R) / LAMP_CELL) + LAMP_GRID / 2, i1 = Math.floor((l.x + R) / LAMP_CELL) + LAMP_GRID / 2, j0 = Math.floor((l.z - R) / LAMP_CELL) + LAMP_GRID / 2, j1 = Math.floor((l.z + R) / LAMP_CELL) + LAMP_GRID / 2;
      for (let j = Math.max(0, j0); j <= Math.min(LAMP_GRID - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(LAMP_GRID - 1, i1); i++) { const cx = (i + .5 - LAMP_GRID / 2) * LAMP_CELL, cz = (j + .5 - LAMP_GRID / 2) * LAMP_CELL, ex = Math.max(0, Math.abs(l.x - cx) - LAMP_CELL / 2), ez = Math.max(0, Math.abs(l.z - cz) - LAMP_CELL / 2), d = Math.hypot(ex, ez); if (d < R) grid[j * LAMP_GRID + i].push([d / R, base]); }
    });
    grid.forEach((c, i) => c.sort((a, b) => a[0] - b[0]).slice(0, 8).forEach(([, b], k) => { T[i * 8 + k] = b; }));
    return { data: T, width: LAMP_W, height: hT };
  };
  const pose = image => { lampTex.dispose(); lampTex.image = image; lampTex.needsUpdate = true; }, jour = bake(null); let futur = null, cyber = false; pose(jour);

  // --- modeles detailles (outils du mobilier), en deux finesses ; genre « lueur » = verre lumineux. Repere : origine = point lumineux ramene a l'ancrage, +x vers la rue
  const IRON = 0x1b2420, GREY = 0x969ca0, LED = 0x5e6468, GLASS = 0xe9dfc8, PI = Math.PI, Q4 = PI / 4, K = new Kit();
  const col = (k, y, prof, c, m, seg = 16, x = 0, sharp = 0) => k.spin(prof, c, m, seg, k.loc(x, y, 0), sharp);
  /** crosse en volute : spirale de rayon r autour de (x, y), partant de l'angle a */
  const volute = (x, y, r, a, tours, s = 1) => Array.from({ length: Math.round(tours * 12) + 1 }, (_, i) => { const t = i / Math.round(tours * 12), q = r * (1 - .78 * t), g = a + s * t * tours * 2 * PI; return [x + Math.cos(g) * q, y + Math.sin(g) * q, 0]; });
  /** lanterne a quatre faces : verres, montants, cadres, toit a deux pans, cheminee, epi ; centre du verre en (x, 0) */
  const lantern = (k, x) => { const R2 = Math.SQRT2, sq = p => p.map(([a, b]) => [a * R2, b]); col(k, 0, sq([[.098, -.19], [.162, .185]]), GLASS, 'lueur', 4, x, Q4);
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { k.rod([x + i * .102, -.195, j * .102], [x + i * .167, .19, j * .167], .0085, IRON, 'fonte', 6); k.lathe && k.spin([[1e-4, 0], [.012, .004], [.010, .02], [.004, .034], [1e-4, .038]], IRON, 'fonte', 8, k.loc(x + i * .178, .215, j * .178)); }
    if (!k.lod) for (let f = 0; f < 4; f++) { const g = f * PI / 2, c = Math.cos(g), s = Math.sin(g), P = (u, y, w) => [x + c * w - s * u, y, s * w + c * u]; k.rod(P(-.13, .06, .1405), P(.13, .06, .1405), .005, IRON, 'fonte', 5); }
    col(k, 0, sq([[.02, -.245], [.075, -.235], [.108, -.215], [.112, -.205], [.112, -.19], [.095, -.188]]), IRON, 'fonte', 4, x, Q4); col(k, 0, sq([[.155, .182], [.186, .185], [.192, .195], [.186, .207], [.150, .235], [.095, .300], [.082, .318], [.090, .326], [.090, .336], [.062, .350], [.058, .385], [.078, .392], [.078, .402], [.03, .425], [.0, .43]]), IRON, 'fonte', 4, x, Q4);
    col(k, .428, [[.0, 0], [.012, 0], [.010, .012], [.022, .028], [.024, .042], [.014, .056], [.007, .068], [.010, .078], [.0, .105]], IRON, 'fonte', 12, x); };
  const plaque = (k, y, h, w, c, m) => { k.box(.009, y, 0, .018, h, w, c, m, 0, 0, 0, .004); for (const s of [-1, 1]) k.bolt(.018, y + s * h * .38, 0, .010, 'x'); };
  const wallOld = k => { lantern(k, .85); plaque(k, 0, .60, .075, IRON, 'fonte'); k.tube([[.015, .20, 0], [.18, .33, 0], [.42, .50, 0], [.66, .585, 0], [.82, .575, 0], [.85, .53, 0]], .0135, IRON, 'fonte', 10, 6).tube([[.015, -.24, 0], [.14, -.16, 0], [.27, .02, 0], [.36, .26, 0], [.39, .47, 0]], .0105, IRON, 'fonte', 8, 6); if (!k.lod) k.tube(volute(.155, .115, .105, 1.9, 1.6, -1), .0075, IRON, 'fonte', 7).tube(volute(.50, .40, .085, 2.3, 1.5, 1), .0070, IRON, 'fonte', 7).tube(volute(.68, .50, .058, 1.5, 1.4, -1), .006, IRON, 'fonte', 6); col(k, .515, [[.0, 0], [.02, .002], [.022, .018], [.012, .03], [.0, .032]], IRON, 'fonte', 12, .85); k.tube([[.012, .30, .025], [.012, .62, .025], [.004, .95, .02]], .006, 0x1b1c1e, 'gomme', 6, 3); };
  const wallNew = k => { plaque(k, 0, .26, .13, GREY, 'galva'); k.tube([[.01, 0, 0], [.18, .09, 0], [.45, .155, 0], [.80, .155, 0], [.98, .125, 0]], .027, GREY, 'galva', 14, 6); head(k, 1.12, .10, .46); k.tube([[.012, -.10, .03], [.012, -.5, .03], [.006, -1.2, .03]], .007, 0x2a2c2e, 'gomme', 6, 2); };
  /** tete a diodes : coque, ailettes, rotule, verre plat */
  const head = (k, x, y, L) => { k.box(x + .02, y + .012, 0, L, .046, .20, LED, 'metal', 0, 0, 0, .016).box(x + .03, y + .044, 0, L * .66, .030, .14, LED, 'metal', 0, 0, 0, .010); if (!k.lod) for (let i = 0; i < 9; i++) k.box(x - L * .20 + i * L * .058, y + .066, 0, .006, .022, .13, LED, 'metal', 0, 0, 0, .001); k.cyl(x - L / 2 - .015, y + .012, 0, .030, .030, .07, LED, 'metal', 16, 0, PI / 2).box(x + .04, y - .0135, 0, L * .72, .007, .155, GLASS, 'lueur'); if (!k.lod) k.cyl(x + L * .30, y + .07, 0, .020, .018, .022, 0x1f2224, 'plastique', 14); };
  const mastOld = k => { lantern(k, 0); col(k, -4.1, [[.0, -.15], [.165, -.15], [.165, .02], [.150, .045], [.150, .10], [.132, .125], [.128, .16], [.118, .52], [.126, .55], [.126, .575], [.100, .60], [.085, .66], [.080, .70], [.066, .74]], IRON, 'fonte', 8, 0, 0); const n = k.lod ? 0 : 12; col(k, -3.38, [[.060, 0], [.060, .05], [.056, .08], [.040, 2.62], [.050, 2.65], [.052, 2.68], [.042, 2.71], [.034, 2.76], [.030, 2.98], [.042, 3.02], [.050, 3.06], [.042, 3.10], [.030, 3.13], [.026, 3.16]], IRON, 'fonte', 18); for (let i = 0; i < n; i++) { const a = i / n * 2 * PI; k.rod([Math.cos(a) * .056, -3.26, Math.sin(a) * .056], [Math.cos(a) * .0415, -.82, Math.sin(a) * .0415], .0065, IRON, 'fonte', 5); }
    k.rod([-.25, -.60, 0], [.25, -.60, 0], .0105, IRON, 'fonte', 8); for (const s of [-1, 1]) { k.spin([[1e-4, -.02], [.016, -.012], [.018, 0], [.016, .012], [1e-4, .02]], IRON, 'fonte', 10, k.loc(s * .262, -.60, 0, 0, 0, PI / 2)); if (!k.lod) k.tube(volute(s * .062, -.475, .052, s > 0 ? -1.4 : 4.54, 1.35, s), .006, IRON, 'fonte', 6); } k.box(.110, -3.78, 0, .012, .22, .085, IRON, 'fonte').bolt(.117, -3.70, 0, .008, 'x', 0x33383a); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + Q4; k.bolt(Math.cos(a) * .138, -4.056, Math.sin(a) * .138, .011, 'y', 0x33383a); } };
  const mast = (k, h, arm) => { col(k, -h - .1, [[.0, 0], [.16, 0], [.16, .112], [.080, .118]], 0x8b8b86, 'beton', 4, 0, Q4); for (let i = 0; i < 4; i++) { const a = i * PI / 2; k.bolt(Math.cos(a) * .10, -h + .012, Math.sin(a) * .10, .014, 'y'); } col(k, -h, [[.078, .015], [.076, .05], [.074, .06], [.044, h + .06], [.0, h + .075]], GREY, 'galva', 18); k.box(.066, -h + .62, 0, .012, .36, .085, GREY, 'galva', 0, 0, .004).bolt(.073, -h + .76, 0, .008, 'x'); col(k, -h + 2.2, [[.066, 0], [.0672, .002], [.0668, .10], [.0655, .102]], 0xd8d8d2, 'plastique', 14); k.tube([[0, .03, 0], [arm * .12, .115, 0], [arm * .45, .165, 0], [arm - .28, .135, 0]], .027, GREY, 'galva', 14, 6); head(k, arm, .10, .52); };
  /** mat noir contemporain : fut droit, tete plate ovale en porte-a-faux */
  const mastDark = (k, h) => { const D = 0x23272d, disc = (y, t, s, x, m = 'metal', c = D) => k.spin([[.0, -t / 2], [.488, -t / 2], [.5, -t / 2 + .012 / s * .5], [.5, t / 2 - .008], [.485, t / 2], [.0, t / 2]], c, m, 32, new THREE.Matrix4().makeScale(.56 * s, 1, .27 * s).setPosition(x, y, 0)); col(k, -h, [[.060, -.1], [.060, .02], [.0575, .03], [.0555, h - .01]], D, 'metal', 20); col(k, -h, [[.058, 0], [.095, 0], [.095, .012], [.061, .018]], D, 'metal', 20); col(k, -.55, [[.0560, 0], [.0585, .002], [.0585, .016], [.0560, .018]], D, 'metal', 20); k.box(.0555, -h + .55, 0, .008, .30, .07, D, 'metal').bolt(.060, -h + .66, 0, .007, 'x', 0x55595c); disc(.040, .034, 1, .2); disc(.066, .022, .82, .19); if (!k.lod) for (let i = -3; i <= 3; i++) k.box(.19 + i * .045, .082, 0, .006, .012, .15, D, 'metal', 0, 0, 0, .001); disc(.0215, .006, .80, .23, 'lueur', GLASS); };
  const kinds = [wallOld, wallNew, mastOld, k => mast(k, 5.4, .7), k => mast(k, 7.2, 1.3), k => mastDark(k, 4)].map(f => [K.model(f, 0), K.model(f, 1)]);
  const uLamp = { value: 0 }, uTint = { value: new THREE.Color(1, .66, .32) };
  const mat = furnitureMaterial(null); mat.name = 'lampadaire'; mat.side = THREE.FrontSide; const base = mat.onBeforeCompile; mat.customProgramCacheKey = () => 'lampadaire';
  mat.onBeforeCompile = s => { base(s); s.uniforms.uLamp = uLamp; s.uniforms.uTint = uTint; s.vertexShader = 'attribute float aDelay; uniform float uLamp; varying float vGlow;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = step(12.5*16., aM.z) * smoothstep( 0., .22, uLamp - aDelay * .7 );');
    s.fragmentShader = 'uniform vec3 uTint; varying float vGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uTint * vGlow * 13.;'); };
  const group = new THREE.Group(); group.name = 'lampadaires'; const mtx = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0), sets = [];
  kinds.forEach((G, t) => { const L = lamps.filter(l => l.type === t); if (!L.length) return; const M = L.map(l => new THREE.Matrix4().makeRotationAxis(Y, l.yaw).setPosition(l.ax, l.y, l.az)); sets.push({ L, M, mesh: G.map((g, lod) => { g.setAttribute('aDelay', new THREE.InstancedBufferAttribute(new Float32Array(L.length), 1)); const m = new THREE.InstancedMesh(g, mat, L.length); m.castShadow = m.receiveShadow = true; m.name = `lampes_${t}_${lod}`; M.forEach((x, i) => m.setMatrixAt(i, x)); m.computeBoundingSphere(); m.frustumCulled = !!lod; group.add(m); return m; }) }); });
  /** modele complet a moins de 42 m, silhouette au-dela */
  const last = new THREE.Vector3(1e9, 0, 0), tri = () => { const p = ctx.camera.position; if (last.distanceToSquared(p) < 4) return; last.copy(p); for (const { L, M, mesh } of sets) { const n = [0, 0]; L.forEach((l, i) => { const o = (l.x - p.x) ** 2 + (l.y - p.y) ** 2 + (l.z - p.z) ** 2 < 42 * 42 ? 0 : 1, m = mesh[o], k = n[o]++; m.setMatrixAt(k, M[i]); m.geometry.attributes.aDelay.array[k] = l.delay; }); mesh.forEach((m, o) => { m.count = n[o]; m.visible = n[o] > 0; m.instanceMatrix.needsUpdate = m.geometry.attributes.aDelay.needsUpdate = true; }); } };

  // --- halos : un seul appel, taille minimale a l'ecran pour que les lampes lointaines restent visibles sans scintiller
  const hg = new THREE.InstancedBufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); hg.setIndex([0, 1, 2, 0, 2, 3]); hg.instanceCount = lamps.length;
  hg.setAttribute('aPos', new THREE.InstancedBufferAttribute(Float32Array.from(lamps.flatMap(l => [l.x, l.y - (l.type === 0 || l.type === 2 ? 0 : .02), l.z, l.delay])), 4));
  const hm = new THREE.ShaderMaterial({ uniforms: { uLamp, uTint, uMist: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false,
    vertexShader: `attribute vec4 aPos; uniform float uLamp; varying vec2 vQ; varying float vI; void main() { vQ = position.xy; float on = smoothstep( 0., .22, uLamp - aPos.w * .7 ); vec4 p = viewMatrix * vec4( aPos.xyz, 1. ); float d = - p.z, r = max( .62, d * .0042 ); vI = on * ( .62 * .62 ) / ( r * r ) * exp( - d / 1500. ); p.xy += position.xy * r; p.xyz *= 1. - min( .35 / max( d, .5 ), .5 ); gl_Position = on <= 0. ? vec4( 2., 2., 2., 1. ) : projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 uTint; uniform float uMist; varying vec2 vQ; varying float vI; void main() { float r = length( vQ ); if ( r > 1. ) discard; float k = 1. - r; float g = k * k * k * .55 + exp( - r * r * 60. ) * 2.; gl_FragColor = vec4( uTint * g * vI * ( .8 + uMist ), 1. );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const halo = new THREE.Mesh(hg, hm); halo.frustumCulled = false; halo.renderOrder = 20; halo.name = 'halos'; group.add(halo); scene.add(group);

  // --- allumage : autour du coucher du soleil, chaque lampe avec son propre retard
  const update = () => {
    tri(); const p = 1 - THREE.MathUtils.smoothstep(time.sunElev, -5.5, .5); uLamp.value = p; halo.visible = p > 0; hm.uniforms.uMist.value = skyG[4] * 250 + (cyber ? .8 : 0);
    // les lampes dominent moins tant que le ciel est clair (adaptation de l'oeil)
    const k = .55 + .45 * uniforms.night.value; skyG[8] = p > 0 ? 1 : 0; skyG[9] = p; skyG[12] = k; skyG[13] = .7 * k; skyG[14] = .4 * k; skyG[16] = 1.05 * k; skyG[17] = .7 * k; skyG[18] = .36 * k;
    if (cyber) { skyG[12] = skyG[13] = skyG[14] = .62 * k; skyG[16] = .16 * k; skyG[17] = .50 * k; skyG[18] = .62 * k; }
  };
  update();
  /** eclairage de 2077 : lampes froides ou au sodium, eglise cyan, plus une lumiere par enseigne (liste gardee pour les fois suivantes) ; null : retour a aujourd'hui */
  const setCyber = neons => { cyber = !!neons; if (cyber) futur ||= bake(neons); pose(cyber ? futur : jour); uTint.value.setRGB(...(cyber ? [.55, .95, 1] : [1, .66, .32])); update(); };
  return { update, setCyber, lamps: lamps.map(({ x, y, z, type }) => ({ x, y, z, type })), floods, group };
}
