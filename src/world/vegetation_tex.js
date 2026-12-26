// Planches de feuillage et ecorces : WebP -> tableaux de textures, comprimes en BC3 par le GPU au chargement (4 fois moins de memoire et de bande passante).
// Mipmaps a couverture constante (vegetation_planches.json) : le feuillage ne maigrit pas et ne scintille pas au loin.
import * as THREE from 'three';
export { rng } from './vegetation_grow.js';
const VS = `#version 300 es
void main() { vec2 p = vec2( gl_VertexID & 1, gl_VertexID >> 1 ) * 4. - 1.; gl_Position = vec4( p, 0., 1. ); }`;
// reduction 2x en lumiere lineaire, couleur ponderee par la couverture
const DOWN = `#version 300 es
precision highp float; uniform sampler2D t; out vec4 o; void main() { ivec2 p = ivec2( gl_FragCoord.xy ) * 2; vec4 s = vec4( 0. ); float w = 0., a = 0.;
for ( int i = 0; i < 4; i ++ ) { vec4 c = texelFetch( t, p + ivec2( i & 1, i >> 1 ), 0 ); float k = c.a + .02; s.rgb += c.rgb * c.rgb * k; w += k; a += c.a; } o = vec4( sqrt( s.rgb / w ), a * .25 ); }`;
// BC3 : axe principal des 16 couleurs, extremites 565 ; alpha sur 8 niveaux
const BC3 = `#version 300 es
precision highp float; precision highp int; uniform sampler2D t; uniform vec4 k; uniform float flip; out uvec4 o;
uint q565( vec3 c ) { uvec3 q = uvec3( clamp( c, 0., 1. ) * vec3( 31., 63., 31. ) + .5 ); return ( q.r << 11 ) | ( q.g << 5 ) | q.b; }
vec3 u565( uint q ) { return vec3( float( q >> 11 ) / 31., float( ( q >> 5 ) & 63u ) / 63., float( q & 31u ) / 31. ); }
void main() {
  ivec2 sz = textureSize( t, 0 ), b = ivec2( gl_FragCoord.xy ) * 4; vec4 c[ 16 ]; vec3 m = vec3( 0. ); float a0 = 0., a1 = 1.;
  for ( int i = 0; i < 16; i ++ ) { ivec2 p = min( b + ivec2( i & 3, i >> 2 ), sz - 1 ); float s = p.y * 2 < sz.y ? ( p.x * 2 < sz.x ? k.x : k.y ) : ( p.x * 2 < sz.x ? k.z : k.w ); if ( flip > .5 ) p.y = sz.y - 1 - p.y; c[ i ] = texelFetch( t, p, 0 ); c[ i ].a = min( c[ i ].a * s, 1. ); m += c[ i ].rgb; a0 = max( a0, c[ i ].a ); a1 = min( a1, c[ i ].a ); }
  m /= 16.; vec3 x = vec3( 0. ), y = vec3( 0. ); for ( int i = 0; i < 16; i ++ ) { vec3 d = c[ i ].rgb - m; x += d * d; y += vec3( d.r * d.g, d.g * d.b, d.r * d.b ); }
  vec3 v = vec3( .6, .7, .4 ); for ( int i = 0; i < 5; i ++ ) { v = vec3( x.r * v.r + y.x * v.g + y.z * v.b, y.x * v.r + x.g * v.g + y.y * v.b, y.z * v.r + y.y * v.g + x.b * v.b ); v /= max( max( abs( v.r ), abs( v.g ) ), max( abs( v.b ), 1e-6 ) ); } v = normalize( v + 1e-6 );
  float lo = 1e3, hi = -1e3; for ( int i = 0; i < 16; i ++ ) { float d = dot( c[ i ].rgb - m, v ); lo = min( lo, d ); hi = max( hi, d ); } float e = ( hi - lo ) * .04; uint q0 = q565( m + v * ( hi - e ) ), q1 = q565( m + v * ( lo + e ) ); if ( q0 < q1 ) { uint z = q0; q0 = q1; q1 = z; }
  vec3 e0 = u565( q0 ), e1 = u565( q1 ), d = e1 - e0; float dd = max( dot( d, d ), 1e-9 ); uint ci = 0u, al = 0u, ah = 0u, A0 = uint( a0 * 255. + .5 ), A1 = uint( a1 * 255. + .5 );
  for ( int i = 0; i < 16; i ++ ) {
    if ( q0 != q1 ) { int j = int( clamp( dot( c[ i ].rgb - e0, d ) / dd, 0., 1. ) * 3. + .5 ); ci |= ( j == 0 ? 0u : j == 1 ? 2u : j == 2 ? 3u : 1u ) << uint( 2 * i ); }
    if ( A0 != A1 ) { int j = int( clamp( ( float( A0 ) / 255. - c[ i ].a ) / ( float( A0 - A1 ) / 255. ), 0., 1. ) * 7. + .5 ); uint w = j == 0 ? 0u : j == 7 ? 1u : uint( j + 1 ); int s = 3 * i; if ( s < 32 ) { al |= w << uint( s ); if ( s > 29 ) ah |= w >> uint( 32 - s ); } else ah |= w << uint( s - 32 ); }
  }
  o = uvec4( A0 | ( A1 << 8 ) | ( al << 16 ), ( al >> 16 ) | ( ah << 16 ), q0 | ( q1 << 16 ), ci );
}`;
// mosaique grise 2 x 2 -> RVBA
const MOSA = `#version 300 es
precision highp float; uniform sampler2D t; uniform float flip; uniform int n; out vec4 o; void main() { ivec2 z = textureSize( t, 0 ) / 2, p = ivec2( gl_FragCoord.xy ) * n; p.y = z.y - 1 - p.y; vec4 r = vec4( 0. ); for ( int j = 0; j < n; j ++ ) for ( int i = 0; i < n; i ++ ) { ivec2 q = p + ivec2( i, - j ); r += vec4( texelFetch( t, q, 0 ).r, texelFetch( t, q + ivec2( z.x, 0 ), 0 ).r, texelFetch( t, q + ivec2( 0, z.y ), 0 ).r, texelFetch( t, q + z, 0 ).r ); } o = r / float( n * n ); }`;
const COPY = `#version 300 es
precision highp float; uniform sampler2D t; uniform float flip; uniform vec4 k; out vec4 o; void main() { ivec2 sz = textureSize( t, 0 ), p = ivec2( gl_FragCoord.xy ); float s = p.y * 2 < sz.y ? ( p.x * 2 < sz.x ? k.x : k.y ) : ( p.x * 2 < sz.x ? k.z : k.w ); if ( flip > .5 ) p.y = sz.y - 1 - p.y; o = texelFetch( t, p, 0 ); o.a = min( o.a * s, 1. ); }`;
/** atelier GPU : programmes et tampons partages (planches, ecorces, imposteurs) */
export function gpuTools(renderer) {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_compressed_texture_s3tc'), srgb = gl.getExtension('WEBGL_compressed_texture_s3tc_srgb'), bc = !!(ext && srgb), progs = {}, vao = gl.createVertexArray(), fb = gl.createFramebuffer(), scratch = new Map(), pbo = gl.createBuffer();
  const prog = (k, fs) => { if (progs[k]) return progs[k]; const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error('[vegetation] ' + k + ' ' + gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); return progs[k] = p; };
  const tex2 = (w, h, f, slot) => { const key = [w, h, f, slot].join(); let t = scratch.get(key); if (!t) { t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); scratch.set(key, t); } return t; };
  const draw = (k, fs, src, w, h, attach, uni = {}) => { const p = prog(k, fs); gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(gl.getUniformLocation(p, 't'), 0); if (uni.k) gl.uniform4fv(gl.getUniformLocation(p, 'k'), uni.k); if ('flip' in uni) gl.uniform1f(gl.getUniformLocation(p, 'flip'), uni.flip); if (uni.n) gl.uniform1i(gl.getUniformLocation(p, 'n'), uni.n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); attach(); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const to2 = t => () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0), toL = (t, l, z) => () => gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, l, z);
  const begin = () => { renderer.resetState(); gl.bindVertexArray(vao); for (const c of [gl.DEPTH_TEST, gl.BLEND, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(c); gl.colorMask(true, true, true, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); };
  const end = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); gl.bindVertexArray(null); renderer.resetState(); };
  const array = (w, h, n, levels, format, wrap, aniso) => { const t = gl.createTexture(), T = gl.TEXTURE_2D_ARRAY; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, t); gl.texStorage3D(T, levels, format, w, h, n); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap); const a = gl.getExtension('EXT_texture_filter_anisotropic'); if (a && aniso > 1) gl.texParameterf(T, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); return t; };
  const wrapTex = raw => { const e = new THREE.ExternalTexture(raw); e.isArrayTexture = true; return e; };
  /** encode une image RVBA8 (couleur en gamma) dans la couche z d'un tableau couleur, mipmaps compris. scale(niveau) -> 4 echelles d'alpha */
  const encode = (dst, z, src, w, h, levels, scale, flip) => { let cur = src; for (let l = 0; l < levels; l++) { const W = w >> l, H = h >> l; if (l) { const t = tex2(W, H, gl.RGBA8, 'mip'); draw('down', DOWN, cur, W, H, to2(t)); cur = t; } const u = { k: scale(l), flip: flip ? 1 : 0 };
    if (!bc) { draw('copy', COPY, cur, W, H, toL(dst, l, z), u); continue; } const bw = Math.max(1, W >> 2), bh = Math.max(1, H >> 2), t = tex2(bw, bh, gl.RGBA32UI, 'bc'); draw('bc3', BC3, cur, bw, bh, to2(t), u);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, bw * bh * 16, gl.STREAM_COPY); gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, pbo); gl.bindTexture(gl.TEXTURE_2D_ARRAY, dst); gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, z, W, H, 1, srgb.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT, bw * bh * 16, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); } };
  const colorArray = (w, h, n, levels, wrap, aniso) => array(w, h, n, levels, bc ? srgb.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT : gl.RGBA8, wrap, aniso);
  const upload = im => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, im.width, im.height); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, im); for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST); return t; };
  const free = () => { for (const t of scratch.values()) gl.deleteTexture(t); scratch.clear(); };
  return { gl, bc, begin, end, array, colorArray, encode, upload, draw, toL, wrapTex, free };
}
const bitmap = async url => { const r = await fetch(url); if (!r.ok) throw new Error(r.status + ' ' + url); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); };
const pool = async (list, n, f) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await f(list[i], i++); })); };
/** remplit progressivement les tableaux : couleur (w x h), vecteurs (w/2 x h/2) */
export async function loadSheets(G, base, names, W, H, { half = false, saut = half ? 1 : 0, wrap = 'CLAMP_TO_EDGE', aniso = 4, scales = null } = {}) {
  const { gl } = G, sk = half ? 2 : 1, w = W / sk, h = H / sk, lv = Math.log2(Math.min(w, h)) - 2 | 0, lb = Math.min(lv, Math.log2(Math.min(w, h) / 2) - 1 | 0); G.begin(); const A = G.colorArray(w, h, names.length, lv, gl[wrap], aniso), B = G.array(w / 2, h / 2, names.length, lb, gl.RGBA8, gl[wrap], Math.min(aniso, 2)); G.end();
  let bad = 0; await pool(names, 6, async (n, z) => { try { const [a, b] = await Promise.all([bitmap(`${base}vegetation_${n}_a.webp`), bitmap(`${base}vegetation_${n}_b.webp`)]), sc = n === 'flore' ? null : scales?.[n], sl = l => { const q = l + saut; return sc && q ? sc.map(r => Math.pow(r[Math.min(q, r.length) - 1], /pin|cedre/.test(n) ? 0 : /cypres|thuya/.test(n) ? .25 : /ramilles/.test(n) ? .45 : .6)) : [1, 1, 1, 1]; };
    G.begin(); const ta = G.upload(a), tb = G.upload(b); if (half) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST); G.draw('down', DOWN, ta, w, h, () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)); G.encode(A, z, t, w, h, lv, sl, true); gl.deleteTexture(t); } else G.encode(A, z, ta, w, h, lv, sl, true);
    G.draw('mosa', MOSA, tb, w / 2, h / 2, G.toL(B, 0, z), { n: b.width / w }); gl.deleteTexture(ta); gl.deleteTexture(tb); a.close(); b.close(); G.end(); } catch (e) { bad++; console.warn('[vegetation] planche', n, e.message); } });
  G.begin(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, B); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); G.free(); G.end();
  return { A: G.wrapTex(A), B: G.wrapTex(B), bad, bytes: names.length * w * h * 1.33 * (G.bc ? 1 : 4) + names.length * w * h * 1.33 };
}
