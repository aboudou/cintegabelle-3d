// Automotrice regionale articulee : 4 caisses, 72 m, bogies partages. Repere de caisse : x lateral, y au-dessus du rail, z vers l'avant.
// Geometrie : pipeline/vehicles/train.mjs (surfaces lisses, vitrages et amenagement interieur reels, deux niveaux de detail) ; ici : materiaux et lecture. Aucun logo de marque.
import * as THREE from 'three';
import { Planche, FONT } from '../world/station_kit.js';
import { bin, geometry, corpsFrag, verreFrag } from './carModels.js';
import { REG as R } from './carRegions.js';
import { CYG, cyUniforms } from '../cyber/etat.js';
export const DIM = { long: 72, bout: 19.5, milieu: 16.5, bogie: 4.1, porteBout: 7.2, porteMil: 4.35, demiPorte: .68, bas: .6, haut: 2.62 };
export const DEST = ['TOULOUSE', 'FOIX'];
function atlas() { const P = new Planche(512, 256), t = (n, w, h, s, px, col, bg, sp = 0) => P.add(n, w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = col; g.font = `700 ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; if ('letterSpacing' in g) g.letterSpacing = sp + 'px'; g.fillText(s, w / 2, h / 2 + 2); }); t('d0', 256, 56, DEST[0], 46, '#fff', '#000', 3); t('d1', 250, 56, DEST[1], 46, '#fff', '#000', 3); t('ter', 160, 80, 'TER', 76, '#fff', '#000', 2); return P; }
const VARY = '#include <common>\nattribute vec4 aA; attribute float aD, iF; flat varying float vG, kF; flat varying vec3 vC; flat varying vec4 vSt, vS2; varying vec3 vR, vW; varying float vJ, vA;';
const VINI = 'vec3 objectNormal = normal.xyz; vG = aA.x; vC = vec3(.5); vSt = vec4(0., 0., 0., 1.); vS2 = vec4(0., aA.y * .0617 + .03, 0., 0.); vR = position; vW = vec3(0.); vA = aA.w / 255.; vJ = aD; kF = iF;';
export function trainMaterial(ctx) {
  const P = atlas(), tx = P.texture(4); tx.colorSpace = THREE.NoColorSpace; const V = n => { const [a, b, c, d] = P.uv(n); return `vec4(${[a, b, c - a, d - b].map(v => v.toFixed(5)).join()})`; }, U = { uDest: { value: 0 }, uFront: { value: 1 }, uOn: { value: 1 } }, r = n => `r == ${R[n]}`;
  const uni = s => { cyUniforms(s); Object.assign(s.uniforms, U, { tTr: { value: tx }, uNuit: ctx.uniforms.night, uT: ctx.uniforms.time }); s.vertexShader = s.vertexShader.replace('#include <common>', VARY).replace('#include <beginnormal_vertex>', VINI); };
  const m = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .04 }), g = new THREE.MeshStandardMaterial({ roughness: .03, metalness: 0, transparent: true, depthWrite: false });
  m.onBeforeCompile = s => { uni(s); corpsFrag(s, /* glsl */`
flat varying float kF; uniform sampler2D tTr; uniform float uDest, uFront, uOn;${CYG}
float txt(vec4 q, vec2 u) { return u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1. ? 0. : texture2D(tTr, q.xy + u * q.zw).r; }
float dest(vec2 u) { return uDest < .5 ? txt(${V('d0')}, u) : txt(${V('d1')}, u); }`, /* glsl */`
{ int r = int(vG + .5); float jour = 1. - uNuit, sg = vR.x > 0. ? -1. : 1.;
  if (r >= ${R.tBlanc} && r <= ${R.tCuivre}) { vec3 c = vec3(.5); gE = vec3(0.); gCC = 0.; gCR = .06; gM = 0.; gR = .5; gH = 0.;
    // salissures : poussiere de frein en bas, coulures verticales sous les baies, voile general
    float px = length(fwidth(vR)), sale = smoothstep(1.35, .35, vR.y) * (.45 + .55 * vn(vR * vec3(3., 2., 2.4))) * .5 + .10 * vn(vec3(vR.z * 16., vR.y * 1.1, 4.)) * smoothstep(3., .8, vR.y);
    if (r <= ${R.tJaune}) { c = r == ${R.tBlanc} ? vec3(.72, .73, .72) : r == ${R.tGris} ? vec3(.24, .255, .27) : r == ${R.tBas} ? vec3(.085, .09, .095) : r == ${R.tToit} ? vec3(.36, .37, .37) : r == ${R.tRouge} ? vec3(.43, .012, .022) : vec3(.83, .43, .018); gCC = r == ${R.tToit} ? 0. : .9; gR = r == ${R.tToit} ? .7 : .42; gH = r == ${R.tToit} ? 0. : (vn(vR * vec3(2.2, 3., 1.3)) * .0009);
      if (r == ${R.tToit}) c *= .8 + .3 * vn(vR * vec3(5., 5., 1.4)); c = mix(c, vec3(.13, .105, .08), clamp(sale, 0., .6)); gCC *= 1. - .8 * sale; gCR += .3 * sale;
      if (r == ${R.tBlanc} && abs(vR.x) > 1.3) { float cab = step(8.6, vR.z), z = cab > .5 ? vR.z - 10.4 : vR.z; c = mix(c, vec3(.035, .04, .05), txt(${V('ter')}, vec2(z * sg / .62 + .5, (vR.y - 1.135) / .21))); } }
    else if (${r('tBande')}) { c = vec3(.009); gR = .18; gCC = 1.; gCR = .04; }
    else if (${r('tAffF')} || ${r('tAffL')}) { c = vec3(.006); gR = .15; gCC = .6; bool f = ${r('tAffF')}; float za = vR.z > 8. ? vR.z - ${(DIM.porteBout + 1.75).toFixed(2)} : vR.z; vec2 u = f ? vec2(vR.x / 1.6 + .5, (vR.y - 3.09) / .26) : vec2(za * sg / 1.02 + .5, (vR.y - 2.095) / .19), nb = f ? vec2(112., 18.) : vec2(96., 18.), q = floor(u * nb), h = fract(u * nb) - .5; float fw = fwidth(u.x) * nb.x, l0 = dest(u), l1 = step(.45, dest((q + .5) / nb)) * smoothstep(.48, .3, length(h)) * 1.7; gE = vec3(1., .42, .04) * mix(l1, l0, smoothstep(.25, .6, fw)) * (1.2 + uNuit); }
    else if (${r('tLampB')} || ${r('tLampR')} || ${r('tLampC')}) { float f = kF * uFront; c = vec3(.6); gM = .4; gR = .1; vec3 b = vec3(1., .95, .87) * (2. + 9. * uNuit), rg = vec3(1., .02, .01) * (2.2 + 3. * uNuit); gE = (f > 0. ? (${r('tLampR')} ? vec3(0.) : b) : (${r('tLampB')} ? vec3(0.) : rg)) * uOn; if (${r('tLampR')}) c = vec3(.4, .02, .02); }
    else if (${r('tLum')}) { c = vec3(.9, .87, .8); gE = c * uOn * (1.1 * jour + 2.6 * uNuit); }
    else if (${r('tInt')}) c = vec3(.68, .68, .655); else if (${r('tSiegeB')} || ${r('tSiegeR')}) { float t = 1. - smoothstep(.001, .004, px); vec2 u = vR.xy * 130.; float mo = step(.5, fract((vR.x + vR.y) * 26.)) * step(.62, vh(vec3(floor(vR.xy * 26.), 3.))); c = ${r('tSiegeB')} ? mix(vec3(.028, .05, .13), vec3(.07, .11, .22), mo * t) : mix(vec3(.17, .018, .03), vec3(.27, .05, .05), mo * t); gR = .95; }
    else if (${r('tSol')}) { c = vec3(.10, .105, .115) * (.9 + .25 * vh(floor(vR * 260.)) * (1. - smoothstep(.002, .006, px))); gR = .7; } else if (${r('tBarre')}) { c = vec3(.83, .47, .02); gR = .3; gCC = .5; }
    else if (${r('tGrille')}) { c = vec3(.02); gR = .9; } else if (${r('tBogie')}) { c = mix(vec3(.055, .048, .042), vec3(.13, .085, .05), vn(vR * 14.) * .7); gR = .85; gM = .2; } else if (${r('tRoue')}) { float q = length(vec2(vR.y - .43, abs(vR.z) - 1.15)); c = q > .418 ? vec3(.5, .49, .47) : mix(vec3(.10, .075, .055), vec3(.17, .12, .08), vn(vR * 20.)); gM = q > .418 ? .95 : .3; gR = q > .418 ? .22 : .75; }
    else if (${r('tIso')}) { c = vec3(.22, .055, .03); gR = .25; gCC = 1.; } else if (${r('tBouton')}) { c = vec3(.05, .35, .12); gE = vec3(.1, 1., .3) * (.5 + 1. * uNuit) * uOn; } else if (${r('tCuivre')}) { c = vec3(.5, .24, .12); gM = .8; gR = .45; }
    if (vJ < .05 && r <= ${R.tBande}) { float pj = max(fwidth(vJ), 1e-5), l = .0028, w = max(l, pj * .6), k = (1. - smoothstep(w - pj * .5, w + pj * .5, vJ)) * l / w; c *= 1. - .9 * k; gCC *= 1. - k; float e = clamp((vJ - l) / .006, 0., 1.); gH += -.002 * (1. - e) * (1. - e) * (1. - smoothstep(.001, .004, pj)); }
    if (uCy.z > 0. && r <= ${R.tBande}) { // livree de 2077 : caisse noire, bandeaux lumineux
      float q = cyAt(vec3(uCy.x + 1., 0., uCy.y)), rouge = r == ${R.tRouge} || r == ${R.tJaune} ? 1. : 0.; c = mix(c, r == ${R.tToit} ? vec3(.02) : vec3(.022, .026, .030) + rouge * vec3(.10, .004, .02), q); gR = mix(gR, .28, q); float l1 = 1. - smoothstep(.014, .022, abs(vR.y - 1.02)), l2 = 1. - smoothstep(.012, .020, abs(vR.y - 2.78)); if (abs(vR.x) > 1.2) gE += q * (vec3(.06, .85, 1.) * l1 * (2.4 + 3. * smoothstep(.85, 1., fract(vR.z * .05 - uCyT * .5))) + vec3(1., .06, .42) * l2 * 2.6); }
    diffuseColor.rgb = c; }
  // salle eclairee : panneaux, sieges, voyageurs recoivent la lumiere des bandes du plafond
  if ((r >= ${R.tInt} && r <= ${R.tBarre}) || ${r('habit')} || ${r('peau')} || ${r('cheveux')}) if (vR.z < 14.6) gE += diffuseColor.rgb * mix(gAO, 1., .35) * uOn * (.20 * jour + .60 * uNuit) * vec3(1., .93, .82); }`); };
  g.onBeforeCompile = s => { uni(s); verreFrag(s); }; m.shadowSide = THREE.DoubleSide; m.customProgramCacheKey = () => 'ter-corps'; g.customProgramCacheKey = () => 'ter-verre'; return { m, g, U };
}
/** { near, mid } -> { bout, milieu, vantail, vantailB, bogie, soufflet, panto } -> { corps, verre? } */
export async function makeGeometries(ctx, lod) { const dir = ctx.baseUrl + 'models/vehicules/', I = (await (await fetch(dir + 'ter.json')).json())[lod], b = await bin(`${dir}ter_${lod}.bin`), G = {}; for (const n in I) { G[n] = {}; for (const k in I[n]) G[n][k] = geometry(b, I[n][k], 1600); } return G; }
