// Habitants : chargement des modeles cuits (humanModel_bake.mjs), dessin par lots « multi-draw » (un appel par passe) avec peau osseuse, matieres.
// Repere local : avant = -z, droite = +x. Le squelette est anime sur le processeur par humanModelPose.js.
import * as THREE from 'three';
import { microTextures, hairTexture } from './humanModelTex.js';
const NB = 29, ROW = 96, PAR = NB * 3;                                  // texels par personne : 29 os x 3, puis 9 texels de parametres

/** charge maillages et descriptions ; les atlas arrivent ensuite (this.stream) */
export async function loadHumans(ctx) {
  const url = ctx.baseUrl + 'tex/', [meta, buf] = await Promise.all([fetch(url + 'human_mesh.json').then(r => r.json()), fetch(url + 'human_mesh.bin').then(r => r.arrayBuffer())]); let raw = buf; const u8 = new Uint8Array(buf); if (u8[0] === 0x1f && u8[1] === 0x8b) raw = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  // deux tampons : opaque (corps, tetes, tenues, objets) et cheveux
  const parts = []; let o = 0; const walk = P => { const R = {}; for (const k in P) { const hair = k.startsWith('cheveux'); R[k] = P[k].map(([n, m]) => { const q = { n, m, o, hair, start: 0, count: m }; o += n * 28 + m * 2; parts.push(q); return q; }); } return R; };
  const chars = meta.chars.map(c => ({ ...c, parts: walk(c.parts) })), props = walk(meta.props || {}), dogs = (meta.dogs || []).map(d => ({ ...d, parts: walk(d.parts) })), geos = [false, true].map(h => { const L = parts.filter(p => p.hair === h), nv = L.reduce((s, p) => s + p.n, 0), ni = L.reduce((s, p) => s + p.m, 0), P = new Int16Array(nv * 4), N = new Int8Array(nv * 4), U = new Uint16Array(nv * 2), J = new Uint8Array(nv * 4), W = new Uint8Array(nv * 4), M = new Uint8Array(nv * 4), I = new Uint32Array(ni), P32 = new Uint32Array(P.buffer), N32 = new Uint32Array(N.buffer), U32 = new Uint32Array(U.buffer), J32 = new Uint32Array(J.buffer), W32 = new Uint32Array(W.buffer), M32 = new Uint32Array(M.buffer); let v = 0, i = 0;
    for (const p of L) { const al = p.o % 4 ? raw.slice(p.o, p.o + p.n * 28) : raw, s = new Uint32Array(al, al === raw ? p.o : 0, p.n * 7); for (let k = 0; k < p.n; k++) { const a = k * 7, d = v + k; P32[d * 2] = s[a]; P32[d * 2 + 1] = s[a + 1]; N32[d] = s[a + 2]; U32[d] = s[a + 3]; J32[d] = s[a + 4]; W32[d] = s[a + 5]; M32[d] = (s[a + 6] & 0xffffff) | ((s[a + 2] >>> 24 & 127) | (s[a + 6] >>> 24 ? 128 : 0)) << 24; } const x = new Uint16Array(raw.slice(p.o + p.n * 28, p.o + p.n * 28 + p.m * 2)); p.start = i * 4; for (let k = 0; k < p.m; k++) I[i + k] = x[k] + v; v += p.n; i += p.m; }
    const g = new THREE.BufferGeometry(), A = (n, a, s, z) => g.setAttribute(n, new THREE.BufferAttribute(a, s, z)); A('position', P, 4, true); A('normal', N, 4, true); A('aU', U, 2, true); A('aJ', J, 4, false); A('aW', W, 4, true); A('aM', M, 4, false); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; });
  const H = new Humans(ctx, meta, chars, props, geos); H.dogs = dogs; return H;
}

/** maillage multi-draw minimal : three le traite comme un BatchedMesh (matrice et identifiant par trace) */
class Lot extends THREE.Mesh {
  constructor(g, mat, cap, matrices) { super(g, mat); this.isBatchedMesh = true; this._matricesTexture = matrices; this._colorsTexture = null; const s = Math.ceil(Math.sqrt(cap)), mk = () => { const t = new THREE.DataTexture(new Uint32Array(s * s), s, s, THREE.RedIntegerFormat, THREE.UnsignedIntType); t.needsUpdate = true; return { starts: new Int32Array(cap), counts: new Int32Array(cap), n: 0, tex: t }; }; this.cap = cap; this.view = mk(); this.shade = mk(); this.frustumCulled = false; this.matrixAutoUpdate = false; this.use(this.view); }
  use(l) { this._multiDrawStarts = l.starts; this._multiDrawCounts = l.counts; this._multiDrawCount = l.n; this._indirectTexture = l.tex; }
  reset() { this.view.n = this.shade.n = 0; }
  push(l, p, id) { if (!p || l.n >= this.cap) return; l.starts[l.n] = p.start; l.counts[l.n] = p.count; l.tex.image.data[l.n++] = id; }
  flush() { this.view.tex.needsUpdate = this.shade.tex.needsUpdate = true; this.visible = this.view.n > 0 || this.shade.n > 0; this.use(this.view); }
  onBeforeRender() { this.use(this.view); }
  onBeforeShadow() { this.use(this.shade); }
  onAfterShadow() { this.use(this.view); }
}

const PARS = /* glsl */`
attribute vec4 aJ, aW, aM; attribute vec2 aU; uniform highp sampler2D tOs;
mat4 osDe(int id) { mat4 m = mat4(0.); for (int k = 0; k < 4; k++) { float w = aW[k]; if (w <= 0.) continue; int j = int(aJ[k] + .5) * 3; m += w * mat4(texelFetch(tOs, ivec2(j, id), 0), texelFetch(tOs, ivec2(j + 1, id), 0), texelFetch(tOs, ivec2(j + 2, id), 0), vec4(0., 0., 0., 1.)); } return m; }
`;
const V = 'flat varying vec4 vM; varying vec2 vU; varying float vAo; varying vec3 vR; flat varying vec3 cPeau, cCheveu, cHaut, cBas, cPied, cAcc, cAcc2; flat varying vec4 vI;\n';
const FRAG = /* glsl */`
uniform highp sampler2DArray tTissu, tPeau, tMicro; uniform sampler2D tMeche; uniform vec4 uDim[ 20 ]; uniform float uNuit; uniform float uFin;
int gSorte = 0; float hAo = 1., hR = .8, hM = 0.; vec3 hN = vec3(0.), hT = vec3(0.), hNt; vec2 hUv; float hEcl = 0.;
float hs1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
float hs2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs2(i), hs2(i + vec2(1., 0.)), f.x), mix(hs2(i + vec2(0., 1.)), hs2(i + 1.), f.x), f.y); }
vec3 motif(vec3 c, vec3 c2, vec2 m, float g, int f) {                     // rayures et carreaux tisses, selon la personne
  if (g < .1 && f == 0) { float k = smoothstep(.45, .5, abs(fract(m.y / .034) - .5) * 2.); return mix(c, c2, k); }
  if (g < .42 && f == 6) { vec2 q = m / .042, a = abs(fract(q) - .5); float x = smoothstep(.24, .27, a.x), y = smoothstep(.24, .27, a.y); return mix(c, c2, (x + y) * .42) * (1. - .25 * smoothstep(.035, .02, min(abs(fract(q.x + .5) - .5), abs(fract(q.y + .5) - .5)))); }
  if (g > .82 && f == 6) { float k = smoothstep(.3, .36, abs(fract(m.x / .011) - .5) * 2.) * smoothstep(1., .94, abs(fract(m.x / .011) - .5) * 2.); return mix(c, mix(c, c2, .5) * .8, k * .6); }
  if (g < .12 && f == 2) { float y = m.y / .05, k = step(.62, fract(y)); return mix(c, c2, k); } return c; }
void tissu(inout vec3 c, float lay, int fab, vec2 uv, bool panneau) {
  vec2 m = uv; float col = 1.;
  if (panneau) { vec4 s = texture(tTissu, vec3(uv, lay)); vec2 d = s.rg * 2. - 1.; hN.xy += d * vec2(1., 1.); col = s.b * 2.; m = uv * uDim[int(lay + .5)].xy; }
  c *= col; hR = fab == 4 ? .42 : fab == 5 ? .48 : .92; float sc = fab == 1 ? 34. : fab == 2 ? 16. : fab == 3 ? 14. : fab == 4 ? 12. : fab == 5 ? 11. : fab == 6 ? 46. : 40.;
  vec4 u = texture(tMicro, vec3(m * sc, float(fab))); hN.xy += (u.rg * 2. - 1.) * (fab == 4 ? .35 : .8); c = mix(vec3(dot(c, vec3(.3, .55, .15))), c, .86); c *= mix(1., u.b * 2., .9); if (fab == 1) c = mix(c, vec3(.5, .54, .6) * (.4 + .6 * dot(c, vec3(.33)) + .25), u.a * .34); hR += (u.a - .5) * .1; if (fab == 2 || fab == 3) gSorte = 3; else if (fab != 4 && fab != 5) gSorte = 4;
}
vec4 matiere(vec3 vn3) {
  int mt = int(vM.x + .5); float g = vI.x, a = 1.; vec3 c = cPeau; hAo = vAo; vec2 uv = vU * 2.;
  if (mt == 0) { gSorte = 1; vec4 s = texture(tPeau, vec3(uv, vI.y * 2.)), q = texture(tPeau, vec3(uv, vI.y * 2. + 1.)); c = cPeau * s.rgb * 2.; vec3 ch = cCheveu * .75; c = mix(c, ch, s.a); hN.xy = q.rg * 2. - 1.; hR = q.b; hAo = min(vAo, q.a + .04); if (s.a > .3) hEcl = 1.; hR = min(1., hR + .06); }
  else if (mt == 1) { gSorte = 1; vec2 q = vec2(vR.x + vR.z, vR.y - vR.z * .3); float f = vn(q * 55.) * .5 + vn(q * 190.) * .5; c = cPeau * mix(vec3(.97, .94, .93), vec3(1.02, 1.01, 1.), f); hR = .6; }
  else if (mt == 2 || mt == 17) { c = motif(cHaut, cAcc2, uv * uDim[int(vM.y + .5)].xy, mt == 17 ? .5 : g, int(vM.z + .5)); if (mt == 17) c = mix(vec3(.62), cAcc2, .25); tissu(c, vM.y, int(vM.z + .5), uv, true); }
  else if (mt == 3) { c = cBas; int f = int(vM.z + .5); tissu(c, vM.y, f, uv, true); }
  else if (mt == 4) { c = cPied; int f = int(vM.z + .5); tissu(c, 0., f == 0 ? 5 : f, uv * 1.4, false); hR = f == 5 ? .36 : .62; gSorte = 0; }
  else if (mt == 5) { float cl = step(.18, dot(cPied, vec3(.33))); c = mix(vec3(.028, .024, .022), vec3(.62, .6, .56), max(cl, step(.45, g) * step(vM.z, 6.5) * .0)); c *= .8 + .3 * vn(uv * 140.); hR = .8; }
  else if (mt == 6) { c = mix(vec3(.6), vec3(.03), step(.5, g)); hR = .9; }
  else if (mt == 7) { c = mix(vec3(.05, .055, .07), vec3(.55), step(.6, g)); tissu(c, 0., 2, uv, false); hN.xy += vec2(sin(uv.x * 900.) * .4, 0.); }
  else if (mt == 8) { // oeil : iris, pupille, sclere
    gSorte = 5; float r = uv.y * 2. / .496, an = uv.x * 6.28318; vec3 ir = vI.z < .5 ? vec3(.105, .045, .017) : vI.z < 1.5 ? vec3(.17, .1, .035) : vI.z < 2.5 ? vec3(.075, .125, .165) : vec3(.08, .11, .055); float fi = vn(vec2(an * 11., r * 3.)) * .6 + vn(vec2(an * 27., r * 2.)) * .4; vec3 iris = ir * (.55 + .9 * fi) * mix(1.35, .75, smoothstep(.35, .95, r)); iris = mix(iris, ir * vec3(1.5, 1.1, .7), .35 * smoothstep(.62, .4, r)); iris *= 1. - .75 * smoothstep(.8, 1., r); float pu = mix(.34, .5, uNuit); iris = mix(vec3(.004), iris, smoothstep(pu - .03, pu + .04, r)); vec3 sc = vec3(.62, .575, .54); sc = mix(sc, vec3(.55, .32, .27), smoothstep(1.5, 2.6, r) * .55 + .12 * smoothstep(.62, .7, vn(vec2(an * 6., r * 9.))) * smoothstep(1.1, 1.8, r)); c = mix(iris, sc, smoothstep(.96, 1.05, r)); float ht = sin(an) * r; c *= .66; hR = r < 1.1 ? .07 : .2; hAo = mix(1., .3, smoothstep(.15, .95, ht)) * mix(1., .75, smoothstep(.5, 1.2, -ht)) * mix(1., .6, smoothstep(1.2, 2.2, r)); c *= hAo; }
  else if (mt == 9) { gSorte = 2; vec2 q = vec2(uv.x * 90., uv.y * 5.); float s = vn(q * vec2(2.3, .6)) * .35 + vn(q * vec2(6., 1.)) * .35 + vn(q * vec2(15., 1.6)) * .3; c = cCheveu * (.12 + 1.35 * s * s + .25 * s); hN.x = (vn(q * vec2(9., 1.)) - .5) * 1.5; hR = .62; hNt.x = s; }
  else if (mt == 10) { gSorte = 2; vec4 s = texture(tMeche, vU * 2.); a = s.a * smoothstep(0., .2, uv.y + s.r * .06); float k = vM.y / 255.; c = cCheveu * (.2 + .72 * s.r) * mix(.9, 1.1, k); if (vM.z > .5) c *= .82; hN.x = s.g * 2. - 1.; hR = .48; }
  else if (mt == 14) { vec2 q = uv; float n = q.x * 60., i = floor(n), f = abs(fract(n) - .5 + (hs1(i) - .5) * .5 * q.y); a = smoothstep(.34 * (1. - q.y * .8), .1 * (1. - q.y), f) * step(q.y, .7 + .3 * hs1(i + 3.)); c = cCheveu * .18; hR = .6; }
  else if (mt == 11) { c = vM.w > .5 ? cAcc * .75 : cAcc; int f = int(vM.z + .5); if (f == 2) c = mix(cAcc2, cAcc2 * .55 + .12, step(.62, fract(uv.y / .11)) * step(.45, g)); tissu(c, 0., f, uv, false); }
  else if (mt == 12) { c = g < .5 ? vec3(.012) : g < .8 ? vec3(.09, .035, .015) : vec3(.35, .3, .22); hM = g < .8 ? 0. : 1.; hR = .22; }
  else if (mt == 15) { float f = vn(uv * 60.) * .5 + vn(uv * 210.) * .5; c = mix(vec3(.42, .2, .06), vec3(.78, .55, .28), f * f); hR = .75; hN.xy = vec2(vn(uv * 150.) - .5, vn(uv * 150. + 7.) - .5) * .6; }
  else if (mt == 16) { c = vec3(.13, .06, .028) * (.7 + .6 * vn(uv * vec2(240., 9.))); hR = .38; }
  else if (mt == 18 || mt == 21) { // pelage : robe selon la race (0 uni, 1 berger, 2 fauve et selle)
    gSorte = 2; float pat = vM.y, vG = 1.; vec3 p = vR; float dos = smoothstep(.4, .5, p.y + .03 * (vn(p.xz * 40.) - .5)), X = abs(p.x); c = cPeau; vec3 cl = min(cPeau * 1.7 + .05, vec3(.75));
    if (pat < .5) c = mix(c, cl, smoothstep(.42, .3, p.y) * .45); else if (pat < 1.5) { vec3 feu = vec3(.24, .13, .06); float s = dos * smoothstep(-.4, -.3, p.z); c = mix(feu, cPeau * .25, s); c = mix(c, vec3(.015), smoothstep(-.47, -.52, p.z) + .8 * smoothstep(.7, .74, p.y) * step(p.z, -.3)); c = mix(c, vec3(.45, .33, .2), smoothstep(.33, .26, p.y) * smoothstep(.05, .0, X) * .5); } else { c = mix(vec3(.3, .18, .09), cPeau * .3, dos * smoothstep(-.3, -.2, p.z)); c = mix(c, vec3(.33, .25, .17), smoothstep(.62, .59, p.y) * smoothstep(-.44, -.47, p.z) * .8); }
    if (mt == 18) { float nz = -p.z - vM.z / 255.; c = mix(c, vec3(.012), smoothstep(-.011, -.005, nz) * step(.55, p.y)); }
    if (mt == 21) { vec4 s = texture(tMeche, vU * 2.); a = s.a * smoothstep(0., .2, uv.y); c *= (.55 + .7 * s.r) * mix(.8, 1.15, vM.z / 255.); hN.x = s.g * 2. - 1.; vG = .72; } else { vec2 q = vec2(uv.x * 900., uv.y * 95.); q.x += 2.5 * vn(q * .11); float s = vn(q) * .5 + vn(q * vec2(2.3, 1.7) + 5.) * .5, m = vn(uv * vec2(130., 42.)); c *= .55 + .6 * s + .25 * m; hN.x = (s - .5) * 1.6; } hEcl = 2.; hR = .85; hAo = vAo * vG; }
  else if (mt == 19) { c = vec3(.012); hR = .28; hN.xy = vec2(vn(vR.xy * 900.) - .5, vn(vR.yx * 900.) - .5) * .4; }
  else if (mt == 20) { gSorte = 5; float r = uv.y * 2.; c = mix(vec3(.004), vec3(.05, .022, .008), smoothstep(.35, .5, r)); c = mix(c, vec3(.004), smoothstep(.85, 1., r)); hR = .06; }
  else { c = cAcc; }
  return vec4(c, a);
}
mat3 repere(vec3 n, vec2 uv) { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 q1p = cross(q1, n), q0p = cross(n, q0), T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float lt = dot(T, T), lb = dot(B, B); return mat3(T * (lt == 0. ? 0. : inversesqrt(lt)), B * (lb == 0. ? 0. : inversesqrt(lb)), n); }
`;
const DIRECT = /* glsl */`
#undef RE_Direct
void RE_Direct_Habitant( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 L = directLight.direction; float nl = dot( geometryNormal, L );
  if ( gSorte == 2 ) { // cheveux : deux lobes decales le long de la meche
    vec3 H = normalize( L + geometryViewDir ); float d = saturate( nl * .75 + .25 ); reflectedLight.directDiffuse += d * directLight.color * BRDF_Lambert( material.diffuseColor );
    float t1 = dot( normalize( hT + geometryNormal * ( .1 + .16 * hN.x ) ), H ), t2 = dot( normalize( hT - geometryNormal * ( .12 - .16 * hN.x ) ), H ), s1 = sqrt( max( 0., 1. - t1 * t1 ) ), s2 = sqrt( max( 0., 1. - t2 * t2 ) ); reflectedLight.directSpecular += directLight.color * ( hEcl > 1.5 ? .3 : 1. ) * saturate( nl * 1.6 + .2 ) * hAo * ( .011 * pow( s1, 80. ) + ( material.diffuseColor * .24 + .003 ) * pow( s2, 20. ) ); return; }
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  if ( gSorte == 1 && hEcl < .5 ) { vec3 w = vec3( .2, .125, .1 ), k = max( ( nl + w ) / ( ( 1. + w ) * ( 1. + w ) ), 0. ) - saturate( nl ); reflectedLight.directDiffuse += k * directLight.color * BRDF_Lambert( material.diffuseColor ) * mix( .5, 1., hAo ); float r = pow( saturate( dot( geometryViewDir, - L ) ), 4. ) * pow( 1. - saturate( dot( geometryNormal, geometryViewDir ) ), 2. ); reflectedLight.directDiffuse += r * vec3( .1, .035, .02 ) * directLight.color * RECIPROCAL_PI; }
  else if ( gSorte >= 3 && gSorte < 5 ) { float f = pow( 1. - saturate( dot( geometryNormal, geometryViewDir ) ), 3. ); reflectedLight.directDiffuse += f * ( gSorte == 3 ? .55 : .22 ) * saturate( nl * .8 + .2 ) * directLight.color * BRDF_Lambert( material.diffuseColor + .02 ); }
}
#define RE_Direct RE_Direct_Habitant
`;

class Humans {
  constructor(ctx, meta, chars, props, geos) {
    Object.assign(this, { ctx, meta, chars, props, geos }); const cap = this.cap = 112, low = ctx.quality === 'low'; this.byKind = {}; chars.forEach((c, i) => { c.i = i; (this.byKind[c.kind] ||= []).push(c); });
    this.os = new THREE.DataTexture(this.osA = new Float32Array(ROW * cap * 4), ROW, cap, THREE.RGBAFormat, THREE.FloatType); const s = Math.ceil(Math.sqrt(cap * 4) / 4) * 4; this.mx = new THREE.DataTexture(this.mxA = new Float32Array(s * s * 4), s, s, THREE.RGBAFormat, THREE.FloatType);
    // atlas : tableaux de textures remplis par le GPU a l'arrivee des images
    const arr = (n, layers, col) => { const t = new THREE.WebGLArrayRenderTarget(n, n, layers, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); t.texture.wrapS = THREE.RepeatWrapping; t.texture.wrapT = THREE.ClampToEdgeWrapping; t.texture.anisotropy = low ? 2 : 8; t.neutre = col; return t; };
    this.tissu = arr(ctx.lite ? 256 : low ? 512 : 1024, meta.layers.length, [.5, .5, .5, 1]); this.peau = arr(ctx.lite ? 384 : low ? 512 : 768, chars.length * 2, null); const dim = Array.from({ length: 20 }, (_, i) => { const l = meta.layers[i]; return new THREE.Vector4(l?.w ?? 1, l?.l ?? 1, 0, 0); });
    const U = { tOs: { value: this.os }, tTissu: { value: this.tissu.texture }, tPeau: { value: this.peau.texture }, tMicro: { value: microTextures() }, tMeche: { value: hairTexture() }, uDim: { value: dim }, uNuit: ctx.uniforms.night, uFin: { value: 1 } }; this.U = U;
    const mk = hair => { const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...(hair ? { side: THREE.DoubleSide, alphaTest: .32, alphaToCoverage: true } : {}) }); m.onBeforeCompile = q => { Object.assign(q.uniforms, U); q.vertexShader = q.vertexShader.replace('#include <common>', `#include <common>\n${PARS}\n${V}`).replace('#include <beginnormal_vertex>', /* glsl */`int id = int(getIndirectIndex(gl_DrawID) + .5); mat4 mo = osDe(id); vec4 hp = vec4(position.xyz * 2., 1.); vec3 rp = hp.xyz; hp.xyz = (hp * mo).xyz; vec3 objectNormal = normalize((vec4(normal, 0.) * mo).xyz); vR = rp; vM = vec4(aM.xyz, step(127.5, aM.w)); vU = aU; vAo = mod(aM.w + .01, 128.) / 127.;
        cPeau = texelFetch(tOs, ivec2(${PAR}, id), 0).rgb; cCheveu = texelFetch(tOs, ivec2(${PAR + 1}, id), 0).rgb; cHaut = texelFetch(tOs, ivec2(${PAR + 2}, id), 0).rgb; cBas = texelFetch(tOs, ivec2(${PAR + 3}, id), 0).rgb; cPied = texelFetch(tOs, ivec2(${PAR + 4}, id), 0).rgb; cAcc = texelFetch(tOs, ivec2(${PAR + 5}, id), 0).rgb; cAcc2 = texelFetch(tOs, ivec2(${PAR + 6}, id), 0).rgb; vI = texelFetch(tOs, ivec2(${PAR + 7}, id), 0);`).replace('#include <begin_vertex>', 'vec3 transformed = hp.xyz;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>\n${V}\n${FRAG}`).replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${DIRECT}`).replace('#include <color_fragment>', 'diffuseColor = matiere(normalize(vNormal * mat3(viewMatrix)));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(hR, .05, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = hM;')
        .replace('#include <normal_fragment_maps>', /* glsl */`{ if (gSorte == 2) normal = normalize(vNormal); mat3 tb = repere(normal, vU); hT = normalize(tb[1] + 1e-5); vec3 g = normal; if (dot(hN.xy, hN.xy) > 1e-7) normal = normalize(normal + (tb[0] * hN.x + tb[1] * hN.y) * uFin * (gl_FrontFacing || gSorte == 2 ? 1. : -1.)); }`)
        .replace('#include <aomap_fragment>', /* glsl */`{ float o = mix(1., hAo, .72); vec3 oc = gSorte == 1 ? pow(vec3(o), vec3(.88, 1.04, 1.08)) : vec3(o); reflectedLight.indirectDiffuse *= oc; reflectedLight.indirectSpecular *= o * o; reflectedLight.directDiffuse *= mix(vec3(1.), oc, .35); reflectedLight.directSpecular *= mix(1., o, .6); if (gSorte == 2) reflectedLight.indirectSpecular *= .16; if (gSorte == 1) reflectedLight.indirectDiffuse *= vec3(1.0, 1.03, 1.05); }`); }; m.customProgramCacheKey = () => 'habitant' + hair; m.shadowSide = THREE.DoubleSide; return m; };
    const dep = new THREE.MeshDepthMaterial(); dep.onBeforeCompile = q => { q.uniforms.tOs = U.tOs; q.vertexShader = q.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <begin_vertex>', 'int id = int(getIndirectIndex(gl_DrawID) + .5); vec4 hp = vec4(position.xyz * 2., 1.); vec3 transformed = (hp * osDe(id)).xyz;'); }; dep.customProgramCacheKey = () => 'habitant-ombre';
    this.corps = new Lot(geos[0], mk(false), cap * 6, this.mx); this.corps.name = 'habitants'; this.corps.castShadow = this.corps.receiveShadow = true; this.corps.customDepthMaterial = dep; this.meches = new Lot(geos[1], mk(true), cap, this.mx); this.meches.name = 'habitants-cheveux'; this.meches.receiveShadow = true; this.meches.renderOrder = 1; this.n = 0; this.clear(); this.stream();
  }
  /** valeurs neutres en attendant les atlas */
  clear() { const r = this.ctx.renderer, t = r.getRenderTarget(), c = new THREE.Color(), a = r.getClearAlpha(); r.getClearColor(c); const rgb = new THREE.Color(); const fill = (T, l, v, al) => { r.setRenderTarget(T, l); rgb.setRGB(...v, THREE.LinearSRGBColorSpace); r.setClearColor(rgb, al); r.clear(true, false, false); }; for (let i = 0; i < this.meta.layers.length; i++) fill(this.tissu, i, [.5, .5, .5], 1); for (let i = 0; i < this.chars.length; i++) { fill(this.peau, i * 2, [.5, .5, .5], 0); fill(this.peau, i * 2 + 1, [.5, .5, .56], 1); } r.setRenderTarget(t); r.setClearColor(c, a); }
  stream() {
    const url = this.ctx.texUrl, cam = new THREE.Camera(), tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, uniforms: { t: { value: null }, p: { value: new THREE.Vector4() }, n: { value: 1 } }, vertexShader: 'varying vec2 v; void main() { v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D t; uniform vec4 p; uniform float n; varying vec2 v; float L(float k) { if (k < 0.) return 1.; vec2 e = vec2(.5 * n / float(textureSize(t, 0).y)); float y = clamp(v.y, e.y, 1. - e.y); return texture2D(t, vec2(v.x, (k + y) / n)).r; } void main() { gl_FragColor = vec4(L(p.x), L(p.y), L(p.z), L(p.w)); }' }), q = new THREE.Mesh(tri, m), sc = new THREE.Scene(); q.frustumCulled = false; sc.add(q); this.file = [];
    const get = (f, n, jobs) => fetch(url + f).then(r => r.ok ? r.blob() : Promise.reject(f)).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(im => this.file.push({ im, n, jobs })).catch(e => console.warn('[habitants] atlas absent', e));
    this.upload = () => { const j = this.file.shift(); if (!j) return; const r = this.ctx.renderer, rt = r.getRenderTarget(), t = new THREE.Texture(j.im), au = r.shadowMap.autoUpdate, tm = r.toneMapping; t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; m.uniforms.t.value = t; m.uniforms.n.value = j.n; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; for (const [T, l, p] of j.jobs) { m.uniforms.p.value.set(...p); r.setRenderTarget(T, l); r.render(sc, cam); } r.setRenderTarget(rt); r.shadowMap.autoUpdate = au; r.toneMapping = tm; t.dispose(); j.im.close?.(); this.done = (this.done || 0) + 1; };
    this.meta.layers.forEach((l, i) => get(`human_tissu_${l.n}.webp`, 3, [[this.tissu, i, [0, 1, 2, -1]]])); this.chars.forEach((c, i) => get(`human_${c.id}.webp`, 8, [[this.peau, i * 2, [0, 1, 2, 3]], [this.peau, i * 2 + 1, [4, 5, 6, 7]]]));
  }
  begin() { this.n = 0; this.corps.reset(); this.meches.reset(); if (this.file.length) this.upload(); }
  /** reserve une ligne ; renvoie son indice (os a ecrire dans osA a partir de 4 * ROW * i) */
  add(px, py, pz, heading, sx, sy, tilt, par) { const i = this.n; if (i >= this.cap) return -1; this.n++; const e = this.mxA, k = i * 16, ch = Math.cos(heading), sh = Math.sin(heading); e[k] = ch * sx; e[k + 1] = 0; e[k + 2] = sh * sx; e[k + 3] = 0; e[k + 4] = 0; e[k + 5] = sy; e[k + 6] = 0; e[k + 7] = 0; e[k + 8] = -sh * sy; e[k + 9] = -tilt * sy; e[k + 10] = ch * sy; e[k + 11] = 0; e[k + 12] = px; e[k + 13] = py; e[k + 14] = pz; e[k + 15] = 1; this.osA.set(par, (i * ROW + PAR) * 4); return i; }
  draw(i, part, lod, shade = lod) { if (!part) return; const L = part[0].hair ? this.meches : this.corps; if (part[0].hair) { if (lod < 2) L.push(L.view, part[Math.min(lod, 1)], i); return; } if (lod >= 0) L.push(L.view, part[Math.min(lod, part.length - 1)], i); if (shade >= 0) L.push(L.shade, part[Math.min(shade, part.length - 1)], i); }
  end() { for (const t of [this.os, this.mx]) { t.needsUpdate = true; } this.corps.flush(); this.meches.flush(); }
}
export const HUMAN = { NB, ROW, PAR };
