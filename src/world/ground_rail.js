// Voie ferree : plateforme, ballast, traverses, rails, et sol detaille au-dela du bord ouest de la zone centrale (abords de la gare).
// prepareRail(ctx) est appele au debut du module Sol : il abaisse les grilles de relief sous la plateforme et complete ctx.groundHeight / surfaceHeight,
// pour que le sol calcule et le sol dessine restent identiques, quai compris. Reperes : s = abscisse le long de la voie, n = ecart lateral vers l'est (quai).
import * as THREE from 'three';
import { jetable } from '../core/lite.js';
import { S0, AXE } from './ground_track.js';
import { U, patch } from './ground_shader.js';
import { makeHeight } from '../core/height.js';
const N = AXE.length, clamp = (v, a, b) => v < a ? a : v > b ? b : v, sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export const S1 = S0 + (N - 1) * 10;
/** point de l'axe a l'abscisse s : x, z, y (dessus du rail), tangente dx, dz (vers le sud) */
export function axe(s, o = {}) {
  const f = clamp((s - S0) / 10, 0, N - 1.0001), i = f | 0, t = f - i, a = AXE[Math.max(0, i - 1)], b = AXE[i], c = AXE[i + 1], d = AXE[Math.min(N - 1, i + 2)], t2 = t * t, t3 = t2 * t;
  const v = k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3), w = k => .5 * ((c[k] - a[k]) + 2 * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t + 3 * (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t2);
  const dx = w(0), dz = w(1), l = Math.hypot(dx, dz) || 1; o.x = v(0); o.z = v(1); o.y = v(2); o.dx = dx / l; o.dz = dz / l; return o;
}
/** (s, n) -> [x, z] */
export const pose = (s, n, o = axe(s)) => [o.x + o.dz * n, o.z - o.dx * n];
const cells = new Map(), CK = (x, z) => Math.floor(x / 40) * 4096 + Math.floor(z / 40);
AXE.forEach((p, i) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = CK(p[0] + a * 40, p[1] + b * 40); const c = cells.get(k); c ? c.push(i) : cells.set(k, [i]); } });
const T = {};
/** repere de la voie en (x, z), ou null au-dela de ~40 m */
export function locate(x, z) {
  const c = cells.get(CK(x, z)); if (!c) return null; let b = -1, m = 1e9; for (const i of c) { const d = (AXE[i][0] - x) ** 2 + (AXE[i][1] - z) ** 2; if (d < m) { m = d; b = i; } }
  let s = S0 + b * 10; for (let k = 0; k < 3; k++) { axe(s, T); s = clamp(s + (x - T.x) * T.dx + (z - T.z) * T.dz, S0, S1); } axe(s, T); return { s, n: (x - T.x) * T.dz - (z - T.z) * T.dx, y: T.y };
}
// ---------------- profil en travers ----------------
/** quai : abscisses, bord cote voie, hauteur au-dessus du rail (55 cm), rampes d'about */
export const QUAI = { s0: 214, s1: 384, bord: 1.64, h: .54, rampe: 7, stop: 306 };
export const PN = 41.7;                                              // passage a niveau de la route de Gaillac-Toulza
const DET0 = 5, DET1 = 572, WEST = -7.4, EAST = 8.1, BAL = .2;        // troncon detaille ; bords du ruban ; ballast sous le dessus du rail
/** bord arriere du quai (s'elargit en parvis le long du batiment) */
export const quaiBack = s => 4.75 + .35 * sm(258, 262, s) * (1 - sm(311, 315, s)) + 1.7 * sm(276, 276.6, s) * (1 - sm(282.2, 283, s)) + 3 * sm(282.2, 283, s) * (1 - sm(308.6, 309.4, s));
const quaiTop = (s, n) => QUAI.h - (n > 4.9 ? (n - 4.9) * .055 : 0);
const onQuai = (s, n) => n >= QUAI.bord && s >= QUAI.s0 && s <= QUAI.s1 && n <= quaiBack(s);
const onRamp = (s, n) => n >= QUAI.bord + .25 && n <= 4.6 && ((s < QUAI.s0 && s > QUAI.s0 - QUAI.rampe) || (s > QUAI.s1 && s < QUAI.s1 + QUAI.rampe));
const rampTop = s => QUAI.h - (QUAI.h + BAL + .05) * clamp((s < QUAI.s0 ? QUAI.s0 - s : s - QUAI.s1) / QUAI.rampe, 0, 1);
const PATCH = { x0: -1200, x1: -1000, z0: 510, z1: 900 };
/** bord ouest de la zone centrale couvert par le sol detaille de la gare : la jupe du terrain n'y depasse pas */
export const inWest = z => z > PATCH.z0 + 4 && z < PATCH.z1 - 4;
let base = null;                                                    // relief d'origine
const west0 = (x, z) => { const h = base(Math.min(x, -1000.01), z), k = 1 - sm(0, 16, -1000 - x); return k > 0 ? h + (base(-1000, z) - base(-1000.01, z)) * k : h; };
const g0 = (x, z) => x < -1000 ? west0(x, z) : base(x, z);
/** sol du ruban (sans le quai) */
function strip(s, n, yr, x, z) {
  const a = Math.abs(n), road = 1 - sm(3.2, 6.5, Math.abs(s - PN)); let h;
  if (a <= 1.8) h = yr - BAL; else if (a <= 2.95) h = yr - BAL - (a - 1.8) * .16; else { const q = n > 0 && s > QUAI.s0 - 2 && s < QUAI.s1 + 2, e = q ? quaiBack(clamp(s, QUAI.s0, QUAI.s1)) : 2.95; h = q && n <= e ? yr - BAL - .18 : mix(q ? yr + quaiTop(s, e) - .03 : yr - BAL - .18, g0(x, z), q ? sm(e, e + .8, n) : sm(2.95, 4.3, a)); }
  return road > 0 ? mix(h, mix(yr - .015, g0(x, z), sm(2.2, 7.2, a)), road) : h;
}
/** hauteur du sol praticable pres de la voie et a l'ouest de la gare ; null ailleurs */
export function railHeight(x, z) {
  if (!base || (x > -300 && z < 2300)) return null; const l = locate(x, z), inP = x < PATCH.x1 && x > PATCH.x0 && z > PATCH.z0 && z < PATCH.z1;
  if (l && l.s > DET0 && l.s < DET1 && l.n > WEST && l.n < EAST) return onQuai(l.s, l.n) ? l.y + quaiTop(l.s, l.n) - .02 : onRamp(l.s, l.n) ? l.y + rampTop(l.s) - .02 : strip(l.s, l.n, l.y, x, z);
  if (inP) return west0(x, z); if (l && Math.abs(l.n) < 3) return l.y - BAL - Math.max(0, Math.abs(l.n) - 1.8) * .3; return null;
}
/** vrai si un cercle (x, z, r) empiete sur le gabarit de la voie ou sur le quai : a tester avant de planter un arbre */
export function onRailway(x, z, r = 0) { const l = locate(x, z); return !!l && (Math.abs(l.n) < 2.4 + r || (l.s > QUAI.s0 - 7 && l.s < QUAI.s1 + 7 && l.n > 0 && l.n < quaiBack(clamp(l.s, QUAI.s0, QUAI.s1)) + .5)); }
/** type de surface de la voie et du quai pour ground.surfaceType : enrobe du quai, gravier du ballast, sinon null */
export function railSurface(x, z) { if (x > -300 && z < 2300) return null; const l = locate(x, z); if (!l) return null; return onQuai(l.s, l.n) || onRamp(l.s, l.n) ? 'chaussee' : Math.abs(l.n) < 2.7 ? 'gravier' : null; }
export function prepareRail(ctx) {
  const { data } = ctx, { meta } = data, C = data.terrainCore, F = data.terrainFar, enc = v => Math.max(0, Math.round((v - meta.heightOffset) / meta.heightScale)), low = (A, k, v) => { const e = enc(v); if (e < A[k]) A[k] = e; };
  base = makeHeight(meta, C.slice(), F.slice(), []).groundHeight;
  const H = meta.coreHalf, st = meta.coreStep, cn = meta.coreN; for (let j = Math.floor((740 + H) / st); j < cn; j++) for (let i = 0; i < 75; i++) { const x = i * st - H, z = j * st - H, l = locate(x, z); if (!l || l.s > DET1 || l.n < -4.3 || l.n > 5.1) continue; const q = l.s > QUAI.s0 && l.s < QUAI.s1; low(C, j * cn + i, l.y - (q && l.n > 3.6 ? -.1 : .65)); }
  const fn = meta.farN, fs = meta.farStep, FH = meta.farHalf; for (let j = 0; j < fn; j++) for (let i = 0; i < fn; i++) { const x = i * fs - FH, z = j * fs - FH; if (Math.abs(x) < H && Math.abs(z) < H) continue;
    if (x > PATCH.x0 + 5 && x <= PATCH.x1 && z > PATCH.z0 + 5 && z < PATCH.z1 - 5) low(F, j * fn + i, west0(x, z) - 1.4);
    if (x > 0) continue; const l = locate(x, z); if (!l) continue; const ring = Math.abs(x) <= H + 300 && Math.abs(z) <= H + 300, a = Math.abs(l.n), r = ring ? 15 : 29; if (a < r) low(F, j * fn + i, l.y - .55); }
  const g = ctx.groundHeight, sf = ctx.surfaceHeight; ctx.groundHeight = (x, z) => railHeight(x, z) ?? g(x, z); ctx.surfaceHeight = (x, z, f) => { const h = railHeight(x, z); return h === null ? sf(x, z, f) : Math.max(h, ctx.platformHeight?.(x, z) ?? h); };
  // surfaces praticables : quai (avec son parvis) et rampes d'about. Le remblai du quai compte aussi comme sol (2 cm dessous) pour les mats et le mobilier.
  const S = []; for (let s = QUAI.s0; s < QUAI.s1; s += 3) S.push(s); S.push(258, 262, 276, 276.6, 282.2, 283, 308.6, 309.4, 311, 315, QUAI.s1); S.sort((a, b) => a - b); const haut = f => (x, z) => { const l = locate(x, z); return l.y + f(l.s, l.n); };
  ctx.platforms?.add({ ring: [...S.map(s => pose(s, QUAI.bord)), ...S.reverse().map(s => pose(s, quaiBack(s)))], height: haut(quaiTop) });
  for (const [a, b] of [[QUAI.s0 - QUAI.rampe, QUAI.s0], [QUAI.s1, QUAI.s1 + QUAI.rampe]]) ctx.platforms?.add({ ring: [pose(a, QUAI.bord + .25), pose(b, QUAI.bord + .25), pose(b, 4.6), pose(a, 4.6)], height: haut(s => rampTop(s)) });
}
// ---------------- peinture du sol a l'ouest (procedurale, d'apres les contours OpenStreetMap) ----------------
const PX = 4, rnd = a => { const v = Math.sin(a * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
/** canaux : rouge = enrobe, vert = gravier et terre battue, bleu = herbe seche */
function paintWest(data) {
  const W = (PATCH.x1 - PATCH.x0) * PX, H = (PATCH.z1 - PATCH.z0) * PX, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = 'rgb(0,0,70)'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  const P = p => [(p[0] - PATCH.x0) * PX, (p[1] - PATCH.z0) * PX], path = (pts, close) => { g.beginPath(); pts.forEach((p, i) => { const q = P(p); i ? g.lineTo(...q) : g.moveTo(...q); }); if (close) g.closePath(); }, line = (pts, w, col, blur = 0) => { g.filter = blur ? `blur(${blur * PX}px)` : 'none'; g.strokeStyle = col; g.lineWidth = w * PX; g.lineJoin = g.lineCap = 'round'; path(pts); g.stroke(); g.filter = 'none'; }, area = (pts, col, blur = 0) => { g.filter = blur ? `blur(${blur * PX}px)` : 'none'; g.fillStyle = col; path(pts, true); g.fill(); g.filter = 'none'; };
  const along = (a, b, n) => { const r = []; for (let s = a; s <= b; s += 8) r.push(pose(s, n)); return r; };
  // friche seche entre la voie et le chemin, terre nue par plaques, prairie devant la gare
  line(along(8, 320, -9), 11, 'rgb(0,60,110)', 2.5); for (let k = 0; k < 90; k++) { const p = pose(60 + rnd(k) * 260, -5 - rnd(k + 200) * 13), r = 1 + rnd(k + 400) * 3.5; g.filter = `blur(${r * 1.6}px)`; g.fillStyle = `rgb(0,${70 + rnd(k + 9) * 90 | 0},60)`; g.beginPath(); g.ellipse(...P(p), r * PX, r * PX * 2.2, -.6, 0, 7); g.fill(); }
  line(along(150, 270, 18), 20, 'rgb(0,18,70)', 5);
  const osm = data.osm, near = o => o.pts.some(p => p[0] < -990 && p[0] > -1230 && p[1] > 490 && p[1] < 920);
  for (const o of osm) if (o.t === 'w' && near(o) && o.tags.highway === 'track') { line(o.pts, 3.4, 'rgb(0,200,40)', .5); line(o.pts, 5, 'rgb(0,60,0)', 1.5); }
  g.globalCompositeOperation = 'source-over'; for (const o of osm) if (o.t === 'w' && near(o)) { const h = o.tags.highway; if (/secondary|primary/.test(h)) line(o.pts, 7.4, 'rgb(255,0,40)'); else if (h === 'service') line(o.pts, 5.6, 'rgb(255,0,40)'); else if (h === 'footway') line(o.pts, 1.9, 'rgb(255,0,40)'); if (o.tags.amenity === 'parking' || o.tags.amenity === 'parking_space') area(o.pts, 'rgb(255,0,40)'); }
  area([pose(258, 5.2), pose(283, 5.2), [-1000, 742], [-999.5, 731], [-1003.5, 729]], 'rgb(255,0,40)');     // parvis entre l'abri, le parking et le pignon
  const t = jetable(new THREE.CanvasTexture(c)); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
const westMaterial = (paint, ortho, far) => { const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.userData.u = { tPaint: { value: paint }, tOrtho: { value: ortho.tex }, uTile: { value: ortho.tile }, tFar: { value: far } };
  return patch(m, 'ground-west', 'uniform sampler2D tPaint, tOrtho, tFar; uniform vec2 uTile;', /* glsl */`
  vec2 pu = (vW.xz - vec2(${PATCH.x0}., ${PATCH.z0}.))/vec2(${PATCH.x1 - PATCH.x0}., ${PATCH.z1 - PATCH.z0}.); vec3 pt = texture2D(tPaint, pu).rgb, mac = dS(6., vW.xz, 1./24.), mac2 = dS(6., vW.zx, 1./6.3), mac3 = dS(6., vW.xz, 1./61.); float dist = length(vViewPosition);
  float gv = clamp(pt.g + (mac2.b - .5)*.55*step(.02, pt.g), 0., 1.), dry = clamp(pt.b*1.25 + (mac.r - .5)*1.1 + (mac3.g - .5)*.8 + (mac2.r - .5)*.4, 0., 1.);
  vec3 gd = det(1., 2.2), sd = det(3., 1.15); vec3 col = mix(vec3(.056, .070, .035), vec3(.145, .118, .076), clamp(dry + .12, 0., 1.))*(1. + gd.b*1.05); col = mix(col, vec3(.225, .19, .145)*(.8 + mac.r*.4)*(1. + sd.b*.8), smoothstep(.12, .75, gv)); gSlope = mix(gd.xy*.8, sd.xy*.75, gv);
  // continuite avec l'orthophoto de la zone centrale, puis avec l'image du lointain
  vec2 ou = (vec2(-997.5, vW.z + (mac2.r - .5)*6.) - uTile)/500.; vec3 edge = min(texture2D(tOrtho, ou, 5.5).rgb, vec3(.30, .29, .26)); edge = max(mix(vec3(dot(edge, vec3(.3, .59, .11))), edge, 1.22), 0.)*.60*(1. + gd.b*.9); col = mix(col, edge, smoothstep(20., 0., -1000. - vW.x + (mac.b - .5)*14.)*.95);
  float aA = smoothstep(.42, .58, pt.r + (mac2.r - .5)*.12); if (aA > .004) { vec3 ac; vec2 as; float ar; asphalt(ac, as, ar, (pt.r - .5)*3.); col = mix(col, ac, aA); gSlope = mix(gSlope, as, aA); gRough = mix(.97, ar, aA); }
  vec3 fc = texture2D(tFar, (vW.xz + 3000.)/6000.).rgb*vec3(1.172, .939, .925); fc.b = min(fc.b, max(fc.g*.95 - max(fc.r - fc.g, 0.)*.6, fc.g*.35)); fc = max(mix(vec3(dot(fc, vec3(.3, .59, .11))), fc, 1.22), 0.)*.60;
  vec2 ed = min(pu*vec2(200., 390.), vec2(1e3, (1. - pu.y)*390.)); col = mix(fc*(1. + gd.b*.7), col, smoothstep(2., 42., min(ed.x, ed.y) + (mac.r - .5)*24.)); gSlope *= smoothstep(70., 15., dist);`); };
/** ballast : att.x = ecart a l'axe (m), att.y = 1 pres, 0 loin ; bords irreguliers */
const ballastMaterial = () => { const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.defines = { ...m.defines, MINERAL: '' };
  return patch(m, 'ground-ballast', 'varying vec2 vAtt;', /* glsl */`
  vec3 a = det(3., .62), b = det(3., 1.35), mac = dS(6., vW.xz, 1./19.), mac2 = dS(6., vW.zx, 1./4.1); float e = abs(vAtt.x), dist = length(vViewPosition); if (e + (mac2.r - .5)*.35 + a.b*.22 > 2.72) discard;
  vec3 col = mix(vec3(.135, .115, .100), vec3(.215, .195, .175), mac.r*.6 + mac2.b*.4)*(1. + a.b*1.25*smoothstep(60., 12., dist) + b.b*.5); col *= mix(1., .62, smoothstep(-.35, -.8, a.b));
  float rust = exp(-pow((e - .75)*5., 2.)); col = mix(col, vec3(.125, .070, .042)*(1. + a.b*.8), rust*.55); col = mix(col, vec3(.085, .066, .052), exp(-e*e*9.)*.35); gSlope = (a.xy*1.1 + b.xy*.5)*smoothstep(50., 8., dist);`); };
/** rails et traverses : att.x = 0 traverse beton, 1 champignon poli, 2 ame rouillee, 3 enrobe et dalles du passage a niveau */
const railMaterial = () => { const m = new THREE.MeshStandardMaterial({ roughness: .6 }); m.defines = { ...m.defines, MINERAL: '' };
  const p = patch(m, 'ground-rail', 'varying vec2 vAtt; float gMetal = 0.;', /* glsl */`
  vec3 col; vec3 n = dS(6., vW.xz, 1./1.9), d = det(0., .5); if (vAtt.x < .5) { col = vec3(.30, .275, .235)*(.78 + n.r*.45)*(1. + d.b*.5); col = mix(col, vec3(.16, .10, .07), exp(-pow((abs(vAtt.y) - .75)*6., 2.))*.5); gSlope = d.xy*.3; } else if (vAtt.x < 1.5) { col = vec3(.52, .50, .48)*(.9 + n.b*.2); gRough = .24; gMetal = .95; } else if (vAtt.x < 2.5) { col = vec3(.115, .062, .040)*(.75 + n.r*.6); gRough = .85; } else { vec2 as; float ar; asphalt(col, as, ar, 9.); col *= .82; gSlope = as; gRough = ar; }`), f = p.onBeforeCompile;
  p.onBeforeCompile = s => { f(s); s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;'); }; return p; };
export function buildRailway(ctx, group) {
  const out = [], mk = (P, A, I, mat, name) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (A) g.setAttribute('att', new THREE.Float32BufferAttribute(A, 2)); if (I) g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = name; out.push(m); return m; };
  const far = group.children.find(o => o.name === 'lointain'), tile = group.children.find(o => o.name.startsWith('terrain_3_0_') && o.material.userData.u && !o.material.defines.USE_FLOW && !o.material.defines.HOLES);
  // ruban detaille : talus et accotements. A l'est de x = -1000 il garde le materiau du terrain, a l'ouest celui de la peinture.
  const bk = s => s > QUAI.s0 - 2 && s < QUAI.s1 + 2 ? quaiBack(clamp(s, QUAI.s0, QUAI.s1)) : 4.75, lim = f => s => Math.min(EAST, f(bk(s))), COL = [WEST, -5.8, -4.35, -3.9, -3.4, -2.95, -1.7, 0, 1.7, 2.95, 3.4, 3.9, lim(e => e - .06), lim(e => e + .03), lim(e => e + .4), lim(e => e + .8), lim(e => e + 2), EAST], grid = (a, b, st, cols, h) => { const P = [], I = [], A = [], w = cols.length; let r = 0; for (let s = a; s <= b + 1e-6; s += st, r++) { const o = axe(s); for (const c of cols) { const n = typeof c === 'function' ? c(s) : c; const [x, z] = pose(s, n, o); P.push(x, h(s, n, o.y, x, z), z); A.push(n, 1); } if (r) for (let k = 0; k < w - 1; k++) { const q = (r - 1) * w + k; I.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); } } return { P, I, A }; };
  const V = grid(DET0, DET1 - 1, 2, COL, (s, n, y, x, z) => strip(s, n, y, x, z) + (Math.abs(n) < 2.9 ? -.05 : 0) + (n === WEST || n === EAST ? .004 : .02)), wI = [], cI = []; for (let k = 0; k < V.I.length; k += 3) { const x = Math.max(...[0, 1, 2].map(e => V.P[V.I[k + e] * 3])); (x < -999.9 ? wI : cI).push(V.I[k], V.I[k + 1], V.I[k + 2]); }
  const W = westMaterial(paintWest(ctx.data), { tex: tile.material.userData.u.tOrtho.value, tile: tile.material.userData.u.uTile.value }, far.material.userData.u.tFar.value);
  // sol a l'ouest : grille 4 x 2 m, abaissee sous le ruban
  const base0 = V.P.length / 3, nx = (PATCH.x1 - PATCH.x0) / 4 + 1, nz = (PATCH.z1 - PATCH.z0) / 2; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const der = i === nx, x = der ? PATCH.x1 + 1.3 : PATCH.x0 + i * 4, z = PATCH.z0 + j * 2, l = locate(x, z), rim = !i || !j || j === nz; V.P.push(x, (der ? base(x, z) + .03 : west0(x, z) + (i === nx - 1 ? .012 : 0)) - (rim && !der ? .25 : -.03 * (1 - sm(PATCH.x1 - 12, PATCH.x1, x))) - (l && l.s > DET0 && l.n > -3 && l.n < 3.6 ? .9 : l && l.s > QUAI.s0 - 4 && l.n > 0 && l.n < quaiBack(clamp(l.s, QUAI.s0, QUAI.s1)) + .4 ? .25 : 0), z); if (i && j) { const q = base0 + j * (nx + 1) + i; wI.push(q - nx - 2, q - 1, q - nx - 1, q - nx - 1, q - 1, q); } }
  mk(V.P, null, wI, W, 'sol_gare'); mk(V.P, null, cI, tile.material, 'accotements');
  // ballast : pas de 2 m pres de la gare, 10 m ailleurs, bords plonges dans le terrain
  const BC = [-3.3, -2.6, -1.8, 0, 1.8, 2.6, 3.3], bh = (s, n, y) => y - BAL - Math.max(0, Math.abs(n) - 1.8) * .16 + .012 - (Math.abs(s - PN) < 4 ? .1 : 0), B = [grid(S0, DET0, 10, [-7, ...BC, 7], (s, n, y, x, z) => Math.abs(n) > 6 ? Math.min(y - .8, ctx.groundHeight(x, z) - .3) : bh(s, n, y)), grid(DET0, DET1, 2, BC, bh), grid(DET1, S1, 10, [-7, ...BC, 7], (s, n, y, x, z) => Math.abs(n) > 6 ? Math.min(y - .8, ctx.groundHeight(x, z) - .3) : bh(s, n, y))].reduce((a, b) => { const o = a.P.length / 3; for (const v of b.P) a.P.push(v); for (const v of b.A) a.A.push(v); for (const v of b.I) a.I.push(v + o); return a; }, { P: [], I: [], A: [] }); mk(B.P, B.A, B.I, ballastMaterial(), 'ballast');
  // rails (champignon + ame et patin) et traverses
  const P = [], A = [], quad = (a, b, c, d, k, e = 0) => { for (const v of [a, b, c, a, c, d]) { P.push(...v); A.push(k, e); } }, sect = (s0, s1, n0, n1, y0, y1, k, bas) => { const a = axe(s0), b = axe(s1), p = (o, s, n, y) => { const [x, z] = pose(s, n, o); return [x, o.y + y, z]; }, q = [p(a, s0, n0, y0), p(a, s0, n1, y0), p(a, s0, n1, y1), p(a, s0, n0, y1)], r = [p(b, s1, n0, y0), p(b, s1, n1, y0), p(b, s1, n1, y1), p(b, s1, n0, y1)]; quad(q[3], r[3], r[2], q[2], k); quad(q[0], r[0], r[3], q[3], bas ?? k); quad(q[2], r[2], r[1], q[1], bas ?? k); };
  const mat = railMaterial(), near = s => s >= DET0 - 95 && s < DET1 + 58; for (const c of [-.7525, .7525]) for (let s = S0; s < S1; s += 10) if (!near(s)) sect(s, Math.min(S1, s + 10), c - .036, c + .036, -.045, 0, 1, 2); mk(P.splice(0), A.splice(0), null, mat, 'voie_loin');
  for (const c of [-.7525, .7525]) for (let s = DET0 - 95; s < DET1 + 58;) { const det = s >= DET0 - 95 && s < DET1 + 58, e = Math.min(S1, s + (det ? 5 : 10)); sect(s, e, c - .036, c + .036, -.045, 0, 1, 2); if (det) { sect(s, e, c - .009, c + .009, -.15, -.045, 2); sect(s, e, c - .068, c + .068, -.18, -.152, 2); } s = e; }
  for (let s = -90; s < DET1 + 60; s += .6) { if (Math.abs(s - PN) < 3.8) continue; const o = axe(s), p = (u, n, y) => [o.x + o.dx * u + o.dz * n, o.y + y, o.z + o.dz * u - o.dx * n], Q = (u0, u1, n0, n1, y0, y1) => quad(p(u0, n0, y0), p(u1, n0, y0), p(u1, n1, y1), p(u0, n1, y1), 0, (n0 + n1) / 2); const pr = [[-1.24, -.2], [-1.1, -.168], [-.45, -.168], [-.3, -.2], [.3, -.2], [.45, -.168], [1.1, -.168], [1.24, -.2]]; for (let k = 1; k < pr.length; k++) Q(-.11, .11, pr[k - 1][0], pr[k][0], pr[k - 1][1], pr[k][1]);
    for (const u of [-1, 1]) for (const c of [-.775, .775]) { const a = p(.11 * u, c - .325, -.168), b = p(.11 * u, c + .325, -.168), d = p(.14 * u, c + .325, -.23), e = p(.14 * u, c - .325, -.23); u > 0 ? quad(e, d, b, a, 0, .4) : quad(a, b, d, e, 0, .4); } }
  // platelage du passage a niveau
  { const o = axe(PN), w = 3.7, p = (u, n, y) => [o.x + o.dx * u + o.dz * n, o.y + y, o.z + o.dz * u - o.dx * n]; for (const [a, b] of [[-3, -.84], [-.66, .66], [.84, 3]]) quad(p(-w, a, -.005), p(w, a, -.005), p(w, b, -.005), p(-w, b, -.005), 3); }
  mk(P, A, null, mat, 'voie_proche');
  group.add(...out); return out;
}
