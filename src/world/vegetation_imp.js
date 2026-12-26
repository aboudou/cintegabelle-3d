// Imposteurs hemi-octaedriques : chaque modele photographie sous 8 x 8 directions (couleur + couverture ; normale, profondeur, occlusion),
// recomposes par parallaxe entre les trois vues les plus proches et eclaires par le vrai soleil. Recuits quand la saison change.
import * as THREE from 'three';
import { U, LEAF, ALPHA, lit, swap } from './vegetation_mat.js';
import { SHEETS, S } from './vegetation_grow.js';
export const NF = 8;
const OCT = /* glsl */`
vec3 octDir( vec2 e ) { e = e * 2. - 1.; vec2 p = vec2( e.x + e.y, e.x - e.y ) * .5; return normalize( vec3( p.x, 1. - abs( p.x ) - abs( p.y ), p.y ) ); }
vec2 octUv( vec3 d ) { d.y = max( d.y, 0. ); d /= abs( d.x ) + d.y + abs( d.z ); return vec2( d.x + d.z, d.x - d.z ) * .5 + .5; }
void frame( vec3 d, out vec3 r, out vec3 u ) { r = normalize( abs( d.y ) > .999 ? vec3( 1., 0., 0. ) : vec3( d.z, 0., - d.x ) ); u = cross( d, r ); }`;
const dirOf = (i, j) => { const x = i / (NF - 1) * 2 - 1, y = j / (NF - 1) * 2 - 1, p = [(x + y) / 2, (x - y) / 2]; return new THREE.Vector3(p[0], 1 - Math.abs(p[0]) - Math.abs(p[1]), p[1]).normalize(); };
/** cuisson : une couche de tableau par modele. geos[i] = { leaf, wood } (niveau moyen), ext[i] = { r, h } */
export function makeBaker(renderer, G, geos, ext, FPX = 160) {
  const { gl } = G, px = NF * FPX, n = geos.length, LV = 5; G.begin(); const A = G.colorArray(px, px, n, LV, gl.CLAMP_TO_EDGE, 2), B = G.array(px / 2, px / 2, n, LV - 1, gl.RGBA8, gl.CLAMP_TO_EDGE, 1); G.end(); U.uImpA.value = G.wrapTex(A); U.uImpB.value = G.wrapTex(B);
  const rt = new THREE.WebGLRenderTarget(px, px, { count: 2, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), cam = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10), inst = new THREE.InstancedBufferAttribute(new Float32Array(NF * NF * 4), 4); for (let j = 0; j < NF; j++) for (let i = 0; i < NF; i++) { const d = dirOf(i, j); inst.setXYZW(j * NF + i, d.x, d.y, d.z, j * NF + i); }
  // les 64 vues d'un coup : instances, decoupees par plans de coupe
  const V = /* glsl */`
in vec4 iF, aNor, aDat; uniform vec2 uE; out vec3 vL, vN; out vec4 vK; out vec2 vF; ${OCT}
void put( vec3 p ) { vec3 d = iF.xyz, r, u; frame( d, r, u ); vec3 q = vec3( p.x / uE.x, p.y / ( uE.y * .5 ) - 1., p.z / uE.x ) / 1.08; vF = vec2( dot( q, r ), dot( q, u ) ); float z = dot( q, d ); vec2 c = vec2( mod( iF.w, ${NF}. ), floor( iF.w / ${NF}. ) ); vK.w = z * .5 + .5; gl_Position = vec4( ( ( c + .5 + vF * .5 ) / ${NF}. ) * 2. - 1., - z * .45, 1. ); }`;
  const F0 = /* glsl */`precision highp float; precision highp sampler2DArray; in vec3 vL, vN; in vec4 vK; in vec2 vF; layout( location = 0 ) out vec4 oA; layout( location = 1 ) out vec4 oB; ${OCT}
void emit( vec3 c, vec3 n, float ao ) { if ( max( abs( vF.x ), abs( vF.y ) ) > .985 ) discard; n = normalize( n ); n /= abs( n.x ) + abs( n.y ) + abs( n.z ); vec2 e = n.y >= 0. ? n.xz : ( 1. - abs( n.zx ) ) * vec2( n.x >= 0. ? 1. : - 1., n.z >= 0. ? 1. : - 1. ); oA = vec4( sqrt( c ), 1. ); oB = vec4( e * .5 + .5, vK.w, ao ); }`;
  const mk = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...U, uE: { value: new THREE.Vector2() } }, vertexShader, fragmentShader });
  const ml = mk(V + /* glsl */`in vec4 aOff; uniform vec3 uSeason; uniform vec4 uAut[ ${SHEETS.length} ]; void main() { float lay = floor( aDat.x * 255. + .5 ), fl = floor( aDat.w * 255. + .5 ); vec4 au = uAut[ int( lay ) ]; vec3 o = aOff.xyz * 4.; if ( au.a > .5 && uSeason.y < .04 ) { if ( fl > 1.5 || aDat.y > .8 ) o = vec3( 0. ); if ( fl < .5 ) lay = lay < .5 || ( lay > 2.5 && lay < 3.5 ) || lay > 11.5 ? ${S.ramilles}. : ${S['ramilles-fines']}.; }
    vL = vec3( uv, lay ); vN = aNor.xyz; put( position + o ); vK.xyz = vec3( mix( .30, 1., max( aNor.w, 0. ) ), aDat.z, fl > .5 && fl < 1.5 ? 0. : au.a ); }`, F0 + LEAF + /* glsl */`void main() { vec4 t = leafTex( vL ), b = texture( uLeafB, vL ), au = uAut[ int( vL.z + .5 ) ]; au.a = vK.z; if ( t.a * leafBloom( t, vL.z ) < ( leafCut( vL.z ) < .4 ? .04 + .36 * fract( 52.98 * fract( dot( floor( gl_FragCoord.xy ), vec2( .0671, .00584 ) ) ) ) : .5 ) || leafKeep( au, b.b, 0. ) < .5 ) discard; vec3 c = leafCol( t.rgb, au, b.b, 0. ) * ( .94 + .12 * vK.y ); vec2 q = b.xy * 2. - 1.; emit( c * mix( .8, 1., b.a ), vN + vec3( q.x, q.y * .5, - q.x * .6 ) * .45, vK.x * ( b.b < .06 ? .6 : 1. ) ); }`);
  const mw = mk(V + /* glsl */`void main() { vL = vec3( uv, floor( aDat.x * 255. + .5 ) ); vN = aNor.xyz; put( position ); vK.xyz = vec3( max( aNor.w, .1 ), aDat.z, 0. ); }`, F0 + /* glsl */`uniform highp sampler2DArray uBarkA; uniform float uGamma; void main() { vec3 c = texture( uBarkA, vL ).rgb; if ( uGamma > .5 ) c *= c; if ( vK.y > .5 ) c = dot( c, vec3( .33 ) ) * vec3( 2.1, .22, .26 ); emit( c * .72, vN, vK.x * .8 ); }`);
  const scene = new THREE.Scene(), meshes = geos.map((g, i) => ['leaf', 'wood'].map(k => { const q = new THREE.InstancedBufferGeometry(); q.index = g[k].index; Object.assign(q.attributes, g[k].attributes); q.setAttribute('iF', inst); q.instanceCount = NF * NF; const m = new THREE.Mesh(q, k === 'leaf' ? ml : mw); m.frustumCulled = false; m.visible = false; scene.add(m); return m; }));
  return { bytes: n * px * px * 1.33 * 2, bake(list) {
    const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear, sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false;
    for (const i of list) { for (const m of meshes[i]) { m.visible = true; } ml.uniforms.uE.value.set(ext[i].r, ext[i].h); mw.uniforms.uE.value.set(ext[i].r, ext[i].h); ml.uniformsNeedUpdate = mw.uniformsNeedUpdate = true;
      renderer.setRenderTarget(rt); renderer.setClearColor(new THREE.Color().setRGB(.32, .36, .20, THREE.LinearSRGBColorSpace), 0); renderer.clear(); renderer.render(scene, cam); for (const m of meshes[i]) m.visible = false;
      const pr = renderer.properties, ta = pr.get(rt.textures[0]).__webglTexture, tb = pr.get(rt.textures[1]).__webglTexture; G.begin(); fill(ta, tb, i); G.end(); }
    G.begin(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, B); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); G.free(); G.end(); renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sh; } };
  /** debord de couleur autour des silhouettes, puis compression ; la couverture est renforcee au loin */
  function fill(ta, tb, z) {
    const D = `#version 300 es
precision highp float; uniform sampler2D t; out vec4 o; void main() { ivec2 p = ivec2( gl_FragCoord.xy ), z = textureSize( t, 0 ) - 1; vec4 c = texelFetch( t, p, 0 ); if ( c.a > .5 ) { o = c; return; } vec4 s = vec4( 0. ); for ( int r = 1; r <= 7; r += 2 ) { for ( int i = 0; i < 8; i ++ ) { float a = float( i ) * .7854; vec4 q = texelFetch( t, clamp( p + ivec2( vec2( cos( a ), sin( a ) ) * float( r ) + .5 ), ivec2( 0 ), z ), 0 ); s += vec4( q.rgb, 1. ) * q.a; } if ( s.a > 0. ) break; } o = s.a > 0. ? vec4( s.rgb / s.a, 0. ) : c; }`;
    const HALF = `#version 300 es
precision highp float; uniform sampler2D t; uniform sampler2D m; out vec4 o; void main() { ivec2 p = ivec2( gl_FragCoord.xy ) * 2, z = textureSize( t, 0 ) - 1; vec4 s = vec4( 0. ); float w = 0.; for ( int k = 1; k <= 5 && w == 0.; k += 2 ) for ( int j = 1 - k; j <= k; j ++ ) for ( int i = 1 - k; i <= k; i ++ ) { ivec2 q = clamp( p + ivec2( i, j ), ivec2( 0 ), z ); vec4 c = texelFetch( t, q, 0 ); float a = c.b > 0. ? 1. : 0.; s += c * a; w += a; } o = w > 0. ? s / w : vec4( .5, .5, .5, .6 ); }`;
    const tmp = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tmp); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, px, px); for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST);
    G.draw('dil', D, ta, px, px, () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tmp, 0)); G.encode(A, z, tmp, px, px, LV, l => { const k = [1, 1.12, 1.35, 1.7, 2.1][l]; return [k, k, k, k]; }, false); G.draw('half', HALF, tb, px / 2, px / 2, G.toL(B, 0, z)); gl.deleteTexture(tmp);
  }
}
const IVP = /* glsl */`
attribute vec3 aPos, aTint; attribute vec4 aDim;            // aDim : rayon, hauteur, modele, facteur d'echelle ; aTint ; lacet tire de la position
uniform vec3 uCam, uSeason, uSun; uniform float uL2; attribute vec2 aEv;
varying vec4 vF0, vF1, vF2; varying vec3 vTint, vW; varying vec4 vI; flat varying vec3 vC0, vC1, vC2; ${OCT}
vec3 rotY( vec3 p, float a ) { float c = cos( a ), s = sin( a ); return vec3( c * p.x + s * p.z, p.y, c * p.z - s * p.x ); }
void view( vec2 g, vec3 P, vec3 V, out vec4 f, out vec3 c ) { vec3 d = octDir( g / ${NF - 1}. ), r, u; frame( d, r, u ); vec3 p = vec3( dot( P, r ), dot( P, u ), dot( P, d ) ), v = vec3( dot( V, r ), dot( V, u ), min( dot( V, d ), - .2 ) ); vec2 s = v.xy / v.z; f = vec4( p.xy - s * p.z, s ); c = vec3( g, 0. ); }`;
const IBEGIN = /* glsl */`
float hsh = fract( aPos.x * 3.17 + aPos.z * 5.73 ), dd = distance( uCam, aPos ) / aDim.w; bool persp = projectionMatrix[ 2 ][ 3 ] < - .5, near = persp || projectionMatrix[ 0 ][ 0 ] > .0066;
float inn = near ? smoothstep( uL2 * .84, uL2 * .93, dd ) : 1.; vec3 S = vec3( aDim.x, aDim.y * .5, aDim.x ) * 1.08, ctr = aPos + vec3( 0., aDim.y * .5, 0. );
vec3 eye = persp ? rotY( ( - viewMatrix[ 3 ].xyz * mat3( viewMatrix ) - ctr ), - aEv.y ) / S : vec3( 0. ), F = persp ? normalize( eye ) : normalize( rotY( vec3( viewMatrix[ 0 ][ 2 ], viewMatrix[ 1 ][ 2 ], viewMatrix[ 2 ][ 2 ] ), - aEv.y ) / S ), Rr, Uu; frame( F, Rr, Uu );
vec3 P = ( Rr * position.x + Uu * position.y ) * 1.92, V = persp ? P - eye : - F; vec2 g = octUv( F ) * ${NF - 1}., c0 = min( floor( g ), vec2( ${NF - 2}. ) ), fr = g - c0; bool hi = fr.x + fr.y > 1.; vec2 a = hi ? c0 + 1. : c0, b = c0 + vec2( 1., 0. ), c = c0 + vec2( 0., 1. );
view( a, P, V, vF0, vC0 ); view( b, P, V, vF1, vC1 ); view( c, P, V, vF2, vC2 ); vW = hi ? vec3( fr.x + fr.y - 1., 1. - fr.y, 1. - fr.x ) : vec3( 1. - fr.x - fr.y, fr.x, fr.y ); vI = vec4( aDim.z, inn + step( 300., distance( uCam, aPos ) ), aEv.y, hsh );
vTint = aEv.x > .5 ? aTint : mix( vec3( .92 + .16 * hsh ), aTint, uSeason.y * ( 1. - .8 * uSeason.x ) );
vec3 transformed = ctr + rotY( P * S, aEv.y ); if ( inn <= 0. || aDim.x <= 0. ) transformed = vec3( 0., - 1e4, 0. );`;
const IFP = /* glsl */`
uniform highp sampler2DArray uImpA, uImpB; uniform float uGamma; varying vec4 vF0, vF1, vF2; varying vec3 vTint, vW; varying vec4 vI; flat varying vec3 vC0, vC1, vC2; 
${ALPHA}
vec3 cell( vec2 q, vec3 c ) { return vec3( ( c.xy + .5 + clamp( q, - .985, .985 ) * .5 ) / ${NF}., vI.x ); }
vec3 refine( vec4 f, vec3 c ) { float d = texture( uImpB, cell( f.xy, c ) ).z * 2. - 1.; return cell( f.xy + f.zw * d, c ); }`;
const IMAP = /* glsl */`
vec3 q0, q1, q2, w3; vec4 t0, t1, t2; vec2 gx = dFdx( vF0.xy ) * ${.5 / NF}, gy = dFdy( vF0.xy ) * ${.5 / NF}; bool one = vI.y > 1.5; float inn = min( vI.y, 1. );
if ( one ) { bool a = vW.x > .34 && vW.x >= max( vW.y, vW.z ), b = vW.y >= vW.z; q0 = q1 = q2 = a ? refine( vF0, vC0 ) : b ? refine( vF1, vC1 ) : refine( vF2, vC2 ); w3 = vec3( 1., 0., 0. ); t0 = t1 = t2 = textureGrad( uImpA, q0, gx, gy ); }   // au-dela de 300 m, une seule vue suffit
else {
q0 = refine( vF0, vC0 ); q1 = refine( vF1, vC1 ); q2 = refine( vF2, vC2 ); w3 = vW * vW; w3 /= w3.x + w3.y + w3.z;
t0 = textureGrad( uImpA, q0, gx, gy ); t1 = textureGrad( uImpA, q1, gx, gy ); t2 = textureGrad( uImpA, q2, gx, gy ); } float al = dot( vec3( t0.a, t1.a, t2.a ), w3 ); 
float th = .45; if ( inn < 1. ) { vec2 cl = floor( vF0.xy * 14. ); th = mix( 1.15, .45, clamp( inn * 1.6 - .6 * fract( sin( dot( cl, vec2( 12.99, 78.23 ) ) + vI.w * 9. ) * 437.5 ), 0., 1. ) ); }
al = clamp( ( al - th ) * .55 / max( fwidth( al ), .10 ) + .5, 0., 1. ); if ( al < cutoff() ) discard;`;
export function impostorMaterials() {
  const m = new THREE.MeshStandardMaterial({ roughness: .8, envMapIntensity: .5 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = swap(s.vertexShader, [['#include <common>', '#include <common>\n' + IVP], ['#include <begin_vertex>', ''], ['#include <beginnormal_vertex>', IBEGIN + '\nvec3 objectNormal = vec3( 0., 1., 0. );'], ['#include <worldpos_vertex>', 'vec4 worldPosition = vec4( transformed + uSun * aDim.x * 1.05, 1. );']]);
    s.fragmentShader = swap(lit(s.fragmentShader), [['#include <common>', '#include <common>\nfloat gAO = 1., gSpec = .3;' + IFP], ['#include <map_fragment>', IMAP + /* glsl */`
vec3 wa = w3 * vec3( t0.a, t1.a, t2.a ) + 1e-4; wa /= wa.x + wa.y + wa.z; diffuseColor = vec4( t0.rgb * wa.x + t1.rgb * wa.y + t2.rgb * wa.z, 1. ); if ( uGamma > .5 ) diffuseColor.rgb *= diffuseColor.rgb; diffuseColor.rgb *= vTint; vec4 bb = one ? texture( uImpB, q0 ) : texture( uImpB, q0 ) * wa.x + texture( uImpB, q1 ) * wa.y + texture( uImpB, q2 ) * wa.z;`],
      ['#include <normal_fragment_begin>', /* glsl */`float faceDirection = 1.; vec2 e = bb.xy * 2. - 1.; vec3 no = vec3( e.x, 1. - abs( e.x ) - abs( e.y ), e.y ); if ( no.y < 0. ) no.xz = ( 1. - abs( no.zx ) ) * vec2( no.x >= 0. ? 1. : - 1., no.z >= 0. ? 1. : - 1. ); { float c = cos( vI.z ), s = sin( vI.z ); no = vec3( c * no.x + s * no.z, no.y, c * no.z - s * no.x ); }
vec3 normal = normalize( mat3( viewMatrix ) * normalize( no ) ), nonPerturbedNormal = normal; gAO = bb.a; gT = diffuseColor.rgb * vec3( 1.05, 1.18, .52 ) * .6;`], ['#include <normal_fragment_maps>', '']]); };
  m.customProgramCacheKey = () => 'vegI3';
  const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); d.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = swap(s.vertexShader, [['#include <common>', '#include <common>\n' + IVP], ['#include <begin_vertex>', IBEGIN]]); s.fragmentShader = swap(s.fragmentShader, [['#include <common>', '#include <common>\n' + IFP], ['#include <map_fragment>', 'vec3 q0 = refine( vF0, vC0 ); if ( texture( uImpA, vW.x > .4 ? q0 : vW.y > vW.z ? refine( vF1, vC1 ) : refine( vF2, vC2 ) ).a < .45 ) discard;']]); }; d.customProgramCacheKey = () => 'vegId3';
  return { color: m, depth: d };
}
