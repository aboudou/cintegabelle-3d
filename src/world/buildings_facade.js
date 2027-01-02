// Composition des facades et des toits d'un batiment a partir de buildings_geo.json.
import * as THREE from 'three';
import { L, M, hex, hash, Face } from './buildings_mesh.js';
import { FAC } from './buildings_mat.js';
import { tradeOf } from './buildings_shops.js';
import { rod } from './buildings_custom_site.js';
/** enregistre un element fin pour buildings_detail.js (absent en quality=low et dans les controles) */
const item = (B, F, t, u, o) => { if (!B.items) return; const p = F.P(u, 0, 0); B.items.push({ t, x: p[0], z: p[2], F: [F.x, F.z, F.rx, F.rz], ...o }); };
const pick = (a, t) => a[Math.min(a.length - 1, t * a.length | 0)];
const OLD = ['d9bd92', 'e2d0ae', 'd7a58c', 'cfc3ae', 'e6dcc6', 'dcb277', 'c9a98c', 'd8c3a0', 'e0b79c'].map(h => hex(parseInt(h, 16))), NEW = ['e8dcc4', 'e3cfae', 'ecdfcb', 'dfc6a4', 'e9d3b8', 'e6e0d4', 'd9bfa0', 'e4c4a6'].map(h => hex(parseInt(h, 16)));
const SHUT = ['8a9bbd', '7b93a5', 'b4b9b6', '5a7558', '8fa58a', '6a2c30', '6b4a34', 'd9d5c9', '6f8fa8', '94a9b8', '4f6a63', '8c5b3c'].map(h => hex(parseInt(h, 16))), SHUTN = ['eceae4', '7a5236', 'e6e2d8', '8d949a', '6d86a0', '6d3034', 'c9b394', '55606a'].map(h => hex(parseInt(h, 16)));
const WOODS = ['6b4a30', '5a3c28', '3f5a4c', '4a5a70', '6a2c2c', '7c5a3c', 'e4e0d6', '5c6b72'].map(h => hex(parseInt(h, 16)));
const W3 = [255, 255, 255], BRK = [255, 250, 244], STONE = hex(0xd9cdb4), WHITE = hex(0xece8df);
/** graine d'un batiment : ne depend que du cleabs, jamais de l'ordre des donnees */
export const SALT = 1642;
export const seedOf = (id, salt = SALT) => { let h = 2166136261 ^ salt; for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619); h ^= h >>> 15; return (h >>> 0) & 0xffff; };
/** facades connues sur place, a la place du tirage. Mairie : enduit rouge sombre, tours de baies en brique (volets ecartes d'autant), cordon de trois assises entre les deux niveaux */
const VU = { BATIMENT0000000348056471: { wall: L.ENDUIT, col: hex(0x7b3d36), tour: { l: L.BRICK, c: [236, 206, 192], w: .2, rot: true }, ecart: .2, cordon: 3 } };
/** hauteur d'une assise de la couche brique : 28 par motif */
const ASSISE = 1 / M / 28;
/** description deterministe d'un batiment */
export function describe(b, g, i, tag, salt) {
  i = seedOf(b.id, salt);
  const cx = b.ring.reduce((s, p) => s + p[0], 0) / b.ring.length, cz = b.ring.reduce((s, p) => s + p[1], 0) / b.ring.length, h = k => hash(i * 31 + 7, k);
  let area = 0; b.ring.forEach((p, n) => { const q = b.ring[(n + 1) % b.ring.length]; area += p[0] * q[1] - q[0] * p[1]; }); area = Math.abs(area) / 2;
  let tot = 0, cov = 0; for (const w of g.w) for (let k = 0; k < w[5].length; k += 4) { const l = w[5][k + 1] - w[5][k]; tot += l; if (w[5][k + 2] < .5) cov += l; }
  const y = +b.year || 0, d = Math.hypot(cx + 50, cz + 110), party = cov / (tot || 1), old = y ? y < 1945 : (d < 270 || (party > .22 && d < 420)), W = b.walls || '';
  let kind = old ? 'old' : 'pav'; if (b.nature.startsWith('Indus') || (area > 420 && !old && (b.h || 4) < 7 && b.usage !== 'Résidentiel')) kind = 'indus'; if (b.light || area < 24) kind = 'light'; if (tag?.pub) kind = old ? 'old' : 'pub';
  const t = h(1), c = { i, b, g, h, cx, cz, area, kind, old, party, tag, pub: !!tag?.pub };
  if (kind === 'light') { c.wall = t < .4 ? L.PARPAING : t < .6 ? L.BARDAGE : L.ENDUIT; c.wall2 = c.wall; c.col = c.wall === L.ENDUIT ? pick(old ? OLD : NEW, h(2)) : W3; if (d < 270 && t < .5) { c.wall = c.wall2 = t < .25 ? L.BRICK_OLD : L.GALET; c.col = W3; } }
  else if (kind === 'indus') { c.wall = c.wall2 = t < .55 ? L.TOLE : L.ENDUIT; c.col = pick([hex(0xd8d4c8), hex(0xc9c4b2), hex(0xbfc6c4), hex(0xe2dccb)], h(2)); }
  else if (!old) { c.wall = c.wall2 = h(31) < .6 ? L.GRATTE : L.ENDUIT; c.col = pick(NEW, h(2)); }
  else { const q = h(3);
    if (W.includes('4')) c.wall = q < .27 ? (h(4) < .5 ? L.BRICK : L.BRICK_OLD) : q < .40 ? L.GALET : L.ENDUIT_OLD; else if (W.includes('1') || W.includes('2')) c.wall = q < .4 ? L.MOELLON : q < .65 ? L.GALET : L.ENDUIT_OLD; else c.wall = q < .22 ? (h(4) < .5 ? L.BRICK : L.BRICK_OLD) : q < .33 ? L.GALET : q < .4 ? L.MOELLON : L.ENDUIT_OLD;
    if (c.wall === L.ENDUIT_OLD && h(5) < .5) c.wall = L.ENDUIT; c.col = c.wall === L.ENDUIT || c.wall === L.ENDUIT_OLD ? pick(OLD, h(2)) : [255, 246 + h(2) * 9, 236 + h(6) * 18];
    c.wall2 = h(7) < .5 ? c.wall : h(7) < .68 ? L.GALET : h(7) < .92 ? L.ENDUIT_OLD : L.BRICK_OLD; }
  if (VU[b.id]) { Object.assign(c, VU[b.id]); c.wall2 = c.wall; }
  c.col2 = c.wall2 === c.wall ? c.col : c.wall2 === L.ENDUIT_OLD ? pick(OLD, h(8)) : W3; const masonry = c.wall <= L.MOELLON;
  // encadrements : brique, pierre ou bandeau peint
  const e = h(9); c.trim = !old ? (h(9) < .35 ? { l: L.LISSE, c: WHITE, w: .12 } : null) : masonry ? (c.wall === L.GALET || c.wall === L.MOELLON || e < .55 ? { l: L.BRICK, c: BRK, w: .24, rot: true } : { l: L.PIERRE, c: STONE, w: .17 }) : e < .42 ? { l: L.BRICK, c: BRK, w: .2, rot: true } : e < .8 ? { l: e < .6 ? L.PIERRE : L.LISSE, c: e < .6 ? STONE : WHITE, w: .15 } : null;
  if (kind === 'light' || kind === 'indus') c.trim = null; if (c.tour) c.trim = c.tour;
  c.arc = old && h(10) < .5 ? .13 : 0; c.shut = pick(old ? SHUT : SHUTN, h(11)); c.shutL = old ? (h(12) < .62 ? L.VOLET : L.PERSIENNE) : h(12) < .5 ? L.VOLET : L.PERSIENNE; c.roller = !old && h(13) < .45; c.frame = old ? pick([hex(0xe9e6dd), hex(0xe9e6dd), hex(0xcfd2cf), hex(0x7a5a40), hex(0x8d98a0)], h(14)) : pick([hex(0xf2f1ee), hex(0xf2f1ee), hex(0x7c5538), hex(0x565c62)], h(14)); c.door = pick(WOODS, h(15));
  // sol de reference et facade principale
  let best = -1; g.w.forEach((w, k) => { const len = Math.hypot(w[2] - w[0], w[3] - w[1]); let free = 0; for (let q = 0; q < w[5].length; q += 4) if (w[5][q + 2] > 1.6) free += w[5][q + 1] - w[5][q]; const s = (w[6] < 30 ? 3 + (30 - w[6]) * .25 : 1) * Math.min(free, 12) * (len > 2 ? 1 : .2); const nr = tag?.near && !tag.face && len > 2.8 && free > 2.5 && w[6] < 25 ? 200 - Math.hypot((w[0] + w[2]) / 2 - tag.near[0], (w[1] + w[3]) / 2 - tag.near[1]) : 0, fc = tag?.face, dot = fc ? ((w[3] - w[1]) * fc[0] - (w[2] - w[0]) * fc[1]) / (len || 1) : 0, sc = fc ? (dot > .7 ? 100 + len : 0) : nr || s; if (sc > best) { best = sc; c.main = k; } });
  // autres commerces du meme batiment : mur sur rue le plus proche
  for (const m of tag?.more || []) { let bd = 1e9, bk = -1; g.w.forEach((w, k) => { const len = Math.hypot(w[2] - w[0], w[3] - w[1]); if (k === c.main || c.moreAt?.[k] || len < 3 || w[6] > 20) return; const d = Math.hypot((w[0] + w[2]) / 2 - m.x, (w[1] + w[3]) / 2 - m.z); if (d < bd) { bd = d; bk = k; } }); if (bk >= 0) (c.moreAt ||= {})[bk] = m; }
  return c;
}
const at = (pr, u) => { for (let k = 0; k < pr.length; k += 4) if (u >= pr[k] - 1e-3 && u <= pr[k + 2] + 1e-3) return pr[k + 1] + (pr[k + 3] - pr[k + 1]) * (u - pr[k]) / (pr[k + 2] - pr[k] || 1); return pr[pr.length - 1]; };
/** profil lu de gauche a droite vu de dehors */
export function wallFrame(B, w) {
  const len = Math.hypot(w[2] - w[0], w[3] - w[1]), F = new Face(B, w[2], w[3], (w[0] - w[2]) / len, (w[1] - w[3]) / len), pr = [], cv = [];
  for (let k = w[4].length - 4; k >= 0; k -= 4) pr.push(len - w[4][k + 2], w[4][k + 3], len - w[4][k], w[4][k + 1]); pr[0] = 0; pr[pr.length - 2] = len;
  for (let k = w[5].length - 4; k >= 0; k -= 4) cv.push([len - w[5][k + 1], len - w[5][k], w[5][k + 2], w[5][k + 3]]);
  const top = (a, b) => { let m = Math.min(at(pr, a), at(pr, b)); for (let k = 0; k < pr.length; k += 4) { if (pr[k] > a && pr[k] < b) m = Math.min(m, pr[k + 1]); if (pr[k + 2] > a && pr[k + 2] < b) m = Math.min(m, pr[k + 3]); } return m; };
  return { F, len, pr, cv, top, at: u => at(pr, u) };
}
/** mur plein perce de baies (contours) */
export function wallPoly(B, W, yb, gA, gB, holes, layer, col, seed, uo = 0, quoins = 0) {
  const { F, len, pr } = W, c = [[0, yb], [len, yb]]; for (let k = pr.length - 4; k >= 0; k -= 4) { c.push([pr[k + 2], pr[k + 3] - .05]); c.push([pr[k], pr[k + 1] - .05]); }
  const o = c.filter((p, i) => { const q = c[(i + 1) % c.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > .004; }), all = [...o, ...holes.flat()]; if (o.length < 3) return; B.mat(layer, col, seed); B.fac = FAC.add(holes.filter(h => h.a).map(h => [(h.a[0] + h.a[1]) / 2 + uo, (h.a[1] - h.a[0]) / 2, h.a[2], h.a[3]]), uo, uo + len, quoins);
  B.poly(all.map(p => F.P(p[0], p[1])), o, [F.nx, 0, F.nz], all.map(p => [(p[0] + uo) * M, -p[1] * M]), all.map(p => [p[1] - (gA + (gB - gA) * p[0] / len), W.at(Math.max(0, Math.min(len, p[0]))) - p[1]]), holes); B.fac = 0;
}
/** porte a barreaux (fiche « simple », cle grille) : passage sombre derriere, cadre et traverse en fer plat, barreaux depassant la traverse haute */
function grille(B, F, ct, cx, y0, ow, oh, layer, col, fer) {
  const P = .95, a = cx - ow / 2 + .012, b = cx + ow / 2 - .012, y = y0 + .035, t = y0 + oh - .20, n = Math.max(4, Math.round((b - a) / .085)), d = -.10; B.mat(layer, col); F.reveal(ct, P); B.mat(L.LISSE, [26, 31, 22]); F.fill(ct, -P + .01); B.mat(L.PIERRE, STONE); F.box(cx - ow / 2 - .02, y0 - .4, cx + ow / 2 + .02, y0, -P, .03);
  B.mat(L.METAL, fer); for (const [u0, u1] of [[a, a + .035], [b - .035, b]]) F.box(u0, y, u1, t, d - .012, d + .012); for (const v of [y, y + (t - y) * .52, t - .035]) F.box(a + .035, v, b - .035, v + .035, d - .012, d + .012);
  for (let k = 1; k < n; k++) { const u = a + (b - a) * k / n; F.box(u - .007, y, u + .007, y0 + oh - .03, d + .012, d + .026); } F.box(b - .13, y + (t - y) * .52 + .05, b - .02, y + (t - y) * .52 + .07, d + .012, d + .05);
}
export function buildWalls(B, c, ctx, S) {
  const { b, g, h, old, kind } = c, G = ctx.groundHeight, yb = b.gmin - .7, mw = g.w[c.main], seedB = h(20);
  const gr = (F, u) => { const p = F.P(u, 0, .25); return G(p[0], p[2]); }; let datum = b.gmax;
  { const W = wallFrame(B, mw); datum = Math.max(gr(W.F, W.len * .5), (gr(W.F, .3) + gr(W.F, W.len - .3)) / 2) + .12; }
  let H = 0; { const W = wallFrame(B, mw); const t = W.top(.1, W.len - .1); datum = Math.min(datum, t - 2.25); H = t - datum; } const cap = Math.max(1, Math.floor((H + .25) / 2.55)); let nf = b.levels ? Math.min(b.levels, cap) : Math.max(1, Math.round(H / 3.05)); nf = Math.min(cap, nf); while (H / nf > 4.3 && nf < cap) nf++; if (kind === 'indus') nf = 1;
  let fh = Math.min(old ? 3.25 : 2.75, H / nf); const attic = H - nf * fh; if (attic > 0 && attic < 1.0) fh = Math.min(3.6, H / nf); c.nf = nf; c.fh = fh; c.datum = datum;
  g.w.forEach((w, wi) => { if (c.saute?.has(wi)) return;   // pans dessines ailleurs (buildings_ecole.js)
    const W = wallFrame(B, w), { F, len, cv } = W, main = wi === c.main, street = w[6] < 14 || main, gA = gr(F, 0), gB = gr(F, len), layer = street ? c.wall : c.wall2, col = street ? c.col : c.col2, holes = [], items = [], sd = k => hash(c.i * 131 + wi * 17 + 3, k);
    const ground = (a, d) => Math.max(gr(F, a), gr(F, d), gr(F, (a + d) / 2)), used = []; const free = (a, d) => !used.some(q => a < q[1] && d > q[0]);
    const put = (cx, y0, ow, oh, arc, fn) => { const a = cx - ow / 2, d = cx + ow / 2; if (ow < .3 || oh < .35 || a < .22 || d > len - .22 || y0 + oh + .16 > W.top(a - .1, d + .1) || y0 < yb + .1) return false; for (const q of holes) if (a < q.a[1] + .12 && d > q.a[0] - .12 && y0 < q.a[3] + .12 && y0 + oh > q.a[2] - .12) return false; const o = F.outline(cx, y0, ow, oh, arc); o.a = [a, d, y0, y0 + oh]; holes.push(o); items.push(() => fn(o)); return true; };
    // segments libres
    const seg = []; if (len > 1.5) for (const q of cv) { if (q[2] < 1.6) continue; const l = seg[seg.length - 1]; if (l && Math.abs(l[1] - q[0]) < .05) l[1] = q[1]; else seg.push([q[0], q[1]]); }
    if (c.blind?.some(k => Math.abs((w[3] - w[1]) * Math.sin(k * Math.PI / 180) + (w[2] - w[0]) * Math.cos(k * Math.PI / 180)) > .92 * Math.hypot(w[2] - w[0], w[3] - w[1]))) seg.length = 0;   // facade aveugle (fiche « simple »)
    const vues = c.baies?.find(q => F.nx * Math.sin(q.cap * Math.PI / 180) - F.nz * Math.cos(q.cap * Math.PI / 180) > .92); if (vues) seg.length = 0;   // fenetres connues sur place (fiche « simple ») : rien d'autre sur ce mur
    let shopDone = false; const shop = c.tag?.shop && main ? c.tag : c.moreAt?.[wi] || null, dep = old ? .24 : .17;
    const window_ = (cx, y0, ow, oh, o = {}) => put(cx, y0, ow, oh, o.arc ?? c.arc, ct => {
      const s = hash(c.i * 7 + wi, Math.round(cx * 50 + y0 * 977)), tr = o.trim === undefined ? c.trim : o.trim, arc = o.arc ?? c.arc, sill = [tr && tr.l === L.LISSE ? L.LISSE : L.PIERRE, tr && tr.l !== L.BRICK ? tr.c : STONE], gl = o.glass ?? (old && s < .8 ? L.VITRE : L.VITRE_MOD), sh0 = B.items ? .05 : .075; B.mat(tr ? tr.l : layer, tr ? tr.c : col); F.reveal(ct, dep);
      const closed = !o.noshut && s < (old ? .16 : .1); if (closed && !c.roller) { B.mat(c.shutL, c.shut); F.rect(cx - ow / 2, y0, cx, y0 + oh, -.06, 1); F.rect(cx, y0, cx + ow / 2, y0 + oh, -.06, 1); if (arc) { B.mat(L.LISSE, c.shut); } }
      else { B.mat(gl, c.frame, s); F.fill(ct, -dep + .02); if (c.roller && !o.noshut && s > .55) { const k = (s - .55) * 1.6; B.mat(L.GARAGE, WHITE); F.rect(cx - ow / 2, y0 + oh * (1 - k), cx + ow / 2, y0 + oh, -dep + .06, [0, 0, .12, k * 3]); } }
      if (tr) { B.mat(tr.l, tr.c); F.band(cx, y0, ow, oh, arc, tr.w, .025, tr.rot); }
      item(B, F, 'win', cx, { cx, y0, w: ow, h: oh, arc, dep, col: c.frame, s, old, closed: closed && !c.roller, glass: gl, sill: o.sill !== false ? sill : null, key: tr && arc && tr.l !== L.BRICK ? [tr.l, tr.c] : null, guard: old && !o.noshut && oh > 1.3 && y0 > gA + 2.6 && h(33) < .16 });
      if (closed && !c.roller) for (const g of [-1, 1]) item(B, F, 'shut', cx, { u0: g < 0 ? cx - ow / 2 : cx, w: ow / 2 - .004, y0, h: oh - arc, kind: c.shutL, col: c.shut, s, d: -.058, side: -g });
      if (o.sill !== false) { B.mat(...sill); F.box(cx - ow / 2 - .1, y0 - .07, cx + ow / 2 + .1, y0, -.05, .07); }
      if (!closed && !c.roller && !o.noshut && kind !== 'indus') { const sw = ow / 2, e = c.ecart || 0, dy = arc ? arc * .4 : 0; for (const sg of [-1, 1]) { const u0 = sg < 0 ? cx - ow / 2 - sw - e : cx + ow / 2 + e; if (u0 < .03 || u0 + sw > len - .03 || y0 + oh - dy > W.top(u0, u0 + sw) - .08) continue; item(B, F, 'shut', cx, { u0, w: sw, y0: y0 + .01, h: oh - dy - .01, kind: c.shutL, col: c.shut, s, d: .05, side: sg }); B.mat(c.shutL, c.shut); F.box(u0, y0 + .01, u0 + sw, y0 + oh - dy, .02, sh0, 'f', 1); B.mat(L.LISSE, c.shut); F.box(u0, y0 + .01, u0 + sw, y0 + oh - dy, .02, sh0, 'tbs'); } }
    });
    for (const o of vues?.liste || []) { const bat = o.volets && hex(parseInt(o.volets.slice(1), 16)), v = { roller: false, ...(bat && { shut: bat, shutL: L.PERSIENNE }) };
      if (!window_(o.x, gr(F, o.x) + o.y, o.l, o.h, { arc: 0, noshut: !bat, trim: o.encadrement === 'brique' ? { l: L.BRICK, c: BRK, w: .2, rot: true } : null, glass: old || bat ? L.VITRE : L.VITRE_MOD })) { console.warn('[buildings] baie hors du mur', b.id, o.x); continue; }
      const f = items.pop(); items.push(() => { const s = Object.fromEntries(Object.keys(v).map(k => [k, c[k]])); Object.assign(c, v); f(); Object.assign(c, s); }); }
    const door_ = (cx, ow, oh, o = {}) => { const y0 = ground(cx - ow / 2, cx + ow / 2) + .1; return put(cx, y0, ow, oh, o.arc ?? c.arc, ct => {
      if (c.grille && main && o.layer === undefined) return grille(B, F, ct, cx, y0, ow, oh, layer, col, c.grille);
      const tr = o.trim === undefined ? c.trim : o.trim, arc = o.arc ?? c.arc, dl = o.layer ?? L.PORTE, dcol = o.col || c.door; B.mat(tr ? tr.l : layer, tr ? tr.c : col); F.reveal(ct, dep); const imp = o.layer === undefined && oh > 2.35 ? .42 + arc : 0, yt = y0 + oh - imp;
      if (dl === L.PORTE) item(B, F, 'door', cx, { cx, y0, w: ow, h: oh - imp - (imp ? 0 : arc), dep, col: dcol, s: sd(cx * 9), imp, arc, old, step: o.step ?? .22, stone: STONE }); else if (dl === L.PORTAIL || dl === L.GARAGE) item(B, F, 'gate', cx, { cx, y0, w: ow, h: oh, dep, col: dcol, s: sd(cx * 9), garage: dl === L.GARAGE, arc });
      if (dl >= 30) { B.mat(dl, dcol, sd(cx * 9)); F.fill(ct, -dep + .02); } else if (imp) { B.mat(dl, dcol); if (ow < 1.15) F.rect(cx - ow / 2, y0, cx + ow / 2, yt, -dep + .03, [0, 0, .5, 1]); else F.rect(cx - ow / 2, y0, cx + ow / 2, yt, -dep + .03, 1); B.mat(L.VITRE_MOD, dcol, sd(5)); F.fill(ct.map(q => [q[0], Math.max(q[1], yt)]), -dep + .02); }
      else { B.mat(dl, dcol); F.fill(ct, -dep + .03); if (dl === L.PORTE && ow < 1.15) { /* un seul battant */ } }
      if (tr) { B.mat(tr.l, tr.c); F.band(cx, y0, ow, oh, arc, tr.w, .025, tr.rot); }
      B.mat(L.PIERRE, STONE); const low = Math.min(gr(F, cx - ow / 2), gr(F, cx + ow / 2)) - .3; F.box(cx - ow / 2 - .08, low, cx + ow / 2 + .08, y0, -dep, o.step ?? .22); }); };
    if (seg.length && !(kind === 'light' && !main)) {
      const Hw = W.top(.05, len - .05) - datum;
      if (kind === 'light' || kind === 'indus') { const s = seg.reduce((a, q) => q[1] - q[0] > a[1] - a[0] ? q : a); const l = s[1] - s[0], m = (s[0] + s[1]) / 2;
        if (kind === 'light' && l > 1.4 && Hw > 1.9) l > 3 ? door_(m, Math.min(2.5, l - .7), Math.min(2.1, Hw - .3), { layer: h(16) < .5 ? L.GARAGE : L.PORTAIL, col: h(16) < .5 ? WHITE : c.door, arc: 0, step: .02 }) : door_(m, .85, Math.min(2, Hw - .2), { arc: 0, step: .05 });
        if (kind === 'indus') { const n = Math.max(1, Math.floor(l / 7)); for (let k = 0; k < n; k++) { const cx = s[0] + (k + .5) * l / n; if (main && k % 2 === 0) door_(cx, Math.min(3.6, l / n - 1), Math.min(3.4, Hw - .5), { layer: L.GARAGE, col: c.frame, arc: 0, step: .02 }); else window_(cx, datum + Math.max(1, Hw - 1.7), Math.min(3, l / n - 1), .9, { arc: 0, noshut: true, glass: L.VITRE_MOD, sill: false }); } } }
      else for (const s of seg) {
        const l = s[1] - s[0]; if (l < 1.7) continue; const sp = old ? 2.75 : 3.5, m = l > 5 ? .55 : .3, n = Math.max(1, Math.round((l - 2 * m) / (sp + sd(1) * .7))), step = (l - 2 * m) / n, bay = k => s[0] + m + step * (k + .5), blind = !main && !street && !c.pub ? (old ? .5 : .35) : .0;
        const ow = Math.min(old ? .98 : 1.25, step * .46), doorK = main && l > 2.4 ? (n < 2 ? 0 : c.pub ? n >> 1 : sd(2) * n | 0) : -1, garage = !old && main && !c.pub && n > 1 && step > 2.9 ? (doorK + 1) % n : old && main && !shop && !c.pub && n > 2 && sd(3) < .3 ? (doorK + n - 1) % n : -1;
        if (shop && l > 2.6 && !shopDone) for (const [fw, fx] of [[5.2, .5], [4, .5], [4, .15], [4, .85], [2.9, .5], [2.9, .1], [2.9, .9], [2.1, .5]]) { if (shopDone) break; const sw = Math.min(l - .7, fw), a = s[0] + .35 + (l - .7 - sw) * fx, y0 = ground(a, a + sw) + .12, dw = 1.0, cH = Math.min(2.5, Math.max(2, fh - .55), W.top(a, a + sw) - y0 - (old ? 1.04 : .7)), fc = shop.color; if (cH < 1.7) continue;
          shopDone = put(a + sw / 2, y0, sw, cH, 0, ct => { B.mat(L.LISSE, fc); F.reveal(ct, .35); const gw = sw - dw - .16; B.mat(L.LISSE, fc); F.box(a, y0, a + gw, y0 + .45, -.35, -.2, 'ft'); B.mat(L.VITRINE, fc, (tradeOf(shop.kind) + .1 + .8 * sd(7)) / 8); B.flag = 45; F.fill([[a, y0 + .45], [a + gw, y0 + .45], [a + gw, y0 + cH], [a, y0 + cH]], -.25); B.flag = 0; F.fill([[a + gw + .16, y0], [a + sw, y0], [a + sw, y0 + cH], [a + gw + .16, y0 + cH]], -.3); B.mat(L.LISSE, fc); F.box(a + gw, y0, a + gw + .16, y0 + cH, -.35, -.02);
            const e = .16; F.box(a - e, y0 - .5, a, y0 + cH + .02, 0, .06); F.box(a + sw, y0 - .5, a + sw + e, y0 + cH + .02, 0, .06); F.box(a - e, y0 + cH + .02, a + sw + e, y0 + cH + .56, 0, .1); B.mat(L.LISSE, STONE); F.box(a + gw + .1, y0 - .5, a + sw + .05, y0, -.35, .3);
            item(B, F, 'shop', a + sw / 2, { a, gw, sw, y0, cH, e, col: fc, s: sd(7), kind: shop.kind, lamps: [.2, .8].filter(t => { const u = a + sw * t, yy = y0 + cH; return !holes.some(q => u > q.a[0] - .15 && u < q.a[1] + .15 && q.a[2] > yy && q.a[2] < yy + 1.1); }) }); S.sign(F, a + sw / 2, y0 + cH + .29, Math.min(sw, 4.6), .42, .11, shop.sign); if (shop.awning) S.awning(F, a - .05, a + sw + .05, y0 + cH + .02, .11, shop.awning); if (shop.cross) S.cross(F, Math.max(.2, a - .35), y0 + cH + 1.1); });
          if (shopDone) used.push([a - .3, a + sw + .3]); }
        for (let k = 0; k < n; k++) { const cx = bay(k), sk = sd(10 + k);
          for (let f = 0; f < nf; f++) { const y = datum + f * fh, big = c.pub ? 1.15 : 1, r = sd(40 + k * 7 + f); if (y + fh * .6 > W.top(cx - .5, cx + .5)) continue;
            if (f === 0) { if (!free(cx - ow - .05, cx + ow + .05)) continue;
              if (k === doorK && !(shop && l > 3 && shopDone)) { if (door_(cx, old ? (h(17) < .3 && step > 2.4 ? 1.3 : 1.02) : 1, Math.min(old ? 2.55 : 2.15, fh - .4))) continue; if (door_(cx, .95, Math.min(2.05, W.top(cx - .5, cx + .5) - ground(cx - .5, cx + .5) - .35), { arc: 0 })) continue; }
              if (k === garage) { if (door_(cx, Math.min(old ? 2.5 : 2.5, step - .5), Math.min(old ? 2.7 : 2.1, fh - .4), { layer: old ? L.PORTAIL : L.GARAGE, col: old ? c.door : c.frame, step: .02, arc: old ? .3 : 0 })) continue; } 
              if (r < blind) continue; if (!old && !main && sk > .55 && step > 2.4) { const y0 = Math.max(ground(cx - .9, cx + .9) + .1, datum); if (window_(cx, y0, Math.min(1.9, step * .5), 2.08, { sill: false, arc: 0 })) continue; }
              const y0 = y + (old ? .85 : .95), hh = old ? Math.min(1.5 * big, fh - 1.35) : 1.15; if (y0 < ground(cx - ow / 2, cx + ow / 2) + .35) continue; window_(cx, y0, ow * big, hh);
            } else { if (r < blind) continue; const last = f === nf - 1 && old && f > 1; const y0 = y + (old ? .72 : .95), hh = old ? (last ? 1.05 : Math.min(1.62 * big, fh - 1.12)) : 1.15; window_(cx, y0, ow * big, hh); } }
          const at_ = datum + nf * fh; if (old && attic > .95 && !c.pub) window_(cx, at_ + .22, .58, .42, { noshut: true, arc: 0, glass: L.VITRE_MOD, sill: false });
          const g0 = ground(cx - .5, cx + .5); if (datum - g0 > 2.35) { const lv = Math.floor((datum - g0 - .3) / 2.7); for (let j = 1; j <= lv; j++) { const yj = datum - j * 2.75; if (j === lv && yj - g0 < 1.2) { if (sk > .6) door_(cx, 1, Math.min(2.05, datum - g0 - .5), { arc: 0 }); else if (sk > .25) window_(cx, Math.max(g0 + .9, yj + .9), .8, .8); } else if (yj + .8 > g0 + .4 && sd(70 + k * 5 + j) > .3) window_(cx, yj + .8, ow, old ? 1.4 : 1.1); } } }
      }
    }
    if (c.tag?.pub && main && seg.length) { const s = seg.reduce((a, q) => q[1] - q[0] > a[1] - a[0] ? q : a), m = (s[0] + s[1]) / 2, clash = (a, d, y, y1) => holes.some(o => o.a[0] - .2 < d && o.a[1] + .2 > a && o.a[2] - .1 < y1 && o.a[3] + .22 > y); let ok = 0;
      for (const sw0 of [4.2, 3, 2.2, 1.5]) for (let y = datum + 2.1; y < datum + 7 && !ok; y += .12) for (const o of [0, -1, 1, -2, 2, -3, 3, -4.5, 4.5]) { const u = m + o, sw = Math.min(sw0, s[1] - s[0] - .6); if (u - sw / 2 < .2 || u + sw / 2 > len - .2 || y + .55 > W.top(u - sw / 2, u + sw / 2) || clash(u - sw / 2, u + sw / 2, y - .3, y + .3)) continue; items.push(() => { B.mat(L.LISSE, STONE); F.box(u - sw / 2 - .06, y - .31, u + sw / 2 + .06, y + .31, 0, .05); S.sign(F, u, y, sw, .5, .06, c.tag.sign); if (c.tag.flags) { if (c.tag.flags === true) { S.flag(F, u - .3, y + .42, 'eu', -.55); S.flag(F, u, y + .42, 'fr', 0); S.flag(F, u + .3, y + .42, 'oc', .55); } else S.flag(F, u, y + .42, 'fr', .4); } }); ok = 1; break; } }
    if (c.tag?.photo && main) S.photo(c, W, yb, datum);
    const uo = c.i * 3.7 % 9 + (main ? 0 : wi), qn = layer !== L.GALET && layer !== L.MOELLON ? 0 : [[1, w[2], w[3], F.rx, F.rz], [2, w[0], w[1], -F.rx, -F.rz]].reduce((s, [bit, x, z, dx, dz]) => s + (g.w.some(q => q !== w && [[q[0], q[1], q[2], q[3]], [q[2], q[3], q[0], q[1]]].some(([ax, az, bx, bz]) => Math.hypot(ax - x, az - z) < .06 && ((bx - ax) * F.nx + (bz - az) * F.nz) / (Math.hypot(bx - ax, bz - az) || 1) < -.35)) ? bit : 0), 0);
    (c.trous ||= [])[wi] = holes.map(q => q.a);   // baies de chaque pan, pour les enseignes du mode 2077
    wallPoly(B, W, yb, gA, gB, holes, layer, col, seedB, uo, qn); for (const f of items) f();
    if (c.cordon && nf > 1) for (const q of cv) { const y = datum + fh, y1 = y + c.cordon * ASSISE, u0 = q[0] < .05 ? -.03 : q[0], u1 = q[1] > len - .05 ? len + .03 : q[1]; if (q[2] < .5 || u1 - u0 < .3 || y1 > W.top(q[0], q[1]) - .1) continue; B.mat(L.BRICK, c.tour.c); F.box(u0, y, u1, y1, 0, .03, 'ftbs', [u0 * M, 0, u1 * M, c.cordon / 28]); }
    if (B.items && kind !== 'light' && kind !== 'indus') fittings(B, c, W, { main, street, seg, holes, sd, datum, fh, nf, gr, old });
    // soubassement, genoise, gouttiere, descente
    if (len > 1.5 && kind !== 'light' && kind !== 'indus') { const fr = cv.filter(q => q[2] > .5);
      for (let k = 0; k < W.pr.length; k += 4) { const a = W.pr[k], d = W.pr[k + 2], ya = W.pr[k + 1], yd = W.pr[k + 3]; if (d - a < 1 || Math.abs(ya - yd) > .12) continue; const y = Math.min(ya, yd) - .12;
        for (const q of fr) { const u0 = Math.max(a, q[0]), u1 = Math.min(d, q[1]); if (u1 - u0 < .6) continue;
          if (old) { item(B, F, 'geno', (u0 + u1) / 2, { u0, u1, y, rows: 2, s: sd(91) }); for (let r = 0; r < 2; r++) { const y1 = y - (1 - r) * .15, pro = .13 + r * .12; B.mat(L.GENOISE, W3); F.rect(u0, y1 - .15, u1, y1, pro, [u0 * M, 0, u1 * M, 1]); B.mat(L.BRICK, W3); F.box(u0, y1 - .15, u1, y1, 0, pro, 'bs'); } }
          if (!old || h(18) < .45) { const gc = old ? hex(0x9a9a94) : c.frame; B.mat(L.METAL, gc); const dn = u0 < .4 && len > 3 && y - gr(F, u0 + .12) > 1.2, x = u0 + .16; if (!B.items) { F.box(u0 - .1, y - .02, u1 + .1, y + .09, .4, .51); if (dn) F.box(x - .04, Math.max(gr(F, x), yb), x + .045, y, .02, .1, 'fs'); } else { const r = .065, cy = y + .055, cd = .455, q = (u, a, k = 1) => F.P(u, cy - Math.sin(a) * r * k, cd - Math.cos(a) * r * k), e0 = u0 - .1, e1 = u1 + .1; for (let e = 0; e < 6; e++) { const A = Math.PI * e / 6, C = Math.PI * (e + 1) / 6; B.quad(q(e0, C), q(e1, C), q(e1, A), q(e0, A)); const lo = B.n - 4, m = (A + C) / 2, dt = B.nr[lo * 4] * -Math.cos(m) * F.nx + B.nr[lo * 4 + 1] * -Math.sin(m) + B.nr[lo * 4 + 2] * -Math.cos(m) * F.nz; if (dt < 0) { for (let k = 0; k < 12; k++) B.nr[lo * 4 + k + (k / 3 | 0)] *= -1; const i = B.m - 6; for (let t = 0; t < 6; t += 3) { const v = B.i[i + t + 1]; B.i[i + t + 1] = B.i[i + t + 2]; B.i[i + t + 2] = v; } } } F.box(e0, cy - .006, e1, cy + .008, cd + r - .005, cd + r + .008, 'ftb');
              const yg = dn ? Math.max(gr(F, x), yb) : 0; if (dn) { const P = (d, yy) => F.P(x, yy, d); rod(B, P(cd, cy - r), P(cd, cy - r - .09), .043, 8); rod(B, P(cd, cy - r - .08), P(.065, cy - r - .42), .043, 8); rod(B, P(.065, cy - r - .40), P(.065, yg), .043, 8); } item(B, F, 'gutter', (u0 + u1) / 2, { u0: e0, u1: e1, y, col: gc, ...(dn ? { ux: x, yb: yg } : {}) }); } } } } }
  });
}
const lin = v => Math.pow(v / 255, 2.2), srgb = v => Math.round(Math.min(1, Math.pow(Math.max(0, v), 1 / 2.2)) * 255);
/** petit equipement de facade : cables, coffret, boite aux lettres, grilles, climatiseur ; jamais sur une baie */
function fittings(B, c, W, { main, street, seg, holes, sd, datum, fh, nf, gr, old }) {
  const { F, len } = W, free = (a, b, y0, y1, m = .06) => !holes.some(q => a < q.a[1] + m && b > q.a[0] - m && y0 < q.a[3] + m && y1 > q.a[2] - m) && y1 < W.top(Math.max(0, a), Math.min(len, b)) - .5, wide = c.shutL && !c.roller ? .52 : .08;
  const clear = (a, b, y0, y1) => free(a, b, y0, y1, wide);
  if (old && street && nf > 1 && len > 3 && sd(101) < .62) for (const s of seg) { if (s[1] - s[0] < 2.5) continue; const y = datum + fh + .16 + .3 * sd(102), a = s[0] + .06, b = s[1] - .06; if (free(a, b, y - .08, y + .05, .10)) item(B, F, 'cable', (a + b) / 2, { u0: a, u1: b, y, s: sd(103), drop: sd(104) < .4 && free(a - .02, a + .05, gr(F, a) + 1.6, y, .02) ? gr(F, a) + 1.6 : 0 }); }
  if (main) { const d = holes.find(q => q.a[3] - q.a[2] > 1.9 && q.a[2] < gr(F, (q.a[0] + q.a[1]) / 2) + .4); if (d) { for (const g of [1, -1]) { const u = g > 0 ? d.a[1] + .52 : d.a[0] - .52, y = gr(F, u) + 1.32; if (u > .3 && u < len - .3 && clear(u - .15, u + .15, y - .2, y + .2)) { if (sd(105) < .7) item(B, F, 'box', u, { k: 'lettres', u, y, s: sd(106) }); break; } } }
    for (let k = 0; k < 7; k++) { const u = .5 + (len - 1) * sd(110 + k), y = gr(F, u) + .72; if (clear(u - .2, u + .2, y - .3, y + .3)) { if (sd(118) < .75) item(B, F, 'box', u, { k: 'coffret', u, y, s: sd(119) }); break; } } }
  for (let k = 0; k < 2; k++) { const u = .5 + (len - 1) * sd(120 + k), y = gr(F, u) + (k ? .35 : 2.35); if (len > 2.5 && sd(124 + k) < .4 && clear(u - .1, u + .1, y - .1, y + .1)) item(B, F, 'box', u, { k: 'grille', u, y, s: sd(127) }); }
  if (!c.tag?.shop && len > 4 && sd(130) < (main ? .02 : .06)) { const u = .7 + (len - 1.4) * sd(131), y = datum + fh * .8; if (free(u - .45, u + .45, y - 1.7, y + .35, .1)) item(B, F, 'box', u, { k: 'clim', u, y, s: sd(132) }); }
}
export function buildRoof(B, c) {
  const { b, g, h, old, kind } = c, edges = new Map(), key = (p, q) => Math.round((p[0] + q[0]) * 10) + ',' + Math.round((p[1] + q[1]) * 10); let fl = W3;
  g.r.forEach((r, ri) => {
    const [v, a, bb, cc, hc, ty] = r, n = v.length / 2, P = [], sl = Math.hypot(a, bb), nl = Math.hypot(a, 1, bb), N = [-a / nl, 1 / nl, -bb / nl]; for (let k = 0; k < n; k++) P.push([v[2 * k], v[2 * k + 1]]); if (n < 3) return;
    let col = hex(parseInt(hc, 16)); const sat = (Math.max(...col) - Math.min(...col)) / Math.max(...col, 1), lum = (col[0] + col[1] + col[2]) / 3; const metal = b.roof?.[0] === '3' || (col[2] > col[0] - 9 && sat < .12 && lum > 100), flat = sl < .05;
    const lay = flat && sat < .25 ? L.GRAVIER : metal ? L.TOLE : flat ? L.GRAVIER : old || h(19) < .35 ? L.CANAL : L.ROMANE, k = lay === L.TOLE || lay === L.GRAVIER ? .85 : .86; if (lay === L.CANAL || lay === L.ROMANE) { const s = Math.max(1, (lum < 92 ? 92 / lum : 1)); col = [col[0] * s, col[1] * s * .97, col[2] * s * .93]; if (sat < .22) col = [col[0] * 1.1, col[1] * .95, col[2] * .84]; } col = col.map(x => srgb(lin(Math.min(255, x)) * k)); fl = col;
    const dx = sl > 1e-3 ? -a / sl : 1, dz = sl > 1e-3 ? -bb / sl : 0, cs = Math.sqrt(1 + sl * sl), uv = p => [(p[0] * -dz + p[1] * dx) * M, (p[0] * dx + p[1] * dz) * cs * M], y = p => a * p[0] + bb * p[1] + cc, up = P.map(p => [p[0], y(p), p[1]]);
    B.mat(lay, col, h(21)); B.poly(up, P, N, P.map(uv)); const fr = ty.some(t => t === 1 || t === 2), T = .13;
    if (fr) { B.mat(L.LISSE, old ? hex(0xb89a7c) : hex(0xd8cfbf)); B.poly(up.map(p => [p[0], p[1] - T, p[2]]), P, [-N[0], -N[1], -N[2]], P.map(p => [p[0] * M, p[1] * M])); }
    for (let k2 = 0; k2 < n; k2++) { const p = P[k2], q = P[(k2 + 1) % n], t = ty[k2]; if (t === 1 || t === 2) { const len = Math.hypot(q[0] - p[0], q[1] - p[1]), tile = lay === L.CANAL || lay === L.ROMANE; if (t === 1 && tile) B.mat(L.GENOISE, col.map(x => Math.min(255, x * 1.25))); else B.mat(tile ? L.LISSE : L.METAL, tile ? col.map(x => x * .85) : col);
        if (t === 2 && tile && B.items && len > .5) { const nx = -(q[1] - p[1]) / len, nz = (q[0] - p[0]) / len, sg = inPoly(P, (p[0] + q[0]) / 2 + nx * .1, (p[1] + q[1]) / 2 + nz * .1) ? .075 : -.075, u = y(p) > y(q) ? [q, p] : [p, q], e = u.map(v => [v[0] + nx * sg, y([v[0] + nx * sg, v[1] + nz * sg]) + .03, v[1] + nz * sg]); B.items.push({ t: 'ridge', x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, p: e[0], q: e[1], col, s: Math.abs(p[0] * 3.1 + p[1]) % 1 }); }
        if (t === 1 && tile && B.items) { const e = [(q[0] - p[0]) / len, (q[1] - p[1]) / len], w = [N[1] * 0 + (0), 0, 0], a3 = [e[0], (y(q) - y(p)) / len, e[1]], al = Math.hypot(...a3), E = a3.map(v => v / al); let U = [E[1] * N[2] - E[2] * N[1], E[2] * N[0] - E[0] * N[2], E[0] * N[1] - E[1] * N[0]]; if (U[1] < 0) U = U.map(v => -v); B.items.push({ t: 'eave', x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, p: [p[0], y(p), p[1]], q: [q[0], y(q), q[1]], up: U, n: N, col: col.map(x => Math.min(255, x * 1.0)), s: h(23), at: w => inPoly(P, w[0], w[2]) }); } const uq = uv(p)[0], uw = uv(q)[0]; B.quad([q[0], y(q) - T, q[1]], [p[0], y(p) - T, p[1]], [p[0], y(p) + .02, p[1]], [q[0], y(q) + .02, q[1]], t === 1 && tile ? [uw, 0, uq, 1] : [0, 0, len * M, T * M]); }
      else if (t === 0 && (lay === L.CANAL || lay === L.ROMANE)) { const ky = key(p, q), o = edges.get(ky); if (!o) edges.set(ky, [r, p, q]); else if (o[0][6] === r[6]) ridge(B, o[0], r, p, q, col); } }
  });
  for (const s of g.s) { B.mat(c.wall2, c.col2, h(22)); const [x0, z0, x1, z1, a0, a1, b0, b1] = s, dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < .05) continue; B.quad([x1, b0 - .02, z1], [x0, a0 - .02, z0], [x0, a1 - .01, z0], [x1, b1 - .01, z1], [0, -Math.max(a1, b1) * M, l * M, -Math.min(a0, b0) * M], 9, 9); }
  // cheminees relevees dans le LiDAR
  const w = g.w[c.main], len = Math.hypot(w[2] - w[0], w[3] - w[1]), rx = (w[2] - w[0]) / len, rz = (w[3] - w[1]) / len, done = [];
  for (const [x, z, hh] of g.c) { if (done.some(d => Math.hypot(d[0] - x, d[1] - z) < 1.3)) continue; const y = roofAt(g, x, z); if (y === null) continue; done.push([x, z]); const s = hash(c.i, done.length + 50), a = .26 + s * .1, d = .2 + s * .06, H = Math.max(.7, hh), F = new Face(B, x, z, rx, rz), br = s < (old ? .74 : .4);
    B.mat(br ? L.BRICK_OLD : L.ENDUIT, br ? W3 : c.col.map(v => v * .84), s); for (const [f, e, k] of [[new Face(B, x + F.nx * d, z + F.nz * d, rx, rz), a], [new Face(B, x - F.nx * d, z - F.nz * d, -rx, -rz), a], [new Face(B, x + rx * a, z + rz * a, -F.nx, -F.nz), d], [new Face(B, x - rx * a, z - rz * a, F.nx, F.nz), d]]) f.rect(-e, y - .7, e, y + H, 0);
    B.mat(L.LISSE, hex(0xb9a893)); for (const sg of [1]) { const K = new Face(B, x, z, rx, rz); K.box(-a - .06, y + H, a + .06, y + H + .07, -d - .06, d + .06, 'ftbs'); const K2 = new Face(B, x, z, -rx, -rz); K2.rect(-a - .06, y + H, a + .06, y + H + .07, d + .06); B.items?.push({ t: 'stack', x, z, y, H, a, d, rx, rz, s, br, col: c.col.map(v => v * .84), ant: s * 13 % 1 < .42 && c.area > 40 }); B.mat(L.LISSE, hex(0xb5694a)); for (const o of s < .5 ? [-.12, .12] : [0]) { const q = new Face(B, x + rx * o, z + rz * o, rx, rz); q.box(-.08, y + H + .07, .08, y + H + .33, -.08, .08, 'fts'); new Face(B, x + rx * o, z + rz * o, -rx, -rz).rect(-.08, y + H + .07, .08, y + H + .33, .08); } } }
}
const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
export const roofAt = (g, x, z) => { for (const r of g.r) { const v = r[0], n = v.length / 2; let c = false; for (let i = 0, j = n - 1; i < n; j = i++) if ((v[2 * i + 1] > z) !== (v[2 * j + 1] > z) && x < (v[2 * j] - v[2 * i]) * (z - v[2 * i + 1]) / (v[2 * j + 1] - v[2 * i + 1]) + v[2 * i]) c = !c; if (c) return r[1] * x + r[2] * z + r[3]; } return null; };
function ridge(B, r1, r2, p, q, col) {                                                    // tuiles faitieres / aretiers
  const y = s => r1[1] * s[0] + r1[2] * s[1] + r1[3], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < .3 || Math.hypot(r1[1] - r2[1], r1[2] - r2[2]) < .06) return; const nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l, w = .13; B.items?.push({ t: 'ridge', x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, p: [p[0], y(p) + .02, p[1]], q: [q[0], y(q) + .02, q[1]], col, s: Math.abs(p[0] * 7.3 + p[1]) % 1 }); B.mat(L.CANAL, col.map(x => Math.min(255, x * 1.06)));
  const hA = r => (r[1] * nx + r[2] * nz), s1 = hA(r1), s2 = hA(r2), hi = Math.min(s1, s2), lo = Math.max(s1, s2), pt = (s, o, d) => [s[0] + nx * o, y(s) + d, s[1] + nz * o], prof = [[-w, -Math.abs(lo) * w - .02], [-w * .6, .055], [0, .085], [w * .6, .055], [w, -Math.abs(hi) * w - .02]];
  for (let k = 0; k < 4; k++) { const a = prof[k], b = prof[k + 1], u0 = .02 + k * .011, u1 = u0 + .011; B.quad(pt(p, a[0], a[1]), pt(p, b[0], b[1]), pt(q, b[0], b[1]), pt(q, a[0], a[1]), [u0, 0, u1, l * M]); const m = B; /* sens verifie */ const i = m.m - 6, na = m.i[i] * 4; if (m.nr[na + 1] < 0) { for (let e = 0; e < 4; e++) for (let c = 0; c < 3; c++) m.nr[na + e * 4 + c] *= -1; for (let t = 0; t < 6; t += 3) { const x = m.i[i + t + 1]; m.i[i + t + 1] = m.i[i + t + 2]; m.i[i + t + 2] = x; } } }
}
