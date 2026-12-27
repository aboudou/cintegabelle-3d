// Ciel et lumiere : soleil reel, lune, ambiance, brouillard, ombres, reflets, post-traitement.
import * as THREE from 'three';
import { buildAtmosphere, uOf, lum } from './sky-atmos.js';
import { patchChunks, hookBias, skyG, HORIZON, NAZ, SH, CASC, CASP } from './sky-chunks.js';
import { createGI, giU } from './sky-gi.js';
import { createClouds } from './sky-clouds.js';
import { createDome } from './sky-dome.js';
import { createPost } from './sky-post.js';
const { smoothstep, clamp } = THREE.MathUtils, RAD = Math.PI / 180;

export async function create(ctx) {
  const { scene, camera, renderer, data, time, params } = ctx, low = ctx.quality === 'low';
  // les textures partagees (sondes, image precedente) doivent exister avant que les materiaux ne soient compiles
  if (!low) hookBias(renderer.getContext());
  const gi = createGI(ctx), post = low || params.get('post') === '0' ? null : createPost(ctx); patchChunks(ctx.quality, !!post);
  renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping }[params.get('tm') || 'agx']; renderer.toneMappingExposure = 1;
  const at = buildAtmosphere(), clouds = createClouds(ctx, gi), D = createDome(at, ctx.quality), u = D.u; scene.add(D.dome, D.stars); scene.background = null;
  if (params.get('skytest')) (await import('./sky-test.js')).buildTest(ctx);

  // Lumieres : nombre et ombres constants (aucune recompilation). La 2e directionnelle ne sert que de carte d'ombre lointaine.
  const sun = new THREE.DirectionalLight(0xffffff, 1), far = new THREE.DirectionalLight(0xffffff, 0);
  sun.name = 'soleil'; far.name = 'ombre-lointaine';
  const cascade = (l, map, half, depth) => { l.castShadow = true; l.shadow.mapSize.set(map, map); l.userData = { map, half: 0, depth, base: half }; scene.add(l, l.target); };
  if (low) cascade(sun, ctx.mini ? 1024 : 2048, 75, 900);
  else for (const [l, map] of [[sun, ctx.quality === 'ultra' ? 4096 : 3072], [far, ctx.quality === 'ultra' ? 3072 : 2048]]) {   // deux atlas de deux cascades chacun
    l.castShadow = true; scene.add(l, l.target); const s = l.shadow, cams = [0, 1].map(() => { const c = new THREE.OrthographicCamera(); c.matrixAutoUpdate = false; return c; }), fr = [new THREE.Frustum(), new THREE.Frustum()], vp = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1)], ext = new THREE.Vector2(2, 1);
    s.mapSize.set(map, map); s.camera = cams[0]; const U = l.userData = { map, cams, fr, sel: -1 }, at = i => U.sel < 0 ? i : U.sel;   // sel : seule cascade a redessiner (ciseaux : l'autre moitie de l'atlas est gardee)
    Object.assign(s, { getViewportCount: () => U.sel < 0 ? 2 : 1, getCamera: i => cams[at(i)], getFrustum: i => fr[at(i)], getViewport: i => vp[at(i)], getFrameExtents: () => ext, updateMatrices() { s.map.scissorTest = U.sel >= 0; s.map.scissor.set(Math.max(0, U.sel) * map, 0, map, map); } });
  }
  far.shadow.autoUpdate = false;
  scene.fog = new THREE.FogExp2(0xffffff, .0004);

  const S = { elev: 0, light: new THREE.Vector3(0, 1, 0), moonDir: new THREE.Vector3(), moonElev: 0, moonK: 0, exposure: 1, ambient: new THREE.Color(), envUpdates: 0, farUpdates: 0 };
  // Etat du ciel : couverture, part de soleil direct, gris du ciel, portee et puissance de la brume, epaisseur du brouillard, sol mouille
  const SKIES = { clair: { cov: .27, ci: .55, sun: 1, amb: 1, grey: 0, range: 3100, power: 1.55, fog: 0, wet: 0, thick: 1050 }, nuageux: { cov: .74, ci: .9, sun: .9, amb: .92, grey: .55, range: 2300, power: 1.4, fog: 0, wet: 0, thick: 1250 }, brouillard: { cov: .5, ci: .6, sun: .02, amb: 1.25, grey: .85, range: 105, power: 1.45, fog: 1, wet: .3, thick: 1000 } };
  for (const k in SKIES) SKIES[k].cy = 0;
  // Mode 2077 : memes temps, sous le smog d'une megapole (cy : lueur de la ville, voir cite())
  const CYBER = { clair: { cov: .38, sun: .8, grey: .45, range: 900, power: 1.25, wet: .45, cy: 1 }, nuageux: { cov: .85, sun: .5, grey: .75, range: 330, power: 1.12, wet: 1, cy: 1 }, brouillard: { range: 120, wet: .8, cy: 1 } }; let cyber = false;
  const wxName = SKIES[params.get('weather')] ? params.get('weather') : 'clair', W = { ...SKIES[wxName] }, goal = { ...W }; let wx = wxName, wetSet = params.has('wet') ? +params.get('wet') : null; if (wetSet !== null) W.wet = goal.wet = wetSet; ctx.uniforms.wet ||= { value: W.wet };
  const fogOpt = { range: 1, power: 1, mist: 1 }, bump = (e, a, b, c, d) => smoothstep(e, a, b) * (1 - smoothstep(e, c, d));
  const river = Math.min(...(data.water || []).flatMap(w => (w.pts || w.ring || []).map(p => p.length > 2 ? p[1] : 1e9)), 1e9), y0 = river < 1e8 ? river : ctx.groundHeight(70, 140);
  const dirs = [], c3 = [0, 0, 0], basis = new Array(9), nrm = 64; for (let i = 0; i < nrm; i++) { const y = 1 - 2 * (i + .5) / nrm, a = i * 2.3999632, s = Math.sqrt(1 - y * y); dirs.push(new THREE.Vector3(s * Math.cos(a), y, s * Math.sin(a))); }
  const la = data.meta.lat * RAD, v = new THREE.Vector3(), eU = { x: 0, y: 0, z: 0 };
  const AMB = low ? 3.1 : 2.6;   // les nuages clairs et le ciel reel remplissent plus les ombres qu'une atmosphere pure
  const NIGHT = [.029, .041, .065], GLOW = [.022, .015, .009];
  /** lueur de la ville : voile vert-bleu partout, dome lumineux de Toulouse au nord-nord-ouest (33 km) ; meme formule dans sky-dome.js */
  const cite = (d, k, o) => { const y = Math.max(d.y, 0), a = Math.atan2(d.z, d.x) + 1.787, q = Math.atan2(Math.sin(a), Math.cos(a)), b = .30 + 1.5 * Math.exp(-y * 4.5), m = Math.exp(-((q / .85) ** 2) - y * 4.6), j = Math.exp(-((q / .36) ** 2) - y * 11); o[0] += k * (.010 * b + .140 * m + .44 * j); o[1] += k * (.034 * b + .056 * m + .225 * j); o[2] += k * (.037 * b + .092 * m + .155 * j); };
  const sample = (d, k, out) => { out[0] = out[1] = out[2] = 0; at.add(d, time.sunDir, S.elev, 1, out); if (S.moonK > 0) at.add(d, S.moonDir, S.moonElev, S.moonK, out); for (let c = 0; c < 3; c++) out[c] += k * NIGHT[c] * (.55 + .9 * Math.exp(-Math.max(d.y, 0) * 9)); if (W.cy > 0 && k > 0) cite(d, k * W.cy, out); return out; };

  const sh = Array.from({ length: 9 }, () => new THREE.Vector3());
  let lastH = NaN, lastD = NaN;
  const lighting = () => {
    const e = S.elev = time.sunElev, n = 1 - smoothstep(e, -12, -4);
    // Lune : presque pleine, trajectoire resserree pour rester levee toute la nuit
    const s = time.sunDir, ha = Math.atan2(-s.x, Math.cos(la) * s.y + Math.sin(la) * s.z); let hm = ha - Math.PI; if (hm < -Math.PI) hm += 2 * Math.PI; hm *= .6;
    const dm = 13 * RAD, sm = Math.sin(la) * Math.sin(dm) + Math.cos(la) * Math.cos(dm) * Math.cos(hm); S.moonDir.set(-Math.cos(dm) * Math.sin(hm), sm, -(Math.cos(la) * Math.sin(dm) - Math.sin(la) * Math.cos(dm) * Math.cos(hm))).normalize(); S.moonElev = Math.asin(sm) / RAD;
    const mk = 1 - smoothstep(e, -11, -4); S.moonK = mk * .075;
    // Lumiere directe : le soleil s'eteint (-1,1 deg) avant que la lune ne prenne le relais (-4 deg) ; la direction change a intensite nulle
    const useSun = e > -2.5; at.sunColor(e, c3); const L = lum(c3); for (let c = 0; c < 3; c++) c3[c] = c3[c] * .8 + L * .2;   // le bas soleil reel est tempere par l'adaptation de l'oeil
    if (useSun) { v.copy(s); const m = Math.max(1.8, e) * RAD, h = Math.hypot(v.x, v.z) || 1; if (e < 1.8) v.set(v.x / h * Math.cos(m), Math.sin(m), v.z / h * Math.cos(m)); S.light.copy(v); sun.color.setRGB(c3[0] / (L || 1), c3[1] / (L || 1), c3[2] / (L || 1)); sun.intensity = L; if (L <= 0) sun.color.setRGB(1, 1, 1); }
    else { S.light.copy(S.moonDir); sun.color.setRGB(.7, .86, 1.12); sun.intensity = mk * .55; }
    sun.intensity *= W.sun; if (!low && useSun) { sun.color.r *= 1.04; sun.color.b *= .93; }
    // Ambiance : harmoniques spheriques du ciel + rebond du sol, recalculees en continu (quelques dizaines de microsecondes)
    const mixC = (low ? .28 : .3) * (1 - W.grey); sh.forEach(q => q.set(0, 0, 0)); let gr = 0, gg = 0, gb = 0; const w = 4 * Math.PI / nrm;
    for (const d of dirs) if (d.y > 0) { sample(d, n, c3); const g = lum(c3); for (let c = 0; c < 3; c++) c3[c] = (c3[c] * mixC + g * (1 - mixC)) * AMB * W.amb; gr += c3[0] * d.y * w; gg += c3[1] * d.y * w; gb += c3[2] * d.y * w; THREE.SphericalHarmonics3.getBasisAt(d, basis); for (let i = 0; i < 9; i++) { sh[i].x += c3[0] * basis[i] * w; sh[i].y += c3[1] * basis[i] * w; sh[i].z += c3[2] * basis[i] * w; } }
    S.ambient.setRGB(gr, gg, gb); const di = sun.intensity * S.light.y, k = 1 / Math.PI; const G = [(gr + di * sun.color.r) * .25 * k, (gg + di * sun.color.g) * .215 * k, (gb + di * sun.color.b) * .17 * k];
    if (low) for (const d of dirs) if (d.y <= 0) { THREE.SphericalHarmonics3.getBasisAt(d, basis); for (let i = 0; i < 9; i++) { sh[i].x += G[0] * basis[i] * w; sh[i].y += G[1] * basis[i] * w; sh[i].z += G[2] * basis[i] * w; } }
    sh.forEach((q, i) => q.toArray(skyG, (SH + i) * 4));
    skyG.set(G, 41 * 4); giU.gSun.value.copy(S.light); giU.gSunCol.value.copy(sun.color).multiplyScalar(sun.intensity * (1 - .75 * W.cov * W.cov)); giU.gSky.value.copy(S.ambient);
    u.ground.value.setRGB(...G); u.wall.value.setRGB((gr * .5 + di) * .15 * k + G[0] * .5, (gg * .5 + di) * .13 * k + G[1] * .5, (gb * .5 + di) * .11 * k + G[2] * .5);
    // Dome
    u.sunDir.value.copy(s); u.moonDir.value.copy(S.moonDir); u.uE.value.set(uOf(e), uOf(S.moonElev)); u.uMoonK.value = S.moonK;
    at.sunColor(Math.max(e, -.4), c3); u.sunCol.value.setRGB(...c3).multiplyScalar(16); at.cloudSun(e, c3); const cs = 1 / (1 + lum(c3) * .04); u.cloudSun.value.setRGB(c3[0] * cs, c3[1] * cs, c3[2] * cs).multiplyScalar(.62);
    u.cloudAmb.value.copy(S.ambient).multiplyScalar(.42); u.cloudMoon.value.setRGB(.7, .84, 1).multiplyScalar(mk * .5); u.moonCol.value.setRGB(1, .97, .9).multiplyScalar(mk * 1.7); u.night.value.setRGB(NIGHT[0], NIGHT[1], NIGHT[2]).multiplyScalar(n); u.uStars.value = 1 - smoothstep(e, -13, -5);
    // Brouillard : couleur de l'horizon par azimut ; par temps couvert, gris-bleu lumineux tire de l'ambiance
    const al = (gr * .3 + gg * .6 + gb * .1) * k * (1.02 + .2 * W.fog), smog = W.cy * (1 - n), haze = [al * (.93 + .13 * smog), al * (.985 - .01 * smog), al * (1.06 - .3 * smog)]; if (W.cy > 0) { const q = W.cy * n; haze[0] *= 1 - .34 * q; haze[1] *= 1 - .02 * q; haze[2] *= 1 - .08 * q; } u.uCity.value = W.cy * n; u.uFog.value.set(haze[0], haze[1], haze[2], W.fog * 2.2);
    let fr = 0, fg = 0, fb = 0; for (let i = 0; i < NAZ; i++) { const a = (i - NAZ) / NAZ * 2 * Math.PI; eU.x = Math.cos(a) * .9997; eU.z = Math.sin(a) * .9997; eU.y = .022; sample(eU, n, c3); for (let c = 0; c < 3; c++) c3[c] += (haze[c] - c3[c]) * Math.max(W.fog, W.grey * .8); const q = 1 / (1 + Math.max(0, lum(c3) - 1.2) * .25); for (let c = 0; c < 3; c++) skyG[(HORIZON + i) * 4 + c] = c3[c] * q + GLOW[c] * n * .25; fr += c3[0]; fg += c3[1]; fb += c3[2]; }
    scene.fog.color.setRGB(fr / NAZ, fg / NAZ, fb / NAZ);
    const am = 1 - smoothstep(time.hours, 11, 13), mist = (bump(e, -9, -1, 4, 16) * am + .12 * n) * fogOpt.mist * (1 + .5 * W.cy);
    skyG[0] = 1; skyG[1] = W.range * fogOpt.range; skyG[2] = W.power * fogOpt.power; const cold = low ? 0 : 1 - bump(time.day, 60, 130, 235, 285); skyG[4] = .0016 * mist * (1 + 2.2 * cold); skyG[5] = y0; skyG[6] = 14 - 4 * cold; S.exposure = at.X[Math.round(uOf(e) * (at.X.length - 1))];
  };

  // Ombres : boites orthographiques a pas de texel fixe, centrees un peu devant la camera
  const M = new THREE.Matrix4(), O = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), C = new THREE.Vector3(), fwd = new THREE.Vector3();
  const place = (l, half, ahead) => {
    const d = l.userData; if (d.half !== half) { d.half = half; const c = l.shadow.camera; c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = d.depth; c.updateProjectionMatrix(); const texel = 2 * half / d.map; l.shadow.normalBias = texel * 1.6 + .008; l.shadow.bias = -(.025 + texel * .9) / d.depth; l.shadow.radius = 1; }
    camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() > 1e-4) fwd.normalize(); C.copy(camera.position).addScaledVector(fwd, ahead); C.y = ctx.groundHeight(C.x, C.z) + 5;
    M.lookAt(S.light, O, UP).extractBasis(X, Y, Z); const t = 2 * half / d.map, a = Math.round(C.dot(X) / t) * t, b = Math.round(C.dot(Y) / t) * t, c = Math.round(C.dot(Z));
    l.target.position.set(0, 0, 0).addScaledVector(X, a).addScaledVector(Y, b).addScaledVector(Z, c); l.position.copy(l.target.position).addScaledVector(S.light, d.depth * .62); l.updateMatrixWorld(); l.target.updateMatrixWorld();
  };
  const HALF = [15, 52, 175, 720], AHEAD = [10.5, 34, 115, 260], DEPTH = [900, 900, 1600, 2600], VPm = new THREE.Matrix4();
  /** cascade i : boite calee sur les texels, matrice ecrite dans skyG au moment ou la carte est redessinee */
  const placeHD = (l, j, i, k) => {
    const { map, cams, fr } = l.userData, half = Math.min(HALF[i] * k, 1100), dep = DEPTH[i], cam = cams[j], t = 2 * half / map; if (cam.right !== half) { cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.near = 1; cam.far = dep; cam.updateProjectionMatrix(); }
    camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() > 1e-4) fwd.normalize(); C.copy(camera.position).addScaledVector(fwd, AHEAD[i] * k); C.y = ctx.groundHeight(C.x, C.z) + (i ? 5 : 1.5);
    M.lookAt(S.light, O, UP).extractBasis(X, Y, Z); const a = Math.round(C.dot(X) / t) * t, b = Math.round(C.dot(Y) / t) * t, c = Math.round(C.dot(Z));
    cam.position.set(0, 0, 0).addScaledVector(X, a).addScaledVector(Y, b).addScaledVector(Z, c).addScaledVector(S.light, dep * .62); cam.quaternion.setFromRotationMatrix(M); cam.matrix.compose(cam.position, cam.quaternion, cam.scale); cam.matrixWorld.copy(cam.matrix); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const e = VPm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; fr[j].setFromProjectionMatrix(VPm, cam.coordinateSystem); for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) skyG[(CASC + i * 3 + r) * 4 + q] = e[q * 4 + r] * .5 + (q === 3 ? .5 : 0);
    skyG.set([1 / map, 2 * half, dep - 1, 0], (CASP + i) * 4);
  };
  // cascades lointaines : redessinees une a la fois, a tour de role, seulement si la place ou le soleil ont change (ou de loin en loin pour le vent et la circulation)
  const FAR = [{ i: 2, step: 12, wait: 3, every: 8 }, { i: 3, step: 45, wait: 9, every: 60 }].map(q => ({ ...q, n: 1e3, pos: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3(), k: 0 })); let zone = 0, turn = 0;
  const shadows = () => {
    const alt = camera.position.y - ctx.groundHeight(camera.position.x, camera.position.z); zone = alt > (zone ? 28 : 34) ? (alt > (zone > 1 ? 120 : 140) ? 2 : 1) : 0; const k = [1, 2.6, 6][zone];
    if (low) return place(sun, sun.userData.base * k, sun.userData.base * k * .62);
    for (const l of [sun, far]) { l.position.copy(camera.position).addScaledVector(S.light, 500); l.target.position.copy(camera.position); l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
    placeHD(sun, 0, 0, k); placeHD(sun, 1, 1, k); if (far.shadow.needsUpdate) return;   // la precedente n'a pas encore ete dessinee
    const first = !far.shadow.map, use = q => { placeHD(far, q.i - 2, q.i, k); q.pos.copy(camera.position); q.dir.copy(S.light); q.k = k; q.n = 0; far.shadow.needsUpdate = true; S.farUpdates++; };
    FAR.forEach(q => q.n++); if (first) { far.userData.sel = -1; FAR.forEach(use); return; } turn = 1 - turn;
    for (const j of [turn, 1 - turn]) { const q = FAR[j], jump = q.pos.distanceToSquared(camera.position) > (q.step * k * 3) ** 2 || q.k !== k; if (jump || q.n >= q.every || q.n >= q.wait && (q.pos.distanceToSquared(camera.position) > (q.step * k) ** 2 || q.dir.dot(S.light) < Math.cos(.05 * RAD))) { far.userData.sel = j; use(q); return; } }
  };

  // Reflets : PMREM du ciel et du decor alentour (champ de hauteur), en fondu d'une capture a l'autre ; repris quand l'heure ou la place changent
  const cube = new THREE.WebGLCubeRenderTarget(low ? 128 : 192, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cubeCam = new THREE.CubeCamera(.1, 50, cube), pmrem = new THREE.PMREMGenerator(renderer); let env = null, envE = 1e9, envAz = 0, envT = 0, envL = 1, envN = 0, envFade = 0; const envP = new THREE.Vector3(1e9, 0, 0);
  const environment = now => {
    const aL = S.ambient.r * .3 + S.ambient.g * .5 + S.ambient.b * .2; scene.environmentIntensity = clamp(aL / envL, .2, 5);   // suit la luminosite en continu entre deux captures
    const az = Math.atan2(time.sunDir.z, time.sunDir.x), dE = Math.abs(S.elev - envE), dA = Math.abs(Math.atan2(Math.sin(az - envAz), Math.cos(az - envAz))) / RAD, moved = !low && envP.distanceToSquared(camera.position) > 9; envN++;
    const light = !env || !(dE < Math.max(.25, Math.abs(S.elev) * .035) && dA < 4 || now - envT < 140 && dE < 4) || now - envT > 20000; if (!light && !((moved || envFade > 0) && envN >= 10)) return;
    if (moved || light) envFade = 6; else envFade--; const far0 = envP.distanceToSquared(camera.position) > 900; if (moved) envP.copy(camera.position);
    const auto = renderer.shadowMap.autoUpdate, tm = renderer.toneMapping, ac = renderer.autoClear; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; u.uEye.value.copy(camera.position); D.envMat.uniforms.uMix.value = !env || light || far0 ? 1 : .4; cubeCam.update(renderer, D.envScene); env = pmrem.fromCubemap(cube.texture, env); renderer.shadowMap.autoUpdate = auto; renderer.toneMapping = tm; renderer.autoClear = ac;
    scene.environment = env.texture; envE = S.elev; envAz = az; envT = now; envL = aL; envN = 0; scene.environmentIntensity = 1; S.envUpdates++;
  };

  const rot = new THREE.Matrix4(), axis = new THREE.Vector3(0, Math.sin(la), -Math.cos(la));
  let live = false; const goalOf = () => Object.assign(goal, SKIES[wx], cyber ? CYBER[wx] : null, wetSet === null ? null : { wet: wetSet }, cloudSet === null ? null : { cov: cloudSet }); let cloudSet = null;
  const update = dt => {
    u.uTime.value += dt + (time.speed || 0) * dt * 3; let dirty = false;
    for (const k in goal) if (W[k] !== goal[k]) { const q = 1 - Math.exp(-dt * .9); W[k] = k === 'range' ? Math.exp(Math.log(W[k]) + (Math.log(goal[k]) - Math.log(W[k])) * q) : W[k] + (goal[k] - W[k]) * q; if (Math.abs(W[k] - goal[k]) < 1e-3 * (1 + Math.abs(goal[k]))) W[k] = goal[k]; dirty = true; }
    if (dirty || time.hours !== lastH || time.day !== lastD) { lastH = time.hours; lastD = time.day; lighting(); D.starMat.uniforms.uRot.value.setFromMatrix4(rot.makeRotationAxis(axis, -(time.hours / 24 + time.day / 365) * 2 * Math.PI)); }
    const cu = clouds.uniforms; cu.uCov.value = W.cov; cu.uCi.value = W.ci; cu.uThick.value = W.thick; clouds.update(u.uTime.value, S.elev > -4 ? time.sunDir : S.moonDir, dirty || time.speed > 2);
    ctx.uniforms.wet.value = skyG[20] = W.wet; skyG[21] = u.uTime.value % 1e4; skyG.set([S.light.x, S.light.y, S.light.z, (S.elev > -2 ? .3 + .62 * smoothstep(S.elev, 1, 14) : .5) * (1 - W.fog)], 24);
    if (!low && live && params.get('gi') !== '0') gi.update();
    D.starMat.uniforms.uPx.value = renderer.getPixelRatio() * (post ? post.scale * .95 : 1); if (W.cy > 0) skyG[1] = W.range * fogOpt.range * (1 + W.cy * clamp((camera.position.y - ctx.groundHeight(camera.position.x, camera.position.z) - 8) / 22, 0, 5));   // vu du ciel, le smog s'ouvre
    shadows(); environment(performance.now()); live = !!ctx.modules.sky; post?.setPhoto(document.documentElement.classList.contains('cg-photo') || params.get('photo') === '1');
  };
  update(0); if (post) ctx.render = post.render;
  const refresh = () => { lastH = NaN; };
  return { update, sun, far, state: S, /** ciel de 2077 */ setCyber(on, instant) { cyber = on; goalOf(); if (instant) { Object.assign(W, goal); clouds.reset(); refresh(); } }, get city() { return W.cy; }, post, uniforms: u, skyG, gi, clouds,
    /** etat du ciel : 'clair' | 'nuageux' | 'brouillard' (transition douce) ; instant = sans transition */
    setWeather(name, instant) { if (!SKIES[name]) return wx; wx = name; cloudSet = null; goalOf(); if (instant) { Object.assign(W, goal); clouds.reset(); refresh(); } return wx; }, get weather() { return wx; }, weathers: Object.keys(SKIES),
    /** sol mouille 0..1 (null : suit l'etat du ciel) */ setWet(v) { wetSet = v; goalOf(); },
    /** multiplicateurs de portee et de puissance de la brume, multiplicateur de brume matinale */ setFog(o) { Object.assign(fogOpt, o); refresh(); },
    /** couverture nuageuse 0 (ciel pur) .. 1 (couvert) */ setClouds(c) { cloudSet = clamp(c, 0, 1); goalOf(); } };
}
