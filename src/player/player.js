// Deplacement a la premiere personne : marche, survol, clavier, souris (verrouillee ou glissee), tactile.
import * as THREE from 'three';
import '../ui/ui.css';
import { makeNav } from './nav.js';
import ROOFS from './roofs.json';      // point haut LiDAR de chaque batiment (altitude locale), meme ordre que buildings.json

const EYE = 1.7, WALK = 3, RUN = 7, FLY = 14, FLY_FAST = 45, GRAV = 12, JUMP = 4.3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (k, dt) => 1 - Math.exp(-k * dt), smooth = t => t * t * (3 - 2 * t);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const store = { get(k, d) { try { const v = localStorage.getItem('cg.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('cg.' + k, JSON.stringify(v)); } catch { /* stockage refuse */ } } };

export async function create(ctx) {
  const { camera, renderer, events, collision, data } = ctx, el = renderer.domElement, ui = document.getElementById('ui') || document.body;
  const nav = makeNav(ctx), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const emit = (n, detail) => events.dispatchEvent(new CustomEvent('player:' + n, { detail }));
  const top = new Map(data.buildings.map((b, i) => [b, (ROOFS.length === data.buildings.length ? ROOFS[i] : b.gmax + (b.h || 4) * 1.6 + 2) + 1.2]));

  const feet = new THREE.Vector3(camera.position.x, 0, camera.position.z), vel = new THREE.Vector3(), eye = camera.position;
  let yaw = -camera.rotation.y, pitch = camera.rotation.x, vy = 0, grounded = true, mode = 'walk', enabled = true, pristine = true;
  let eyeH = EYE, bobPhase = 0, bobAmp = 0, zoom = 1, zoomTo = 1, turn = 0, climbTo = null, path = null, bob = store.get('bob', !calm.matches), invert = store.get('invert', false);
  // Sans position dans l'URL : depart au bas de la rue Auguste Berger, face au clocher (le point par defaut du socle tombe dans un batiment)
  if (!ctx.params.has('pos')) { const [x, z] = nav.nearest(-103.2, -20.6); feet.set(x, 0, z); eye.set(x, ctx.surfaceHeight(x, z) + EYE, z); if (!ctx.params.has('yaw')) yaw = Math.atan2(-11.5 - x, z + 69.5); if (!ctx.params.has('pitch')) pitch = .2; camera.rotation.set(pitch, -yaw, 0, 'YXZ'); }
  { const s = ctx.surfaceHeight(feet.x, feet.z, eye.y); feet.y = s; eyeH = eye.y - s; if (eyeH > 3.5) { mode = 'fly'; feet.y = eye.y - EYE; } }

  // ---------- entrees ----------
  const keys = new Set(), MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyC', 'PageUp', 'PageDown']);
  const FIELD = 'input,select,textarea,[contenteditable="true"]', busy = e => e.ctrlKey || e.metaKey || e.altKey || e.target?.closest?.(FIELD) || (e.code === 'Space' && e.target?.closest?.('button,a,summary'));
  addEventListener('keydown', e => {
    if (!enabled || !MOVE.has(e.code) || busy(e)) return;
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code.startsWith('Page')) e.preventDefault();
    keys.add(e.code); if (e.code === 'Space' && !e.repeat) api.jump();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  const release = () => { keys.clear(); stick.x = stick.y = 0; hold.up = hold.down = false; };
  addEventListener('blur', release); document.addEventListener('visibilitychange', release);

  const look = (dx, dy) => { yaw = wrap(yaw + dx); pitch = clamp(pitch + dy, -1.45, 1.45); wake(); };
  const wake = () => { if (!pristine) return; pristine = false; if (mode === 'walk' && !nav.standable(feet.x, feet.z)) { const [x, z] = nav.nearest(feet.x, feet.z); place(x, z); } };
  const radPerPx = () => 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360)) / el.clientHeight;

  // Souris : glisser pour regarder ; clic simple = verrouillage (si le navigateur l'accepte)
  el.style.touchAction = 'none'; el.style.userSelect = 'none'; el.style.webkitUserSelect = 'none'; el.style.cursor = 'grab';
  let drag = null, lockRefused = false; const locked = () => document.pointerLockElement === el;
  const refuse = () => { if (!lockRefused) { lockRefused = true; emit('lockrefused'); } };
  const lock = () => { if (lockRefused || !el.requestPointerLock) return refuse(); try { el.requestPointerLock()?.catch?.(refuse); } catch { refuse(); } };
  document.addEventListener('pointerlockerror', refuse);
  document.addEventListener('pointerlockchange', () => { drag = null; if (!locked()) release(); emit('lock', locked()); });
  addEventListener('mousemove', e => { if (enabled && locked()) look(clamp(e.movementX, -200, 200) * .0021 / zoom, -clamp(e.movementY, -200, 200) * .0021 / zoom); });
  el.addEventListener('contextmenu', e => e.preventDefault());

  // Tactile : tiers gauche = manette, reste = regard
  const stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 }, hold = { up: false, down: false }, RAD = 46;
  const pad = document.createElement('div'); pad.className = 'cg-stick'; pad.setAttribute('aria-hidden', 'true'); pad.innerHTML = '<i></i>'; ui.append(pad);
  const showPad = () => document.documentElement.classList.add('cg-touch'); if (matchMedia('(pointer: coarse)').matches) showPad();
  const home = () => { stick.id = null; stick.x = stick.y = 0; pad.style.cssText = ''; pad.firstChild.style.transform = ''; pad.classList.remove('on'); };
  el.addEventListener('pointerdown', e => {
    if (!enabled) return; if (e.pointerType !== 'mouse') showPad();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (locked()) return;
    if (e.pointerType !== 'mouse' && stick.id === null && e.clientX < innerWidth * .42 && e.clientY > innerHeight * .4) {
      stick.id = e.pointerId; stick.ox = clamp(e.clientX, 60, innerWidth); stick.oy = clamp(e.clientY, 60, innerHeight - 60); pad.style.left = stick.ox - 56 + 'px'; pad.style.top = stick.oy - 56 + 'px'; pad.style.bottom = 'auto'; pad.classList.add('on');
    } else if (!drag) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, type: e.pointerType, button: e.button }; el.style.cursor = 'grabbing'; }
    try { el.setPointerCapture(e.pointerId); } catch { /* pointeur deja relache */ }
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerId === stick.id) { let dx = (e.clientX - stick.ox) / RAD, dy = (e.clientY - stick.oy) / RAD; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } stick.x = dx; stick.y = dy; stick.run = l > 1.5; pad.firstChild.style.transform = `translate(${dx * RAD}px,${dy * RAD}px)`; if (l > .12) wake(); }
    else if (drag && e.pointerId === drag.id && !locked()) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y, s = radPerPx() * (invert ? 1 : -1) * 1.15; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy); if (drag.moved > 4 && enabled) look(dx * s, -dy * s); }
  });
  const up = e => { if (e.pointerId === stick.id) home(); else if (drag && e.pointerId === drag.id) { const d = drag; drag = null; el.style.cursor = 'grab'; if (e.type === 'pointerup' && d.moved <= 4 && enabled) { emit('tap', d.type); if (d.type === 'mouse' && d.button === 0) lock(); } } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); if (enabled) { zoomTo = clamp(zoomTo * Math.exp(-clamp(e.deltaY, -80, 80) * .0025), 1, 2.4); wake(); } }, { passive: false });

  // ---------- placement ----------
  const veil = document.createElement('div'); veil.className = 'cg-veil'; ui.append(veil);
  const fade = () => { if (!calm.matches) veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' }); };
  const place = (x, z) => { feet.set(x, ctx.surfaceHeight(x, z), z); vel.set(0, 0, 0); vy = 0; grounded = true; eyeH = EYE; bobAmp = 0; path = null; climbTo = null; };
  const setMode0 = m => { if (m !== mode) { mode = m; emit('mode', m); } };

  // ---------- survol ----------
  const solid = (x, y, z) => { const d = ctx.bridgeHeight(x, z); if (d !== null && y > d - 1.4 && y < d + 1.6) return true;
    for (const [a, b] of [[0, 0], [.3, 0], [-.3, 0], [0, .3], [0, -.3]]) { const q = collision.buildingAt(x + a, z + b); if (q && y < (top.get(q) ?? topOf(q))) return true; } return false; };
  const topOf = q => ctx.groundHeight(q.ring[0][0], q.ring[0][1]) + (q.h || 3) + 1.2;   // annexes et murets saisis d'apres photos
  const roofUnder = (x, z) => { const q = collision.buildingAt(x, z), d = ctx.bridgeHeight(x, z); return Math.max(ctx.groundHeight(x, z) + EYE, q ? (top.get(q) ?? topOf(q)) : -99, d === null ? -99 : d + EYE); };
  const DEFLECT = [0, .5, -.5, 1, -1, 1.35, -1.35];
  const fly = (dt, f, s, u, fast) => {
    const cp = Math.cos(pitch), sp = fast ? FLY_FAST : FLY, l = Math.max(1, Math.hypot(f, s, u)), k = ease(calm.matches ? 12 : 3.5, dt), sy = Math.sin(yaw), cy = Math.cos(yaw);
    vel.x += ((f * cp * sy + s * cy) / l * sp - vel.x) * k; vel.z += ((-f * cp * cy + s * sy) / l * sp - vel.z) * k; vel.y += ((f * Math.sin(pitch) + u) / l * sp - vel.y) * k;
    if (u || (f && Math.abs(pitch) > .5)) climbTo = null;
    let y = feet.y + EYE; if (climbTo !== null) { vel.y = clamp((climbTo - y) * 1.8, 0, 22); if (climbTo - y < .3) climbTo = null; }
    const n = Math.max(1, Math.ceil(vel.length() * dt / .28)), dx = vel.x * dt / n, dz = vel.z * dt / n, dy = vel.y * dt / n;
    for (let i = 0; i < n; i++) {
      const stuck = solid(feet.x, y, feet.z); let hit = false;
      if (dx || dz) { let ok = false; for (const a of DEFLECT) { const c = Math.cos(a), q = Math.sin(a), [x, z] = nav.limit(feet.x + (dx * c - dz * q) * c, feet.z + (dx * q + dz * c) * c); if (stuck || !solid(x, y, z)) { feet.x = x; feet.z = z; ok = a === 0; break; } hit = true; } if (!ok) hit = true; }
      const lift = hit && !stuck ? Math.max(dy, Math.hypot(dx, dz)) : dy;                  // un mur devant : on monte le long, sans bloquer
      if (!solid(feet.x, y + lift, feet.z) || stuck) y += lift;
    }
    const g = ctx.groundHeight(feet.x, feet.z); y = clamp(y, g + EYE, g + 420); feet.y = y - EYE; eyeH = EYE;
  };
  const land = () => {
    const [x, z] = nav.nearest(feet.x, feet.z), y = feet.y + EYE, d = ctx.bridgeHeight(feet.x, feet.z), end = ctx.surfaceHeight(x, z) + EYE;
    if (calm.matches || (d !== null && y < d)) { place(x, z); fade(); setMode0('walk'); return; }
    let hi = Math.max(y, end); const far = Math.hypot(x - feet.x, z - feet.z); for (let i = 0; i <= far; i += .5) { const t = i / (far || 1); hi = Math.max(hi, roofUnder(feet.x + (x - feet.x) * t, feet.z + (z - feet.z) * t)); }
    const P = [[feet.x, y, feet.z], [feet.x, hi, feet.z], [x, hi, z], [x, end, z]]; path = { legs: [], t: 0, p0: pitch }; vel.set(0, 0, 0); climbTo = null;
    for (let i = 1; i < 4; i++) { const len = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]); if (len > .02) path.legs.push({ a: P[i - 1], b: P[i], d: clamp(len / (i === 3 ? 26 : 22), .25, 2.4) }); }
    path.total = path.legs.reduce((s, q) => s + q.d, 0); if (!path.legs.length) { place(x, z); setMode0('walk'); }
  };
  const follow = dt => { let t = path.t += dt; pitch = path.p0 * (1 - smooth(clamp(path.t / path.total, 0, 1)));
    for (const q of path.legs) { if (t < q.d) { const k = smooth(t / q.d); feet.set(q.a[0] + (q.b[0] - q.a[0]) * k, q.a[1] + (q.b[1] - q.a[1]) * k - EYE, q.a[2] + (q.b[2] - q.a[2]) * k); return; } t -= q.d; }
    const e = path.legs.at(-1).b; place(e[0], e[2]); pitch = 0; setMode0('walk'); };

  // ---------- marche ----------
  const step = (dx, dz) => { for (const a of DEFLECT) { const c = Math.cos(a), q = Math.sin(a); let x = feet.x + (dx * c - dz * q) * c, z = feet.z + (dx * q + dz * c) * c; [x, z] = nav.pushOut(x, z, nav.R, feet.y); if (Math.hypot(x - feet.x, z - feet.z) < .4 && nav.standable(x, z, feet.y + .15)) { feet.x = x; feet.z = z; return true; } } return false; };
  const walk = (dt, f, s, fast) => {
    const l = Math.max(1, Math.hypot(f, s)), vl = Math.hypot(vel.x, vel.z), slope = vl > .3 ? (ctx.surfaceHeight(feet.x + vel.x / vl * .8, feet.z + vel.z / vl * .8, feet.y + .15) - ctx.surfaceHeight(feet.x, feet.z, feet.y + .15)) / .8 : 0;
    const sp = (fast ? RUN : WALK) * clamp(1.5 - Math.abs(slope), .35, 1), k = ease(grounded ? 9 : 1.5, dt), sy = Math.sin(yaw), cy = Math.cos(yaw);
    vel.x += ((f * sy + s * cy) / l * sp - vel.x) * k; vel.z += ((-f * cy + s * sy) / l * sp - vel.z) * k; if (!f && !s && Math.hypot(vel.x, vel.z) < .02) vel.x = vel.z = 0;
    const dx = vel.x * dt, dz = vel.z * dt, want = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(want / .12)), x0 = feet.x, z0 = feet.z;
    for (let i = 0; i < n; i++) if (!step(dx / n, dz / n)) break;                          // n = 1 a l'arret : une voiture qui arrive nous repousse
    const got = Math.hypot(feet.x - x0, feet.z - z0); if (want > 1e-4 && got < want * .9) { const m = Math.max(.15, got / want); vel.x *= m; vel.z *= m; }
    const h = ctx.surfaceHeight(feet.x, feet.z, feet.y + .15);
    if (grounded && feet.y - h > .8) grounded = false;
    if (grounded) feet.y += (h - feet.y) * ease(16, dt); else { vy -= GRAV * dt; feet.y += vy * dt; if (feet.y <= h && vy <= 0) { feet.y = h; vy = 0; grounded = true; } }
    if (feet.y < h - .5) feet.y = h - .5;
    eyeH += (EYE - eyeH) * ease(6, dt);
    const v = grounded && dt ? got / dt : 0; bobPhase += v * dt * (v > 4.5 ? 2.5 : 3.6); bobAmp += ((bob && v > .4 ? Math.min(.032, .011 * v) : 0) - bobAmp) * ease(6, dt);
  };

  const fit = () => { const a = innerWidth / innerHeight; base = a < 1 ? 80 : 65; camera.fov = 2 * Math.atan(Math.tan(base * Math.PI / 360) / zoom) * 180 / Math.PI; camera.updateProjectionMatrix(); };
  let base = 65; fit(); events.addEventListener('resize', fit);

  const api = {
    /** pieds du promeneur (Vector3 vivant, lecture seule) */ position: feet, nav,
    /** cap en radians : 0 = nord, sens horaire */ get yaw() { return yaw; }, get pitch() { return pitch; }, get mode() { return mode; }, get locked() { return locked(); }, get landing() { return !!path; }, get speed() { return Math.hypot(vel.x, vel.z); },
    get enabled() { return enabled; }, set enabled(v) { enabled = !!v; if (!enabled) { release(); home(); drag = null; if (locked()) document.exitPointerLock(); } },
    get bob() { return bob; }, set bob(v) { bob = !!v; store.set('bob', bob); }, get invert() { return invert; }, set invert(v) { invert = !!v; store.set('invert', invert); },
    hold(k, v) { hold[k] = v; if (v) wake(); },
    jump() { wake(); if (mode === 'walk' && grounded) { vy = JUMP; grounded = false; feet.y += .02; } },
    /** se rend au point accessible le plus proche de (x, z) ; yaw en radians. Renvoie [x, z] reels. */
    teleport(x, z, y, p = 0) { pristine = false; const q = nav.nearest(x, z); place(...q); if (Number.isFinite(y)) yaw = wrap(y); pitch = clamp(p, -1.45, 1.45); setMode0('walk'); fade(); sync(0); emit('teleport'); return q; },
    setMode(m) { if (path || m === mode) return; wake();
      if (m === 'fly') { const g = Math.max(roofUnder(feet.x, feet.z), ctx.groundHeight(feet.x, feet.z)) + 26, d = ctx.bridgeHeight(feet.x, feet.z), under = d !== null && feet.y < d - 1; vel.set(0, 0, 0); vy = 0; bobAmp = 0; setMode0('fly');
        if (!under) { climbTo = g; if (calm.matches) { feet.y = g - EYE; climbTo = null; fade(); } if (pitch > -.25) path = null, tilt = -.3; } }
      else { tilt = null; land(); } },
    update(dt) {
      const k = c => keys.has(c) ? 1 : 0, dead = Math.hypot(stick.x, stick.y) > .12;
      let f = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') - (dead ? stick.y : 0), s = k('KeyD') - k('KeyA') + (dead ? stick.x : 0); f = clamp(f, -1, 1); s = clamp(s, -1, 1);
      const spin = k('ArrowRight') - k('ArrowLeft'), u = mode === 'fly' ? clamp(k('Space') + k('PageUp') - k('KeyC') - k('PageDown') + (hold.up ? 1 : 0) - (hold.down ? 1 : 0), -1, 1) : 0, fast = k('ShiftLeft') || k('ShiftRight') || (stick.run && dead);
      if (f || s || spin || u) wake(); if (pristine) return;                                // position imposee par l'URL : intacte tant qu'on n'a rien touche
      turn += (spin * 1.7 - turn) * ease(10, dt); if (Math.abs(turn) > .002) yaw = wrap(yaw + turn * dt);
      if (tilt !== null) { if (drag || locked() && Math.abs(pitch) > .6) tilt = null; else { pitch += (tilt - pitch) * ease(2.2, dt); if (Math.abs(tilt - pitch) < .01) tilt = null; } }
      if (path) follow(dt); else if (mode === 'fly') fly(dt, f, s, u, fast); else walk(dt, f, s, fast);
      sync(dt);
    },
  };
  let tilt = null;
  const sync = dt => {
    const b = Math.sin(bobPhase * 2) * bobAmp, side = Math.cos(bobPhase) * bobAmp * .5;
    eye.set(feet.x + Math.cos(yaw) * side, feet.y + eyeH + b, feet.z + Math.sin(yaw) * side); camera.rotation.set(pitch, -yaw, 0, 'YXZ');
    if (Math.abs(zoomTo - zoom) > .001) { zoom += (zoomTo - zoom) * ease(9, dt); fit(); }
  };
  return api;
}
