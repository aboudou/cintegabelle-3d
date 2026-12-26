// Eclairage indirect en exterieur : champ de hauteur du bourg (batiments, pont, arbres, terrain) parcouru sur le GPU.
//  - tH (1 m) : r toit, g cime, a sol ; tA : teinte des murs ; tS (2 m) : altitude a partir de laquelle un point est au soleil (balayage par doublement)
//  - deux grilles de sondes (2 m autour du promeneur, 8 m sur tout le bourg) : ciel visible oriente + lumiere rebondie, recalculees par tranches quand l'heure change
//  - les memes fonctions donnent aux reflets les vraies silhouettes et facades alentour (sky-dome.js)
import * as THREE from 'three';
import { skyG, shared, GN, GL, GI_STEP1, CLOUD_TILE } from './sky-chunks.js';
const HM = 2048, SM = 1024, HALF = 1024, V = v => ({ value: v });
const VS = 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 0., 1. ); }';
export const giU = { tH: V(null), tAlb: V(null), tS: V(null), gSun: V(new THREE.Vector3()), gSunCol: V(new THREE.Color()), gSky: V(new THREE.Color()), gReady: V(0) };
export const giGLSL = /* glsl */`
uniform highp sampler2D tH, tAlb, tS; uniform vec3 gSun, gSunCol, gSky; uniform float gReady;
vec4 giH( vec2 p ) { return textureLod( tH, p / ${2 * HALF}. + .5, 0. ); }
/** lumiere renvoyee par le point p du decor (mur, toit ou sol) vers le rayon d */
vec3 giLit( vec3 p, vec3 d, vec4 h, bool tree ) {
  vec2 q = p.xz; float x = 1.4; vec2 g = vec2( giH( q + vec2( x, 0. ) ).r - giH( q - vec2( x, 0. ) ).r, giH( q + vec2( 0., x ) ).r - giH( q - vec2( 0., x ) ).r );
  bool wall = ! tree && h.r - h.a > 1.6 && p.y < h.r - .8; vec3 n = tree ? normalize( vec3( - d.x, .7, - d.z ) ) : wall ? normalize( vec3( - g.x, 0., - g.y ) - vec3( d.x, 0., d.z ) * .5 ) : normalize( vec3( - g.x, 5.6, - g.y ) );
  vec3 alb = tree ? vec3( .075, .1, .035 ) : wall ? textureLod( tAlb, ( q + normalize( d.xz + 1e-5 ) * .8 ) / ${2 * HALF}. + .5, 0. ).rgb : h.r - h.a > 1.6 ? vec3( .4, .2, .125 ) : vec3( .19, .18, .15 );
  vec2 s = textureLod( tS, ( q + n.xz * 1.6 ) / ${2 * HALF}. + .5, 0. ).rg; float lit = smoothstep( -.6, .8, p.y - s.r ) * mix( tree ? .7 : .3, 1., smoothstep( -1., 1., p.y - s.g ) );
  return alb * ( gSunCol * max( dot( n, gSun ), 0. ) * lit + gSky * ( wall ? .34 : .62 ) ) * .3183;
}
/** premier obstacle le long du rayon ; renvoie sa distance (negative si le ciel est atteint), tr = part traversant les feuillages */
float giMarch( vec3 o, vec3 d, float t, float k, int n, float tmax, out vec4 h, inout float tr, out float tTree ) {
  float pt = 0.; tTree = -1.;
  for ( int i = 0; i < n; i ++ ) {
    vec3 p = o + d * t; if ( abs( p.x ) > ${HALF - 2}. || abs( p.z ) > ${HALF - 2}. ) return -1.; h = giH( p.xz );
    if ( p.y < h.r ) { float lo = pt, hi = t; for ( int j = 0; j < 3; j ++ ) { float m = .5 * ( lo + hi ); vec3 q = o + d * m; if ( q.y < giH( q.xz ).r ) hi = m; else lo = m; } return hi; }
    if ( h.g > h.a + 1. && p.y < h.g && p.y > mix( h.a, h.g, .36 ) ) { if ( tTree < 0. ) tTree = t; tr *= exp( - ( t - pt ) * .3 ); }
    pt = t; t *= k; if ( t > tmax ) break;
  }
  return -1.;
}
`;
export function createGI(ctx) {
  const { renderer, data } = ctx, half = THREE.HalfFloatType, near = THREE.NearestFilter, lin = THREE.LinearFilter;
  const rt = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { type: half, format: THREE.RGBAFormat, depthBuffer: false, minFilter: lin, magFilter: lin, ...o });
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.Camera();
  const mk = (fragmentShader, uniforms, o) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...o });
  const draw = (scene, t, view) => { const c = renderer.autoClear, a = renderer.shadowMap.autoUpdate, r0 = renderer.getRenderTarget(); renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    if (view) t.viewport.set(...view); else t.viewport.set(0, 0, t.width, t.height); renderer.setRenderTarget(t); renderer.render(scene, qc); renderer.setRenderTarget(r0); renderer.autoClear = c; renderer.shadowMap.autoUpdate = a; };
  const pass = (m, t, view) => { quad.material = m; draw(qs, t, view); };
  /** une tranche d'une cible 3D */
  const passLayer = (m, t, z) => { quad.material = m; const a = renderer.shadowMap.autoUpdate, r0 = renderer.getRenderTarget(); renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(t, z); renderer.render(qs, qc); renderer.setRenderTarget(r0); renderer.shadowMap.autoUpdate = a; };

  const atlas = rt(GN * 4, GN * GL * 2), old = shared.gi; atlas.texture.isTexture = false;
  shared.gi = atlas.texture; old.dispose?.();
  // valeurs neutres : plein ciel, aucun nuage
  const init = mk('varying vec2 vUv; void main() { float c = floor( vUv.x * 4. ); gl_FragColor = c < 1. ? vec4( .5, 0., .25, 0. ) : c < 2. ? vec4( .02 ) : c < 3. ? vec4( 0. ) : vec4( 1. ); }', {});

  // --- champ de hauteur
  const H = rt(HM, HM), A = rt(HM, HM, { type: THREE.UnsignedByteType }), S = [0, 1].map(() => rt(SM, SM, { format: THREE.RGFormat }));
  const build = () => {
    pass(init, atlas);
    const n = data.meta.coreN, src = data.terrainCore, g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = src[i] * data.meta.heightScale + data.meta.heightOffset;
    const tG = new THREE.DataTexture(g, n, n, THREE.RedFormat, THREE.FloatType); tG.minFilter = tG.magFilter = near; tG.needsUpdate = true;
    // echantillonnage bilineaire manuel : la grille du terrain est au pas de 2 m, bornes comprises
    const ground = /* glsl */`uniform highp sampler2D tG; float G( vec2 p ) { vec2 u = clamp( ( p + ${data.meta.coreHalf}. ) / ${data.meta.coreStep}., 0., ${n - 1.001} ), f = fract( u ); ivec2 i = ivec2( u ); return mix( mix( texelFetch( tG, i, 0 ).r, texelFetch( tG, i + ivec2( 1, 0 ), 0 ).r, f.x ), mix( texelFetch( tG, i + ivec2( 0, 1 ), 0 ).r, texelFetch( tG, i + 1, 0 ).r, f.x ), f.y ); }\n`;
    pass(mk('varying vec2 vUv;' + ground + `void main() { float g = G( ( vUv - .5 ) * ${2 * HALF}. ); gl_FragColor = vec4( g, -500., 0., g ); }`, { tG: V(tG) }), H);
    const pos = [], col = [], push = (ring, holes, top, c) => { const P = r => r.map(q => new THREE.Vector2(q[0], q[1])), a = P(ring), hs = (holes || []).map(P), all = [a, ...hs].flat(); for (const f of THREE.ShapeUtils.triangulateShape(a, hs)) for (const k of f) { pos.push(all[k].x, all[k].y, top); col.push(...c); } };
    const WALL = { 1: [.44, .37, .28], 2: [.42, .34, .25], 3: [.45, .43, .38], 4: [.42, .21, .13], 5: [.5, .42, .31], 6: [.3, .2, .12] }, lum = new THREE.Color();
    for (const b of data.buildings) { const c0 = data.custom?.[b.id], t = c0?.mur?.teinte; let c = WALL[(b.walls || '')[0]] || [.52, .4, .27]; if (t && /^#/.test(t)) c = lum.set(t).toArray(); push(b.ring, b.holes, b.gmin + b.h + .7, c); }
    const mb = ctx.mainBridge; if (mb) for (let t = 0; t < mb.L; t += 4) { const p = mb.at(t, mb.lo), q = mb.at(t, mb.hi), r = mb.at(Math.min(mb.L, t + 4), mb.hi), s = mb.at(Math.min(mb.L, t + 4), mb.lo); push([[p.x, p.z], [q.x, q.z], [r.x, r.z], [s.x, s.z]], [], p.y, [.42, .21, .13]); }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('aC', new THREE.Float32BufferAttribute(col, 3));
    const bv = `attribute vec3 aC; varying float vH; varying vec3 vC; void main() { vH = position.z; vC = aC; gl_Position = vec4( position.xy / ${HALF}., 0., 1. ); }`, max = { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true, side: THREE.DoubleSide };
    const bm = new THREE.Mesh(bg, mk('varying float vH; varying vec3 vC; void main() { gl_FragColor = vec4( vH, -900., 0., -900. ); }', {}, { vertexShader: bv, ...max })), bs = new THREE.Scene(); bm.frustumCulled = false; bs.add(bm); draw(bs, H);
    pass(mk('void main() { gl_FragColor = vec4( .2, .18, .14, 1. ); }', {}), A); bm.material = mk('varying float vH; varying vec3 vC; void main() { gl_FragColor = vec4( vC, 1. ); }', {}, { vertexShader: bv, side: THREE.DoubleSide }); draw(bs, A);
    const trees = ctx.modules.vegetation?.trees || []; if (trees.length) {
      const ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); ig.setIndex([0, 1, 2, 0, 2, 3]); ig.instanceCount = trees.length;
      const d = new Float32Array(trees.length * 4); trees.forEach((t, i) => d.set([t.x, t.z, t.r, ctx.groundHeight(t.x, t.z) + t.h], i * 4)); ig.setAttribute('aT', new THREE.InstancedBufferAttribute(d, 4)); ig.setAttribute('aHt', new THREE.InstancedBufferAttribute(Float32Array.from(trees, t => t.h), 1));
      const m = new THREE.Mesh(ig, mk('varying vec2 vQ; varying vec2 vT; void main() { float r = dot( vQ, vQ ); if ( r > 1. ) discard; gl_FragColor = vec4( -900., vT.x - vT.y * .3 * r, 0., -900. ); }', {}, { vertexShader: `attribute vec4 aT; attribute float aHt; varying vec2 vQ; varying vec2 vT; void main() { vQ = position.xy; vT = vec2( aT.w, aHt ); gl_Position = vec4( ( aT.xy + position.xy * aT.z ) / ${HALF}., 0., 1. ); }`, ...max })); m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); draw(s, H); }
    giU.tH.value = H.texture; giU.tAlb.value = A.texture; giU.tS.value = S[0].texture; tG.dispose();
  };

  // --- altitude d'ombre : S(x) = max( S(x), S(x + vers le soleil) - pente )
  const sweep0 = mk('uniform sampler2D tH; varying vec2 vUv; void main() { vec4 h = textureLod( tH, vUv, 0. ); gl_FragColor = vec4( h.r, h.g, 0., 1. ); }', { tH: giU.tH });
  const sweep = mk('uniform sampler2D tS; uniform vec3 uD; varying vec2 vUv; void main() { vec2 a = textureLod( tS, vUv, 0. ).rg, q = vUv + uD.xy, b = q == clamp( q, 0., 1. ) ? textureLod( tS, q, 0. ).rg - uD.z : vec2( -900. ); gl_FragColor = vec4( max( a, b ), 0., 1. ); }', { tS: V(null), uD: V(new THREE.Vector3()) });
  const shadowHeight = () => { const L = giU.gSun.value, hz = Math.hypot(L.x, L.z) || 1e-3; pass(sweep0, S[1]); let a = 1;
    for (let k = 0; k < 8; k++) { const d = 2 * 2 ** k; sweep.uniforms.tS.value = S[a].texture; sweep.uniforms.uD.value.set(L.x / hz * d / (2 * HALF), L.z / hz * d / (2 * HALF), d * Math.max(.02, L.y) / hz); a = 1 - a; pass(sweep, S[a]); } giU.tS.value = S[a].texture; };

  // --- sondes : ND directions fixes (aucun bruit), reparties en SUB passes additives
  const ND = ctx.quality === 'ultra' ? 65 : 40, SUB = 5, dirs = []; for (let i = 0; i < ND; i++) { const j = i * 27 % ND, y = 1 - 2 * (j + .5) / ND, a = j * 2.3999632 + .3, s = Math.sqrt(1 - y * y); dirs.push(new THREE.Vector3(s * Math.cos(a), y, s * Math.sin(a))); }
  const acc = rt(GN, GN * GL * 2, { count: 3, minFilter: near, magFilter: near }), org = [new THREE.Vector4(0, 0, 2, 0), new THREE.Vector4(-GN / 2 * GI_STEP1, -GN / 2 * GI_STEP1, GI_STEP1, 0)];
  const gather = mk(/* glsl */`
layout( location = 0 ) out vec4 o0; layout( location = 1 ) out vec4 o1; layout( location = 2 ) out vec4 o2;
in vec2 vUv; uniform vec4 uOrg; uniform float uLayer; uniform vec3 uDirs[ ${ND / SUB} ];
${giGLSL}
void main() {
  vec2 g = vUv * ${GN}., x = uOrg.xy + g * uOrg.z; vec4 h0 = giH( x ), h; float y = h0.a + .5 + 1.2 * uLayer + .58 * uLayer * uLayer; vec3 o = vec3( x.x, y, x.y );
  o0 = o1 = o2 = vec4( 0. ); float ok = y > h0.r + .15 ? 1. : 0.;
  if ( ok > 0. ) for ( int i = 0; i < ${ND / SUB}; i ++ ) {
    vec3 d = uDirs[ i ]; float tr = 1., tt, t = giMarch( o, d, .8, 1.34, 15, 90., h, tr, tt );
    vec3 L = vec3( 0. ); if ( t > 0. ) L = giLit( o + d * t, d, h, false ); else if ( d.y > 0. ) o0 += vec4( 1., d ) * tr; else L = vec3( .2, .19, .16 ) * gSky * .2;
    L *= tr; if ( tt > 0. ) L += giLit( o + d * tt, d, h, true ) * ( 1. - tr );
    o1.rgb += L; o2.xyz += dot( L, vec3( .3, .6, .1 ) ) * d;
  }
  o1.a = ok * ${(ND / SUB).toFixed(1)};
}`, { ...giU, uOrg: V(new THREE.Vector4()), uLayer: V(0), uDirs: V([]) }, { glslVersion: THREE.GLSL3, vertexShader: VS.replace('varying', 'out'), blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const wipe = mk('layout( location = 0 ) out vec4 o0; layout( location = 1 ) out vec4 o1; layout( location = 2 ) out vec4 o2; void main() { o0 = o1 = o2 = vec4( 0. ); }', {}, { glslVersion: THREE.GLSL3, vertexShader: VS.replace('varying', 'out') });
  // mise en atlas : normalisation, sondes enfouies remplies par leurs voisines (assombries), fondu avec les valeurs precedentes
  const pack = mk(/* glsl */`uniform sampler2D a0, a1, a2; uniform highp sampler2D tH; uniform vec4 uOrg; varying vec2 vUv;
void main() {
  vec2 px = vUv * vec2( ${GN * 3}., ${GN * GL}. ); int slab = int( px.x ) / ${GN}, lay = int( px.y ) / ${GN}; ivec2 c = ivec2( px ) - ivec2( slab, lay ) * ${GN}; ivec2 base = ivec2( 0, ( lay + int( uOrg.w ) ) * ${GN} );
  vec4 v = vec4( 0. ), b = vec4( 0. ), d = vec4( 0. ); float w = 0., k = 1.;
  for ( int r = 0; r < 5; r ++ ) { for ( int j = -r; j <= r; j ++ ) for ( int i = -r; i <= r; i ++ ) { if ( max( abs( i ), abs( j ) ) != r ) continue; ivec2 q = c + ivec2( i, j ); if ( q.x < 0 || q.y < 0 || q.x >= ${GN} || q.y >= ${GN} ) continue;
      vec4 e = texelFetch( a1, base + q, 0 ); if ( e.a < .5 ) continue; v += texelFetch( a0, base + q, 0 ); b += e; d += texelFetch( a2, base + q, 0 ); w += e.a; }
    if ( w > 0. ) break; k *= .88; }
  vec4 o; if ( slab == 0 ) o = w > 0. ? v / w * k : vec4( .1, 0., .05, 0. ); else if ( slab == 1 ) o = w > 0. ? b / w * k : vec4( .02 ); else {
    float l = dot( b.rgb, vec3( .3, .6, .1 ) ); vec2 x = uOrg.xy + ( vec2( c ) + .5 ) * uOrg.z; o = vec4( l > 0. ? d.xyz / l : vec3( 0. ), textureLod( tH, x / ${2 * HALF}. + .5, 0. ).a ); }
  gl_FragColor = o;
}`, { a0: V(acc.textures[0]), a1: V(acc.textures[1]), a2: V(acc.textures[2]), tH: giU.tH, uOrg: V(new THREE.Vector4()) }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, transparent: true });
  const gatherStep = (lv, layer, sub) => { const u = gather.uniforms; u.uOrg.value.copy(org[lv]); u.uLayer.value = layer; u.uDirs.value = dirs.slice(sub * ND / SUB, (sub + 1) * ND / SUB); pass(sub ? gather : wipe, acc, [0, (lv * GL + layer) * GN, GN, GN]); if (!sub) pass(gather, acc, [0, (lv * GL + layer) * GN, GN, GN]); };
  const packLevel = (lv, alpha) => { pack.uniforms.uOrg.value.copy(org[lv]).setW(lv * GL); pack.blendAlpha = alpha; pass(pack, atlas, [0, lv * GL * GN, GN * 3, GN * GL]); };

  // --- cadence
  const cam = ctx.camera.position, snap = v => Math.round(v / 16) * 16, last = { sun: new THREE.Vector3(9, 9, 9), key: 0 }; let built = false, job = null, blend = 0, shown = new THREE.Vector4(1e9, 0, 2, 0);
  const publish = () => { shown.copy(org[0]); skyG[7 * 4] = shown.x; skyG[7 * 4 + 1] = shown.y; skyG[7 * 4 + 2] = shown.z; skyG[5 * 4 + 2] = 1; };
  const place = () => org[0].set(snap(cam.x) - GN, snap(cam.z) - GN, 2, 0);
  /** a appeler a chaque image : au plus une tranche de calcul */
  const update = () => {
    if (!built) { build(); built = true; place(); shadowHeight(); for (let l = 0; l < 2; l++) { for (let k = 0; k < GL; k++) for (let s = 0; s < SUB; s++) gatherStep(l, k, s); packLevel(l, 1); } publish(); giU.gReady.value = 1; last.sun.copy(giU.gSun.value); last.key = lightKey(); return; }
    if (blend > 0) { packLevel(0, .16); packLevel(1, .16); blend--; if (job) return; }
    if (!job) {
      const moved = Math.max(Math.abs(cam.x - shown.x - GN), Math.abs(cam.z - shown.y - GN)) > 40, k = lightKey(), light = last.sun.angleTo(giU.gSun.value) > .006 || Math.abs(k - last.key) > .035 * (k + last.key);
      if (!moved && !light) return; job = { moved, i: 0, n: (light ? 2 : 1) * GL * SUB, light }; if (moved) place(); if (light) { shadowHeight(); last.sun.copy(giU.gSun.value); last.key = k; } return; }
    const per = job.moved || ctx.time.speed > 4 ? 2 : 1; for (let q = 0; q < per && job.i < job.n; q++, job.i++) { const i = job.i, lv = i < GL * SUB ? 0 : 1, r = i % (GL * SUB); gatherStep(lv, (r / SUB) | 0, r % SUB); }
    if (job.i >= job.n) { if (job.moved) { packLevel(0, 1); publish(); } if (job.light) blend = 22; job = null; }
  };
  const lightKey = () => { const c = giU.gSunCol.value, s = giU.gSky.value; return (c.r + c.g + c.b) * .4 + s.r + s.g + s.b; };
  /** ombre portee des nuages : tuile de l'atlas remplie par sky-clouds.js */
  const cloudTile = mat => pass(mat, atlas, [GN * 3, 0, GN, GN]);
  const reset = () => { last.key = -1e3; };
  return { update, cloudTile, atlas, H, A, S, pass, passLayer, mk, V, rt, reset, get busy() { return !!job; }, CLOUD_TILE };
}
