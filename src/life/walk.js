// Reseau pietonnier : bords de rue (a l'ecart des voitures, des murs et du mobilier), sentiers, escaliers, passages.
import { resample, Grid, obbDist, segDist } from './common.js';
export const R_BODY = .25;
const LANE = 1.62;                              // distance minimale a l'axe d'une voie circulee

export function buildWalk(ctx, net, obst, parked) {
  const { data, collision } = ctx, V = [], g = new Grid(4);
  const lane = net ? net.laneDist : () => 9;
  const pkHit = (x, z, r) => { let h = false; parked?.grid.near(x, z, 4, o => { if (obbDist(o, x, z) < r) h = true; }); return h; };
  const free = (x, z, r = .42) => { if (collision.buildingAt(x, z)) return false; const q = collision.resolve(x, z, r); if (Math.hypot(q[0] - x, q[1] - z) > .03) return false; return !obst.hit(x, z, .18) && !pkHit(x, z, .3) && !obst.inWater(x, z); };
  const ok = (x, z) => free(x, z) && lane(x, z, 3) >= LANE;
  const clear = (a, b, crossing) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / .4); for (let i = 1; i < n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n; if (crossing ? !free(x, z, .3) : !ok(x, z)) return false; } return true; };
  const add = (x, z, piece) => { const v = { i: V.length, x, z, piece, e: [] }; V.push(v); g.add(x, z, v); return v; };
  const link = (a, b, k = 1, c = null) => { const l = Math.hypot(a.x - b.x, a.z - b.z); a.e.push({ to: b, l, w: l * k, c }); b.e.push({ to: a, l, w: l * k, c }); };
  const inZone = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < data.meta.coreHalf - 15;
  let piece = 0; const heads = [];
  const chain = (Q, cost) => { let prev = null; piece++; Q.forEach(q => { if (!q) { if (prev) heads.push(prev); prev = null; return; } const v = add(q[0], q[1], piece); if (prev && clear([prev.x, prev.z], q)) link(prev, v, cost); else { if (prev) heads.push(prev); heads.push(v); } prev = v; }); if (prev) heads.push(prev); };
  for (const r of data.roads) {
    const P0 = r.pts.map(p => [p[0], p[2]]); if (!P0.some(p => inZone(...p))) continue; const P = resample(P0, 1.5);
    const path = !r.car || !r.width || ['Sentier', 'Chemin', 'Escalier', 'Route empierrée'].includes(r.nature);
    if (path) { chain(P.map(p => inZone(...p) && ok(...p) ? p : null), 1); continue; }
    if (r.speed > 50 && !r.bridge && !r.urban) continue;
    const N = P.length, nor = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    // pont : le trottoir n'existe que du cote aval (voir DECK dans ground_bridge.js)
    const clausel = r.bridge && /Clausel/i.test(r.name || ''), aval = r.pts[0][1] < r.pts[r.pts.length - 1][1] ? -1 : 1;
    for (const s of clausel ? [aval] : [1, -1]) {                  // programmation dynamique : decalage le plus proche du bord, le plus regulier
      const base = r.width / 2 + .55, O = []; for (let o = clausel ? 5.66 : r.bridge ? r.width / 2 + .4 : Math.max(.9, base - .5); o < (clausel ? 5.7 : r.bridge ? r.width / 2 + .45 : base + 4); o += .3) O.push(o);
      const C = P.map((p, i) => O.map(o => { const x = p[0] + nor[i][0] * s * o, z = p[1] + nor[i][1] * s * o; return inZone(x, z) && ok(x, z) ? Math.abs(o - base) * .5 : 1e5; }));
      const B = []; let c = C[0]; for (let i = 1; i < N; i++) { const b = [], n = O.map((_, k) => { let m = 1e12, bj = 0; for (let j = 0; j < O.length; j++) { const v = c[j] + (O[k] - O[j]) ** 2 * 6; if (v < m) { m = v; bj = j; } } b.push(bj); return m + C[i][k]; }); B.push(b); c = n; }
      let k = c.indexOf(Math.min(...c)); const Q = new Array(N); for (let i = N - 1; i >= 0; i--) { const o = O[k]; Q[i] = C[i][k] < 1e5 ? [P[i][0] + nor[i][0] * s * o, P[i][1] + nor[i][1] * s * o] : null; if (i) k = B[i - 1][k]; }
      chain(Q, 1);
    }
  }
  for (const o of data.osm) if (o.t === 'w' && ['footway', 'path', 'steps', 'pedestrian', 'service'].includes(o.tags.highway) && o.tags.access !== 'private' && o.pts.length > 1) chain(resample(o.pts, 1.5).map(p => inZone(...p) && ok(...p) ? p : null), 1);
  // raccords entre troncons voisins
  const join = (v, R) => { const best = new Map(); g.near(v.x, v.z, R, q => { if (q.piece === v.piece) return; const d = Math.hypot(q.x - v.x, q.z - v.z); if (d < R && d < (best.get(q.piece)?.[0] ?? 1e9)) best.set(q.piece, [d, q]); }); for (const [, q] of best.values()) if (!v.e.some(e => e.to === q) && clear([v.x, v.z], [q.x, q.z])) link(v, q, 1.35); };
  heads.forEach(v => join(v, 5.5)); for (let i = 0; i < V.length; i += 6) join(V[i], 4.6);
  // passages pietons : relier les deux rives
  const crossings = [];
  for (const o of data.osm) { if (o.t !== 'n' || o.tags.highway !== 'crossing') continue; const [cx, cz] = o.pts[0];
    let bd = 9, dir = null; for (const r of data.roads) if (r.car) for (let i = 1; i < r.pts.length; i++) { const p = r.pts[i - 1], q = r.pts[i], d = segDist(cx, cz, p[0], p[2], q[0], q[2]); if (d < bd) { bd = d; const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1; dir = [(q[0] - p[0]) / l, (q[2] - p[2]) / l]; } }
    const c = { x: cx, z: cz, on: 0, wait: 0 }; if (!dir) continue; c.ux = dir[0]; c.uz = dir[1]; crossings.push(c);
    const best = [null, null]; g.near(cx, cz, 9, v => { const t = -(v.x - cx) * dir[1] + (v.z - cz) * dir[0], u = (v.x - cx) * dir[0] + (v.z - cz) * dir[1], k = t > 0 ? 1 : 0, sc = Math.abs(t) + Math.abs(u) * 2.2; if (Math.abs(t) > .8 && Math.abs(u) < 3.5 && (!best[k] || sc < best[k][0])) best[k] = [sc, v]; });
    if (best[0] && best[1]) { const [a, b] = [best[0][1], best[1][1]]; if (clear([a.x, a.z], [b.x, b.z], true)) { link(a, b, 1.1, c); c.a = a; c.b = b; } }
  }
  // composante principale
  const comp = new Int32Array(V.length).fill(-1), size = []; for (const v of V) if (comp[v.i] < 0) { const k = size.length; let n = 0; const st = [v]; comp[v.i] = k; while (st.length) { const q = st.pop(); n++; for (const e of q.e) if (comp[e.to.i] < 0) { comp[e.to.i] = k; st.push(e.to); } } size.push(n); }
  const main = size.indexOf(Math.max(...size)); for (const v of V) v.ok = comp[v.i] === main;
  // contraction des chaines : noeuds = degre != 2 ou extremites de passage
  const nodes = V.filter(v => v.ok && (v.e.length !== 2 || v.e.some(e => e.c))); nodes.forEach(v => { v.node = true; v.arcs = []; });
  for (const v of nodes) for (const e of v.e) { const P = [v]; let p = v, q = e.to, w = e.w; while (!q.node) { P.push(q); const n = q.e[0].to === p ? q.e[1] : q.e[0]; w += n.w; p = q; q = n.to; if (P.length > 4000) break; } P.push(q); v.arcs.push({ to: q, w, P, c: e.c }); }
  const good = V.filter(v => v.ok);
  /** chemin entre deux noeuds ; renvoie une suite [{x,z,c}] (c = passage pieton entre ce point et le suivant) */
  let mark = 0; const path = (a, b) => {
    mark++; const H = [], push = (f, v) => { H.push([f, v]); let i = H.length - 1; while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, pop = () => { const t = H[0], l = H.pop(); if (H.length) { H[0] = l; for (let i = 0; ;) { let m = i, L = 2 * i + 1; if (L < H.length && H[L][0] < H[m][0]) m = L; if (L + 1 < H.length && H[L + 1][0] < H[m][0]) m = L + 1; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } } return t; };
    a.m = mark; a.g = 0; a.from = null; push(0, a);
    while (H.length) { const [, v] = pop(); if (v.d === mark) continue; v.d = mark; if (v === b) { const arcs = []; for (let q = b; q.from; q = q.from.v) arcs.unshift(q.from.arc); const out = [{ x: a.x, z: a.z, c: null }]; for (const k of arcs) { out[out.length - 1].c = k.c; for (let i = 1; i < k.P.length; i++) out.push({ x: k.P[i].x, z: k.P[i].z, c: null }); } return out; }
      for (const k of v.arcs) { const n = v.g + k.w; if (k.to.m !== mark || n < k.to.g) { k.to.m = mark; k.to.g = n; k.to.from = { v, arc: k }; if (k.to.d === mark) k.to.d = 0; push(n + Math.hypot(k.to.x - b.x, k.to.z - b.z), k.to); } } }
    return null;
  };
  const nearest = (x, z, R = 40) => { let b = null, m = R; for (const v of nodes) { const d = Math.hypot(v.x - x, v.z - z); if (d < m) { m = d; b = v; } } return b; };
  return { V: good, nodes, crossings, path, nearest, ok, free, lane, stats: { sommets: V.length, principal: good.length, noeuds: nodes.length, passages: crossings.length, relies: crossings.filter(c => c.a && c.a.ok).length } };
}
