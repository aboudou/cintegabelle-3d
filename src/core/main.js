import * as THREE from 'three';
import { makeHeight } from './height.js';
import { makeCollision } from './collision.js';
import { makeTime } from './time.js';
import { LITE, MINI, verser } from './lite.js';
import { ETAT, choisir, descendre, veiller } from './profil.js';
import { preparer } from '../world/place_pic.js';
import { preparer as niveler } from '../world/ground_niveau.js';
import { customCollision } from '../world/buildings_custom.js';
const Q = new URLSearchParams(location.search), boot = document.getElementById('boot');
const DATA = import.meta.env.BASE_URL + 'data/';
const js = n => fetch(DATA + n + '.json').then(r => r.json()), bin = n => fetch(DATA + n + '.bin').then(r => r.arrayBuffer()).then(b => new Uint16Array(b));
// Ordre de creation. ?only=ground,sky pour n'en charger que certains ; ?skip=traffic pour en exclure.
const MODULES = { sky: '../world/sky.js', ground: '../world/ground.js', buildings: '../world/buildings.js', windmill: '../world/windmill.js', walls: '../world/walls.js', pic: '../world/place_pic.js', vegetation: '../world/vegetation.js', furniture: '../world/furniture.js', streetlights: '../world/streetlights.js', traffic: '../life/traffic.js', pedestrians: '../life/pedestrians.js', train: '../life/train.js', cyber: '../cyber/cyber.js', player: '../player/player.js', ui: '../ui/ui.js' };
const files = import.meta.glob(['../world/*.js', '../cyber/cyber.js', '../life/*.js', '../player/*.js', '../ui/*.js']);
const veille = veiller();
/** recharge la page au meme endroit et a la meme heure (qualite : version demandee, 'auto', ou null pour laisser decider) */
const recharger = (ctx, qualite) => { veille.fin(); const q = new URLSearchParams(location.search), P = ctx?.modules.player, t = ctx?.time; q.delete('quality'); q.delete('lite'); if (qualite) choisir(qualite); ctx?.modules.cyber?.on ? q.set('annee', '2077') : ctx?.modules.cyber && q.delete('annee');
  if (P) { q.set('t', t.hours.toFixed(2)); q.set('day', t.day); const p = P.position; q.set('pos', [p.x.toFixed(1), p.z.toFixed(1), ...(P.mode === 'fly' ? [(ctx.camera.position.y - ctx.surfaceHeight(p.x, p.z)).toFixed(1)] : [])].join(',')); q.set('yaw', (P.yaw * 180 / Math.PI).toFixed(1)); q.set('pitch', (P.pitch * 180 / Math.PI).toFixed(1)); }
  const s = q.toString(); if (s === location.search.slice(1)) location.reload(); else location.search = s; };
/** memoire refusee : un cran plus bas, sinon un message */
const manque = ctx => { if (ctx.perdu) return; ctx.perdu = true; ctx.renderer.setAnimationLoop(null); boot.classList.remove('done'); const dire = t => { boot.firstElementChild.textContent = t; };
  if (document.hidden) { dire('Reprise de la visite…'); document.addEventListener('visibilitychange', () => recharger(ctx), { once: true }); return; }   // carte graphique reprise par le systeme en arriere-plan : rien a changer
  if (descendre()) { dire('Mémoire insuffisante : passage à une version plus légère…'); setTimeout(() => recharger(ctx), 1200); } else { veille.fin(); dire('L’appareil manque de mémoire graphique. Fermez les autres onglets et applications, puis rechargez la page.'); } };
async function main() {
  const names = ['meta', 'roads', 'buildings', 'water', 'vegetation', 'hedges', 'rail', 'osm'];
  const [tc, tf, ...js_] = await Promise.all([bin('terrain_core'), bin('terrain_far'), ...names.map(js)]);
  const data = Object.fromEntries(names.map((n, i) => [n, js_[i]])); [data.custom, data.parkings, data.treesPublic] = await Promise.all([js('buildings_custom').catch(() => ({})), js('parkings').catch(() => []), js('trees_public').catch(() => [])]); data.terrainCore = tc; data.terrainFar = tf;
  const renderer = new THREE.WebGLRenderer({ antialias: !MINI || innerWidth * innerHeight < 6e5, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.getElementById('app').append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', () => manque(ctx));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, .15, 7000);
  const uniforms = { night: { value: 0 }, time: { value: 0 } };
  const ctx = { THREE, scene, camera, renderer, data, uniforms, params: Q, baseUrl: import.meta.env.BASE_URL, modules: {}, events: new EventTarget(),
    quality: LITE ? 'low' : ETAT.profil, lite: LITE, mini: MINI, profil: ETAT, recharger: q => recharger(ctx, q), texUrl: import.meta.env.BASE_URL + (LITE ? 'tex/m/' : 'tex/'),   // versions legeres : voir profil.js et lite.js
     ...makeHeight(data.meta, tc, tf, data.roads), collision: makeCollision([...data.buildings, ...customCollision(data.custom)]), time: makeTime(data.meta, uniforms), render: null };
  niveler(ctx);    // trottoirs au pied d'un jardin sureleve
  preparer(ctx);   // place Jacques Pic : deux niveaux de part et d'autre des murs, avant toute lecture d'altitude
  if (Q.has('t')) ctx.time.setHours(+Q.get('t')); if (Q.has('day')) ctx.time.setDay(+Q.get('day'));
  // Depart : bas de la rue Auguste Berger, face au clocher. ?pos=x,z[,hauteur sol] &yaw=deg (0=nord,90=est) &pitch=deg
  const p = (Q.get('pos') || '-103,-20.5').split(',').map(Number), yaw = +(Q.get('yaw') || 65) * Math.PI / 180, pitch = +(Q.get('pitch') || 0) * Math.PI / 180;
  camera.position.set(p[0], ctx.surfaceHeight(p[0], p[1]) + (p[2] ?? 1.7), p[1]); camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, -yaw, 0);
  const resize = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, ctx.quality === 'low' ? 1 : 2)); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); ctx.events.dispatchEvent(new Event('resize')); };
  addEventListener('resize', resize); resize();
  const only = Q.get('only')?.split(','), skip = Q.get('skip')?.split(',') || [];
  for (const [n, f] of Object.entries(MODULES)) {
    if ((only && !only.includes(n)) || skip.includes(n) || !files[f] || (MINI && n === 'pedestrians' && !only)) continue;   // Économe : pas d'habitants (30 Mo de carte graphique, 14 a charger)
    if (ctx.perdu) return;
    boot.firstElementChild.textContent = 'Chargement : ' + ({ sky: 'ciel', ground: 'sol et rivière', buildings: 'bâtiments', windmill: 'moulin', walls: 'murs et clôtures', pic: 'place Jacques Pic', vegetation: 'végétation', furniture: 'mobilier urbain', streetlights: 'éclairage public', traffic: 'circulation', pedestrians: 'habitants', train: 'gare', cyber: 'année 2077', player: 'commandes', ui: 'interface' })[n] + '…';
    try { const t0 = performance.now(); ctx.modules[n] = await (await files[f]()).create(ctx); if (LITE) { verser(renderer, scene); await new Promise(r => setTimeout(r, 0)); } console.info(`[${n}] pret en ${Math.round(performance.now() - t0)} ms`); }
    catch (e) { console.error(`[${n}]`, e); if (e instanceof RangeError && /alloc|memory|length/i.test(e.message)) return manque(ctx); }
  }
  if (!ctx.modules.sky) { scene.background = new THREE.Color(0x9ec4e8); scene.add(new THREE.HemisphereLight(0xffffff, 0x887766, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 2.5); d.position.copy(ctx.time.sunDir).multiplyScalar(500); scene.add(d); }
  if (ctx.perdu) return;
  let last = performance.now(), frames = 0;
  renderer.setAnimationLoop(now => {
    const dt = Math.min((now - last) / 1000, .1); last = now; uniforms.time.value += dt;
    if (ctx.time.speed) ctx.time.setHours(ctx.time.hours + dt * ctx.time.speed / 60);
    for (const n in ctx.modules) ctx.modules[n]?.update?.(dt);
    ctx.render ? ctx.render(dt) : renderer.render(scene, camera);
    if (++frames === 3) { boot.classList.add('done'); window.__ready = true; veille.pret(); }
  });
  window.__app = ctx;
}
main().catch(e => { console.error(e); boot.firstElementChild.textContent = 'Erreur de chargement : ' + e.message; });
