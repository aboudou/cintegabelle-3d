// Materiaux de la vegetation (MeshStandardMaterial etendu) : feuilles translucides, ecorces en relief, vent hierarchique, saisons.
// Le feuillage est dessine en deux temps : profondeur seule (alpha net, couverture MSAA), puis couleur a profondeur egale : un seul calcul d'eclairage par pixel.
import * as THREE from 'three';
import { SHEETS, S, BK } from './vegetation_grow.js';
const N = SHEETS.length, col = (c, w) => new THREE.Vector4(...(c || [.3, .2, .05]), w);
export const U = { uLeafA: { value: null }, uLeafB: { value: null }, uBarkA: { value: null }, uBarkB: { value: null }, uTime: { value: 0 }, uSeason: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uCam: { value: new THREE.Vector3() }, uWind: { value: 1 },
  uAut: { value: SHEETS.map(s => col(s.aut, s.aut ? 1 : 0)) }, uImpA: { value: null }, uImpB: { value: null }, uL2: { value: 130 }, uGamma: { value: 0 }, uDith: { value: -1 },
  // brillance et transmission par planche
  uLeafK: { value: SHEETS.map(s => ({ photinia: [.36, .75], laurier: [.34, .7], 'laurier-rose': [.45, .8], 'chene-vert': [.45, .45], olivier: [.5, .5], pin: [.55, .35], cedre: [.62, .3], cypres: [.66, .3], thuya: [.6, .35], buis: [.42, .6], eucalyptus: [.5, .7], ramilles: [.85, 0], 'ramilles-fines': [.85, 0] })[s.name] || [.56, 1]).map(a => new THREE.Vector2(...a)) } };
/** fonctions communes : lecture d'une feuille, automne feuille a feuille, chute */
export const LEAF = /* glsl */`
uniform highp sampler2DArray uLeafA, uLeafB; uniform vec3 uSeason; uniform vec4 uAut[ ${N} ]; uniform float uGamma;
vec4 leafTex( vec3 q ) { vec4 t = texture( uLeafA, q, - .9 ); if ( uGamma > .5 ) t.rgb *= t.rgb; t.rgb = mix( vec3( dot( t.rgb, vec3( .3, .59, .11 ) ) ), t.rgb, q.z > ${S.ramilles - .5} && q.z < ${S['ramilles-fines'] + .5} ? .45 : .84 ) * .82; return t; }
// fleurs de laurier-rose : l'ete seulement
float leafBloom( vec4 t, float lay ) { return abs( lay - ${S['laurier-rose']}. ) < .5 && t.r > t.g * 1.15 && ( uSeason.x > .05 || uSeason.y < .95 ) ? 0. : 1.; }
float leafCut( float lay ) { return lay > ${S.ramilles - .5} && lay < ${S['ramilles-fines'] + .5} ? .27 : lay > ${S.pin - .5} && lay < ${S.cedre + .5} ? .52 : .5; }
float leafKeep( vec4 au, float id, float h ) { return au.a < .5 || id < .07 ? 1. : 1. - smoothstep( uSeason.y * 1.06 - .02, uSeason.y * 1.06 + .02, fract( id * 5.37 + h ) ); }
vec3 leafCol( vec3 c, vec4 au, float id, float h ) { if ( au.a < .5 || id < .07 ) return c; float r = fract( id * 7.31 + h * 3.7 ), k = clamp( uSeason.x * 1.62 - r * .9, 0., 1. ), l = dot( c, vec3( .3, .59, .11 ) ) / .115; vec3 a = au.rgb * mix( vec3( 1. ), vec3( .62, .52, .55 ), fract( r * 9.1 ) * .8 ); 
  c = mix( c, c * vec3( 1.10, 1.14, .78 ), uSeason.z ); return mix( c, a * l * .47, k * .94 ); }`;
const WIND = /* glsl */`
uniform float uTime, uWind;
vec3 rotY( vec3 p, float a ) { float c = cos( a ), s = sin( a ); return vec3( c * p.x + s * p.z, p.y, c * p.z - s * p.x ); }
// tronc (pied fixe), puis branches : fonction de la seule position, donc bois et feuillage restent solidaires
vec3 sway( vec3 p, vec3 o ) { float ph = o.x * .13 + o.z * .17, g = uWind * ( .75 + .45 * sin( uTime * .31 + o.x * .021 + o.z * .017 ) ), h = max( p.y, 0. ), r = length( p.xz ); return g * ( vec3( sin( uTime * .9 + ph ) + .4 * sin( uTime * 1.9 + ph * 2.1 ), 0., cos( uTime * .75 + ph * 1.3 ) ) * h * h * .00009
  + min( r, 6. ) * smoothstep( .3, 2.5, h ) * vec3( .0036 * sin( uTime * 1.1 + p.x * .7 + p.y * .3 + ph ), .0045 * sin( uTime * .95 + p.z * .6 - p.x * .4 + ph * 2. ), .0036 * cos( uTime * 1.05 + p.z * .7 + p.y * .35 + ph ) ) ); }`;
const LVP = /* glsl */`
attribute vec4 aOff, aNor, aDat, iA, iB, iC, iD;
uniform vec3 uSeason; uniform vec4 uAut[ ${N} ];
varying vec3 vL, vTint; varying vec4 vK; ${WIND}`;
// iA : position, lacet ; iB : echelles x, y, z, taille des feuilles ; iC : teinte, alea ; iD.x : presence (transition par taille des cartes, sans tramage)
const LBEGIN = /* glsl */`
float lay = floor( aDat.x * 255. + .5 ), fl = floor( aDat.w * 255. + .5 ), rk = aDat.y, vis = clamp( ( iD.x * 1.3 - rk ) / .3, 0., 1. ); vec4 au = uAut[ int( lay ) ]; vec2 lUv = uv;
if ( au.a > .5 && uSeason.y < .04 && fl < .5 ) { lay = lay < .5 || ( lay > 2.5 && lay < 3.5 ) || lay > 11.5 ? ${S.ramilles}. : ${S['ramilles-fines']}.; vis *= step( rk, .62 ); } if ( au.a > .5 && uSeason.y < .04 && fl > 1.5 ) vis = 0.;
vec3 lp = position * iB.xyz, sw = sway( lp, iA.xyz ), off = aOff.xyz * 4. * iB.w * vis; float fu = aOff.w * uWind;
off += aNor.xyz * fu * iB.w * .0045 * sin( uTime * 2.6 + aDat.z * 40. + uv.x * 9. ) + vec3( .0055, .004, .0055 ) * fu * iB.w * sin( vec3( 1.7, 2.1, 1.5 ) * uTime + aDat.z * 60. + iA.xzx );
vec3 transformed = iA.xyz + rotY( lp + sw + off, iA.w );
vL = vec3( lUv, lay ); vTint = au.a > .5 && ( fl < .5 || fl > 1.5 ) ? mix( vec3( .92 + .16 * iC.w ), iC.rgb, uSeason.y * ( 1. - .8 * uSeason.x ) ) : iC.rgb; vTint *= .94 + .12 * aDat.z; vK = vec4( mix( mix( .30, 1., max( aNor.w, 0. ) ), 1., au.a * .75 * ( 1. - uSeason.y ) ), iC.w, dot( position, position ), fl > .5 && fl < 1.5 ? 0. : au.a );
if ( vis <= 0. ) transformed = vec3( 0., - 1e4, 0. );`;
const LNORM = /* glsl */`vec3 objectNormal = rotY( normalize( aNor.xyz / iB.xyz ), iA.w );`;
const LFP = /* glsl */`varying vec3 vL, vTint; varying vec4 vK; ${LEAF}`;
// seuil d'alpha : fixe, ou decale a chaque image quand l'accumulation temporelle du rendu est active (couverture exacte des details plus fins qu'un pixel)
export const ALPHA = /* glsl */`uniform float uDith; float cutoff() { return uDith < 0. ? .5 : .04 + .92 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uDith * 5.588238, vec2( .06711056, .00583715 ) ) ) ); }
float leafAlpha( float a, float mid, float soft ) { return clamp( ( a - mid ) * soft / max( fwidth( a ), .06 ) * .30 + .5, 0., 1. ); }`;
/** repere tangent tire des derivees : T et B en metres par unite d'uv */
const TBN = /* glsl */`mat3 tbn( vec3 p, vec2 q, vec3 n ) { vec3 a = dFdx( p ), b = dFdy( p ); vec2 u = dFdx( q ), v = dFdy( q ); float r = 1. / ( u.x * v.y - v.x * u.y + 1e-20 ); return mat3( ( a * v.y - b * u.y ) * r, ( b * u.x - a * v.x ) * r, n ); }`;
const LIGHT = /* glsl */`
vec3 gT = vec3( 0. ); float gBack = 0.;
void RE_Direct_Leaf( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float nl = dot( geometryNormal, directLight.direction ), f = max( 0., dot( - geometryViewDir, directLight.direction ) );
  reflectedLight.directDiffuse += directLight.color * RECIPROCAL_PI * gT * ( max( 0., .22 - nl ) * .62 + f * f * f * f * .55 );      // lumiere qui traverse la feuille
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
`;
export const swap = (s, m) => { for (const [a, b] of m) { if (!s.includes(a)) console.error('[vegetation] motif shader absent', a); s = s.replace(a, () => b); } return s; };
/** eclairage : les feuilles a contre-jour recoivent AUSSI l'ombre portee (le motif commun ne la calcule que cote soleil) */
export const lit = s => { const sky = THREE.ShaderChunk.lights_pars_begin.includes('vec3 skyAmbient(') ? 'skyAmbient( - wn )' : 'vec3( .5 )'; let q = THREE.ShaderChunk.lights_fragment_begin; q = q.replace(/receiveShadow && dot\( geometryNormal, directLight\.direction \) > 0\./g, 'receiveShadow'); return swap(s, [['#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n#define VEG_SKY ' + sky + LIGHT], ['#include <lights_fragment_begin>', q],
  ['#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
{ vec3 dc = material.diffuseColor, oc = pow( vec3( gAO ), 1. - dc * 2.2 ), wn = geometryNormal * mat3( viewMatrix ); float lf = step( 1e-5, gT.g );
  reflectedLight.indirectDiffuse *= oc; reflectedLight.indirectDiffuse += gT * VEG_SKY * RECIPROCAL_PI * .42 * sqrt( gAO );                              // ciel vu a travers la feuille
  #if NUM_DIR_LIGHTS > 0
  reflectedLight.indirectDiffuse += lf * directionalLights[ 0 ].color * RECIPROCAL_PI * ( dc * .35 + gT * .75 ) * gAO * .20;                              // lumiere rediffusee de feuille en feuille
  #endif
  reflectedLight.indirectSpecular *= gAO * gAO * .22; reflectedLight.directSpecular *= mix( .25, 1., gAO ) * gSpec * .2; }`]]); };
const INV = 'invariant gl_Position;\n';
const std = o => new THREE.MeshStandardMaterial({ roughness: .6, metalness: 0, envMapIntensity: .6, ...o });
const depthMat = (key, hook, o = {}) => { const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, ...o }); m.onBeforeCompile = hook; m.customProgramCacheKey = () => key; return m; };
const LV = [['#include <common>', '#include <common>\n' + LVP], ['#include <begin_vertex>', LBEGIN]];
/** feuillage instancie : { pre, color, depth } */
export function leafMaterials() {
  const pre = new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, colorWrite: false, vertexShader: INV + 'varying vec3 vP;\n' + LVP + '\nvoid main() {' + LBEGIN + '\n#include <project_vertex>\nvP = mvPosition.xyz; }', fragmentShader: 'varying vec3 vP;' + LFP + ALPHA + /* glsl */`
void main() { vec4 au = uAut[ int( vL.z + .5 ) ]; vec4 ta = texture( uLeafA, vL, - .9 ); float cut = leafCut( vL.z ), a = leafAlpha( ta.a, cut, cut > .51 ? .6 : cut < .49 ? 1.6 : 1.4 ) * leafBloom( ta, vL.z ), th = cutoff(); if ( a < th ) discard; if ( vK.w > .5 && uSeason.y < .995 ) a *= leafKeep( vec4( au.rgb, vK.w ), texture( uLeafB, vL ).b, vK.y ); a *= smoothstep( .15, .30, abs( dot( normalize( cross( dFdx( vP ), dFdy( vP ) ) ), normalize( vP ) ) ) ); if ( a < th ) discard; gl_FragColor = vec4( 1. ); }` });
  const color = std({ side: THREE.DoubleSide, depthWrite: false, depthFunc: THREE.EqualDepth });
  color.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = INV + swap(s.vertexShader, [...LV, ['#include <beginnormal_vertex>', LNORM]]);
    s.fragmentShader = swap(lit(s.fragmentShader), [['#include <common>', '#include <common>\nfloat gAO = 1., gSpec = 1.; uniform vec2 uLeafK[ ' + N + ' ];' + LFP + TBN], ['#include <map_fragment>', /* glsl */`
vec4 au = uAut[ int( vL.z + .5 ) ]; vec2 lk = uLeafK[ int( vL.z + .5 ) ]; vec4 tb = texture( uLeafB, vL ); au.a = vK.w; diffuseColor = vec4( leafCol( leafTex( vL ).rgb, au, tb.b, vK.y ) * vTint * mix( .62, 1.10, smoothstep( .10, .75, tb.a + step( tb.b, .07 ) ) ) * ( .78 + .44 * fract( tb.b * 13.7 ) ), 1. ); float wood = 1. - smoothstep( .03, .09, tb.b );`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = mix( lk.x, .85, wood );'],
      ['#include <normal_fragment_begin>', /* glsl */`
float faceDirection = gl_FrontFacing ? 1. : - 1.; vec3 nc = normalize( vNormal ), ng = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); if ( dot( ng, vViewPosition ) < 0. ) ng = - ng;
mat3 fr = tbn( - vViewPosition, vL.xy, ng ); vec2 tn = tb.xy * 2. - 1.; vec3 nf = normalize( normalize( fr[ 0 ] ) * tn.x + normalize( fr[ 1 ] ) * tn.y + ng * sqrt( max( .08, 1. - dot( tn, tn ) ) ) );
float far = smoothstep( 4., 34., vViewPosition.z ); vec3 dn = ( fr[ 0 ] * tn.x / max( length( fr[ 0 ] ), 1e-6 ) + fr[ 1 ] * tn.y / max( length( fr[ 1 ] ), 1e-6 ) ); vec3 normal = normalize( mix( nf + nc * .5, nc + dn * 1.25, .25 + .75 * far ) ), nonPerturbedNormal = nc; gAO = vK.x * mix( .75, 1., clamp( tb.a * 1.5, 0., 1. ) + wood ); gSpec = mix( 1., .35, far );
gT = diffuseColor.rgb * vec3( 1.05, 1.18, .52 ) * lk.y * tb.a * ( 1. - wood );`], ['#include <normal_fragment_maps>', '']]); };
  color.customProgramCacheKey = () => 'vegL3';
  const depth = depthMat('vegLd3', s => { Object.assign(s.uniforms, U); s.vertexShader = swap(s.vertexShader, LV); s.fragmentShader = swap(s.fragmentShader, [['#include <common>', '#include <common>\n' + LFP], ['#include <map_fragment>', 'vec4 ta = texture( uLeafA, vL ); float ct = leafCut( vL.z ) * .76; if ( ct < .25 ) ct = .08 + .5 * fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( .0671, .00584 ) ) ) ); if ( ta.a * leafBloom( ta, vL.z ) < ct ) discard; if ( vK.w > .5 && uSeason.y < .995 && leafKeep( vec4( 0., 0., 0., vK.w ), texture( uLeafB, vL ).b, vK.y ) < .5 ) discard;']]); });
  return { pre, color, depth };
}
// ---------- bois et parois feuillues opaques
const WVP = stat => /* glsl */`
attribute vec4 aNor, aDat; ${stat ? 'attribute vec3 aTint;' : 'attribute vec4 iA, iB, iC, iD;'}
varying vec3 vB, vTint; varying vec4 vK; uniform vec3 uSeason; ${WIND}`;
const WBEGIN = stat => stat ? /* glsl */`
vec3 transformed = position; vB = vec3( uv, floor( aDat.x * 255. + .5 ) ); vTint = aTint; vK = vec4( max( aNor.w, .1 ), .5, 1., 0. );` : /* glsl */`
float rk = aDat.y, rad = aDat.w * .0128; vec3 lp = position * iB.xyz; if ( rk > .02 ) lp -= aNor.xyz * rad * ( 1. - clamp( ( iD.x * 1.3 - rk ) / .3, 0., 1. ) ) * iB.x;
vec3 transformed = iA.xyz + rotY( lp + sway( lp, iA.xyz ), iA.w ); vB = vec3( uv * vec2( 1., iB.y / iB.x ), floor( aDat.x * 255. + .5 ) ); vTint = vB.z > ${BK.haie_photinia - .5} ? iC.rgb : vec3( .92 + .16 * iC.w ); vK = vec4( mix( max( aNor.w, .1 ), 1., .5 * ( 1. - uSeason.y ) * step( vB.z, ${BK.haie_photinia - .5} ) ), iC.w, lp.y, aDat.z );`;
export function woodMaterials(stat = false) {
  const m = std({ roughness: .9 }), nrm = stat ? 'vec3 objectNormal = normalize( aNor.xyz );' : 'vec3 objectNormal = rotY( normalize( aNor.xyz / iB.xyz ), iA.w );', V = [['#include <common>', '#include <common>\n' + WVP(stat)], ['#include <begin_vertex>', WBEGIN(stat)]];
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = swap(s.vertexShader, [...V, ['#include <beginnormal_vertex>', nrm]]);
    s.fragmentShader = swap(lit(s.fragmentShader), [['#include <common>', '#include <common>\nfloat gAO = 1., gSpec = 1.; uniform highp sampler2DArray uBarkA, uBarkB; uniform float uGamma; varying vec3 vB, vTint; varying vec4 vK;' + TBN], ['#include <map_fragment>', /* glsl */`
vec3 ng = normalize( vNormal ), q = vB; mat3 fr = tbn( - vViewPosition, vB.xy, ng ); vec2 sc = 1. / max( vec2( length( fr[ 0 ] ), length( fr[ 1 ] ) ), 1e-4 ); fr[ 0 ] *= sc.x; fr[ 1 ] *= sc.y; float leafy = step( ${BK.haie_photinia - .5}, vB.z ), dst = length( vViewPosition );
if ( dst < 9. ) {                                                       // relief par parallaxe : crevasses de 2 cm, epaisseur de 6 cm pour les haies
  vec3 v = normalize( vViewPosition ), w = vec3( dot( v, fr[ 0 ] ), dot( v, fr[ 1 ] ), max( dot( v, ng ), .25 ) ); float dep = mix( vB.z < .5 ? .006 : .020, .07, leafy ) * smoothstep( 9., 5., dst ); vec2 st = - w.xy / w.z * dep * min( sc, vec2( 1.4 ) ) / 10., gx = dFdx( vB.xy ), gy = dFdy( vB.xy ); float h = 1., ph = 1.;
  for ( int i = 0; i < 10; i ++ ) { float t = textureGrad( uBarkA, q, gx, gy ).a; if ( t >= h ) { q.xy -= st * ( t - h ) / max( t - h + ph, 1e-3 ); break; } ph = max( h - t - .1, 0. ); h -= .1; q.xy += st; } }
vec4 ta = texture( uBarkA, q ), tb = texture( uBarkB, q ); if ( uGamma > .5 ) ta.rgb *= ta.rgb; float sum = step( .5, vK.w ), ml = dot( ta.rgb, vec3( .3, .6, .1 ) );
ta.rgb = mix( ta.rgb, mix( vec3( ml ), ta.rgb, .80 ) * .84, leafy ); diffuseColor = vec4( mix( ta.rgb, ml * vec3( 2.1, .22, .26 ), sum ) * vTint, 1. );
#ifndef VEG_STATIC
{ float ms = smoothstep( .9, .1, vK.z ) * smoothstep( .35, .75, ta.a + .3 * sin( vB.x * 9. + vB.y * 4. ) ) * ( 1. - leafy ) * .45; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .055, .075, .022 ), ms ); }   // mousse au pied
#endif`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = mix( tb.b, .55, leafy );'], ['#include <normal_fragment_begin>', 'float faceDirection = 1.; vec2 tn = ( tb.xy * 2. - 1. ) * mix( 1., .9, leafy ); vec3 normal = normalize( fr[ 0 ] * tn.x + fr[ 1 ] * tn.y + ng * sqrt( max( .1, 1. - dot( tn, tn ) ) ) ), nonPerturbedNormal = ng; gAO = vK.x * tb.a; gT = diffuseColor.rgb * vec3( 1.05, 1.18, .52 ) * leafy * .30; gSpec = mix( .7, .8, leafy );'], ['#include <normal_fragment_maps>', '']]); };
  if (stat) m.defines = { ...m.defines, VEG_STATIC: 1 }; m.customProgramCacheKey = () => 'vegW3' + stat;
  const depth = depthMat('vegWd3' + stat, s => { Object.assign(s.uniforms, U); s.vertexShader = swap(s.vertexShader, V); }, { side: THREE.FrontSide });
  return { color: m, depth };
}
