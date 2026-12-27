// Nuages volumetriques : cumulus parcourus dans un bruit 3D de Perlin-Worley (calcule sur le GPU), cirrus fins au-dessus.
// Le resultat est une carte de l'hemisphere (projection equivalente, donc sans etirement au zenith) recalculee par tuiles ; le dome n'y lit que
// lumiere solaire recue, lumiere du ciel, opacite et distance : la couleur suit l'heure a chaque image. Deux cartes en fondu, decalees par le vent.
import * as THREE from 'three';
import { CLOUD_TILE, GN } from './sky-chunks.js';
const V = v => ({ value: v });
export const cloudU = { uCA: V(null), uCB: V(null), uCMix: V(0), uCAge: V(new THREE.Vector4()), uN3: V(null) };
export const BASE = 1250, WIND = new THREE.Vector2(6.5, 2.6), START = new THREE.Vector2(464, -2608);
/** lecture de la carte dans la direction d (d.y > 0) */
export const cloudMapGLSL = /* glsl */`
uniform sampler2D uCA, uCB; uniform float uCMix; uniform vec4 uCAge;
vec2 cMap( vec3 d ) { d.y = max( d.y, 0. ); return d.xz / max( length( d.xz ), 1e-5 ) * sqrt( max( 0., 1. - d.y ) ) * .4985 + .5; }
vec4 cloudMap( vec3 d ) {
  float t = 1. / max( d.y + .035, .035 ); vec3 a = normalize( vec3( d.x - uCAge.x / t, d.y, d.z - uCAge.y / t ) ), b = normalize( vec3( d.x - uCAge.z / t, d.y, d.z - uCAge.w / t ) );
  return mix( textureLod( uCA, cMap( a ), 0. ), textureLod( uCB, cMap( b ), 0. ), uCMix );
}`;
const fieldGLSL = /* glsl */`
precision highp sampler3D;
uniform sampler3D uN3; uniform float uCov, uThick; uniform vec2 uOff;
float cov( vec2 x ) { x += uOff; float a = textureLod( uN3, vec3( x / 15500., .37 ), 0. ).a, b = textureLod( uN3, vec3( x.yx / 5200., .81 ), 0. ).a; return clamp( uCov + ( a - .5 ) * 1.5 + ( b - .5 ) * .7, 0., 1. ); }
float dens( vec3 p, float c, bool fine ) {
  float h = ( p.y - ${BASE}. ) / uThick; if ( h < 0. || h > 1. || c < .02 ) return 0.;
  vec3 q = p; q.xz += uOff; q.x += h * 120.;
  float s = textureLod( uN3, q / vec3( 3900., 3300., 3900. ), 0. ).r * .74 + textureLod( uN3, q / 1450. + .6, 0. ).g * .4 - .06, top = mix( .22, 1., c * c ), pr = smoothstep( 0., .055, h ) * ( 1. - smoothstep( top * .35, top, h ) );
  float d = s * .62 + pr * .5 - 1.02 + c * .62; if ( d <= 0. || pr <= 0. ) return 0.; d = min( d * 3.6, 1. );
  if ( fine ) { float w = textureLod( uN3, q / 830. + .3, 0. ).g * .62 + textureLod( uN3, q / 290., 0. ).b * .38; w = mix( w, 1. - w, .25 * ( 1. - smoothstep( .05, .3, h ) ) ); d = d - ( 1. - w ) * .82 * ( 1. - d * .42 ); }
  return clamp( d, 0., 1. ) * mix( .55, 1.25, h );
}`;
export function createClouds(ctx, gi) {
  const { renderer } = ctx, { pass, mk } = gi, N = ctx.mini ? 64 : 96, low = ctx.quality === 'low', SZ = ctx.mini ? 512 : low ? 1024 : ctx.quality === 'ultra' ? 2560 : 2048, TILES = low ? 4 : 8;
  // --- bruit 3D raccordable
  const n3 = new THREE.WebGL3DRenderTarget(N, N, N, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); n3.texture.wrapS = n3.texture.wrapT = n3.texture.wrapR = THREE.RepeatWrapping;
  const nm = mk(/* glsl */`varying vec2 vUv; uniform float uZ;
vec3 h3( vec3 p, float f ) { p = mod( p, f ); uvec3 v = uvec3( p ) * uvec3( 1664525u, 1013904223u, 374761393u ) + uvec3( uint( f ) * 97u + 11u ); v += v.yzx * uvec3( 668265263u ); v ^= v >> 15u; v *= uvec3( 2246822519u, 3266489917u, 1274126177u ); v += v.zxy; v ^= v >> 13u; v *= 1597334677u; v ^= v >> 16u; return vec3( v >> 8u ) / 16777215.; }
float per( vec3 p, float f ) { p *= f; vec3 i = floor( p ), w = p - i, u = w * w * w * ( w * ( w * 6. - 15. ) + 10. ); float r = 0.; for ( int k = 0; k < 8; k ++ ) { vec3 o = vec3( k & 1, ( k >> 1 ) & 1, k >> 2 ), g = normalize( h3( i + o, f ) * 2. - 1. + 1e-4 ), m = mix( 1. - u, u, o ); r += dot( g, w - o ) * m.x * m.y * m.z; } return r; }
float wor( vec3 p, float f ) { p *= f; vec3 i = floor( p ), w = p - i; float d = 9.; for ( int z = -1; z < 2; z ++ ) for ( int y = -1; y < 2; y ++ ) for ( int x = -1; x < 2; x ++ ) { vec3 o = vec3( x, y, z ), r = o + h3( i + o, f ) - w; d = min( d, dot( r, r ) ); } return 1. - clamp( sqrt( d ), 0., 1. ); }
float wf( vec3 p, float f ) { return wor( p, f ) * .6 + wor( p, f * 2. ) * .27 + wor( p, f * 4. ) * .13; }
void main() { vec3 p = vec3( vUv, uZ ); float a = 0., w = .5; for ( float f = 4.; f < 65.; f *= 2. ) { a += per( p, f ) * w; w *= .5; } a = clamp( a * 1.25 + .5, 0., 1. ); float l = wf( p, 4. );
  gl_FragColor = vec4( clamp( ( mix( a, 1., .0 ) * .45 + l * .78 - .12 ), 0., 1. ), wf( p, 4. ), wf( p, 8. ), a ); }`, { uZ: V(0) });
  { const c = renderer.autoClear; renderer.autoClear = false; for (let z = 0; z < N; z++) { nm.uniforms.uZ.value = (z + .5) / N; gi.passLayer(nm, n3, z); } renderer.autoClear = c; }
  cloudU.uN3.value = n3.texture;
  // --- cartes
  const map = () => new THREE.WebGLRenderTarget(SZ, SZ, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), M = [map(), map(), map()].map(t => ({ t, off: new THREE.Vector2() }));
  const U = { uN3: cloudU.uN3, uCov: V(.35), uThick: V(1150), uOff: V(new THREE.Vector2()), uL: V(new THREE.Vector3(0, 1, 0)), uCi: V(.5), uRect: V(new THREE.Vector3()) };
  const mm = mk(fieldGLSL + /* glsl */`
uniform vec3 uL, uRect; uniform float uCi; varying vec2 vUv;
float path( float y, float h ) { const float R = 6.36e6; float s = R * y; return - s + sqrt( s * s + 2. * R * h + h * h ); }
float light( vec3 p ) { float o = 0., s = 26.; vec3 q = p; for ( int i = 0; i < 6; i ++ ) { q += uL * s; o += dens( q, cov( q.xz ), i < 2 ) * s; s *= 1.75; } return o; }
void main() {
  vec2 m = ( uRect.xy + vUv * uRect.z - .5 ) / .4985; float r2 = dot( m, m ); if ( r2 > 1.02 ) { gl_FragColor = vec4( 0. ); return; }
  float y = max( 1. - r2, .0 ), sx = sqrt( max( 0., 1. - y * y ) ); vec3 d = vec3( m / sqrt( max( r2, 1e-8 ) ) * sx, y ).xzy;
  float t0 = path( y, ${BASE}. ), t1 = min( path( y, ${BASE}. + uThick ), t0 + 9000. ), T = 1., S = 0., A = 0., Z = 0.; float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) );
  if ( t0 < 52000. ) {
    float dt = ( t1 - t0 ) / 76., t = t0 + dt * ( .3 + .4 * jit ); float drop = 0.;
    for ( int i = 0; i < 76; i ++ ) {
      vec3 p = d * t; p.y += dot( p.xz, p.xz ) / 1.272e7; float c = cov( p.xz ), x = dens( p, c, t0 < 30000. );
      if ( x > .004 ) {
        float h = ( p.y - ${BASE}. ) / uThick, e = .045 * x, a = 1. - exp( - e * dt ), o = light( p ) * .042;
        // diffusion multiple approchee : trois octaves de Beer, effet poudre leger
        float s = ( exp( - o ) * .62 + exp( - o * .28 ) * .28 + exp( - o * .07 ) * .13 ) * mix( 1., 1. - exp( - e * 160. - .25 ), .55 );
        S += T * a * s; A += T * a * mix( .42, 1., smoothstep( 0., .75, h ) ) * mix( 1., .72, x ); Z += T * a * t; T *= 1. - a; if ( T < .012 ) break;
      }
      t += dt;
    }
  }
  float a = 1. - T; vec4 o = a > .002 ? vec4( S / a, A / a, a, Z / a ) : vec4( .6, .8, 0., t0 );
  o.b *= exp( - max( 0., o.a - 6000. ) / 26000. );
  // cirrus a 8,5 km : fibres deformees, isotropes au zenith
  float tc = path( y, 8500. ); vec2 q = d.xz * tc + uOff * 1.8; vec2 wv = vec2( textureLod( uN3, vec3( q / 190000., .15 ), 0. ).a, textureLod( uN3, vec3( q / 170000. + .4, .65 ), 0. ).a ) - .5; q += wv * 26000.;
  vec2 f = vec2( dot( q, vec2( .83, .56 ) ), dot( q, vec2( -.56, .83 ) ) ); float n0 = textureLod( uN3, vec3( q / 47000., .22 ), 0. ).a, n1 = textureLod( uN3, vec3( f / vec2( 41000., 9500. ), .7 ), 0. ).a, n2 = textureLod( uN3, vec3( f / vec2( 15000., 2300. ), .4 ), 0. ).a, n3 = textureLod( uN3, vec3( f / vec2( 5200., 700. ), .55 ), 0. ).a;
  float ci = smoothstep( .47, .8, n0 ) * smoothstep( .34, .74, n1 * .62 + n2 * .38 ) * ( .28 + .9 * n2 * ( .55 + .9 * n3 ) ) * uCi * exp( - tc / 70000. );
  float ac = ci * ( 1. - o.b ), at = o.b + ac; o = vec4( at > .002 ? ( o.rg * o.b + vec2( .55, 1. ) * ac ) / at : vec2( .55, 1. ), at, o.a );
  gl_FragColor = vec4( sqrt( clamp( o.rg, 0., 1. ) ), o.b, clamp( o.a / 60000., 0., 1. ) );
}`, U);
  const sm = mk(fieldGLSL + /* glsl */`uniform vec3 uL; varying vec2 vUv;
void main() { vec2 x = ( ( vUv * ${GN}. - 1. ) / ${GN - 2}. - .5 ) * ${CLOUD_TILE}.; vec3 l = normalize( vec3( uL.x, max( uL.y, .16 ), uL.z ) ), p = vec3( x.x, 40., x.y ); float o = 0., t0 = ( ${BASE}. - 40. ) / l.y, dt = uThick / l.y / 7.;
  for ( int i = 0; i < 7; i ++ ) { vec3 q = p + l * ( t0 + dt * ( float( i ) + .5 ) ); o += dens( q, cov( q.xz ), false ); } gl_FragColor = vec4( exp( - o * min( dt, 420. ) * .012 ) ); }`, U, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, transparent: true });
  let cur = 0, tile = 0, frame = 0, mix = 1, primed = 0; const off = new THREE.Vector2(), age = cloudU.uCAge.value;
  const put = n => { const m = M[cur]; if (n === 0) m.off.copy(off); U.uOff.value.copy(m.off); const s = SZ / TILES; U.uRect.value.set((n % TILES) / TILES, ((n / TILES) | 0) / TILES, 1 / TILES); pass(mm, m.t, [(n % TILES) * s, ((n / TILES) | 0) * s, s, s]); };
  const bind = () => { cloudU.uCA.value = M[(cur + 1) % 3].t.texture; cloudU.uCB.value = M[(cur + 2) % 3].t.texture; };
  const shadow = a => { sm.blendAlpha = a; U.uOff.value.copy(off); gi.cloudTile(sm); };
  const all = () => { for (let k = 0; k < 2; k++) { for (let n = 0; n < TILES * TILES; n++) put(n); cur = (cur + 1) % 3; } bind(); mix = 1; tile = 0; shadow(1); primed = 1; };
  /** time : horloge du vent (s) ; dir : astre qui eclaire */
  const update = (time, dir, fast) => {
    off.set(START.x + WIND.x * time, START.y + WIND.y * time); U.uL.value.copy(dir).setY(Math.max(dir.y, .03)).normalize(); frame++;
    if (!primed) all();
    if (fast || !(frame & 1)) { put(tile++); if (tile === TILES * TILES) { tile = 0; cur = (cur + 1) % 3; bind(); } mix = (tile || (primed === 1 ? TILES * TILES : 0)) / (TILES * TILES); if (tile) primed = 2; }   // le fondu suit l'avancement de la carte suivante
    cloudU.uCMix.value = mix; const a = M[(cur + 1) % 3].off, b = M[(cur + 2) % 3].off; age.set((off.x - a.x), (off.y - a.y), (off.x - b.x), (off.y - b.y)).multiplyScalar(-1 / BASE);
    if (!low) shadow(.09);   // en fondu : au soleil bas les ombres balaient vite le sol
  };
  return { update, uniforms: U, reset() { primed = 0; }, maps: M };
}
