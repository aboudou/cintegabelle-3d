// Outils de la gare : maillage fusionne a un seul materiau (couleur, rugosite, metal, genre) et planche de textes dessinee a la volee.
import * as THREE from 'three';
import { U as SOL } from './ground_shader.js';
/** genres : 0 uni, 1 beton, 2 enrobe de quai, 3 planche de textes, 4 lampe (nuit), 5 bande podotactile, 6 afficheur, 7 feu rouge clignotant, 8 cadran d'horloge ; vitrages : 9 verre, 10 treillis soude */
export const G = { UNI: 0, BETON: 1, QUAI: 2, TEXTE: 3, LAMPE: 4, PODO: 5, LED: 6, FEU: 7, HORLOGE: 8, VERRE: 9, TREILLIS: 10 };
const lin = new THREE.Color(), cache = new Map(), rgb = h => { if (Array.isArray(h)) return h; let c = cache.get(h); if (!c) { lin.set(h); cache.set(h, c = [lin.r, lin.g, lin.b]); } return c; };
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.a = []; this.uv = []; this.i = []; this.O = [0, 0, 0]; this.X = [1, 0, 0]; this.Z = [0, 0, 1]; this.mat('#888888'); }
  /** repere local : origine, axe x (direction horizontale) ; z = x tourne de 90 degres vers la droite en regardant vers x (sud si x = est) */
  at(x, y, z, dx = 1, dz = 0) { this.O = [x, y, z]; this.X = [dx, 0, dz]; this.Z = [-dz, 0, dx]; return this; }
  mat(col, rough = .7, metal = 0, kind = 0, k = 0) { this.col = rgb(col); this.m = [rough, metal, kind, k]; return this; }
  W(x, y, z) { const { O, X, Z } = this; return [O[0] + X[0] * x + Z[0] * z, O[1] + y, O[2] + X[2] * x + Z[2] * z]; }
  v(p, n, u, v) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(...this.col); this.a.push(...this.m); this.uv.push(u, v); return this.p.length / 3 - 1; }
  /** quadrilatere en coordonnees monde, sens direct vu de face ; uv : [u0, v0, u1, v1] pour A bas gauche .. C haut droit */
  quadW(A, B, C, D, uv, n) {
    if (!n) { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [D[0] - A[0], D[1] - A[1], D[2] - A[2]]; n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n); if (l < 1e-9) return this; n = n.map(q => q / l); }
    else { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [D[0] - A[0], D[1] - A[1], D[2] - A[2]]; if ((u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2] < 0) [B, D] = [D, B]; }   // normale imposee : on retablit le sens
    if (!uv) uv = [0, 0, Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2])];
    const a = this.v(A, n, uv[0], uv[1]); this.v(B, n, uv[2], uv[1]); this.v(C, n, uv[2], uv[3]); this.v(D, n, uv[0], uv[3]); this.i.push(a, a + 1, a + 2, a, a + 2, a + 3); return this;
  }
  quad(a, b, c, d, uv) { return this.quadW(this.W(...a), this.W(...b), this.W(...c), this.W(...d), uv); }
  /** boite locale ; faces : x X y Y z Z (minuscule = cote negatif) */
  box(x0, x1, y0, y1, z0, z1, f = 'xXyYzZ') {
    const mn = Math.min(x1 - x0, y1 - y0, z1 - z0); if (this.fin && f.length === 6 && mn > .012 && Math.max(x1 - x0, y1 - y0, z1 - z0) > .03) return this.douce([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], Math.min(this.fin, mn * .22));
    if (f.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); if (f.includes('z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (f.includes('X')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); if (f.includes('x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (f.includes('Y')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); if (f.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); return this;
  }
  /** boite a aretes adoucies : les chanfreins partagent les sommets des faces, d'ou un arrondi a l'eclairage */
  douce(C, H, c) { const id = {}, { X, Z } = this, N = n => [X[0] * n[0] + Z[0] * n[2], n[1], X[2] * n[0] + Z[2] * n[2]], tri = (a, b, d) => { const P = [a, b, d].map(i => [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]), n = [0, 1, 2].map(e => this.n[a * 3 + e] + this.n[b * 3 + e] + this.n[d * 3 + e]), u = P[1].map((v, e) => v - P[0][e]), w = P[2].map((v, e) => v - P[0][e]), s = (u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2]; s < 0 ? this.i.push(a, d, b) : this.i.push(a, b, d); };
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, d = (a + 2) % 3, long = H[b] >= H[d]; for (const s of [-1, 1]) for (const t of [-1, 1]) for (const u of [-1, 1]) { const p = [...C], n = [0, 0, 0]; p[a] += s * H[a]; p[b] += t * (H[b] - c); p[d] += u * (H[d] - c); n[a] = s; const v = [t * H[b], u * H[d]]; id['' + a + s + t + u] = this.v(this.W(...p), N(n), long ? v[0] : v[1], long ? v[1] : v[0]); } }
    const I = (a, s, b, t, u) => id['' + a + s + ((a + 1) % 3 === b ? '' + t + u : '' + u + t)]; for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const k = (t, u) => id['' + a + s + t + u]; tri(k(-1, -1), k(1, -1), k(1, 1)); tri(k(-1, -1), k(1, 1), k(-1, 1)); }
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3; for (const s of [-1, 1]) for (const t of [-1, 1]) { const A = I(a, s, b, t, -1), B = I(a, s, b, t, 1), D = I(b, t, a, s, -1), E = I(b, t, a, s, 1); tri(A, B, E); tri(A, E, D); } } for (const s of [-1, 1]) for (const t of [-1, 1]) for (const u of [-1, 1]) tri(I(0, s, 1, t, u), I(1, t, 0, s, u), I(2, u, 0, s, t)); return this; }
  /** tete de boulon hexagonale, axe z local */
  boulon(x, y, z, r = .008) { if (!this.fin) return this; const n = this.Z, c = this.v(this.W(x, y, z + r), n, 0, 0); for (let i = 0; i <= 6; i++) { const q = i / 6 * 2 * Math.PI, a = Math.cos(q) * r, b = Math.sin(q) * r; this.v(this.W(x + a * .8, y + b * .8, z + r), n, a, b); this.v(this.W(x + a, y + b, z), [this.X[0] * a / r, b / r, this.X[2] * a / r], a, b); if (i) { const o = c + 1 + i * 2; this.i.push(c, o - 2, o, o - 2, o - 1, o, o - 1, o + 1, o); } } return this; }
  /** tube entre deux points locaux (ou monde si world) */
  tube(a, b, r, seg = 6, r2 = r, caps = false, world = false) {
    if (this.fin && !world) seg = Math.max(seg, r > .1 ? 28 : r > .02 ? 14 : 8);
    const A = world ? a : this.W(...a), B = world ? b : this.W(...b), d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(...d); if (l < 1e-6) return this; const t = d.map(v => v / l), u = Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let e = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]; const k = Math.hypot(...e); e = e.map(v => v / k); const g = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]], s = this.p.length / 3;
    for (let i = 0; i <= seg; i++) { const q = i / seg * 2 * Math.PI, n = [0, 1, 2].map(j => e[j] * Math.cos(q) + g[j] * Math.sin(q)); this.v([0, 1, 2].map(j => A[j] + n[j] * r), n, i / seg, 0); this.v([0, 1, 2].map(j => B[j] + n[j] * r2), n, i / seg, l); if (i) { const o = s + i * 2; this.i.push(o - 2, o, o - 1, o - 1, o, o + 1); } }
    if (caps) for (const [P, R, sg] of [[A, r, -1], [B, r2, 1]]) { const n = t.map(v => v * sg), c = this.v(P, n, .5, .5); for (let i = 0; i <= seg; i++) { const q = i / seg * 2 * Math.PI * sg; this.v([0, 1, 2].map(j => P[j] + (e[j] * Math.cos(q) + g[j] * Math.sin(q)) * R), n, .5 + Math.cos(q) / 2, .5 + Math.sin(q) / 2); if (i) this.i.push(c, c + i, c + i + 1); } }
    return this;
  }
  /** disque face a +z local */
  disc(x, y, z, r, seg = 24, back = false) { const n = this.Z.map(v => back ? -v : v), s = back ? -1 : 1, c = this.v(this.W(x, y, z), n, .5, .5); for (let i = 0; i <= seg; i++) { const q = i / seg * 2 * Math.PI, dx = Math.cos(q) * s, dy = Math.sin(q); this.v(this.W(x + dx * r, y + dy * r, z), n, .5 + Math.cos(q) / 2, .5 + dy / 2); if (i) this.i.push(c, c + i, c + i + 1); } return this; }
  geometry() { const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); f('position', this.p, 3); f('normal', this.n, 3); f('aC', this.c, 3); f('aM', this.a, 4); f('uv', this.uv, 2); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
  get tris() { return this.i.length / 3; }
}
/** planche de textes : rectangles nommes en pixels, uv(nom) -> [u0, v0, u1, v1] */
export class Planche {
  constructor(w = 2048, h = 1024) { this.w = w; this.h = h; this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h; this.g = this.c.getContext('2d'); this.r = {}; this.x = this.y = this.row = 0; }
  add(name, w, h, draw) { if (this.x + w > this.w) { this.x = 0; this.y += this.row + 4; this.row = 0; } const g = this.g; g.save(); g.beginPath(); g.rect(this.x, this.y, w, h); g.clip(); g.translate(this.x, this.y); draw(g, w, h); g.restore(); this.r[name] = [this.x, this.y, w, h]; this.x += w + 4; this.row = Math.max(this.row, h); return this; }
  uv(name) { const [x, y, w, h] = this.r[name], e = .6; return [(x + e) / this.w, 1 - (y + h - e) / this.h, (x + w - e) / this.w, 1 - (y + e) / this.h]; }
  texture(aniso = 8) { const t = new THREE.CanvasTexture(this.c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
}
export const FONT = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
export function kitMaterial(ctx, tex, U, glass) {
  const m = new THREE.MeshStandardMaterial(glass ? { transparent: true, depthWrite: false, side: THREE.DoubleSide } : { side: THREE.FrontSide });
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tTxt: { value: tex }, tA: SOL.tA, tN: SOL.tN, uC: SOL.uC, uNight: ctx.uniforms.night, uTime: ctx.uniforms.time }, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aC; attribute vec4 aM; varying vec3 kC; varying vec4 kM; varying vec3 kW;').replace('#include <project_vertex>', '#include <project_vertex>\nkC = aC; kM = aM; { vec4 q = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nq = instanceMatrix*q;\n#endif\nkW = (modelMatrix*q).xyz; }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 kC; varying vec4 kM; varying vec3 kW; uniform mediump sampler2DArray tA, tN; uniform vec3 uC[13]; uniform sampler2D tTxt; vec2 kN = vec2(0.); float kO = 1.;
vec4 mt(int l, vec2 u, vec2 a, vec2 b, float n){ vec4 t = textureGrad(tA, vec3(u, float(l)), a, b); kN += (1. - 2.*textureGrad(tN, vec3(u, float(l)), a, b).rg)*n; return vec4(t.rgb*t.rgb/uC[l], t.a); } uniform float uNight, uTime, uClock, uFeu;
float kh(vec2 p){ p = mod(p, 251.); p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float kn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(kh(i), kh(i + vec2(1, 0)), f.x), mix(kh(i + vec2(0, 1)), kh(i + vec2(1, 1)), f.x), f.y); }
float hand(vec2 p, float a, float l, float w){ vec2 d = vec2(sin(a), cos(a)); float t = clamp(dot(p, d), -.12, l); return 1. - smoothstep(w, w + .02, length(p - d*t)); }`)
      .replace('#include <map_fragment>', `float K = floor(kM.z + .5), kR = kM.x, kA = 1.; vec3 kE = vec3(0.), col = kC; vec2 kp = kW.xz + kW.yy*vec2(.37, .61), ku = vUv; vec3 wN = inverseTransformDirection(normalize(vNormal), viewMatrix); bool plat = abs(wN.y) > .7; if (plat && K > .5 && K < 2.5) ku = kW.xz; vec2 da = dFdx(ku), db = dFdy(ku);
if (K < .5) { vec4 t = mt(kM.y > .35 ? 4 : 2, ku*2.7, da*2.7, db*2.7, kM.y > .35 ? .02 : .10); col *= (.80 + .20*t.r)*(.9 + .2*kn(kp*3.1)); kR += (t.a - .6)*.12; }
else if (K < 1.5) { vec4 t = mt(2, ku*.62, da*.62, db*.62, .9), g = mt(7, ku*.5, da*.5, db*.5, .35); float n = kn(kp*1.3)*.6 + kn(kp*7.)*.4; col *= (.74 + .5*n)*(.30 + .45*t.rgb + .25*g.rgb); kO = .75 + .25*smoothstep(.3, .6, t.a); col = mix(col, col*vec3(.60, .64, .50), smoothstep(.62, .8, kn(kp*2.3 + 9.))*.45); }
else if (K < 2.5) { float n = kn(kW.xz*.45); mat2 R = mat2(.819, .574, -.574, .819); vec4 t = mt(0, R*ku/2.6, R*da/2.6, R*db/2.6, 1.); col *= (.8 + .34*n)*(.25 + .75*t.rgb); kO = .7 + .3*smoothstep(.3, .75, t.a); }
else if (K < 3.5) { vec4 t = texture2D(tTxt, vUv); if (t.a < .5) discard; col = t.rgb*kC; kE = col*uNight*kM.w; }
else if (K < 4.5) { kE = kC*(uNight*kM.w + .02); }
else if (K < 5.5) { vec2 q = fract(vUv/.075) - .5; float r = length(q), aa = fwidth(vUv.x)/.075; float b = smoothstep(.30 + aa, .30 - aa, r)*smoothstep(1.1, .35, aa); vec2 bq = q/max(r, 1e-4)*smoothstep(.12, .24, r)*smoothstep(.36, .28, r); vec2 uu = kW.xz*.9; vec4 t = mt(2, uu, dFdx(uu), dFdy(uu), .6); col *= mix(.80, 1.08, b)*(.86 + .28*kn(kW.xz*1.7))*(.5 + .5*t.rgb); kN += bq*.75*smoothstep(1.1, .35, aa); }
else if (K < 6.5) { vec4 t = texture2D(tTxt, vUv); col = vec3(.012); kE = t.rgb*mix(1.1, 1.6, uNight); }
else if (K < 7.5) { float b = uFeu*step(.5, fract(uTime*.75 + kM.w)); col = mix(vec3(.10, .01, .01), vec3(.8, .05, .03), b); kE = vec3(3.2, .10, .04)*b; }
else if (K < 8.5) { vec2 p = (vUv - .5)*2.; float r = length(p), a = atan(p.x, p.y), t = abs(fract(a/6.2831853*12. + .5) - .5)/12.*6.2831853*r, q = abs(fract(a/6.2831853*60. + .5) - .5)/60.*6.2831853*r; col = vec3(.80); float ink = (1. - smoothstep(.028, .042, t))*step(.66, r)*step(r, .88); ink = max(ink, (1. - smoothstep(.008, .02, q))*step(.8, r)*step(r, .88));
  ink = max(ink, hand(p, uClock/12.*6.2831853, .5, .045)); ink = max(ink, hand(p, uClock*6.2831853, .76, .03)); col = mix(col, vec3(.015), ink); col = mix(col, vec3(.02, .05, .13), step(.93, r)); kE = col*uNight*.55*step(r, .93); }
else if (K < 9.5) { kR = .06; float fr = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.); kA = clamp(kM.w + fr*.6, 0., 1.); }
else { vec2 q = vUv/vec2(.055, .2), w = fwidth(q), f = abs(fract(q) - .5); vec2 lw = vec2(.055, .022), l = clamp((lw + w*.5 - (.5 - f))/w, 0., 1.)*min(vec2(1.), lw*2./max(w, lw*2.)); kA = clamp(max(l.x, l.y), 0., 1.); if (kA < .02) discard; }
diffuseColor = vec4(col, ${glass ? 'kA' : '1.'});`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(kR, .04, 1.);').replace('#include <normal_fragment_maps>', `{ vec2 na = dFdx(vUv), nb = dFdy(vUv); if (plat && K > .5 && K < 2.5) { normal = normalize(normal + (viewMatrix*vec4(kN.x, 0., kN.y, 0.)).xyz*smoothstep(30., 4., length(vViewPosition))); } else { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); float dt = na.x*nb.y - na.y*nb.x; if (abs(dt) > 1e-14) { vec3 tu = normalize(px*nb.y - py*na.y)*sign(dt), tv = normalize(py*na.x - px*nb.x)*sign(dt); normal = normalize(normal + (tu*kN.x + tv*kN.y)*smoothstep(26., 3., length(vViewPosition))); } } }`).replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= kO; reflectedLight.indirectSpecular *= kO;\n#include <aomap_fragment>').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += kE;');
  };
  m.customProgramCacheKey = () => 'gare-kit-' + !!glass; return m;
}
