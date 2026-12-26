import * as THREE from 'three';
// Heure legale francaise -> position reelle du soleil a Cintegabelle. x=est, y=haut, z=sud.
export function makeTime(meta, uniforms) {
  const rad = Math.PI / 180;
  const T = { hours: 15, day: 172, speed: 0, /* minutes simulees par seconde reelle */ sunDir: new THREE.Vector3(), sunElev: 0, night: 0,
    setHours(h) { T.hours = ((h % 24) + 24) % 24; T.compute(); }, setDay(d) { T.day = d; T.compute(); },
    compute() {
      const n = T.day, B = 2 * Math.PI * (n - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
      const dst = n >= 87 && n < 300 ? 2 : 1, solar = T.hours - dst + meta.lon / 15 + eot / 60, ha = (solar - 12) * 15 * rad;
      const dec = 23.44 * rad * Math.sin(2 * Math.PI * (284 + n) / 365), la = meta.lat * rad;
      const s = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha);
      T.sunElev = Math.asin(s) / rad; T.sunDir.set(-Math.cos(dec) * Math.sin(ha), s, -(Math.cos(la) * Math.sin(dec) - Math.sin(la) * Math.cos(dec) * Math.cos(ha))).normalize();
      T.night = 1 - THREE.MathUtils.smoothstep(T.sunElev, -6, 3); uniforms.night.value = T.night;   // 0 jour .. 1 nuit
    } };
  T.compute(); return T;
}
