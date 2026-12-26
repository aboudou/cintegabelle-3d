// Post-traitement HDR : rendu a resolution interne adaptative, occlusion ambiante a masque de visibilite avec rebond, ombres de contact,
// suréchantillonnage temporel (reprojection par la profondeur), exposition douce, halo, nettete adaptative, etalonnage, tone mapping unique.
import * as THREE from 'three';
import { skyG, shared, PREV } from './sky-chunks.js';
const VS = 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 0., 1. ); }';
const V = v => ({ value: v }), halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = (i / b) | 0; } return r; };
const STEPS = [.5, .56, .62, .68, .75, .85, 1];
export function createPost(ctx) {
  const { renderer, scene, camera, params, quality } = ctx, ultra = quality === 'ultra', LEVELS = 6, opts = { ao: params.get('ao') !== '0', bloom: params.get('bloom') !== '0', taa: params.get('taa') !== '0', contact: params.get('contact') !== '0', photo: false, sharp: .55 };
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.Camera();
  const mk = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra });
  const cam = { uCam: V(new THREE.Vector4()) }, uFrame = V(0);   // tan demi-champ x, y, near, far
  const lin = 'uniform vec4 uCam; float linZ( float d ) { return uCam.z * uCam.w / ( uCam.w - d * ( uCam.w - uCam.z ) ); }\nfloat ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }\n';

  // profondeur lineaire demi-resolution (un texel sur quatre, en quinconce : garde les deux cotes des bords)
  const hzMat = mk(lin + 'uniform highp sampler2D tD; void main() { ivec2 p = ivec2( gl_FragCoord.xy ), q = min( p * 2 + ivec2( ( p.x + p.y ) & 1, p.y & 1 ), textureSize( tD, 0 ) - 1 ); gl_FragColor = vec4( linZ( texelFetch( tD, q, 0 ).r ) ); }', { ...cam, tD: V(null) });
  // Occlusion : 32 secteurs de visibilite par tranche (objets d'epaisseur finie), ponderation cosinus, couleur des bloqueurs = rebond local
  const aoMat = mk(lin + /* glsl */`
uniform highp sampler2D tZ; uniform sampler2D tPrev; uniform vec2 uRes; uniform float uFrame, uAmb; varying vec2 vUv;
vec3 P( vec2 uv, float z ) { return vec3( ( uv * 2. - 1. ) * uCam.xy * z, - z ); }
float Z( vec2 uv ) { return textureLod( tZ, uv, 0. ).r; }
uint bits( uint v ) { v = v - ( ( v >> 1u ) & 0x55555555u ); v = ( v & 0x33333333u ) + ( ( v >> 2u ) & 0x33333333u ); return ( ( ( v + ( v >> 4u ) ) & 0x0F0F0F0Fu ) * 0x01010101u ) >> 24u; }
void main() {
  float z = Z( vUv ); if ( z > 260. ) { gl_FragColor = vec4( 0., 0., 0., 1. ); return; }
  vec3 p = P( vUv, z ); vec2 t = 1. / uRes; float zl = Z( vUv - vec2( t.x, 0. ) ), zr = Z( vUv + vec2( t.x, 0. ) ), zb = Z( vUv - vec2( 0., t.y ) ), zu = Z( vUv + vec2( 0., t.y ) );
  vec3 dx = abs( zl - z ) < abs( zr - z ) ? p - P( vUv - vec2( t.x, 0. ), zl ) : P( vUv + vec2( t.x, 0. ), zr ) - p, dy = abs( zb - z ) < abs( zu - z ) ? p - P( vUv - vec2( 0., t.y ), zb ) : P( vUv + vec2( 0., t.y ), zu ) - p;
  vec3 n = normalize( cross( dx, dy ) ), v = normalize( - p ); float R = 2.2 + z * .02, rad = min( R / ( z * uCam.y ) * .5, .3 );
  if ( rad * uRes.y < 1.6 ) { gl_FragColor = vec4( 0., 0., 0., 1. ); return; }
  vec2 ip = gl_FragCoord.xy; float n0 = ign( ip + uFrame * 5.588238 ), n1 = fract( dot( floor( ip ), vec2( .75487766, .56984029 ) ) + uFrame * .61803399 ), vis = 0.; vec3 gi = vec3( 0. ); vec2 asp = vec2( uRes.y / uRes.x, 1. );
  p += n * z * .0014;
  for ( int s = 0; s < ${ultra ? 3 : 2}; s ++ ) {
    float ph = ( float( s ) + n0 ) * ${(Math.PI / (ultra ? 3 : 2)).toFixed(6)}; vec2 om = vec2( cos( ph ), sin( ph ) ); vec3 dv = vec3( om, 0. ), od = dv - dot( dv, v ) * v, ax = normalize( cross( od, v ) ), pn = n - ax * dot( n, ax ); float ln = length( pn ), g = sign( dot( od, pn ) ) * acos( clamp( dot( pn, v ) / max( ln, 1e-4 ), -1., 1. ) ); uint occ = 0u;
    for ( int k = 0; k < 2; k ++ ) { float sg = k == 0 ? - 1. : 1.;
      for ( int i = 0; i < ${ultra ? 8 : 6}; i ++ ) {
        float q = ( float( i ) + n1 ) / ${ultra ? 8 : 6}.; q = q * q * q * .7 + q * .3 + 1.2 / ( rad * uRes.y ); vec2 uv = vUv + om * sg * q * rad * asp; if ( uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1. ) break;
        float sz = Z( uv ); vec3 d = P( uv, sz ) - p, b = d - v * ( .22 + sz * .012 ); float l2 = dot( d, d ); if ( l2 > R * R * 1.6 ) continue;
        vec2 h = acos( clamp( vec2( dot( d, v ) * inversesqrt( l2 + 1e-7 ), dot( normalize( b ), v ) ), -1., 1. ) ); h = clamp( sg * h - g, -1.5707963, 1.5707963 ); h = .5 + .5 * sin( h ); if ( h.x > h.y ) h = h.yx;
        uint a = uint( h.x * 32. + .5 ), c = uint( h.y * 32. + .5 ); if ( c <= a ) continue; uint m = ( c - a >= 32u ? 0xFFFFFFFFu : ( ( 1u << ( c - a ) ) - 1u ) << a ), nw = m & ~ occ; occ |= m;
        if ( nw != 0u ) gi += min( textureLod( tPrev, uv, 0. ).rgb, vec3( 4. ) ) * float( bits( nw ) ) * ln;
      } }
    vis += ( 1. - float( bits( occ ) ) / 32. ) * ln + ( 1. - ln );
  }
  float iv = 1. / ${ultra ? 3 : 2}.; float fade = 1. - smoothstep( 180., 260., z ); gl_FragColor = vec4( gi * iv / 32. * fade / max( uAmb, 1e-4 ), mix( 1., vis * iv, fade ) );
}`, { ...cam, tZ: V(null), tPrev: V(null), uRes: V(new THREE.Vector2()), uFrame, uAmb: V(1) });
  const blurMat = mk(/* glsl */`uniform sampler2D tA; uniform highp sampler2D tZ; uniform vec2 uDir; varying vec2 vUv;
void main() { vec4 s = textureLod( tA, vUv, 0. ); float z = textureLod( tZ, vUv, 0. ).r, w = 1., z1 = textureLod( tZ, vUv + uDir, 0. ).r, z0 = textureLod( tZ, vUv - uDir, 0. ).r, gr = abs( z1 - z ) < abs( z - z0 ) ? z1 - z : z - z0; gr = clamp( gr, -.04 * z, .04 * z );
  for ( int i = -3; i <= 3; i ++ ) { if ( i == 0 ) continue; float f = float( i ); vec2 q = vUv + uDir * f; float k = exp( - f * f * .11 ) * max( 0., 1. - abs( textureLod( tZ, q, 0. ).r - z - gr * f ) / ( .012 * z + .03 ) ); s += textureLod( tA, q, 0. ) * k; w += k; }
  gl_FragColor = s / w; }`, { tA: V(null), tZ: V(null), uDir: V(new THREE.Vector2()) });

  // Composition a la resolution interne : occlusion sur la seule lumiere indirecte, ombres de contact sur la directe. alpha = profondeur lineaire
  const cmpMat = mk(lin + /* glsl */`
uniform sampler2D tC, tAO; uniform highp sampler2D tD, tZ; uniform vec2 uHalf; uniform vec3 uSun; uniform float uAO, uFrame, uCon; varying vec2 vUv;
void main() {
  vec4 c = texelFetch( tC, ivec2( gl_FragCoord.xy ), 0 ); c.rgb = clamp( c.rgb, 0., 90. ); c = mix( vec4( 0. ), c, vec4( equal( c, c ) ) ); float a = clamp( c.a, 0., 1. ), z = linZ( texelFetch( tD, ivec2( gl_FragCoord.xy ), 0 ).r );
  if ( z < 260. ) {
    if ( uAO > 0. ) { vec2 q = vUv * uHalf - .5, f = fract( q ), b = floor( q ) + .5; vec4 s = vec4( 0. ); float w = 0.;
      for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i & 1, i >> 1 ), u = ( b + o ) / uHalf, g = mix( 1. - f, f, o ); float k = ( g.x * g.y + .01 ) * max( .0005, 1. - abs( textureLod( tZ, u, 0. ).r - z ) / ( .02 * z + .03 ) ); s += textureLod( tAO, u, 0. ) * k; w += k; }
      s /= w; float ao = pow( clamp( s.a, 0., 1. ), 1.25 ); vec3 k = mix( vec3( 1. ), min( ao + s.rgb * .7, vec3( 1.25 ) ), uAO ); c.rgb *= mix( vec3( mix( 1., ao, .12 ) ), k, a ); }
    float f = 1. - a; if ( uCon > 0. && f > .06 && z < 80. ) {
      vec3 p = vec3( ( vUv * 2. - 1. ) * uCam.xy * z, - z ); float len = min( .1 + z * .028, .9 ), j = ign( gl_FragCoord.xy + uFrame * 5.588238 ), occ = 0.; const int N = ${ultra ? 16 : 11}; p *= 1. - .0012;
      for ( int i = 0; i < N; i ++ ) { float s = ( float( i ) + j ) / float( N ); s = s * ( .35 + .65 * s ); vec3 q = p + uSun * len * ( s + .012 ); if ( q.z > - .1 ) break; vec2 u = q.xy / ( - q.z * uCam.xy ) * .5 + .5; if ( u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1. ) break;
        float d = - q.z - linZ( textureLod( tD, u, 0. ).r ); if ( d > .004 + z * .0011 && d < .05 + len * .32 ) { occ = 1. - s * s * .7; break; } }
      c.rgb *= 1. - f * occ * uCon * ( 1. - smoothstep( 45., 80., z ) ); }
  }
  gl_FragColor = vec4( c.rgb, z );
}`, { ...cam, tC: V(null), tD: V(null), tAO: V(null), tZ: V(null), uHalf: V(new THREE.Vector2()), uSun: V(new THREE.Vector3()), uAO: V(1), uCon: V(1), uFrame });

  // Suréchantillonnage temporel : 3 x 3 echantillons decales, historique bicubique, ecretage par la variance en YCoCg, rejet par profondeur
  const taaMat = mk(/* glsl */`
uniform sampler2D tC, tH; uniform vec2 uIn, uOut, uJit; uniform vec4 uCam; uniform mat4 uRe; uniform float uReset, uStill; varying vec2 vUv;
vec3 Y( vec3 c ) { c *= 1. / ( 1. + max( c.r, max( c.g, c.b ) ) ); return vec3( dot( c, vec3( .25, .5, .25 ) ), .5 * ( c.r - c.b ), dot( c, vec3( -.25, .5, -.25 ) ) ); }
vec3 iY( vec3 c ) { float t = c.x - c.z; vec3 r = max( vec3( t + c.y, c.x + c.z, t - c.y ), 0. ); return r / max( 1. - max( r.r, max( r.g, r.b ) ), .008 ); }
vec4 H( vec2 uv ) { // Catmull-Rom en 5 lectures
  vec2 p = uv * uOut, c = floor( p - .5 ) + .5, f = p - c, w0 = f * ( -.5 + f * ( 1. - .5 * f ) ), w1 = 1. + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( .5 + f * ( 2. - 1.5 * f ) ), w3 = f * f * ( -.5 + .5 * f ), w12 = w1 + w2, t0 = ( c - 1. ) / uOut, t3 = ( c + 2. ) / uOut, t12 = ( c + w2 / w12 ) / uOut;
  vec3 a = textureLod( tH, vec2( t12.x, t12.y ), 0. ).rgb; float w = w12.x * w12.y; vec3 s = a * w; float W = w; vec3 q;
  q = textureLod( tH, vec2( t12.x, t0.y ), 0. ).rgb; w = w12.x * w0.y; s += q * w; W += w; q = textureLod( tH, vec2( t0.x, t12.y ), 0. ).rgb; w = w0.x * w12.y; s += q * w; W += w;
  q = textureLod( tH, vec2( t3.x, t12.y ), 0. ).rgb; w = w3.x * w12.y; s += q * w; W += w; q = textureLod( tH, vec2( t12.x, t3.y ), 0. ).rgb; w = w12.x * w3.y; s += q * w; W += w; return vec4( max( s / W, 0. ), 1. ); }
void main() {
  vec2 p = vUv * uIn + uJit; ivec2 c = ivec2( floor( p ) ), mx = ivec2( uIn ) - 1; vec3 m = vec3( 0. ), m2 = vec3( 0. ), s = vec3( 0. ), sw = vec3( 0. ), lo = vec3( 9. ), hi = vec3( -9. ); float W = 0., Ww = 0., zc = 1e9, best = 0., zf = 0.; vec2 kp = uOut / uIn;
  for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) { ivec2 q = c + ivec2( i, j ); vec4 t = texelFetch( tC, clamp( q, ivec2( 0 ), mx ), 0 ); vec3 y = Y( t.rgb ); vec2 d = vec2( q ) + .5 - p; float ww = exp( -1.3 * dot( d, d ) ); sw += y * ww; Ww += ww; d *= mix( vec2( 1. ), kp, .8 ); float w = exp( -1.8 * dot( d, d ) ); s += y * w; W += w; best = max( best, w ); m += y; m2 += y * y; lo = min( lo, y ); hi = max( hi, y ); zc = min( zc, t.a ); zf = max( zf, t.a ); }
  m /= 9.; vec3 sd = sqrt( max( m2 / 9. - m * m, 0. ) ), cur = s / W;
  vec4 pc = uRe * vec4( ( vUv * 2. - 1. ) * uCam.xy * zc, - zc, 1. ); vec2 u = pc.xy / pc.w * .5 + .5; vec4 o = vec4( sw / Ww, zc ); float flag = 1.;
  if ( uReset < .5 && u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1. ) {
    vec2 e = .75 / uIn; float ze = pc.w, dz = 1e9; for ( int k = 0; k < 4; k ++ ) dz = min( dz, abs( abs( texelFetch( tH, ivec2( clamp( u + e * vec2( ( k & 1 ) * 2 - 1, ( k >> 1 ) * 2 - 1 ), 0., .9999 ) * uOut ), 0 ).a ) - ze ) );
    float fresh = step( texelFetch( tH, ivec2( u * uOut ), 0 ).a, 0. ), good = step( .72, best );   // alpha negatif : pixel decouvert depuis peu, pas encore vu par un bon echantillon
    float bad = smoothstep( .05, .14, dz / ze ) * step( ze, 900. ), sp = length( ( u - vUv ) * uOut ); vec3 h = Y( H( u ).rgb );
    bad *= smoothstep( .01, .12, length( h - clamp( h, m - sd * 1.1, m + sd * 1.1 ) ) );   // un feuillage qui clignote entre deux profondeurs mais garde sa couleur n'est pas rejete
    float still = uStill * ( 1. - bad ), gm = mix( mix( 1.15, .8, min( sp * .04, 1. ) ), 1.55, still ); vec3 a = max( m - sd * gm, lo - .02 * still ), b = min( m + sd * gm, hi + .02 * still ), hc = clamp( h, min( a, cur ), max( b, cur ) );
    float cut = clamp( abs( h.x - hc.x ) / max( .06, hc.x ) * 1.2, 0., 1. ), al = mix( .055, .12, min( sp * .08, 1. ) ); al = mix( al, .22, cut * .7 ) * clamp( best * 1.3 + .12, 0., 1. ); al = mix( mix( al, al * .7, still ), .45, bad );
    al = max( al, fresh * .3 ); o.rgb = mix( hc, mix( cur, sw / Ww, max( bad, fresh ) ), al ); if ( bad > .5 || fresh * ( 1. - good ) > .5 ) flag = -1.;
  }
  gl_FragColor = vec4( min( iY( o.rgb ), vec3( 90. ) ), zc * flag );
}`, { tC: V(null), tH: V(null), uIn: V(new THREE.Vector2()), uOut: V(new THREE.Vector2()), uJit: V(new THREE.Vector2()), uCam: cam.uCam, uRe: V(new THREE.Matrix4()), uReset: V(1), uStill: V(0) });
  const prevMat = mk('uniform sampler2D tH; varying vec2 vUv; void main() { vec2 t = .5 / vec2( textureSize( tH, 0 ) ); vec3 c = textureLod( tH, vUv, 0. ).rgb; gl_FragColor = vec4( min( c, vec3( 30. ) ), abs( texelFetch( tH, ivec2( vUv * vec2( textureSize( tH, 0 ) ) ), 0 ).a ) ); }', { tH: V(null) });

  const downMat = mk(/* glsl */`uniform sampler2D tA; uniform vec2 uT; uniform float uFirst; varying vec2 vUv;
vec3 S( float x, float y ) { vec3 c = min( textureLod( tA, vUv + vec2( x, y ) * uT, 0. ).rgb, vec3( 60. ) ); return c; }
float K( vec3 c ) { return uFirst > 0. ? 1. / ( 1. + max( c.r, max( c.g, c.b ) ) * .35 ) : 1.; }
void main() { vec3 a = S( 0., 0. ), b = S( -1., -1. ), c = S( 1., -1. ), d = S( -1., 1. ), e = S( 1., 1. ), f = S( -2., 0. ), g = S( 2., 0. ), h = S( 0., -2. ), i = S( 0., 2. ), j = S( -2., -2. ), k = S( 2., -2. ), l = S( -2., 2. ), m = S( 2., 2. );
  vec3 g0 = ( b + c + d + e ) * .25, g1 = ( j + h + f + a ) * .25, g2 = ( h + k + a + g ) * .25, g3 = ( f + a + l + i ) * .25, g4 = ( a + g + i + m ) * .25; float w0 = K( g0 ) * .5, w1 = K( g1 ) * .125, w2 = K( g2 ) * .125, w3 = K( g3 ) * .125, w4 = K( g4 ) * .125;
  gl_FragColor = vec4( ( g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4 ) / ( w0 + w1 + w2 + w3 + w4 ), 1. ); }`, { tA: V(null), uT: V(new THREE.Vector2()), uFirst: V(0) });
  const upMat = mk(/* glsl */`uniform sampler2D tA, tB; uniform vec2 uT; uniform float uMix; varying vec2 vUv;
vec3 S( float x, float y ) { return textureLod( tB, vUv + vec2( x, y ) * uT, 0. ).rgb; }
void main() { vec3 b = ( S( 0., 0. ) * 4. + ( S( -1., 0. ) + S( 1., 0. ) + S( 0., -1. ) + S( 0., 1. ) ) * 2. + S( -1., -1. ) + S( 1., -1. ) + S( -1., 1. ) + S( 1., 1. ) ) / 16.; gl_FragColor = vec4( mix( textureLod( tA, vUv, 0. ).rgb, b, uMix ), 1. ); }`, { tA: V(null), tB: V(null), uT: V(new THREE.Vector2()), uMix: V(.62) });
  // exposition (r) et mise au point (g) : une seule valeur, qui s'adapte lentement
  const expMat = mk(/* glsl */`uniform sampler2D tB, tE, tZ; uniform float uK, uKey; void main() { float s = 0., w = 0.; for ( int j = 0; j < 5; j ++ ) for ( int i = 0; i < 9; i ++ ) { vec2 u = ( vec2( i, j ) + .5 ) / vec2( 9., 5. ), e = u - vec2( .5, .42 ); float k = exp( - dot( e, e ) * 3. ); s += k * log( max( dot( textureLod( tB, u, 0. ).rgb, vec3( .2126, .7152, .0722 ) ), 1e-4 ) ); w += k; }
  float e = clamp( pow( uKey / exp( s / w ), .42 ), .72, 1.65 ), z = 1e9; for ( int i = 0; i < 9; i ++ ) z = min( z, abs( textureLod( tZ, vec2( .5 ) + ( vec2( i % 3, i / 3 ) - 1. ) * .02, 0. ).a ) ); vec2 o = texelFetch( tE, ivec2( 0 ), 0 ).rg; gl_FragColor = vec4( exp2( mix( log2( vec2( max( o.r, .01 ), max( o.g, .1 ) ) ), log2( vec2( e, clamp( z, .5, 4000. ) ) ), vec2( uK, min( uK * 4., 1. ) ) ) ), 0., 1. ); }`, { tB: V(null), tE: V(null), tZ: V(null), uK: V(1), uKey: V(.3) });
  // mode photo : leger flou d'objectif, collecte en spirale
  const dofMat = mk(/* glsl */`uniform sampler2D tA, tE; uniform vec2 uT; uniform float uMax; varying vec2 vUv; float coc( float z, float f ) { return clamp( max( abs( 1. / f - 1. / z ) - .012, 0. ) * 1.7, 0., 1. ) * uMax; }
void main() { float f = texelFetch( tE, ivec2( 0 ), 0 ).g; vec4 c = textureLod( tA, vUv, 0. ); c.a = abs( c.a ); float r0 = abs( coc( c.a, f ) ), w = 1.; vec3 s = c.rgb; for ( int i = 1; i < 44; i ++ ) { float r = sqrt( float( i ) / 44. ) * uMax, a = float( i ) * 2.3999632; vec4 q = textureLod( tA, vUv + vec2( cos( a ), sin( a ) ) * r * uT, 0. ); q.a = abs( q.a ); float k = q.a > c.a ? min( abs( coc( q.a, f ) ), r0 ) : abs( coc( q.a, f ) ); k = smoothstep( r - 1., r + 1., k ); s += min( q.rgb, vec3( 20. ) ) * k; w += k; } gl_FragColor = vec4( s / w, c.a ); }`, { tA: V(null), tE: V(null), uT: V(new THREE.Vector2()), uMax: V(8) });
  const finMat = mk(lin + /* glsl */`
uniform sampler2D tC, tB, tL, tE; uniform vec2 uT; uniform float uBloom, uNight, uSharp, uFrame, uCity; varying vec2 vUv;
#include <common>
vec3 T( vec2 o ) { vec3 c = min( textureLod( tC, vUv + o * uT, 0. ).rgb, vec3( 90. ) ); return c / ( 1. + max( c.r, max( c.g, c.b ) ) ); }
void main() {
  // nettete adaptative (RCAS) : limitee par le contraste local, donc sans lisere
  vec3 e = T( vec2( 0. ) ), a = T( vec2( 0., 1. ) ), b = T( vec2( 0., -1. ) ), l = T( vec2( -1., 0. ) ), r = T( vec2( 1., 0. ) ), mn = min( min( a, b ), min( l, r ) ), mx = max( max( a, b ), max( l, r ) );
  vec3 h0 = min( mn, e ) / ( 4. * mx + 1e-4 ), h1 = ( 1. - max( mx, e ) ) / ( 4. * mn - 4. - 1e-4 ); vec3 lb = max( - h0, h1 ); float lobe = max( -.1875, min( max( lb.r, max( lb.g, lb.b ) ), 0. ) ) * uSharp * step( 0., textureLod( tC, vUv, 0. ).a );   // pas de nettete sur les pixels tout juste decouverts
  vec3 c = max( ( ( a + b + l + r ) * lobe + e ) / ( 4. * lobe + 1. ), 0. ); c /= max( 1. - max( c.r, max( c.g, c.b ) ), .01 );
  if ( uCity > 0. ) { vec2 o = ( vUv - .5 ) * dot( vUv - .5, vUv - .5 ) * .011 * uCity; c.r = min( textureLod( tC, vUv + o, 0. ).r, 90. ); c.b = min( textureLod( tC, vUv - o, 0. ).b, 90. ); }   // optique de 2077 : franges colorees vers les bords
  if ( uBloom > 0. ) { vec3 bl = textureLod( tB, vUv, 0. ).rgb; c = mix( c, bl, uBloom ); }
  c *= texelFetch( tE, ivec2( 0 ), 0 ).r;
  // contraste local a grande echelle, tres mesure
  float L = max( dot( c, vec3( .2126, .7152, .0722 ) ), 1e-5 ), M = max( dot( textureLod( tL, vUv, 0. ).rgb, vec3( .2126, .7152, .0722 ) ) * texelFetch( tE, ivec2( 0 ), 0 ).r, 1e-5 ); c *= clamp( pow( L / M, .1 ), .86, 1.14 );
  L = dot( c, vec3( .2126, .7152, .0722 ) );
  c = max( mix( vec3( L ), c, 1.3 - .24 * uNight * ( 1. - smoothstep( .0, .12, L ) ) ), 0. ); c = .19 * pow( c / .19, vec3( 1.2 - .11 * uNight ) ) * 1.12;
  c *= mix( vec3( 1. ), vec3( .93, .99, 1.1 ), uNight * ( 1. - smoothstep( .02, .3, L ) ) );
  if ( uCity > 0. ) { float l2 = dot( c, vec3( .2126, .7152, .0722 ) ), sh = 1. - smoothstep( 0., .22, l2 ); c = max( mix( vec3( l2 ), c, 1. + .22 * uCity ), 0. ); c = mix( c, c * vec3( .78, 1.06, 1.03 ) + vec3( .0004, .0042, .0046 ), sh * uCity ); }   // ombres vert-bleu, neons francs
  vec2 q = vUv - .5; c *= 1. - ( .17 + .13 * uCity ) * smoothstep( .15, .75, dot( q, q ) * 1.6 );
  gl_FragColor = vec4( c, 1. );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float n = ign( gl_FragCoord.xy ), g = fract( sin( dot( gl_FragCoord.xy + fract( uFrame * .137 ) * 91., vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - .5, y = dot( gl_FragColor.rgb, vec3( .3, .6, .1 ) );
  gl_FragColor.rgb += ( n - .5 ) / 255. + g * .008 * ( 1. - y ) * smoothstep( 0., .15, y );
}`, { ...cam, tC: V(null), tB: V(null), tL: V(null), tE: V(null), uT: V(new THREE.Vector2()), uBloom: V(.05), uNight: V(0), uSharp: V(.5), uCity: V(0), uFrame }, { toneMapped: true });

  const rt = (w, h, o) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }), near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const prev = rt(8, 8); prev.texture.isTexture = false; shared.prev.dispose?.(); shared.prev = prev.texture;
  const expo = [rt(1, 1, near), rt(1, 1, near)]; let main, cmp, hz, ao = [], hist = [], dof = null, down = [], up = [], H = 0, E = 0, reset = 3, frame = 0; const size = new THREE.Vector2();
  // niveau de depart : environ 2,9 Mpx internes (high), 6 Mpx (ultra)
  const auto = () => { renderer.getDrawingBufferSize(size); const s = Math.sqrt((ultra ? 6e6 : 2.9e6) / (size.x * size.y)); return STEPS.reduce((a, b) => b <= s + .02 ? b : a, STEPS[0]); };
  let scale = +params.get('scale') || auto(), start = scale, sizeKey = '';
  const resizeIn = () => { const w = Math.round(size.x * scale), h = Math.round(size.y * scale); if (main && main.width === w && main.height === h) return; main?.depthTexture?.dispose(); [main, cmp, hz, ...ao].forEach(t => t?.dispose());
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); depth.minFilter = depth.magFilter = THREE.NearestFilter; main = rt(w, h, { depthBuffer: true, depthTexture: depth }); cmp = rt(w, h, near);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2); hz = rt(hw, hh, { format: THREE.RedFormat, type: THREE.FloatType, ...near }); ao = [0, 1].map(() => rt(hw, hh, near)); };
  const resize = () => { renderer.getDrawingBufferSize(size); const k = size.x + 'x' + size.y; if (k !== sizeKey) { if (sizeKey && !params.get('scale')) scale = start = auto(); sizeKey = k; [...hist, ...down, ...up, dof].forEach(t => t?.dispose()); dof = null;
      hist = [0, 1].map(() => rt(size.x, size.y)); prev.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2)); down = []; up = []; for (let i = 0; i < LEVELS; i++) { down.push(rt(size.x >> (i + 2), size.y >> (i + 2))); if (i < LEVELS - 1) up.push(rt(size.x >> (i + 2), size.y >> (i + 2))); } reset = 3; } resizeIn(); };
  resize(); ctx.events.addEventListener('resize', resize);
  const pass = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(qs, qc); };

  // --- resolution adaptative : temps GPU reel (requetes), descente rapide, remontee prudente, jamais pendant les captures automatiques
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), pend = [], T = { gpu: 0, n: 0 }, BUD = ultra ? 15 : 11.5; let hold = 90, over = 0, under = 0; const adapt = !params.get('scale') && params.get('adapt') !== '0' && (!navigator.webdriver || params.get('adapt') === '1');
  const poll = () => { while (pend.length && gl.getQueryParameter(pend[0], gl.QUERY_RESULT_AVAILABLE)) { const q = pend.shift(), ok = !gl.getParameter(ext.GPU_DISJOINT_EXT), ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); if (ok && ms > .1 && ms < 200) { T.gpu = T.n++ ? T.gpu + (ms - T.gpu) * .08 : ms; } } };
  // on ne descend que si des images sont reellement manquees (un GPU peu charge ralentit et fausse sa propre mesure) ; un cran qui vient d'echouer reste ferme une minute
  let avg = .0165, clock = 0; const shut = {};
  const tune = dt => { clock += dt; if (!adapt || document.visibilityState !== 'visible' || dt >= .1) return; avg += (dt - avg) * .04; if (hold > 0) { hold--; return; } const ms = ext && T.n > 20 ? T.gpu : avg * 700, i = STEPS.indexOf(scale), up1 = STEPS[i + 1]; if (i < 0) return;
    over = avg > .0186 && ms > BUD ? over + 1 : Math.max(0, over - 2); const pred = ms * (.4 + .6 * (up1 / scale) ** 2); under = up1 && !(shut[up1] > clock) && avg < .0176 && pred < (up1 <= start ? 15 : BUD * .8) ? under + 1 : Math.max(0, under - 3);
    if (over > 45 && i > 0) { shut[scale] = clock + 60; scale = STEPS[i - 1]; } else if (under > 300) scale = up1; else return; over = under = 0; hold = 90; avg = .0165; T.n = 0; resizeIn(); };

  const VP = new THREE.Matrix4(), PVP = new THREE.Matrix4(), IV = new THREE.Matrix4(), lastPos = new THREE.Vector3(1e9, 0, 0), lastQ = new THREE.Quaternion(), P0 = new THREE.Matrix4(), PI0 = new THREE.Matrix4(), sunV = new THREE.Vector3(); let still = 0;
  const render = dt => {
    if (ext) poll(); tune(dt); let query = null; if (ext && pend.length < 6 && (frame & 1)) { query = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, query); }
    renderer.info.autoReset = false; renderer.info.reset(); frame++; uFrame.value = frame % 64; const autoS = renderer.shadowMap.autoUpdate, w = main.width, h = main.height;
    camera.updateMatrixWorld(); const cy = Math.tan(camera.fov * Math.PI / 360) / camera.zoom; cam.uCam.value.set(cy * camera.aspect, cy, camera.near, camera.far);
    // decalage sous-pixel de la projection
    P0.copy(camera.projectionMatrix); PI0.copy(camera.projectionMatrixInverse); VP.multiplyMatrices(P0, camera.matrixWorldInverse); const n = Math.ceil(10 / (scale * scale)), jx = opts.taa ? halton(frame % n + 1, 2) - .5 : 0, jy = opts.taa ? halton(frame % n + 1, 3) - .5 : 0;
    camera.projectionMatrix.elements[8] -= 2 * jx / w; camera.projectionMatrix.elements[9] -= 2 * jy / h; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const mv = lastPos.distanceTo(camera.position), rot = 1 - Math.abs(lastQ.dot(camera.quaternion)); if (mv > 5) reset = Math.max(reset, 1); still = mv < 1e-4 && rot < 1e-9 ? Math.min(1, still + .1) : 0;
    PVP.toArray(skyG, PREV * 4); skyG[62 * 4] = prev.width; skyG[62 * 4 + 1] = prev.height; skyG[63 * 4] = Math.log2(scale) - (opts.taa ? .4 : 0); skyG[63 * 4 + 1] = frame % 64; skyG[5 * 4 + 3] = reset > 0 || params.get('ssr') === '0' ? 0 : 1;
    renderer.setRenderTarget(main); renderer.render(scene, camera); camera.projectionMatrix.copy(P0); camera.projectionMatrixInverse.copy(PI0);
    renderer.shadowMap.autoUpdate = false; const S = ctx.modules.sky?.state;
    hzMat.uniforms.tD.value = main.depthTexture; pass(hzMat, hz);
    if (opts.ao) { const u = aoMat.uniforms; u.tZ.value = hz.texture; u.tPrev.value = prev.texture; u.uRes.value.set(hz.width, hz.height); u.uAmb.value = S ? (S.ambient.r * .3 + S.ambient.g * .6 + S.ambient.b * .1) * .3183 + .004 : 1; pass(aoMat, ao[0]);
      const b = blurMat.uniforms; b.tZ.value = hz.texture; b.tA.value = ao[0].texture; b.uDir.value.set(1 / hz.width, 0); pass(blurMat, ao[1]); b.tA.value = ao[1].texture; b.uDir.value.set(0, 1 / hz.height); pass(blurMat, ao[0]); }
    { const u = cmpMat.uniforms; u.tC.value = main.texture; u.tD.value = main.depthTexture; u.tAO.value = ao[0].texture; u.tZ.value = hz.texture; u.uHalf.value.set(hz.width, hz.height); u.uAO.value = opts.ao ? 1 : 0; u.uCon.value = opts.contact && S ? .9 : 0; if (S) u.uSun.value.copy(sunV.copy(S.light).transformDirection(camera.matrixWorldInverse)); pass(cmpMat, cmp); }
    { const u = taaMat.uniforms; u.tC.value = cmp.texture; u.tH.value = hist[H].texture; u.uIn.value.set(w, h); u.uOut.value.copy(size); u.uJit.value.set(jx, jy); u.uRe.value.multiplyMatrices(PVP, IV.copy(camera.matrixWorld)); u.uReset.value = reset > 0 || !opts.taa ? 1 : 0; u.uStill.value = still; H = 1 - H; pass(taaMat, hist[H]); }
    if (reset > 0) reset--; PVP.copy(VP); lastPos.copy(camera.position); lastQ.copy(camera.quaternion);
    prevMat.uniforms.tH.value = hist[H].texture; pass(prevMat, prev);
    let src = prev; for (let i = 0; i < LEVELS; i++) { downMat.uniforms.tA.value = src.texture; downMat.uniforms.uT.value.set(1 / src.width, 1 / src.height); downMat.uniforms.uFirst.value = i ? 0 : 1; pass(downMat, down[i]); src = down[i]; }
    if (opts.bloom) for (let i = LEVELS - 2; i >= 0; i--) { upMat.uniforms.tA.value = down[i].texture; upMat.uniforms.tB.value = src.texture; upMat.uniforms.uT.value.set(1 / src.width, 1 / src.height); pass(upMat, up[i]); src = up[i]; }
    const night = ctx.time.night, x = expMat.uniforms; x.tB.value = down[LEVELS - 2].texture; x.tE.value = expo[E].texture; x.tZ.value = hist[H].texture; x.uK.value = frame < 12 ? 1 : 1 - Math.exp(-dt * 1.3); x.uKey.value = .27 * (1 - night) + .038 * night; E = 1 - E; pass(expMat, expo[E]);
    let out = hist[H]; if (opts.photo) { dof ||= rt(size.x, size.y); const u = dofMat.uniforms; u.tA.value = out.texture; u.tE.value = expo[E].texture; u.uT.value.set(1 / size.x, 1 / size.y); u.uMax.value = size.y / 210; pass(dofMat, dof); out = dof; }
    const f = finMat.uniforms; f.tC.value = out.texture; f.tB.value = src.texture; f.tL.value = down[3].texture; f.tE.value = expo[E].texture; f.uT.value.set(1 / size.x, 1 / size.y); f.uNight.value = night; f.uSharp.value = opts.sharp * (scale < .99 ? 1.25 : 1); const city = ctx.modules.sky?.city || 0; f.uCity.value = city; f.uBloom.value = opts.bloom ? .035 + .035 * night + .075 * city * night : 0;
    pass(finMat, null); renderer.shadowMap.autoUpdate = autoS; if (query) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(query); }
  };
  return { render, opts, resize, timing: T, get target() { return main; }, get scale() { return scale; }, setScale(s) { scale = s; resizeIn(); }, reset() { reset = 2; },
    /** flou d'objectif du mode photo */ setPhoto(on) { opts.photo = !!on; } };
}
