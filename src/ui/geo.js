// Lambert-93 (RGF93, GRS80) -> WGS84 : inverse exacte de la conique conforme de Lambert (2 paralleles, 44 et 49 degres).
const R = Math.PI / 180, A = 6378137, F = 1 / 298.257222101, E = Math.sqrt(2 * F - F * F);
const iso = p => Math.log(Math.tan(Math.PI / 4 + p / 2) * ((1 - E * Math.sin(p)) / (1 + E * Math.sin(p))) ** (E / 2)), gn = p => A / Math.sqrt(1 - (E * Math.sin(p)) ** 2);
const P0 = 46.5 * R, P1 = 44 * R, P2 = 49 * R, L0 = 3 * R;
const N = Math.log(gn(P2) * Math.cos(P2) / (gn(P1) * Math.cos(P1))) / (iso(P1) - iso(P2)), C = gn(P1) * Math.cos(P1) / N * Math.exp(N * iso(P1)), YS = 6600000 + C * Math.exp(-N * iso(P0));
export function lambertToWgs(e, n) {
  const dx = e - 700000, dy = YS - n, r = Math.hypot(dx, dy), L = -Math.log(r / C) / N; let p = 2 * Math.atan(Math.exp(L)) - Math.PI / 2;
  for (let i = 0; i < 12; i++) { const s = E * Math.sin(p); p = 2 * Math.atan(((1 + s) / (1 - s)) ** (E / 2) * Math.exp(L)) - Math.PI / 2; }
  return { lat: p / R, lon: (L0 + Math.atan2(dx, dy) / N) / R };
}
export const localToWgs = (meta, x, z) => lambertToWgs(meta.origin[0] + x, meta.origin[1] - z);
/** lever et coucher (heure legale), memes formules que src/core/time.js ; null si le soleil ne se leve pas */
export function sunTimes(day, meta) {
  const B = 2 * Math.PI * (day - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B), dst = day >= 87 && day < 300 ? 2 : 1;
  const dec = 23.44 * R * Math.sin(2 * Math.PI * (284 + day) / 365), la = meta.lat * R, noon = 12 + dst - meta.lon / 15 - eot / 60;
  const c = (Math.sin(-.833 * R) - Math.sin(la) * Math.sin(dec)) / (Math.cos(la) * Math.cos(dec)), h = Math.acos(Math.max(-1, Math.min(1, c))) / R / 15;
  return { rise: noon - h, set: noon + h, noon };
}
