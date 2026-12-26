// Matieres du sol : 13 couches de 2048 px (public/tex/ground_<nom>_c|h|n.webp, voir pipeline/ground_detail.py), assemblees et compressees par le GPU au chargement.
//   tA = albedo (gamma 2) + relief, blocs BC3 ; tN = normale xy, blocs BC5. 145 Mo au lieu de 580. Sans ces formats : RGBA8 en 1024 px.
import * as THREE from 'three';
import { jetable } from '../core/lite.js';
export const LAYERS = ['enrobe', 'fissure', 'fin', 'sable', 'galets', 'herbe', 'paves', 'pierre', 'bois', 'brique', 'moellon', 'feuilles', 'fonte'];
const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p*2. - 1., 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
// couleur + relief
const MERGE = HEAD + `uniform sampler2D a, b; uniform float s; out vec4 o; void main(){ vec2 u = gl_FragCoord.xy/s; o = vec4(texture(a, u).rgb, texture(b, u).r); }`;
// normale depuis le relief (derivee lissee 5 x 3, raccordable), ou lue dans la carte fournie (nx au-dessus de ny)
const NORMAL = HEAD + `uniform sampler2D a, b; uniform float s, k, m; out vec4 o; float H(vec2 u){ return texture(b, u).r; }
void main(){ vec2 u = gl_FragCoord.xy/s, e = vec2(1./s, 0.); if (m > .5) { u.y = clamp(fract(u.y), .0002, .9998)*.5; o = vec4(texture(a, u).r, texture(a, u + vec2(0., .5)).r, 0., 1.); return; }
  vec2 g = vec2(0.); for (int i = -1; i <= 1; i++) { float w = i == 0 ? .5 : .25; vec2 q = float(i)*e.yx, r = float(i)*e.xy; g.x += w*(H(u + e + q) - H(u - e + q))*.75; g.y += w*(H(u + e.yx + r) - H(u - e.yx + r))*.75; }
  g *= k*.5*1.333; o = vec4(.5 - .5*g/sqrt(1. + dot(g, g)), 0., 1.); }`;
const BLOCK = `uniform sampler2D a; uniform int lod; out uvec4 o;
uvec2 one(float v[16]){ float hi = 0., lo = 1.; for (int i = 0; i < 16; i++) { hi = max(hi, v[i]); lo = min(lo, v[i]); } uint A = uint(hi*255. + .5), B = uint(lo*255. + .5); if (A == B) return uvec2(A | (B << 8), 0u);
  uvec2 r = uvec2(A | (B << 8), 0u); float h = float(A)/255., d = 7./max(h - float(B)/255., 1e-5);
  for (int i = 0; i < 16; i++) { uint t = uint(clamp((h - v[i])*d + .5, 0., 7.)), c = t == 0u ? 0u : t == 7u ? 1u : t + 1u; int s = 16 + 3*i; if (s < 32) { r.x |= c << s; if (s > 29) r.y |= c >> (32 - s); } else r.y |= c << (s - 32); } return r; }
uint pack5(vec3 c){ uvec3 q = uvec3(c*vec3(31., 63., 31.) + .5); return (q.r << 11) | (q.g << 5) | q.b; } vec3 unpack5(uint p){ return vec3(float(p >> 11), float((p >> 5) & 63u), float(p & 31u))/vec3(31., 63., 31.); }
uvec2 col(vec3 c[16]){ vec3 lo = vec3(1.), hi = vec3(0.), m = vec3(0.); for (int i = 0; i < 16; i++) { lo = min(lo, c[i]); hi = max(hi, c[i]); m += c[i]/16.; } vec2 cv = vec2(0.); for (int i = 0; i < 16; i++) { vec3 d = c[i] - m; cv += d.g*d.rb; }
  if (cv.x < 0.) { float t = lo.r; lo.r = hi.r; hi.r = t; } if (cv.y < 0.) { float t = lo.b; lo.b = hi.b; hi.b = t; } vec3 ins = (hi - lo)/20.; hi -= ins; lo += ins; uint A = pack5(hi), B = pack5(lo); if (A < B) { uint t = A; A = B; B = t; } uvec2 r = uvec2(A | (B << 16), 0u); if (A == B) return r;
  vec3 p = unpack5(B), d = unpack5(A) - p; d /= max(dot(d, d), 1e-6); for (int i = 0; i < 16; i++) { int t = int(clamp(dot(c[i] - p, d)*3. + .5, 0., 3.)); r.y |= (t == 3 ? 0u : t == 2 ? 2u : t == 1 ? 3u : 1u) << (2*i); } return r; }
`;
const FETCH = `ivec2 z = textureSize(a, lod), b = ivec2(gl_FragCoord.xy)*4; for (int i = 0; i < 16; i++) { vec4 t = texelFetch(a, min(b + ivec2(i & 3, i >> 2), z - 1), lod); `;
const BC3 = HEAD + BLOCK + `void main(){ vec3 c[16]; float h[16]; ${FETCH} c[i] = t.rgb; h[i] = t.a; } o = uvec4(one(h), col(c)); }`, BC5 = HEAD + BLOCK + `void main(){ float x[16], y[16]; ${FETCH} x[i] = t.r; y[i] = t.g; } o = uvec4(one(x), one(y)); }`;
/** renvoie { tA, tN, info: Float32Array (1/tuile, profondeur m, moyenne, relief moyen) par couche } ; image(nom, repli) charge une image, meta : ground_layers.json */
export async function buildLayers(renderer, image, meta, low, aniso, taille) {
  const gl = renderer.getContext(), n = LAYERS.length, s3 = gl.getExtension('WEBGL_compressed_texture_s3tc'), rg = gl.getExtension('EXT_texture_compression_rgtc'), bc = !!(s3 && rg), S = taille || (low || !bc ? 1024 : 2048), lv = Math.log2(S) + 1, info = new Float32Array(n * 4), rgb = new Float32Array(n * 3);
  const prog = f => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error('ground_tex ' + gl.getShaderInfoLog(h)); gl.attachShader(p, h); gl.deleteShader(h); } gl.linkProgram(p); return { p, u: k => gl.getUniformLocation(p, k) }; };
  const arr = f => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, f, S, S, n); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D_ARRAY, e.TEXTURE_MAX_ANISOTROPY_EXT, aniso); return t; };
  while (gl.getError()) { /* erreurs laissees par d'autres */ }
  const files = LAYERS.map(k => Promise.all([image(`ground_${k}_c.webp`, [110, 108, 104]), image(`ground_${k}_h.webp`, [128, 128, 128]), meta[k]?.n ? image(`ground_${k}_n.webp`, [128, 128, 128]) : null]));
  let F = null, A = null, N = null;
  const begin = () => { gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0); for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ALIGNMENT, 4]]) gl.pixelStorei(k, v); };
  const tex2 = (f, w, h, l) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, l, f, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, l > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST); if (l === 1) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
  const load = (im, f, e) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, f, e, gl.UNSIGNED_BYTE, im); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); return t; };
  for (let i = 0; i < n; i++) {
    const [c, h, m] = await files[i], M = meta[LAYERS[i]] || { tile: 2, depth: .005, mean: .16, hmean: .5 }; info.set([1 / M.tile, M.depth, M.mean, M.hmean], i * 4); rgb.set(M.rgb || [M.mean, M.mean, M.mean], i * 3); begin();
    if (!F) { F = { merge: prog(MERGE), normal: prog(NORMAL), bc3: bc && prog(BC3), bc5: bc && prog(BC5), fb: gl.createFramebuffer(), va: gl.createVertexArray(), work: tex2(gl.RGBA8, S, S, lv), blk: bc && tex2(gl.RGBA32UI, S / 4, S / 4, 1), pbo: gl.createBuffer() }; if (bc) { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, F.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, S * S, gl.STREAM_COPY); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } A = arr(bc ? s3.COMPRESSED_RGBA_S3TC_DXT5_EXT : gl.RGBA8); N = arr(bc ? rg.COMPRESSED_RED_GREEN_RGTC2_EXT : gl.RGBA8); }
    gl.bindVertexArray(F.va); const C = load(c, gl.RGBA8, gl.RGBA), Hh = load(h, gl.R8, gl.RED), Q = m && load(m, gl.R8, gl.RED); for (const t of [C, Hh]) { gl.bindTexture(gl.TEXTURE_2D, t); } gl.bindFramebuffer(gl.FRAMEBUFFER, F.fb);
    const pass = (P, a, b, dst, set) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, F.work, 0); gl.viewport(0, 0, S, S); gl.useProgram(P.p); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a); gl.uniform1i(P.u('a'), 0); gl.uniform1i(P.u('b'), 1); gl.uniform1f(P.u('s'), S); set?.(P); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!bc) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, dst); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 0, 0, S, S); return; }
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, F.blk, 0); gl.bindTexture(gl.TEXTURE_2D, F.work); gl.generateMipmap(gl.TEXTURE_2D); const E = dst === A ? F.bc3 : F.bc5, f = dst === A ? s3.COMPRESSED_RGBA_S3TC_DXT5_EXT : rg.COMPRESSED_RED_GREEN_RGTC2_EXT; gl.useProgram(E.p); gl.uniform1i(E.u('a'), 0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, dst);
      for (let l = 0; l < lv; l++) { const w = S >> l, k = Math.max(1, w >> 2); gl.viewport(0, 0, k, k); gl.uniform1i(E.u('lod'), l); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, F.pbo); gl.readPixels(0, 0, k, k, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, F.pbo); gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, i, w, w, 1, f, k * k * 16, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); } };
    pass(F.merge, C, Hh, A); pass(F.normal, Q || Hh, Hh, N, P => { gl.uniform1f(P.u('k'), M.depth * S / M.tile); gl.uniform1f(P.u('m'), Q ? 1 : 0); });
    for (const t of [C, Hh, Q]) if (t) gl.deleteTexture(t); for (const b of [c, h, m]) b?.close?.(); renderer.resetState();
  }
  begin(); if (!bc) for (const t of [A, N]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  gl.deleteTexture(F.work); if (F.blk) gl.deleteTexture(F.blk); gl.deleteFramebuffer(F.fb); gl.deleteBuffer(F.pbo); gl.deleteVertexArray(F.va); for (const p of [F.merge, F.normal, F.bc3, F.bc5]) if (p) gl.deleteProgram(p.p); const err = gl.getError(); if (err) console.error('[ground] textures, erreur GL', err); renderer.resetState();
  const wrap = t => { const x = new THREE.ExternalTexture(t); x.isDataArrayTexture = true; return x; }; return { tA: wrap(A), tN: wrap(N), info, rgb, bc, size: S };
}
/** trames : 9 images grises empilees -> tableau RGBA de 3 couches (vagues, nuages, distances) */
export function buildNoise(img, aniso) { const n = img.height / 9 | 0, c = new OffscreenCanvas(n, n * 9), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, n, n * 9).data, o = new Uint8Array(n * n * 12), k = n * n; for (let l = 0; l < 3; l++) for (let j = 0; j < 3; j++) for (let i = 0, a = (l * 3 + j) * k * 4, b = l * k * 4 + j; i < k; i++, a += 4, b += 4) { o[b] = d[a]; if (!j) o[b + 3] = 255; }
  const t = jetable(new THREE.DataArrayTexture(o, n, n, 3)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; }
