// Mise en place commune (une seule fois, quel que soit l'ordre de chargement des deux modules).
import { getLife } from './common.js'; import { buildNetwork } from './network.js'; import { buildObstacles, buildParked } from './parking.js'; import { buildWalk } from './walk.js';
export function setup(ctx) {
  const L = getLife(ctx); if (L.net) return L;
  L.net = buildNetwork(ctx); L.obst = buildObstacles(ctx); L.parked = buildParked(ctx, L.net, L.obst); L.walk = buildWalk(ctx, L.net, L.obst, L.parked); L.crossings = L.walk.crossings; return L;
}
