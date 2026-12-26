// Dome de ciel : atmosphere (tables 3D), soleil, lune, nuages, etoiles. Le meme shader sert au cubemap de reflets (ENV).
import * as THREE from 'three';
import { NS, NV, NA } from './sky-atmos.js';
import { cloudU, cloudMapGLSL } from './sky-clouds.js';
import { giU, giGLSL } from './sky-gi.js';

/** bruit fractal raccordable : R = grandes formes, G = details, B = fins filaments */
function noiseTexture() {
  const N = 256, out = new Uint8Array(N * N * 4); let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = (f0, oct, gain) => { const v = new Float32Array(N * N); let amp = 1;
    for (let o = 0, f = f0; o < oct; o++, f *= 2, amp *= gain) { const g = Float32Array.from({ length: f * f }, rnd);
      for (let y = 0; y < N; y++) { const fy = y / N * f, j = fy | 0, b = fy - j, sb = b * b * b * (b * (b * 6 - 15) + 10), j1 = (j + 1) % f; for (let x = 0; x < N; x++) { const fx = x / N * f, i = fx | 0, a = fx - i, sa = a * a * a * (a * (a * 6 - 15) + 10), i1 = (i + 1) % f; v[y * N + x] += amp * ((g[j * f + i] * (1 - sa) + g[j * f + i1] * sa) * (1 - sb) + (g[j1 * f + i] * (1 - sa) + g[j1 * f + i1] * sa) * sb); } } }
    let lo = 1e9, hi = -1e9; for (const x of v) { lo = Math.min(lo, x); hi = Math.max(hi, x); } return v.map(x => (x - lo) / (hi - lo)); };
  [layer(4, 5, .5), layer(16, 4, .6), layer(8, 5, .62)].forEach((l, c) => l.forEach((x, i) => { out[i * 4 + c] = x * 255; })); for (let i = 3; i < out.length; i += 4) out[i] = 255;
  const t = new THREE.DataTexture(out, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export function createDome(atmos, quality) {
  const u = {
    tA: { value: atmos.texA }, tB: { value: atmos.texB }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, 1, 0) }, uE: { value: new THREE.Vector2() }, uMoonK: { value: 0 },
    sunCol: { value: new THREE.Color() }, moonCol: { value: new THREE.Color() }, cloudSun: { value: new THREE.Color() }, cloudAmb: { value: new THREE.Color() }, cloudMoon: { value: new THREE.Color() }, night: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, wall: { value: new THREE.Color() },
    uNoise: { value: noiseTexture() }, uTime: { value: 0 }, uStars: { value: 0 }, uFog: { value: new THREE.Vector4() }, uEye: { value: new THREE.Vector3() }, uCloudK: { value: 1.45 }, uCity: { value: 0 }, ...cloudU };
  const common = /* glsl */`
precision highp sampler3D;
uniform sampler3D tA, tB; uniform vec3 sunDir, moonDir, sunCol, moonCol, cloudSun, cloudAmb, cloudMoon, night, ground, wall; uniform vec2 uE; uniform float uMoonK, uCloudK;
uniform float uCity; uniform sampler2D uNoise; uniform vec4 uFog; uniform float uTime; varying vec3 vDir;
${cloudMapGLSL}
vec3 city( vec3 d, float nb ) { float y = max( d.y, 0. ), q = atan( d.z, d.x ) + 1.787; q = atan( sin( q ), cos( q ) ); return vec3( .010, .034, .037 ) * ( .30 + 1.5 * exp( - y * 4.5 ) ) + ( vec3( .140, .056, .092 ) * exp( - q * q * 1.384 - y * 4.6 ) + vec3( .44, .225, .155 ) * exp( - q * q * 7.716 - y * 11. ) ) * ( .62 + 1.25 * nb ); }
vec3 skyHaze( vec3 d ) { return ground; }
float phM( float c ) { const float g = .78, g2 = g * g; return 3. / 25.1327412 * ( 1. - g2 ) * ( 1. + c * c ) / ( ( 2. + g2 ) * pow( 1. + g2 - 2. * g * c, 1.5 ) ); }
vec3 sky( vec3 d, vec3 l, float e ) {
  float w = sqrt( asin( clamp( d.y, 0., 1. ) ) / 1.5707963 ), ca = dot( d.xz, l.xz ) / max( length( d.xz ) * length( l.xz ), 1e-5 );
  vec3 p = ( vec3( e, w, acos( clamp( ca, -1., 1. ) ) / 3.1415927 ) * vec3( ${NS - 1}., ${NV - 1}., ${NA - 1}. ) + .5 ) / vec3( ${NS}., ${NV}., ${NA}. );
  return texture( tA, p ).rgb + texture( tB, p ).rgb * phM( min( dot( normalize( vec3( d.x, max( d.y, 0. ), d.z ) ), l ), 1. ) );
}
`;
  const frag = env => /* glsl */common + (env ? 'uniform vec3 uEye; uniform float uMix;' + giGLSL : '') + `
void main() {
  vec3 d = normalize( vDir ); float up = max( d.y, 0. ); vec3 q = normalize( vec3( d.x, max( d.y, .0015 ), d.z ) );
  float cs = dot( d, sunDir ), cm = dot( d, moonDir );
  vec3 c = sky( q, sunDir, uE.x ) + ( uMoonK > 0. ? sky( q, moonDir, uE.y ) * uMoonK : vec3( 0. ) ) + night * ( .55 + .9 * exp( - up * 9. ) );
  #ifndef ENV
    // disque lunaire avec mers et bord adouci
    if ( uMoonK > 0. && cm > .99985 ) {
      vec3 mx = normalize( cross( moonDir, vec3( 0., 1., 0. ) ) ), my = cross( mx, moonDir ); vec2 m = vec2( dot( d, mx ), dot( d, my ) ) / .0088; float r2 = dot( m, m );
      float sea = texture( uNoise, m * .11 + .31 ).r * .7 + texture( uNoise, m * .16 + .7 ).g * .35; float disc = 1. - smoothstep( .9, 1., r2 );
      c += moonCol * disc * mix( .42, 1.05, smoothstep( .35, .62, sea ) ) * ( .75 + .25 * sqrt( max( 0., 1. - r2 ) ) );
    }
    float r = acos( clamp( cs, -1., 1. ) ) / .0056;
    float disc = 1. - smoothstep( .88, 1.04, r );
    c += sunCol * ( disc * ( .55 + .45 * sqrt( max( 0., 1. - r * r ) ) ) + .012 * exp( - r * .32 ) + .0016 * exp( - r * .06 ) * vec3( 1., .97, .88 ) );
  #endif
  // nuages (carte de sky-clouds.js) : le voile de l'horizon les fond dans le ciel
  float nb = 0.;   // nuages eclaires par en dessous (halo de la ville)
  if ( d.y > .004 ) {
    vec4 m = cloudMap( d ); float a = m.b * smoothstep( .004, .05, d.y ); vec2 l = m.rg * m.rg;
    nb = a * ( .35 + .65 * l.g );
    if ( a > .001 ) {
      float ph = .16 + .34 * min( phM( cs ), 2.6 ) + .05 * ( 1. - cs ); vec3 cl = cloudSun * l.r * ph * uCloudK + cloudAmb * ( .1 + .82 * l.g ) + cloudMoon * l.r * ( .2 + .5 * min( phM( cm ), 3. ) );
      c = mix( c, cl, a );
    }
  }
  if ( uCity > 0. ) c = c * ( 1. - .55 * uCity ) + city( d, nb ) * uCity;
  // brouillard epais : le ciel s'y noie, plus clair vers le haut
  if ( uFog.w > 0. ) c = mix( c, uFog.rgb * ( .93 + .32 * smoothstep( -.05, .8, d.y ) ), 1. - exp( - uFog.w / ( up + .05 ) ) );
  // sous l'horizon : meme teinte que le brouillard, puis sol
  c = mix( c, ground, smoothstep( 0., -.35, d.y ) );
  #ifdef ENV
    // decor reel alentour (champ de hauteur) : facades, toits et arbres eclaires, sinon silhouette approximative
    if ( gReady > 0. ) { vec4 h; float tr = 1., tt, t = giMarch( uEye, d, .9, 1.15, 40, 420., h, tr, tt ); vec3 far = skyHaze( d );
      if ( t > 0. ) c = mix( far, giLit( uEye + d * t, d, h, false ), exp( - t / 1400. ) ); if ( tt > 0. ) c = mix( giLit( uEye + d * tt, d, h, true ), c, tr ); }
    else c = mix( wall, c, smoothstep( .06, .3, d.y + .05 * sin( atan( d.z, d.x ) * 9. ) ) );
    if ( uFog.w > 0. ) c = mix( c, uFog.rgb, .6 * min( uFog.w, 1. ) );
    c = min( c, vec3( 12. ) );
  #endif
  #ifdef ENV
    gl_FragColor = vec4( c, uMix );
  #else
    gl_FragColor = vec4( c, 1. );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  #endif
}`;
  const mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, fog: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1. ); gl_Position = p.xyww; gl_Position.z = p.w * .9999999; }', fragmentShader: frag(false) });
  const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 4), mat); dome.frustumCulled = false; dome.renderOrder = 900; dome.name = 'ciel'; dome.matrixAutoUpdate = false;
  const envMat = new THREE.ShaderMaterial({ uniforms: { ...u, ...giU, uMix: { value: 1 } }, transparent: true, defines: { ENV: 1 }, side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: frag(true) });
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.IcosahedronGeometry(10, 4), envMat));

  // Etoiles : magnitudes realistes (beaucoup de faibles), legere bande lactee, scintillement discret, masquees par les nuages
  const n = quality === 'low' ? 1500 : 3600, pos = new Float32Array(n * 3), col = new Float32Array(n * 4); let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, gp = new THREE.Vector3(.42, .55, .72).normalize(), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { do { v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); } while (v.lengthSq() > 1 || v.lengthSq() < .01 || (v.normalize(), rnd() > .35 + .65 * Math.exp(-((v.dot(gp) / .17) ** 2)))); v.toArray(pos, i * 3);
    const m = Math.pow(rnd(), 7), t = rnd(); col.set([.75 + .35 * t, .88 + .05 * t, 1.15 - .4 * t, .07 + m * 1.5], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4));
  const starMat = new THREE.ShaderMaterial({ uniforms: { uRot: { value: new THREE.Matrix3() }, uStars: u.uStars, ...cloudU, uTime: u.uTime, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec4 aCol; uniform mat3 uRot; uniform float uStars, uPx, uTime; varying vec3 vC; ${cloudMapGLSL}
void main() { vec3 d = uRot * position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * d * 10., 1. ); gl_Position = p.xyww; gl_Position.z = p.w * .9999998; float tw = 1. + .22 * sin( uTime * ( 2.5 + 4. * aCol.x ) + position.x * 90. ) * ( 1. - d.y );
 float s = uPx * ( 1.5 + 1.5 * min( aCol.w, 1. ) ); gl_PointSize = s; float ext = smoothstep( .0, .35, d.y );
 vC = aCol.rgb * aCol.w * uStars * tw * ext * ( d.y > .02 ? ( 1. - cloudMap( d ).b ) : 0. ); if ( uStars <= 0. || d.y < 0. ) gl_Position = vec4( 2., 2., 2., 1. ); }`,
    fragmentShader: 'varying vec3 vC; void main() { float r = length( gl_PointCoord - .5 ) * 2.; gl_FragColor = vec4( vC * smoothstep( 1., .15, r ), 1. );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
  const stars = new THREE.Points(g, starMat); stars.frustumCulled = false; stars.renderOrder = -10; stars.name = 'etoiles';
  return { dome, stars, envScene, envMat, u, starMat };
}
