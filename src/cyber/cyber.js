// Mode 2077. Rien n'est charge ni construit tant qu'on ne l'active pas. API : { on, set(actif, instant), toggle(), stats, update(dt) }. URL : ?annee=2077
import * as THREE from 'three';
import { CY } from './etat.js';
const LOIN = 3300;
export async function create(ctx) {
  const { time, events, camera } = ctx, sky = () => ctx.modules.sky, group = new THREE.Group(); group.name = 'cyber'; group.visible = false; ctx.scene.add(group); CY.night = ctx.uniforms.night;
  let D = null, V = null, C = null, sens = 0, avant = null, pluie = 0, veut = 1, job = null; const stats = {};
  const build = () => job ||= (async () => { const [a, b, c] = await Promise.all([import('./decor.js'), import('./voitures.js'), import('./cite.js')]), t0 = performance.now(), pause = () => new Promise(r => setTimeout(r)); D = a.buildDecor(ctx, group); await pause(); V = b.buildVoitures(ctx, group); await pause(); C = c.buildCite(ctx, group, D); Object.assign(stats, D.stats, { ms: Math.round(performance.now() - t0) }); console.info('[cyber]', JSON.stringify(stats)); })();
  /** heure la plus proche ou il fait vraiment nuit */
  const nuit = () => { const h0 = time.hours; let h = 21; for (; h < 27; h += .25) { time.setHours(h); if (time.sunElev < -11) break; } time.setHours(h0); return h % 24; };
  const dire = () => events.dispatchEvent(new CustomEvent('cyber', { detail: api.on }));
  const set = async (on, instant) => {
    if (on === api.on) return; api.on = on;
    if (on) { try { await build(); } catch (e) { job = null; api.on = false; dire(); throw e; } if (!api.on) return; avant = { h: time.hours, d: time.day, v: time.speed, w: sky()?.weather }; if (!ctx.params.has('t') || !instant) { time.speed = 0; time.setHours(nuit()); } CY.on = true; group.visible = true; veut = 1; }
    else { CY.on = false; if (avant) { time.speed = avant.v; time.setHours(avant.h); } }
    const u = CY.u.value; if (on || u.z <= 0) { u.x = camera.position.x; u.y = camera.position.z; } sens = on ? 1 : -1; if (!on) u.z = Math.min(u.z, 1100); if (sky()) sky().setWeather(on ? 'nuageux' : avant?.w || 'clair', instant); sky()?.setCyber?.(on, instant); ctx.modules.streetlights?.setCyber?.(on ? D.neons : null); if (instant) { u.z = on ? LOIN * 2 : 0; u.w = 0; sens = 0; group.visible = on; } else if (on) u.z = Math.max(u.z, .5); dire();
  };
  const api = { on: false, set, toggle: i => set(!api.on, i), stats, group, get voitures() { return CY.u.value.z > 0 ? V : null; }, get decor() { return D; }, get cite() { return C; },
    /** pluie voulue par l'interface (0 ou 1) */ setPluie(v) { veut = v; },
    update(dt) { const u = CY.u.value; CY.t.value = (CY.t.value + dt) % 3600;
      if (sens) { u.w += ((sens ? 1 : 0) - u.w) * Math.min(1, dt * 8); u.z += sens * dt * (22 + u.z * 2.4); if (sens < 0 && u.z < 24) u.z -= dt * 40; if (u.z > LOIN) { u.z = LOIN * 2; u.w = 0; sens = 0; } if (u.z <= 0) { u.z = u.w = 0; sens = 0; group.visible = false; } }
      if (!group.visible) return; pluie += ((api.on ? veut : 0) - pluie) * Math.min(1, dt * .8); C.update(dt, true, pluie); } };
  if (ctx.params.get('annee') === '2077') await set(true, true).catch(e => console.error('[cyber]', e));   // en cas d'echec, le village d'aujourd'hui reste utilisable
  return api;
}
