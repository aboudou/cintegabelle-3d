import * as THREE from 'three';
import { makeHeight } from './height.js';
import { makeCollision } from './collision.js';
import { makeTime } from './time.js';
import { LITE } from './lite.js';
import { customCollision } from '../world/buildings_custom.js';
const Q = new URLSearchParams(location.search), boot = document.getElementById('boot');
const DATA = import.meta.env.BASE_URL + 'data/';
const js = n => fetch(DATA + n + '.json').then(r => r.json()), bin = n => fetch(DATA + n + '.bin').then(r => r.arrayBuffer()).then(b => new Uint16Array(b));
// Ordre de creation. ?only=ground,sky pour n'en charger que certains ; ?skip=traffic pour en exclure.
const MODULES = { sky: '../world/sky.js', ground: '../world/ground.js', buildings: '../world/buildings.js', windmill: '../world/windmill.js', walls: '../world/walls.js', vegetation: '../world/vegetation.js', furniture: '../world/furniture.js', streetlights: '../world/streetlights.js', traffic: '../life/traffic.js', pedestrians: '../life/pedestrians.js', train: '../life/train.js', cyber: '../cyber/cyber.js', player: '../player/player.js', ui: '../ui/ui.js' };
const files = import.meta.glob(['../world/*.js', '../cyber/cyber.js', '../life/*.js', '../player/*.js', '../ui/*.js']);
async function main() {
  const names = ['meta', 'roads', 'buildings', 'water', 'vegetation', 'hedges', 'rail', 'osm'];
  const [tc, tf, ...js_] = await Promise.all([bin('terrain_core'), bin('terrain_far'), ...names.map(js)]);
  const data = Object.fromEntries(names.map((n, i) => [n, js_[i]])); [data.custom, data.parkings, data.treesPublic] = await Promise.all([js('buildings_custom').catch(() => ({})), js('parkings').catch(() => []), js('trees_public').catch(() => [])]); data.terrainCore = tc; data.terrainFar = tf;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.getElementById('app').append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', () => { renderer.setAnimationLoop(null); boot.classList.remove('done'); ctx.perdu = true; boot.firstElementChild.textContent = 'L’appareil manque de mémoire graphique. Fermez les autres onglets et applications, puis rechargez la page.'; });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, .15, 7000);
  const uniforms = { night: { value: 0 }, time: { value: 0 } };
  const ctx = { THREE, scene, camera, renderer, data, uniforms, params: Q, baseUrl: import.meta.env.BASE_URL, modules: {}, events: new EventTarget(),
    quality: LITE ? 'low' : Q.get('quality') || 'high', lite: LITE, texUrl: import.meta.env.BASE_URL + (LITE ? 'tex/m/' : 'tex/'),   // telephones et tablettes : version allegee, voir lite.js
     ...makeHeight(data.meta, tc, tf, data.roads), collision: makeCollision([...data.buildings, ...customCollision(data.custom)]), time: makeTime(data.meta, uniforms), render: null };
  if (Q.has('t')) ctx.time.setHours(+Q.get('t')); if (Q.has('day')) ctx.time.setDay(+Q.get('day'));
  // Depart : bas de la rue Auguste Berger, face au clocher. ?pos=x,z[,hauteur sol] &yaw=deg (0=nord,90=est) &pitch=deg
  const p = (Q.get('pos') || '-103,-20.5').split(',').map(Number), yaw = +(Q.get('yaw') || 65) * Math.PI / 180, pitch = +(Q.get('pitch') || 0) * Math.PI / 180;
  camera.position.set(p[0], ctx.surfaceHeight(p[0], p[1]) + (p[2] ?? 1.7), p[1]); camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, -yaw, 0);
  const resize = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, ctx.quality === 'low' ? 1 : 2)); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); ctx.events.dispatchEvent(new Event('resize')); };
  addEventListener('resize', resize); resize();
  const only = Q.get('only')?.split(','), skip = Q.get('skip')?.split(',') || [];
  for (const [n, f] of Object.entries(MODULES)) {
    if ((only && !only.includes(n)) || skip.includes(n) || !files[f]) continue;
    if (ctx.perdu) return;
    boot.firstElementChild.textContent = 'Chargement : ' + ({ sky: 'ciel', ground: 'sol et rivière', buildings: 'bâtiments', windmill: 'moulin', walls: 'murs et clôtures', vegetation: 'végétation', furniture: 'mobilier urbain', streetlights: 'éclairage public', traffic: 'circulation', pedestrians: 'habitants', train: 'gare', cyber: 'année 2077', player: 'commandes', ui: 'interface' })[n] + '…';
    try { const t0 = performance.now(); ctx.modules[n] = await (await files[f]()).create(ctx); console.info(`[${n}] pret en ${Math.round(performance.now() - t0)} ms`); }
    catch (e) { console.error(`[${n}]`, e); }
  }
  if (!ctx.modules.sky) { scene.background = new THREE.Color(0x9ec4e8); scene.add(new THREE.HemisphereLight(0xffffff, 0x887766, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 2.5); d.position.copy(ctx.time.sunDir).multiplyScalar(500); scene.add(d); }
  if (ctx.perdu) return;
  let last = performance.now(), frames = 0;
  renderer.setAnimationLoop(now => {
    const dt = Math.min((now - last) / 1000, .1); last = now; uniforms.time.value += dt;
    if (ctx.time.speed) ctx.time.setHours(ctx.time.hours + dt * ctx.time.speed / 60);
    for (const n in ctx.modules) ctx.modules[n]?.update?.(dt);
    ctx.render ? ctx.render(dt) : renderer.render(scene, camera);
    if (++frames === 3) { boot.classList.add('done'); window.__ready = true; }
  });
  window.__app = ctx;
}
main().catch(e => { console.error(e); boot.firstElementChild.textContent = 'Erreur de chargement : ' + e.message; });
