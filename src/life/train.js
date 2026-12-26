// Gare et TER. La rame dessert le quai (4 min), repart, s'absente et revient en alternant les sens ; elle suit la voie caisse par caisse.
// API : { group, position, state: { phase, sens, vitesse, s, destination, portes }, speed, gare, update(dt) }. Test : ?ter=quai|depart|arrivee|absent[,secondes[,vitesse du scenario]]
import * as THREE from 'three';
import { axe, pose, locate, QUAI, PN, S1 } from '../world/ground_rail.js';
import { S0 } from '../world/ground_track.js';
import { buildStation } from '../world/station.js';
import { makeGeometries, trainMaterial, DIM, DEST } from './trainModel.js';
import { INVISIBLE } from './carModels.js';
import { CY } from '../cyber/etat.js';
const QUAI_T = 240, ABSENT = 25, DEMI = DIM.long / 2, VMAX = 34, DT = .05, LARG = 1.46;
/** courbe de depart : effort limite puis puissance limitee, a-coup borne ; distance parcourue selon le temps, jusqu'a la distance D */
function courbe(D, a0, puiss, jerk) { const d = [0], v = [0]; let x = 0, u = 0, a = 0; while (x < D) { const but = u > VMAX ? 0 : Math.min(a0, puiss / Math.max(u, 1)) * Math.min(1, (VMAX - u) / 2 + .02); a += Math.max(-jerk * DT, Math.min(jerk * DT, but - a)); u += a * DT; x += u * DT; d.push(x); v.push(u); if (d.length > 6000) break; } return { d, v, T: (d.length - 1) * DT }; }
const lire = (A, t) => { const f = Math.min(Math.max(t / DT, 0), A.length - 1.001), i = f | 0; return A[i] + (A[i + 1] - A[i]) * (f - i); };
export async function create(ctx) {
  const gare = await buildStation(ctx), group = new THREE.Group(); group.name = 'ter'; const G = await makeGeometries(ctx, 'mid'), { m: mat, g: verre, U } = trainMaterial(ctx), fins = [], gros = [], N = { bout: 2, milieu: 2, vantail: 12, vantailB: 12, bogie: 5, soufflet: 3, panto: 1 }, I = {};
  // deux niveaux de detail partageant matrices et sens de marche ; le verre suit la caisse
  const poser = (G, lot) => { for (const k in N) for (const q in G[k]) { const g = G[k][q], o = new THREE.InstancedMesh(g, q === 'corps' ? mat : verre, N[k]), a = I[k]; if (a) { o.instanceMatrix = a.instanceMatrix; g.setAttribute('iF', a.geometry.attributes.iF); } else { g.setAttribute('iF', new THREE.InstancedBufferAttribute(new Float32Array(N[k]).fill(1), 1)); if (k === 'bout') g.attributes.iF.setX(1, -1); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); I[k] = o; } o.name = `ter_${k}_${q}`; o.castShadow = o.receiveShadow = q === 'corps'; if (q !== 'corps') o.renderOrder = 2; o.frustumCulled = false; group.add(o); lot.push(o); } };
  poser(G, gros);   // caisse 0 : cote nord (Toulouse) ; caisse 1 : cote sud (Foix)
  if (ctx.quality !== 'low') { const t = () => { if (!window.__ready) return setTimeout(t, 200); makeGeometries(ctx, 'near').then(F => { poser(F, fins); fins.forEach(o => { o.visible = false; }); }).catch(e => console.warn('[ter] detail', e.message)); }; t(); }
  ctx.scene.add(group);
  // ---------------- cinematique ----------------
  const NORD = QUAI.stop - (S0 + DEMI + 6), SUD = (S1 - DEMI - 6) - QUAI.stop, dep = { '-1': courbe(NORD, .85, 11, .5), 1: courbe(SUD, .85, 11, .5) }, arr = { '-1': courbe(NORD, .68, 24, .35), 1: courbe(SUD, .68, 24, .35) };
  const A = {}, B = {}, C = {}, M = new THREE.Matrix4(), R = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), position = new THREE.Vector3(), state = { phase: 'quai', t: 0, sens: -1, cote: -1, s: QUAI.stop, vitesse: 0, portes: 0, destination: DEST[0] };
  // sens : direction du prochain (ou de l'actuel) mouvement, -1 vers Toulouse ; cote : extremite ou la rame est sortie
  const base = (a, b) => { Z.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize(); X.set(Z.z, 0, -Z.x).normalize(); Y.crossVectors(Z, X); return M.makeBasis(X, Y, Z); };
  const caisse = [], place = s => {                               // s : milieu de la rame
    const p0 = axe(s - DEMI + DIM.bogie, A), p1 = axe(s - DIM.milieu, B); caisse[0] = base(p1, p0).setPosition(p1.x, p1.y, p1.z).clone(); I.bout.setMatrixAt(0, caisse[0]);
    const p4 = axe(s + DEMI - DIM.bogie, A), p3 = axe(s + DIM.milieu, C); caisse[3] = base(p3, p4).setPosition(p3.x, p3.y, p3.z).clone(); I.bout.setMatrixAt(1, caisse[3]);
    const p2 = axe(s, A); caisse[1] = base(p1, p2).setPosition((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, (p1.z + p2.z) / 2).clone(); I.milieu.setMatrixAt(0, caisse[1]); caisse[2] = base(p2, p3).setPosition((p2.x + p3.x) / 2, (p2.y + p3.y) / 2, (p2.z + p3.z) / 2).clone(); I.milieu.setMatrixAt(1, caisse[2]);
    [s - DEMI + DIM.bogie, s - DIM.milieu, s, s + DIM.milieu, s + DEMI - DIM.bogie].forEach((q, i) => { const a = axe(q - 1.15, A), b = axe(q + 1.15, B); I.bogie.setMatrixAt(i, base(a, b).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)); });
    [s - DIM.milieu, s, s + DIM.milieu].forEach((q, i) => { const a = axe(q - .5, A), b = axe(q + .5, B); I.soufflet.setMatrixAt(i, base(a, b).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)); });
    I.panto.setMatrixAt(0, M.copy(caisse[1])); const pt = axe(s, A); position.set(pt.x, pt.y, pt.z); for (const k in I) if (!k.startsWith('vantail')) I[k].instanceMatrix.needsUpdate = true; };
  // vantaux : [caisse, z de la porte] x cotes x moities. Seul le cote du quai s'ouvre.
  const PT = [[0, DIM.porteBout], [1, -DIM.porteMil], [1, DIM.porteMil], [2, -DIM.porteMil], [2, DIM.porteMil], [3, DIM.porteBout]], mir = new THREE.Matrix4(), portes = o => { let n = 0; for (const [c, z] of PT) for (const cote of [1, -1]) { X.setFromMatrixColumn(caisse[c], 0); const l = axe(state.s, A), quai = (X.x * l.dz - X.z * l.dx) * cote > 0, e = quai ? o : 0, sort = Math.min(1, e * 4) * .055, gl = Math.max(0, (e - .2) / .8) * .64; for (const h of [1, -1]) { mir.makeRotationY(cote > 0 ? 0 : Math.PI).setPosition(cote * sort, 0, z); R.makeTranslation(0, 0, h * gl); (h > 0 ? I.vantail : I.vantailB).setMatrixAt(n, M.multiplyMatrices(caisse[c], mir).multiply(R)); } n++; } I.vantail.instanceMatrix.needsUpdate = I.vantailB.instanceMatrix.needsUpdate = true; };
  // ---------------- horaires ----------------
  const service = () => { const h = ctx.time.hours; return CY.on || h >= 5.5 && h < 23; }, dest = () => { state.destination = DEST[state.sens < 0 ? 0 : 1]; U.uDest.value = state.sens < 0 ? 0 : 1; U.uFront.value = state.sens < 0 ? 1 : -1; };
  const phase = (p, t = 0) => { state.phase = p; state.t = t; dest(); };
  const q = (ctx.params?.get('ter') || '').split(','); let rythme = q[2] !== undefined ? +q[2] : 1, force = !!q[0]; if (q[3]) state.sens = state.cote = +q[3]; phase(service() || force ? 'quai' : 'absent', 6);
  if (q[0] === 'arrivee') { state.sens = -state.cote; phase('arrivee', +q[1] || 0); } else if (q[0]) phase(q[0], +q[1] || 0);
  let heure = ctx.time.hours, vu = null, dernier = -1;
  const step = dt => {
    // changement d'heure impose par le visiteur : la gare se remet dans l'etat attendu
    const saut = Math.abs(ctx.time.hours - heure); heure = ctx.time.hours; if (saut > .05 && saut < 23.9 && !force) { if (service() && state.phase !== 'quai') phase('quai', 5); else if (!service()) phase('absent'); }
    state.t += dt * rythme;
    if (state.phase === 'quai') { state.s = QUAI.stop; state.vitesse = 0; if (state.t > QUAI_T) phase('depart', state.t - QUAI_T); }
    if (state.phase === 'depart') { const c = dep[state.sens]; state.s = QUAI.stop + state.sens * lire(c.d, state.t); state.vitesse = lire(c.v, state.t); if (state.t >= c.T) { state.cote = state.sens; state.sens = -state.sens; phase('absent'); } }
    if (state.phase === 'absent') { state.vitesse = 0; if (state.t > ABSENT) { if (service() || force) { state.sens = -state.cote; phase('arrivee'); } else state.t = ABSENT; } }
    if (state.phase === 'arrivee') { const c = arr[state.cote]; state.s = QUAI.stop + state.cote * lire(c.d, c.T - state.t); state.vitesse = lire(c.v, c.T - state.t); if (state.t >= c.T) { phase('quai', state.t - c.T); state.s = QUAI.stop; state.vitesse = 0; } }
    // portes : ouverture 2 s apres l'arret, fermeture 9 s avant le depart
    const p = state.phase === 'quai' ? Math.max(0, Math.min(1, (state.t - 2) / 2.2, (QUAI_T - 7 - state.t) / 2.2)) : 0; state.portes = p * p * (3 - 2 * p);
  };
  // ---------------- obstacles pour le promeneur et les habitants : rame, abri, clotures, poteaux ----------------
  const res = ctx.collision.resolve, near = (x, z) => x < -780 && z > 480 && z < 1200, push = (x, z, r, a) => { const dx = a[2] - a[0], dz = a[3] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), ex = x - a[0] - dx * t, ez = z - a[1] - dz * t, d = Math.hypot(ex, ez), m = r + a[4]; return d < m && d > 1e-6 ? [x + ex / d * (m - d), z + ez / d * (m - d)] : null; };
  ctx.collision.resolve = (x, z, r) => { let o = res(x, z, r); if (!near(o[0], o[1])) return o; for (let k = 0; k < 2; k++) for (const a of gare.solid) if (Math.abs(a[0] - o[0]) < 14 && Math.abs(a[1] - o[1]) < 14) o = push(o[0], o[1], r, a) || o;
    if (state.phase !== 'absent') { const l = locate(o[0], o[1]); if (l && Math.abs(l.s - state.s) < DEMI + .3 + r && Math.abs(l.n) < LARG + r) { const du = DEMI + .3 + r - Math.abs(l.s - state.s), dn = LARG + r - Math.abs(l.n); o = du < dn ? pose(l.s + Math.sign(l.s - state.s) * du, l.n) : pose(l.s, (l.n < 0 ? -1 : 1) * (LARG + r)); } } return o; };
  const E = ctx.camera.position, FR = new THREE.Frustum(), PM = new THREE.Matrix4(), SP = new THREE.Sphere(new THREE.Vector3(), 17), champ = () => { SP.radius = ctx.time.sunElev < 22 ? 30 : 17; FR.setFromProjectionMatrix(PM.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse)); for (let i = 0; i < 4; i++) { const e = caisse[i].elements, z = i === 0 || i === 3 ? 9 : 0; if (FR.intersectsSphere((SP.center.set(e[12] + e[8] * z, e[13] + 2, e[14] + e[10] * z), SP))) return true; } return false; };   // marge pour l'ombre portee
  const update = dt => {
    step(dt); gare.update(dt); const la = state.phase !== 'absent', pt = axe(state.s, A), d = Math.hypot(pt.x - E.x, pt.z - E.z), haut = E.y > 60, v = la && d < (haut ? 1700 : 900) && (place(state.s), champ());    // hors champ, ou loin a hauteur d'homme : rien a dessiner
    if (v !== vu) group.visible = vu = v;
    // passage a niveau : annonce 20 s avant, reouverture apres le degagement
    const bas = annonce(); passage += ((bas ? 1 : 0) - passage > 0 ? 1 : -1) * Math.min(Math.abs((bas ? 1 : 0) - passage), dt * .14); gare.setCrossing(passage);
    if (!v) return; const ombre = d < 420; const pres = !!fins.length && distance() < (fin ? 27 : 24); if (ombre !== om || pres !== fin) { om = ombre; fin = pres;   // de pres : maillage fin a l'image, maillage leger pour la seule ombre
      for (const o of gros) { const c = o.name.endsWith('corps'); o.visible = c || !pres; if (c) { o.material = pres ? INVISIBLE : mat; o.castShadow = ombre; } } for (const o of fins) { o.visible = pres; o.castShadow = false; } }
    const cle = state.s + state.portes * 1e-3; if (cle !== dernier) { dernier = cle; place(state.s); portes(state.portes); } };
  const annonce = () => { if (state.phase !== 'depart' && state.phase !== 'arrivee') return false; const k = (PN - state.s) * state.sens; return k > -DEMI - 12 && k < Math.max(130, state.vitesse * 20); };
  /** distance de l'oeil a la rame (segment) */
  const distance = () => { const l = locate(E.x, E.z); if (!l) { const p = axe(state.s, A); return Math.max(0, Math.hypot(p.x - E.x, p.z - E.z) - DEMI); } return Math.hypot(Math.max(0, Math.abs(l.s - state.s) - DEMI), l.n, E.y - axe(state.s, A).y); };
  let om = null, fin = null; step(0); let passage = annonce() ? 1 : 0; update(0);
  console.info('[ter]', JSON.stringify({ tris: Object.keys(N).reduce((s, k) => s + Object.values(G[k]).reduce((t, g) => t + g.index.count / 3, 0) * N[k], 0), depart: [dep[-1].T, dep[1].T].map(v => +v.toFixed(0)), arrivee: [arr[-1].T, arr[1].T].map(v => +v.toFixed(0)) }));
  let places = null; if (ctx.quality !== 'low') fetch(ctx.baseUrl + 'models/vehicules/ter.json').then(r => r.json()).then(j => { places = j.places; }).catch(() => {});
  const VP = new THREE.Vector3(), VF = new THREE.Vector3(), assis = [];
  /** places occupees a moins de R metres de E : [{ id, x, y, z, heading, d }], pour les habitants detailles */
  const voyageurs = (E, R = 22, max = 26) => { assis.length = 0; if (!places || !group.visible || !fins.some(o => o.visible)) return assis; caisse.forEach((m, c) => { if (VP.setFromMatrixPosition(m).distanceTo(E) > R + 12) return; for (const [x, z, s] of places[c === 0 || c === 3 ? 'bout' : 'milieu'] || []) { VP.set(x, .68, z - .09 * s).applyMatrix4(m); const d = VP.distanceTo(E); if (d > R) continue; VF.set(0, 0, s).transformDirection(m); assis.push({ id: c + '/' + x + '/' + z, x: VP.x, y: VP.y, z: VP.z, heading: Math.atan2(VF.x, -VF.z), d }); } }); assis.sort((a, b) => a.d - b.d); if (assis.length > max) assis.length = max; return assis; };
  return { group, position, state, voyageurs, get speed() { return state.vitesse; }, gare, meshes: I, cars: caisse, setRate(v) { rythme = v; }, setPhase(p, t) { phase(p, t); }, step, update };
}
