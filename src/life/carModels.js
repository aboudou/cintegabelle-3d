// Vehicules generiques (aucune marque). Geometrie : pipeline/vehicles (surfaces lisses, quatre niveaux de detail, occlusion precalculee) ; ici : lecture, materiaux, instances.
// Avant = -z, droite = +x, sol a y = 0, origine au centre de la longueur.
import * as THREE from 'three';
import { REG as R } from './carRegions.js';

// ---------------------------------------------------------------- lecture
export async function bin(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' : ' + r.status); let b = await r.arrayBuffer(); const u = new Uint8Array(b, 0, 2); if (u[0] === 0x1f && u[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); return b; }
export function geometry(buf, e, Q = 5000) {
  let o = e.off; const take = (T, n) => { const a = new T(buf, o, n), l = a.byteLength; o += l + (4 - l % 4) % 4; return a; }, q = take(Int16Array, e.n * 3), p = new Float32Array(e.n * 3); for (let i = 0; i < p.length; i++) p[i] = q[i] / Q;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(take(Int8Array, e.n * 4), 4, true)); g.setAttribute('aA', new THREE.BufferAttribute(take(Uint8Array, e.n * 4), 4)); g.setAttribute('aD', new THREE.BufferAttribute(take(Uint16Array, e.n), 1, true)); g.setIndex(new THREE.BufferAttribute(take(e.big ? Uint32Array : Uint16Array, e.t * 3), 1)); return g;
}
const DIR = 'models/vehicules/';
export const loadIndex = base => fetch(base + DIR + 'index.json').then(r => r.json());
/** niveaux « rue » et « loin » d'un type : { mid: { corps, verre }, low: {...} } ; lot 'near' : gros plan */
export async function loadLot(base, index, type, lot) { const b = await bin(`${base}${DIR}${type}_${lot}.bin`), out = {}; for (const l of lot === 'near' ? ['near'] : ['mid', 'moy', 'low']) { out[l] = {}; for (const k in index[type][l]) out[l][k] = geometry(b, index[type][l][k]); } return out; }

// ---------------------------------------------------------------- materiaux
const NW = 8, wheelsOf = I => { const a = Array.from({ length: NW }, () => new THREE.Vector4(0, 0, 0, 0)); I.wheels.forEach((w, i) => a[i + 1].set(w[0], w[1], w[2], w[3])); return a; };
const VERT = /* glsl */`attribute vec4 aA; attribute float aD; attribute vec3 iCol; attribute vec4 iSt; attribute vec4 iS2; uniform vec4 uW[${NW}];
// roue : 1 roule, 2 roule et braque, 3 braque seulement
void wheel(inout vec3 p, inout vec3 n) { vec4 w = uW[int(aA.y + .5)]; if (w.w < .5) return;
  if (w.w < 2.5) { float a = iSt.x / max(w.y, .05), c = cos(a), s = sin(a), y = p.y - w.y, z = p.z - w.z; p.y = w.y + y * c + z * s; p.z = w.z - y * s + z * c; n.yz = vec2(n.y * c + n.z * s, -n.y * s + n.z * c); }
  if (w.w > 1.5) { float c = cos(iSt.y), s = -sin(iSt.y), x = p.x - w.x, z = p.z - w.z; p.x = w.x + x * c + z * s; p.z = w.z - x * s + z * c; n.xz = vec2(n.x * c + n.z * s, -n.x * s + n.z * c); } }
// options : jantes A ou B, conducteur, barres de toit, passager
bool cache() { int v = int(aA.z + .5), o = int(iS2.z + .5); return v > 0 && (v == 1 ? iS2.w > .5 : v == 2 ? iS2.w < .5 : v == 3 ? (o & 1) == 0 : v == 4 ? (o & 2) == 0 : (o & 4) == 0); }`;
const VPARS = `#include <common>\n${VERT}\nflat varying float vG; flat varying vec3 vC; flat varying vec4 vSt, vS2; varying vec3 vR, vW; varying float vJ, vA;`;
const VNOR = 'vec3 wp = position, objectNormal = normal.xyz; vG = aA.x; vC = iCol; vSt = iSt; vS2 = iS2; vA = aA.w / 255.; vJ = aD; { vec4 w = uW[int(aA.y + .5)]; vW = w.w > .5 ? vec3(position.x - w.x, (position.yz - w.yz)) : vec3(0.); } wheel(wp, objectNormal); vR = wp; if (cache()) wp = vec3(0., .4, 0.);';
const FPARS = /* glsl */`#include <common>
uniform float uT; uniform float uNuit; flat varying float vG; flat varying vec3 vC; flat varying vec4 vSt, vS2; varying vec3 vR, vW; varying float vJ, vA; float gR, gM, gCC, gCR, gH, gAO; vec3 gE;
float vh(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(vh(i), vh(i + vec3(1, 0, 0)), f.x), mix(vh(i + vec3(0, 1, 0)), vh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(vh(i + vec3(0, 0, 1)), vh(i + vec3(1, 0, 1)), f.x), mix(vh(i + vec3(0, 1, 1)), vh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
vec3 relief(vec3 n, float h) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), a = cross(sy, n), b = cross(n, sx); float d = dot(sx, a); return normalize(abs(d) * n - sign(d) * (dFdx(h) * a + dFdy(h) * b)); }`;
const g = n => `r == ${R[n]}`;
const BODY = /* glsl */`{ int r = int(vG + .5); vec3 c = vC; gR = .5; gM = 0.; gCC = 0.; gCR = .05; gE = vec3(0.); gH = 0.; gAO = vA; float bl = step(.5, fract(uT * 1.45)), feux = step(.9, vSt.w), jour = step(.1, vSt.w), sd = vS2.y;
  if (${g('peinture')} || ${g('toitNoir')}) { if (${g('toitNoir')}) c = vec3(.012); float lum = dot(c, vec3(.3, .5, .2)), nac = step(.35, fract(sd * 17.3)) * (1. - smoothstep(.55, .75, lum));
    // base nacree : paillettes tres fines, visibles seulement de pres, puis vernis
    float px = length(fwidth(vR)); if (nac > .5 && px < .0014) c *= 1. + (vh(floor(vR * 1700.)) - .5) * .5 * (1. - smoothstep(.0004, .0014, px)); gM = nac * .42; gR = mix(.5, .36, nac); gCC = 1.; gCR = .03;
    float sale = fract(sd * 7.7) * .75 + .25, n1 = .5, n2 = .5; if (px < .03 && vR.y < .75) { n1 = vn(vR * 9.); n2 = vn(vR * vec3(14., 5., 14.)); } float bas = smoothstep(.62, .16, vR.y + .1 * n1) * (.5 + .5 * n2), pous = sale * (bas * .5 + .03); c = mix(c, vec3(.17, .145, .115), pous * .62); gCC *= 1. - pous * .75; gCR += pous * .3; }
  else if (${g('vitre')}) { c = vec3(.012, .015, .017); gR = .06; } else if (${g('plastique')}) { c = vec3(.026) + .035 * smoothstep(.5, .15, vR.y); gR = .62; float px = length(fwidth(vR)); gH = vn(vR * 900.) * .00012 * (1. - smoothstep(.0005, .0015, px)); }
  else if (${g('pneu')}) { float q = length(vW.yz), a = atan(vW.y, vW.z), px = fwidth(a) * q; c = vec3(.021, .0205, .02); gR = .88; vec4 w = vec4(0.); float R0 = q, bande = smoothstep(.0, .004, abs(vW.x) < .11 ? 1. : 0.); float s = fract(a * 18. + abs(vW.x) * 9. * sign(vW.x)), tr = smoothstep(.0, .06, s) * smoothstep(.2, .14, s); if (abs(normalize(cross(dFdx(vR), dFdy(vR))).x) < .5) { c *= 1. - .75 * tr * (1. - smoothstep(.006, .02, px)); c = mix(c, vec3(.07, .063, .055), .35); } else { c = mix(c, vec3(.05, .046, .042), .3 * vn(vec3(a * 6., q * 40., sd * 50.))); float an = smoothstep(.0, .5, sin(a * 90.)) * smoothstep(.004, .0, abs(fract(q * 14.) - .5) * .07 - .006); gH = an * .0003 * (1. - smoothstep(.001, .003, px)); } }
  else if (${g('jante')}) { c = mix(vec3(.62, .63, .65), vec3(.2, .205, .215), step(.62, fract(sd * 5.3))); gM = .85; gR = .3; gCC = .5; c = mix(c, vec3(.12, .1, .085), .3 * smoothstep(.12, .0, vA) + .12); }
  else if (${g('janteN')}) { c = vec3(.03); gM = .3; gR = .42; gCC = .4; } else if (${g('disque')}) { float q = length(vW.yz); c = vec3(.42, .41, .4) * (.85 + .3 * vn(vec3(q * 900., 1., 1.))); gM = .9; gR = .34; if (q < .085) { c = vec3(.09, .07, .055); gM = .2; gR = .8; } } else if (${g('etrier')}) { c = vec3(.13, .13, .135); gM = .5; gR = .5; }
  else if (${g('phare')}) { c = vec3(.55, .58, .62); gM = .5; gR = .1; gCC = 1.; gE = vec3(1., .96, .9) * feux * 14.; } else if (${g('drl')}) { c = vec3(.78, .8, .82); gR = .25; gE = vec3(.95, .98, 1.) * (jour * mix(5., 2.4, uNuit)); }
  else if (${g('feu')}) { c = vec3(.5, .012, .012); gR = .25; gE = vec3(1., .018, .01) * (feux * 2.6 + vSt.z * 3.); } else if (${g('stop')}) { c = vec3(.34, .01, .01); gR = .25; gE = vec3(1., .02, .012) * vSt.z * 8.; }
  else if (${g('cliG')} || ${g('cliD')}) { c = vec3(.55, .33, .14); gR = .25; gE = vec3(1., .36, .02) * bl * 9. * step(.5, ${g('cliG')} ? -vS2.x : vS2.x); } else if (${g('recul')}) { c = vec3(.75); gR = .2; } else if (${g('catadioptre')}) { c = vec3(.2, .006, .008); gR = .18; gM = .25; vec2 u = vR.xy * 260.; gH = .0006 * (abs(fract(u.x) - .5) + abs(fract(u.y) - .5)) * (1. - smoothstep(.001, .003, length(fwidth(vR)))); }
  else if (${g('plaque')}) { c = vec3(.72); gR = .45; if (abs(vR.x) > .222) c = vec3(.012, .045, .3); } else if (${g('metal')}) { c = vec3(.48, .48, .49); gM = .85; gR = .34; } else if (${g('chrome')}) { c = vec3(.78, .79, .81); gM = .82; gR = .16; } else if (${g('retro')}) { c = vec3(.62, .66, .7); gM = 1.; gR = .02; }
  else if (${g('noir')}) { c = vec3(.008); gR = .2; gCC = 1.; gCR = .04; } else if (${g('joint')}) { c = vec3(.012); gR = .7; } else if (${g('dessous')}) { c = vec3(.014, .013, .012); gR = .95; } else if (${g('bande')}) { c = vec3(.045, .16, .3); gCC = 1.; gCR = .06; } else if (${g('clair')}) { c = vec3(.72); gR = .5; }
  else if (${g('calandre')}) { vec2 u = vR.xy / vec2(.026, .013); u.x += .5 * mod(floor(u.y), 2.); vec2 f = abs(fract(u) - .5); float w = fwidth(vR.y) / .013, m = smoothstep(.3 - w, .3 + w, max(f.x * 1.1, f.y)); c = mix(vec3(.002), vec3(.018), mix(m, .5, smoothstep(.35, .9, w))); gR = .35; gAO *= mix(.35, 1., m); gH = m * .0015 * (1. - smoothstep(.2, .6, w)); }
  else if (${g('tissu')}) { vec2 u = vR.xy * 420.; float px = length(fwidth(vR)); c = mix(vec3(.028, .029, .032), vec3(.055, .055, .06), step(.55, fract(sd * 3.1))) * (1. + .35 * (vn(vR * 700.) - .5) * (1. - smoothstep(.0006, .002, px))); gR = .95; } else if (${g('cuir')}) { c = vec3(.022, .021, .021); gR = .5; } else if (${g('planche')}) { c = vec3(.026, .027, .029); gR = .68; } else if (${g('ciel')}) { c = vec3(.34, .335, .32); gR = .95; } else if (${g('moquette')}) { c = vec3(.016); gR = 1.; }
  else if (${g('ecran')}) { c = vec3(.004); gR = .12; gE = mod(vS2.z, 2.) > .5 ? mix(vec3(.012, .03, .05), vec3(.12, .2, .26), smoothstep(.55, .62, vn(vec3(vR.xy * 34., 2.)))) * mix(.45, .12, uNuit) : vec3(0.); }
  else if (${g('peau')}) { c = mix(vec3(.5, .3, .21), vec3(.2, .1, .06), step(.8, fract(sd * 23.))); gR = .6; } else if (${g('habit')}) { c = .02 + .3 * vec3(vh(vec3(sd * 91., 1., 0.)), vh(vec3(sd * 91., 2., 0.)), vh(vec3(sd * 91., 3., 0.))); c = mix(vec3(dot(c, vec3(.33))), c, .6); gR = .95; } else if (${g('cheveux')}) { c = mix(vec3(.02, .014, .01), vec3(.16, .13, .11), fract(sd * 11.) * .8); gR = .7; } else if (${g('bois')}) { c = vec3(.2, .12, .06); gR = .7; } else if (${g('cable')}) { c = vec3(.02); gR = .6; }
  // joints d'ouvrants : trait de 4 mm, largeur respectee meme quand il fait moins d'un pixel, bords adoucis
  if (vJ < .06 && (${g('peinture')} || ${g('toitNoir')} || ${g('plastique')} || ${g('noir')})) { float px = max(fwidth(vJ), 1e-5), l = .0021, w = max(l, px * .6), k = (1. - smoothstep(w - px * .5, w + px * .5, vJ)) * l / w; c *= 1. - .96 * k; gCC *= 1. - k; gAO *= 1. - .9 * k; gR = mix(gR, 1., k); float e = clamp((vJ - l) / .0055, 0., 1.); gH = -.0021 * (1. - e) * (1. - e) * (1. - smoothstep(.0008, .003, px)); }
  diffuseColor.rgb = c; }`;
/** fragment commun aux voitures et au TER ; decl et code ajoutent des aspects */
export function corpsFrag(s, decl = '', code = '') {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', FPARS + decl).replace('#include <color_fragment>', BODY + code).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gM;').replace('#include <normal_fragment_maps>', 'normal = relief(normal, gH);').replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gE;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = gCC; material.clearcoatRoughness = min(gCR + geometryRoughness * .6, 1.);')
      .replace('#include <aomap_fragment>', '{ float a = gAO, so = clamp(pow(saturate(dot(normal, normalize(vViewPosition))) + a, exp2(-16. * gR - 1.)) - 1. + a, 0., 1.); reflectedLight.indirectDiffuse *= a; reflectedLight.indirectSpecular *= so; clearcoatSpecularIndirect *= mix(so, a, .5); reflectedLight.directDiffuse *= mix(1., a, .35); }');
}
export function verreFrag(s) {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', FPARS).replace('#include <color_fragment>', /* glsl */`float aV = .42; { int r = int(vG + .5); vec3 c = vec3(.006, .009, .0085); if (${g('gSombre')}) { c = vec3(.004, .005, .006); aV = mix(.5, .84, step(.45, fract(vS2.y * 29.))); } else if (${g('gClair')}) { c = vec3(.05); aV = .05; } else if (${g('gRouge')}) { c = vec3(.13, .0015, .003); aV = .6; gE = vec3(.55, .008, .006) * (step(.9, vSt.w) * .35 + vSt.z * .9); } else if (${g('gFume')}) { c = vec3(.016, .004, .005); aV = .6; gE = vec3(.4, .006, .004) * (step(.9, vSt.w) * .2 + vSt.z * .6); }
        else { float d = smoothstep(.35, .9, vn(vR * vec3(5., 3., 5.))) * fract(vS2.y * 7.7); c = mix(c, vec3(.2, .18, .15), .1 * d); aV += .05 * d; } diffuseColor.rgb = c; }`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gE;')
      .replace('#include <opaque_fragment>', '{ float F = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 5.); aV = mix(aV, 1., F * .9); gl_FragColor = vec4(totalDiffuse + totalEmissiveRadiance + totalSpecular * 1.15 / max(aV, .03), max(aV, .03)); }');
}
/** peinture vernie, plastiques, optiques, pneus, habitacle : un seul programme pour tous les vehicules */
export function bodyMaterial(U, I) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .5, metalness: 0, clearcoat: 1, clearcoatRoughness: .04 }), W = { value: wheelsOf(I) };
  m.onBeforeCompile = s => { s.uniforms.uT = U.time; s.uniforms.uNuit = U.night; s.uniforms.uW = W; s.vertexShader = s.vertexShader.replace('#include <common>', VPARS).replace('#include <beginnormal_vertex>', VNOR).replace('#include <begin_vertex>', 'vec3 transformed = wp;');
    corpsFrag(s); };
  m.shadowSide = THREE.DoubleSide; m.customProgramCacheKey = () => 'vehicule-corps'; return m;
}
/** vitrages et cabochons : reflets pleins, fond teinte */
export function glassMaterial(U, I) {
  const m = new THREE.MeshStandardMaterial({ roughness: .03, metalness: 0, transparent: true, depthWrite: false }), W = { value: wheelsOf(I) };
  m.onBeforeCompile = s => { s.uniforms.uT = U.time; s.uniforms.uNuit = U.night; s.uniforms.uW = W; s.vertexShader = s.vertexShader.replace('#include <common>', VPARS).replace('#include <beginnormal_vertex>', VNOR).replace('#include <begin_vertex>', 'vec3 transformed = wp;');
    verreFrag(s); };
  m.customProgramCacheKey = () => 'vehicule-verre'; return m;
}
export function depthMaterial(I) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), W = { value: wheelsOf(I) }; m.onBeforeCompile = s => { s.uniforms.uW = W; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <begin_vertex>', 'vec3 transformed = position, wn = vec3(0., 1., 0.); wheel(transformed, wn); if (cache()) transformed = vec3(0., .4, 0.);'); }; m.customProgramCacheKey = () => 'vehicule-ombre'; return m; }

/** porteur d'ombre seul : la silhouette legere suffit pour l'ombre des vehicules du niveau « rue » */
export const INVISIBLE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide });
/** ombre de contact : tache douce sous la caisse, posee dans le plan des roues (l'occlusion ecran ne voit pas sous le vehicule) */
function contact(cap) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); const M = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage), D = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2).setUsage(THREE.DynamicDrawUsage); const iM = new THREE.InstancedInterleavedBuffer(M.array, 16).setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 4; i++) g.setAttribute('m' + i, new THREE.InterleavedBufferAttribute(iM, 4, i * 4)); g.setAttribute('iD', D);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, toneMapped: false, vertexShader: 'attribute vec4 m0, m1, m2, m3; attribute vec2 iD; varying vec2 p, d; varying float z; void main() { d = iD; p = position.xz * (iD + .45); vec4 w = mat4(m0, m1, m2, m3) * vec4(p.x, .025, p.y, 1.); w = viewMatrix * w; z = -w.z; gl_Position = projectionMatrix * w; }', fragmentShader: 'varying vec2 p, d; varying float z; void main() { vec2 q = abs(p) - d + .34; float s = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .34, a = .62 * smoothstep(.22, -.42, s) * (1. - smoothstep(60., 110., z)); gl_FragColor = vec4(vec3(1. - a), 1.); }' }));
  m.name = 'ombres-contact'; m.frustumCulled = false; m.renderOrder = 1; m.visible = false; return { m, iM, D, cap, n: 0 };
}
// ---------------------------------------------------------------- parc : un type = quatre niveaux, corps + verre
export class Parc {
  constructor(ctx, group) { this.ctx = ctx; this.group = group; this.sets = {}; this.all = []; this.sol = contact(260); group.add(this.sol.m); }
  async load(types) { const base = this.ctx.baseUrl; this.index = await loadIndex(base); await Promise.all(types.map(async ([t, cap, capLow]) => { const I = this.index[t]; if (!I) return; const L = await loadLot(base, this.index, t, 'base'), U = this.ctx.uniforms, M = { corps: bodyMaterial(U, I), verre: glassMaterial(U, I), ombre: depthMaterial(I) }; this.sets[t] = { M, mid: this.mk(t, 'mid', L.mid, M, cap), moy: this.mk(t, 'moy', L.moy, M, cap), low: this.mk(t, 'low', L.low, M, capLow), near: null }; this.sets[t].ombre = this.mk(t, 'ombre', { corps: L.low.corps.clone() }, { corps: INVISIBLE, ombre: M.ombre }, cap); })); }
  /** gros plans : charges apres le premier affichage, un type a la fois, et envoyes au GPU hors de tout besoin */
  async loadNear(types, wait) { for (const t of types) { if (!this.sets[t]) continue; await wait(); try { const L = await loadLot(this.ctx.baseUrl, this.index, t, 'near'), n = this.mk(t, 'near', L.near, this.sets[t].M, 3); n.chauffe = 2; await wait(); this.sets[t].near = n; } catch (e) { console.warn('[traffic] gros plan', t, e.message); } } }
  mk(t, lod, G, M, cap) {
    const A = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(THREE.DynamicDrawUsage); return a; }, at = { iCol: A(0, 3), iSt: A(0, 4), iS2: A(0, 4) }, lot = { cap, n: 0, at, meshes: [] }; let mat = null;
    for (const k in G) { const g = G[k]; for (const n in at) g.setAttribute(n, at[n]); const m = new THREE.InstancedMesh(g, M[k], cap); if (mat) m.instanceMatrix = mat; else mat = m.instanceMatrix; m.name = `${t}-${lod}-${k}`; m.frustumCulled = false; m.count = 0; m.visible = false; m.receiveShadow = k === 'corps'; m.castShadow = k === 'corps' && lod !== 'mid' && lod !== 'moy'; if (k === 'corps') m.customDepthMaterial = M.ombre; else m.renderOrder = 2; this.group.add(m); lot.meshes.push(m); }
    mat.setUsage(THREE.DynamicDrawUsage); lot.mat = mat; this.all.push(lot); return lot;
  }
  begin() { this.sol.n = 0; for (const l of this.all) l.n = 0; }
  ombre(m, W, L) { const s = this.sol; if (s.n >= s.cap) return; m.toArray(s.iM.array, s.n * 16); s.D.array[s.n * 2] = W / 2; s.D.array[s.n * 2 + 1] = L / 2; s.n++; }
  put(lot, m, c, roll, steer, brake, light, ind, seed, opt, jante) { const i = lot.n; if (i >= lot.cap) return false; m.toArray(lot.mat.array, i * 16); lot.at.iCol.array.set(c, i * 3); const a = lot.at.iSt.array, b = lot.at.iS2.array, k = i * 4; a[k] = roll; a[k + 1] = steer; a[k + 2] = brake; a[k + 3] = light; b[k] = ind; b[k + 1] = seed; b[k + 2] = opt; b[k + 3] = jante; lot.n = i + 1; return true; }
  end() { const s = this.sol; if (s.m.visible = s.n > 0) { s.m.geometry.instanceCount = s.n; for (const a of [s.iM, s.D]) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * (a.stride || a.itemSize)); a.needsUpdate = true; } } for (const l of this.all) { if (l.chauffe && !l.n) { l.chauffe--; l.mat.array.fill(0, 0, 16); l.n = 1; } const v = l.n > 0; for (const m of l.meshes) { m.visible = v; m.count = l.n; } if (v) for (const a of [l.mat, l.at.iCol, l.at.iSt, l.at.iS2]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * a.itemSize); a.needsUpdate = true; } } }
}
