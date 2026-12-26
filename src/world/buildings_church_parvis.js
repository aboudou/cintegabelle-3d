// Parvis de l'eglise Notre-Dame : trace, surfaces praticables et collisions (sans rendu, testable dans node).
// Repere de la facade ouest : u = de l'angle nord-est vers le sud-ouest, d = distance devant le mur, y = altitude. Cotes : PCRS 5 cm, LiDAR, photo.
import { makeCollision } from '../core/collision.js';
const A = [-20, -110.51], B = [-37.24, -94.03], LEN = Math.hypot(B[0] - A[0], B[1] - A[1]), R = [(B[0] - A[0]) / LEN, (B[1] - A[1]) / LEN], N = [-R[1], R[0]];
export const FRONT = { A, B, LEN, R, N };
/** (u, d) -> [x, z] et retour */
export const at = (u, d) => [A[0] + R[0] * u + N[0] * d, A[1] + R[1] * u + N[1] * d];
export const ud = (x, z) => [(x - A[0]) * R[0] + (z - A[1]) * R[1], (x - A[0]) * N[0] + (z - A[1]) * N[1]];
export const Y = 30.33, STREET = 29.2, RISE = .187;               // dallage, rue au pied du mur, hauteur de marche
export const FACE = 7.72, U0 = 1.12, U1 = 27.55;                  // nu du soutenement, about nord-est, about sud-ouest
/** des de la balustrade le long de la rue (u) ; le premier est le gros pilier d'angle */
export const DES = [1.48, 4.3, 7.15, 10, 12.85, 15.7, 18.55, 21.4, 24.3, 27.2], RAIL = 7.42;
/** pilier de tete de l'escalier et pilier pres de la facade, sur l'about nord-est */
export const P2 = [1.4, 5.62], P3 = [1.4, 1.55];
/** nez des marches, de la plus haute (parvis) a la plus basse : [contre le mur, coude gauche, coude droit, pied de la facade] */
export const STEPS = [
  [[-24.54, -113.89], [-24.35, -114.08], [-24.0, -114.08], [-20.0, -110.95]], [[-24.62, -113.97], [-24.15, -114.45], [-23.82, -114.45], [-19.78, -111.45]], [[-24.9, -114.26], [-24.25, -114.95], [-23.68, -114.95], [-19.6, -111.95]],
  [[-25.26, -114.64], [-24.45, -115.46], [-23.57, -115.46], [-19.45, -112.5]], [[-25.59, -114.99], [-24.65, -115.96], [-23.46, -115.96], [-19.3, -113.05]], [[-25.95, -115.36], [-24.85, -116.47], [-23.35, -116.47], [-19.2, -113.6]]];
export const stepY = k => Y - RISE * k;
/** rampe et palier de bois devant le grand portail, seuil du petit portail : [u0, u1, d0, d1, y0, y1] */
export const RAMP = [2.45, 5.35, .1, 1.75, Y + .02, 30.62], DECK = [5.35, 9.2, .1, 1.75, 30.62, 30.62], SILL = [15.7, 18.36, -.1, .55, 30.5, 30.5], END = [U1, U1 + 1.5];
/** raccord en pente douce au sud-ouest : nul contre la maison voisine, 0,45 m cote rue */
export const endY = (u, d) => Y - .45 * Math.max(0, Math.min(1, (u - END[0]) / (END[1] - END[0]))) * Math.max(0, Math.min(1, d / FACE));
const quad = (u0, u1, d0, d1) => [at(u0, d0), at(u1, d0), at(u1, d1), at(u0, d1)];
/** surfaces praticables */
export function surfaces() {
  const S = STEPS.slice(1).map((s, k) => ({ ring: [...s, ...[...STEPS[k]].reverse()], height: stepY(k + 1) }));
  S.push({ ring: [...STEPS[0], at(U0, 0), at(U0, 6)], height: Y }, { ring: quad(U0, U1, -.05, FACE), height: Y });
  S.push({ ring: quad(...RAMP.slice(0, 4)), height: (x, z) => RAMP[4] + (RAMP[5] - RAMP[4]) * (ud(x, z)[0] - RAMP[0]) / (RAMP[1] - RAMP[0]) }, { ring: quad(...DECK.slice(0, 4)), height: DECK[4] }, { ring: quad(...SILL.slice(0, 4)), height: SILL[4] });
  S.push({ ring: quad(END[0], END[1], .05, FACE), height: (x, z) => endY(...ud(x, z)) });
  return S;
}
/** bandes infranchissables (murs et garde-corps) : anneaux minces compatibles avec makeCollision */
export function walls() {
  const o = [], seg = (p, q, e) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [(q[1] - p[1]) / l * e, -(q[0] - p[0]) / l * e]; o.push({ id: 'eglise_parvis_m', h: 1, holes: [], ring: [[p[0] + n[0], p[1] + n[1]], [q[0] + n[0], q[1] + n[1]], [q[0] - n[0], q[1] - n[1]], [p[0] - n[0], p[1] - n[1]]] }); };
  seg(at(U0, RAIL + .05), at(U1, RAIL + .05), .25); seg(at(P2[0], P2[1] - .28), at(P2[0], RAIL), .24); seg(at(P3[0], .02), at(P3[0], P3[1] + .28), .24);   // garde-corps
  seg(at(U0 + .1, 5.9), at(U0 + .1, FACE - .05), .1);                                                                                                         // about du soutenement, le long des marches
  seg(at(RAMP[0] + .35, 1.78), at(DECK[0] + .2, 1.78), .05);                                                                                                  // garde-corps de la rampe
  return o;
}
/** branche surfaces et collisions sur le contexte (une seule fois) */
export function install(ctx) {
  if (!ctx.platforms || ctx.parvis) return; const S = surfaces(); for (const s of S) ctx.platforms.add(s);
  // Le sol "nu" suit le parvis : le joueur traite comme un pont toute surface a plus de 0,7 m du terrain (src/player/nav.js).
  const g = ctx.groundHeight, P = S.map(s => ({ ...s, x0: Math.min(...s.ring.map(p => p[0])), x1: Math.max(...s.ring.map(p => p[0])), z0: Math.min(...s.ring.map(p => p[1])), z1: Math.max(...s.ring.map(p => p[1])) }));
  const inR = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  ctx.groundHeight = (x, z) => { let y = g(x, z); if (x < -48 || x > -18 || z < -118 || z > -88) return y; for (const p of P) if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && inR(p.ring, x, z)) y = Math.max(y, typeof p.height === 'function' ? p.height(x, z) : p.height); return y; };
  if (ctx.collision?.resolve) { const base = ctx.collision.resolve, own = makeCollision(walls()).resolve; ctx.collision.resolve = (x, z, r) => { const o = base(x, z, r); if (o[0] < -48 || o[0] > -18 || o[1] < -118 || o[1] > -88) return o; const q = own(o[0], o[1], r); return q[0] === o[0] && q[1] === o[1] ? o : base(q[0], q[1], r); }; }
  ctx.parvis = { surfaces: S };
}
