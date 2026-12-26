// Petit modeleur du mode 2077 : facettes franches, couleur et matiere par sommet, un seul materiau pour le decor, les voitures et les engins volants.
import * as THREE from 'three';
import { CYG, cyUniforms, CY } from './etat.js';
/** melange additif qui laisse l'alpha intact : le rendu HD y range la part de lumiere indirecte */
export const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
export const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const hash = (a, b = 0) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** genres : 0 matiere, 1 peinture du vehicule, 2 neon du vehicule, 3 feu arriere, 4 feu avant, 5 lumiere fixe, 6 lumiere qui vacille, 7 clignotant lent */
export class Maille {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.w = []; this.i = []; this.k = 0; this.col = [1, 1, 1]; this.mat = [.6, 0, 0, 0]; this.roue = [0, 0, 0, 0]; }
  /** couleur lineaire, rugosite, metal, emission, genre */
  s(col, r = .6, m = 0, e = 0, g = 0) { this.col = typeof col === 'number' ? lin(col) : col; this.mat = [r, m, e, g]; return this; }
  v(p, n) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(...this.col); this.m.push(...this.mat); this.w.push(...this.roue); return this.k++; }
  /** quadrilatere ABCD, sens direct vu de face */
  q(A, B, C, D) { const ux = C[0] - A[0], uy = C[1] - A[1], uz = C[2] - A[2], vx = D[0] - B[0], vy = D[1] - B[1], vz = D[2] - B[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-9) return this; const n = [x / l, y / l, z / l], a = this.v(A, n); this.v(B, n); this.v(C, n); this.v(D, n); this.i.push(a, a + 1, a + 2, a, a + 2, a + 3); return this; }
  /** polygone plan ; pts 3D, plan 2D pour la triangulation, normale */
  poly(pts, plan, n) { const T = THREE.ShapeUtils.triangulateShape(plan.map(q => new THREE.Vector2(q[0], q[1])), []), s = this.k; for (const p of pts) this.v(p, n); for (const [a, b, c] of T) { const A = pts[a], B = pts[b], C = pts[c], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2], d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2]; d > 0 ? this.i.push(s + a, s + b, s + c) : this.i.push(s + a, s + c, s + b); } return this; }
  /** hexaedre : 4 points du bas (sens direct vu de dessus) puis 4 du haut */
  hexa(P) { const [a, b, c, d, e, f, g, h] = P; return this.q(a, b, f, e).q(b, c, g, f).q(c, d, h, g).q(d, a, e, h).q(e, f, g, h).q(d, c, b, a); }
  /** boite droite, x0..x1, y0..y1, z0..z1 ; t : retrait du dessus en x et z */
  b(x0, y0, z0, x1, y1, z1, tx = 0, tz = 0) { return this.hexa([[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [x0 + tx, y1, z1 - tz], [x1 - tx, y1, z1 - tz], [x1 - tx, y1, z0 + tz], [x0 + tx, y1, z0 + tz]]); }
  /** boite sur une facade F (P(u, y, saillie)) */
  f(F, u0, y0, u1, y1, d0, d1) { const P = (u, y, d) => F.P(u, y, d); return this.hexa([P(u0, y0, d1), P(u1, y0, d1), P(u1, y0, d0), P(u0, y0, d0), P(u0, y1, d1), P(u1, y1, d1), P(u1, y1, d0), P(u0, y1, d0)]); }
  /** tige entre deux points ou ligne brisee, section reguliere */
  t(pts, r, seg = 5) { const U = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(); for (let k = 1; k < pts.length; k++) { const A = pts[k - 1], B = pts[k]; U.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).normalize(); X.set(Math.abs(U.y) > .9 ? 1 : 0, Math.abs(U.y) > .9 ? 0 : 1, 0).cross(U).normalize(); Y.crossVectors(U, X); const s = this.k; for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a), n = [X.x * c + Y.x * q, X.y * c + Y.y * q, X.z * c + Y.z * q]; this.v([A[0] + n[0] * r, A[1] + n[1] * r, A[2] + n[2] * r], n); this.v([B[0] + n[0] * r, B[1] + n[1] * r, B[2] + n[2] * r], n); } for (let i = 0; i < seg; i++) { const a = s + i * 2; this.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } } return this; }
  /** cylindre d'axe x : roues, tuyeres ; bouchons compris */
  cx(x0, x1, y, z, r, seg = 18, r1 = r) { const s = this.k; for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a); this.v([x0, y + c * r, z + q * r], [0, c, q]); this.v([x1, y + c * r1, z + q * r1], [0, c, q]); } for (let i = 0; i < seg; i++) { const a = s + i * 2; this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } for (const [x, R, n] of [[x0, r, -1], [x1, r1, 1]]) { const o = this.v([x, y, z], [n, 0, 0]); for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI; this.v([x, y + Math.cos(a) * R, z + Math.sin(a) * R], [n, 0, 0]); } for (let i = 0; i < seg; i++) n > 0 ? this.i.push(o, o + 1 + i, o + 2 + i) : this.i.push(o, o + 2 + i, o + 1 + i); } return this; }
  /** ballon aplati (lanterne) */
  o(x, y, z, r, k = 1, a = 8, b = 5) { const s = this.k; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const t = j / b * Math.PI, f = i / a * 2 * Math.PI, n = [Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)]; this.v([x + n[0] * r, y + n[1] * r * k, z + n[2] * r], n); } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const p = s + j * (a + 1) + i; this.i.push(p, p + 1, p + a + 1, p + 1, p + a + 2, p + a + 1); } return this; }
  geo(instances) { const g = instances ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', F(this.p, 3)); const n4 = new Int8Array(this.k * 4), c4 = new Uint8Array(this.k * 4), m4 = new Uint8Array(this.k * 4), o = v => Math.max(0, Math.min(255, Math.round(v))); for (let i = 0; i < this.k; i++) { for (let q = 0; q < 3; q++) { n4[i * 4 + q] = Math.round(this.n[i * 3 + q] * 127); c4[i * 4 + q] = o(Math.sqrt(this.c[i * 3 + q]) * 255); } const m = i * 4; m4[m] = o(this.m[m] * 255); m4[m + 1] = o(this.m[m + 1] * 255); m4[m + 2] = o(this.m[m + 2] * 12); m4[m + 3] = o(this.m[m + 3] * 20); }
    // 24 octets par sommet : couleur en racine carree, matiere [rugosite, metal, emission / 21, genre / 12]
    g.setAttribute('normal', new THREE.BufferAttribute(n4, 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(c4, 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(m4, 4, true)); if (instances) g.setAttribute('aW', F(this.w, 4)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
const FRAG = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'vec3 cCol = vC2; float cE = vM.z; CY_GENRE diffuseColor.rgb = cE > 0. ? cCol * .05 : cCol;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += cCol * cE;'); };
/** decor fixe : n'apparait qu'une fois l'onde passee */
export function decorMat() {
  const m = new THREE.MeshStandardMaterial(); m.name = 'decor-2077'; m.onBeforeCompile = s => { cyUniforms(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aC; attribute vec4 aM; varying vec3 vC2, vWp; flat varying vec4 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC2 = aC * aC; vM = aM * vec4(1., 1., 21.25, 12.75); vWp = position;');
    FRAG(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC2, vWp; flat varying vec4 vM;' + CYG).replace('CY_GENRE', 'if (cyAt(vWp) < .5) discard; if (vM.w > 6.5) cE *= .15 + .85 * step(.5, fract(uCyT * .45 + vWp.x * .13)); else if (vM.w > 5.5) cE *= .82 + .18 * sin(uCyT * 23. + vWp.x) - .7 * step(.95, cyH(floor(uCyT * 9.) + floor(vWp.x)));'); };
  m.customProgramCacheKey = () => 'decor-2077'; return m;
}
/** vehicules instancies : iCol peinture, iAcc neon, iSt = roulis des roues, braquage, freinage, feux */
export function enginMat(cle = 'engin') {
  const m = new THREE.MeshStandardMaterial(); m.name = cle; m.onBeforeCompile = s => { cyUniforms(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 aC, iCol, iAcc; attribute vec4 aM, aW, iSt; varying vec3 vC2; flat varying vec4 vM, vSt;
void roue(inout vec3 p, inout vec3 n) { if (aW.w < .5) return; float c = cos(iSt.x / aW.y), s = sin(iSt.x / aW.y); vec3 q = p - aW.xyz; q.yz = vec2(q.y * c + q.z * s, -q.y * s + q.z * c); n.yz = vec2(n.y * c + n.z * s, -n.y * s + n.z * c); if (aW.w > 1.5) { c = cos(iSt.y); s = -sin(iSt.y); q.xz = vec2(q.x * c + q.z * s, -q.x * s + q.z * c); n.xz = vec2(n.x * c + n.z * s, -n.x * s + n.z * c); } p = q + aW.xyz; }`)
      .replace('#include <beginnormal_vertex>', 'vec3 wp = position, objectNormal = normal; roue(wp, objectNormal); vM = aM * vec4(1., 1., 21.25, 12.75); vSt = iSt; vC2 = vM.w > .5 && vM.w < 1.5 ? iCol * aC * aC : vM.w > 1.5 && vM.w < 2.5 ? iAcc : aC * aC;').replace('#include <begin_vertex>', 'vec3 transformed = wp;');
    FRAG(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC2; flat varying vec4 vM, vSt;' + CYG).replace('CY_GENRE', 'if (vM.w > 6.5) cE *= step(.5, fract(uCyT * .7 + vSt.x)); else if (vM.w > 3.5 && vM.w < 4.5) cE *= .15 + .85 * vSt.w; else if (vM.w > 2.5 && vM.w < 3.5) cE *= .45 + 1.6 * vSt.z;'); };
  m.customProgramCacheKey = () => 'engin-2077'; return m;
}
/** lot d'instances ; put(matrice, couleur, neon, etat) */
export class Lot {
  constructor(geo, mat, cap, nom, group, ombre) { this.cap = cap; this.n = 0; const A = s => new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s).setUsage(THREE.DynamicDrawUsage); this.c = A(3); this.a = A(3); this.s = A(4); geo.setAttribute('iCol', this.c); geo.setAttribute('iAcc', this.a); geo.setAttribute('iSt', this.s); const m = this.m = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.name = nom; m.frustumCulled = false; m.count = 0; m.visible = false; m.castShadow = !!ombre; m.receiveShadow = true; group.add(m); }
  put(M, c, a, x, y, z, w) { const i = this.n; if (i >= this.cap) return false; M.toArray(this.m.instanceMatrix.array, i * 16); this.c.array.set(c, i * 3); this.a.array.set(a, i * 3); const s = this.s.array, k = i * 4; s[k] = x; s[k + 1] = y; s[k + 2] = z; s[k + 3] = w; this.n++; return true; }
  end() { const m = this.m; m.count = this.n; m.visible = this.n > 0; if (this.n) for (const a of [m.instanceMatrix, this.c, this.a, this.s]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } this.n = 0; }
}
/** halos additifs : [x, y, z, rayon, r, v, b, vacille] ; dyn : positions reecrites a chaque image */
export function halos(liste, k = 1, dyn = 0) {
  const n = dyn || liste.length, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); liste.forEach((l, i) => { a.array.set(l.slice(0, 4), i * 4); b.array.set(l.slice(4, 8), i * 4); }); if (dyn) { a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); } g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = liste.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uCy: CY.u, uCyT: CY.t, uNight: CY.night, uK: { value: k } }, ...ADD, fog: false,
    vertexShader: `attribute vec4 iA, iB; uniform float uNight, uK; varying vec2 q; varying vec3 c; ${CYG}
void main() { q = position.xy; vec4 p = viewMatrix * vec4(iA.xyz, 1.); float d = -p.z, r = max(iA.w, d * .0035); c = iB.rgb * uK * (iA.w * iA.w) / (r * r) * exp(-d / 420.) * (.25 + .75 * uNight) * (${dyn ? '1.' : 'cyAt(iA.xyz)'}); if (iB.w > 0.) c *= .85 + .15 * sin(uCyT * 23. + iA.x); p.xy += q * r; p.xyz *= 1. - min(.5 / max(d, .5), .5); gl_Position = d < .1 || c.r + c.g + c.b < .0004 ? vec4(2., 2., 2., 1.) : projectionMatrix * p; }`,
    fragmentShader: 'varying vec2 q; varying vec3 c; void main() { float r = length(q); if (r > 1.) discard; float k = 1. - r; gl_FragColor = vec4(c * k * k * (.35 + .65 * k), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  m.frustumCulled = false; m.renderOrder = 21; m.name = 'halos-2077'; m.userData = { a, b }; return m;
}
