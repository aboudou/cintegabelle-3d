import * as THREE from 'three';
/* Materiaux du sol : MeshStandardMaterial + matieres photographiees (ground_tex.js) en coordonnees monde.
   hexa()  : pavage hexagonal a decalage et rotation aleatoires, melange par la hauteur (aucune repetition visible) ; plain() : motif regulier, sans decalage.
   Relief  : parallaxe et auto-ombrage du soleil a moins de 7 m, normales et occlusion au-dela. Transitions : lay(), la matiere la plus haute l'emporte. */
export const U = { tDet: { value: null }, tA: { value: null }, tN: { value: null }, uL: { value: new Float32Array(52) }, uC: { value: new Float32Array(39).fill(.2) }, tMat: { value: null }, tMatC: { value: null }, uTime: { value: 0 }, uHalf: { value: 1000 }, uSky: { value: new THREE.Color() }, uTree: { value: new THREE.Color() }, uEnvOff: { value: 1 },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uWet: { value: 0 }, uPier: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 0, 0)) } };
export const Q = { low: false };                                                       // quality=low : une lecture par matiere, ni parallaxe ni pavage hexagonal
const COMMON = () => /* glsl */`
${Q.low ? '#define LOWQ' : ''}
#define ENROBE 0
#define FISSURE 1
#define FIN 2
#define SABLE 3
#define GALETS 4
#define HERBE 5
#define PAVES 6
#define PIERRE 7
#define BOIS 8
#define BRIQUE 9
#define MOELLON 10
#define FEUILLES 11
#define FONTE 12
uniform mediump sampler2DArray tDet, tA, tN; uniform vec4 uL[13]; uniform vec3 uC[13]; uniform float uHalf, uWet; uniform vec3 uSun; varying vec3 vW;
vec2 gDx, gDz, gP, gV, gS; float gAO = 1., gSh = 1., gPar = 0.;
struct T { vec3 c; float h; vec2 n; float sh; };                                       // couleur lineaire, relief 0..1, pente, lumiere directe restante
struct S { vec3 c; float h; vec2 n; float r, ao, sh; };
vec3 dS(float l, vec2 p, float k){ return textureGrad(tDet, vec3(p*k, l - 5.), gDx*k, gDz*k).rgb; }   // 5 vagues, 6 nuages, 7 distances aux fissures
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
vec3 h23(vec2 p){ vec3 q = fract(vec3(p.xyx)*vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz)*q.zyx); }
// lancer de rayon dans le relief : uv corrige ; sh = part du soleil qui atteint le point
vec2 march(int l, vec2 u, vec2 a, vec2 b, vec2 v, vec2 s, float par, out float sh){
  float L = float(l), dz = uL[l].y*par, n = mix(9., 20., clamp(length(v)/uL[l].x*.3, 0., 1.)), st = 1./n, z = 1., pz = 1.; vec2 dv = v*dz*st, q = u - v*dz*(1. - uL[l].w);      // la cote moyenne du relief reste sur la surface
  float h = textureGrad(tA, vec3(q, L), a, b).a, ph = h;
  for (int i = 0; i < 20; i++) { if (h >= z || z <= 0.) break; ph = h; pz = z; z -= st; q += dv; h = textureGrad(tA, vec3(q, L), a, b).a; }
  if (z < 1.) { float d0 = pz - ph, d1 = h - z, t = clamp(d0/max(d0 + d1, 1e-4), 0., 1.); q = mix(q - dv, q, t); z = mix(pz, z, t); }
  float r = 0.; for (int i = 1; i <= 6; i++) { float f = float(i)/6.; f *= f; float g = (1. - z)*f; r = max(r, (textureGrad(tA, vec3(q + s*dz*g, L), a, b).a - z - g)*(1.3 - f)); } sh = 1. - par*clamp(r*7., 0., 1.); return q; }
T plain(int l, vec2 p, float k, float par){ k *= uL[l].x; vec2 u = p*k, a = gDx*k, b = gDz*k; float sh = 1.;
#ifndef LOWQ
  if (par > .01) u = march(l, u, a, b, gV*uL[l].x, gS*uL[l].x, par, sh);
#endif
  vec4 c = textureGrad(tA, vec3(u, float(l)), a, b); return T(c.rgb*c.rgb, c.a, 1. - 2.*textureGrad(tN, vec3(u, float(l)), a, b).rg, sh); }
T hexa(int l, vec2 p, float k, float par){
#ifdef LOWQ
  return plain(l, p, k, 0.);
#else
  float K = k*uL[l].x; vec2 a = gDx*K, b = gDz*K; if (max(dot(a, a), dot(b, b)) > 6e-4) return plain(l, p, k, 0.);      // au loin les mipmaps ont deja tout moyenne
  vec2 q = p*K*2.3, s = vec2(q.x - .57735*q.y, 1.1547*q.y), i = floor(s), f = s - i; bool up = f.x + f.y < 1.; vec3 w = up ? vec3(1. - f.x - f.y, f.x, f.y) : vec3(f.x + f.y - 1., 1. - f.x, 1. - f.y); w = w*w*w; w *= w; w /= w.x + w.y + w.z;
  vec3 c = vec3(0.); float h = 0., sh = 0., W = 0.; vec2 n = vec2(0.);
  for (int j = 0; j < 3; j++) { if (w[j] < .035) continue; vec2 o = i + (up ? (j == 0 ? vec2(0.) : j == 1 ? vec2(1., 0.) : vec2(0., 1.)) : (j == 0 ? vec2(1.) : j == 1 ? vec2(0., 1.) : vec2(1., 0.))); vec3 r = h23(o + 7.3); float an = r.z*6.2832, cs = cos(an), sn = sin(an); mat2 R = mat2(cs, sn, -sn, cs);
    vec2 u = R*(p*K) + r.xy, da = R*a, db = R*b; float g = 1.; if (par > .01) u = march(l, u, da, db, R*gV*uL[l].x, R*gS*uL[l].x, par, g);
    vec4 t = textureGrad(tA, vec3(u, float(l)), da, db); vec2 m = 1. - 2.*textureGrad(tN, vec3(u, float(l)), da, db).rg; float e = w[j]*exp2((t.a - .5)*6.); c += e*t.rgb*t.rgb; h += e*t.a; n += e*(m*R); sh += e*g; W += e; }
  return T(c/W, h/W, n/W, sh/W);
#endif
}
/** b recouvre a selon w (0..1) : les reliefs les plus hauts percent d'abord */
void lay(inout S a, S b, float w, float soft){ if (w <= .001) return; float t = w >= .999 ? 1. : clamp((b.h - a.h + (w - .5)*2.4)/soft + .5, 0., 1.); a.c = mix(a.c, b.c, t); a.n = mix(a.n, b.n, t); a.h = mix(a.h, b.h, t); a.r = mix(a.r, b.r, t); a.ao = mix(a.ao, b.ao, t); a.sh = mix(a.sh, b.sh, t); }
S surf(T t, int l, vec3 tint, float rough, float cav){ float d = t.h - uL[l].w; return S(t.c*tint/uC[l], t.h, t.n, clamp(rough - d*.12, .05, 1.), clamp(1. + min(d, 0.)*cav, .25, 1.), t.sh); }
// ancienne interface (ground_rail.js) : rg = pente, b = albedo relatif. 0 enrobe, 1 herbe, 2 terre, 3 gravier
vec3 det(float l, float size){ int m = l < .5 ? FIN : l < 1.5 ? HERBE : l < 2.5 ? SABLE : GALETS; float k = 1./(uL[m].x*size*(l > 2.5 ? 1.0 : 1.4)); T t = hexa(m, gP, k, 0.); return vec3(t.n, clamp(dot(t.c, vec3(.2126, .7152, .0722))/uL[m].z - 1., -.8, 1.2)); }
vec3 tint(float k){ return k < .5 ? vec3(1.) : k < 1.5 ? vec3(1.42, 1.32, 1.12) : k < 2.5 ? vec3(1.45, 1.10, .95) : k < 3.5 ? vec3(1.65, .80, .66) : k < 4.5 ? vec3(.74) : k < 5.5 ? vec3(1.75, 1.7, 1.55) : k < 6.5 ? vec3(1.9, 1.38, 1.22) : k < 7.5 ? vec3(1.15, .92, .74) : k < 8.5 ? vec3(1.35, .72, .68) : vec3(1.7, 1.55, 1.3); }
/** enrobe vieilli. edge : distance au bord (m, 9 = inconnue) ; tn : teinte ; bic : part de gravillons roules (bicouche) */
S bitume(float edge, vec3 tn, float bic){
  vec3 m = dS(6., vW.xz, 1./24.), m2 = dS(6., vW.zx + 7., 1./71.), m3 = dS(6., vW.xz + 3.1, 1./5.3); float aa = length(gDx) + length(gDz), near = smoothstep(.07, .012, aa); T t = hexa(ENROBE, gP, 1., 0.); vec3 K = tn;
  float v = .90 + (m.r - .5)*.50 + (m2.r - .5)*.45 + (m3.g - .5)*.22, fresh = smoothstep(75., 45., distance(vW.xz, vec2(140., -782.))); v *= mix(1., .54, fresh);
  // bandes de roulement polies, a distance fixe du bord ; axe plus gras
  if (edge < 3.15) { float b = exp(-pow((edge - .95)/.30, 2.)) + exp(-pow((edge - 2.55)/.32, 2.)); v *= 1. - .13*b*(.5 + m3.r); }
  S s = surf(t, ENROBE, vec3(.132, .129, .122)*v*K, .93, .75); s.c = mix(vec3(dot(s.c, vec3(.33))), s.c, .85);
  if (bic > .01) { T g = hexa(GALETS, gP, 3.6, 0.); S b = surf(g, GALETS, vec3(.128, .118, .105)*v*K, .90, 1.0); b.c = mix(b.c, s.c, .35); lay(s, b, bic*(.62 + (m3.b - .5)*.8), .35); }
  // reprises de tranchees : enrobe plus noir et plus fin, joint colmate au bitume
  vec2 r = vec2(vW.x*.891 + vW.z*.454, -vW.x*.454 + vW.z*.891), c = floor(r/vec2(7.2, 13.)), f = r - c*vec2(7.2, 13.); vec3 h = h23(c); vec2 lo = vec2(.4 + h.y*2., .6 + h.x*3.), hi = lo + vec2(.8 + h.x*1.1, 1.4 + h.y*5.); vec2 q = min(f - lo, hi - f) + (m3.rb - .5)*.10; float pd = min(q.x, q.y);
  if (h.z > .72 && pd > -.08) { T g = hexa(FIN, gP, 1.15, 0.); S b = surf(g, FIN, vec3(.080, .078, .075)*(.85 + h.x*.4)*mix(vec3(1.), K, .6), .92, .7); lay(s, b, smoothstep(-.006 - aa, .006 + aa, pd), .5); float seam = smoothstep(.022 + aa, .010, abs(pd))*(.4 + .6*smoothstep(.35, .6, m3.g)); s.c = mix(s.c, vec3(.032, .031, .030), seam*.75); s.r = mix(s.r, .78, seam); s.n *= 1. - .7*seam; }
  // fissures franches, fissures colmatees, ecailles de faiencage
#ifndef LOWQ
  vec3 ds = dS(7., vW.xz*mat2(.891, -.454, .454, .891), 1./6.); float rare = smoothstep(.54, .64, m2.g*.6 + m.g*.4), w = .0018 + .0045*m3.r*m3.r;
  float ck = rare*smoothstep(w + .0025 + aa*.6, w*.3, ds.r*.1)*smoothstep(.10, .012, aa)*smoothstep(.30, .55, m3.g + (t.h - .69)*-.5); s.c *= 1. - .62*ck; s.ao *= 1. - .5*ck; s.n *= 1. - .5*ck; vec2 dg = vec2(dFdx(ds.r), dFdy(ds.r));
  vec3 d2 = dS(7., vW.zx + 2.7, 1./9.); float seal = smoothstep(.60, .64, m2.b*.5 + m.b*.5)*smoothstep(.022 + .02*m3.b + aa, .012 + .02*m3.b, d2.g*.15)*(1. - .8*fresh); s.c = mix(s.c, vec3(.030, .029, .028)*(1. + (t.h - .6)*1.5), seal*.82); s.r = mix(s.r, .66, seal); s.n *= 1. - .75*seal;
  float al = smoothstep(.64, .70, m.b*.6 + m3.g*.4)*(1. - fresh)*smoothstep(.05, .008, aa); if (al > .01) { float e = dS(7., vW.xz, 1./6.).b*.05; float cr = al*smoothstep(.0038 + aa*.3, .0008, e); s.c *= 1. - .55*cr; s.ao *= 1. - .4*cr; }
  // taches d'huile
  vec2 oc = floor(vW.xz/4.3), of = vW.xz - (oc + .5)*4.3; vec3 oh = h23(oc + 91.); float od = length((of - (oh.xy - .5)*2.6)*vec2(1., .7 + oh.y*.6)) + (m3.b - .5)*.30; float oil = step(.86, oh.z)*smoothstep(.34*oh.x + .10, .02, od); s.c *= 1. - .48*oil; s.r = mix(s.r, .55, oil*.7);
  // poussiere et debris au pied des bordures, bord effrite
  if (edge < 1.) { float du = smoothstep(.75, .03, edge + (m3.r - .5)*.7); s.c = mix(s.c, vec3(.150, .130, .100)*(.7 + t.h*.5), du*.38*near + du*.2); float lf = smoothstep(.42, .06, edge)*smoothstep(.50, .66, m3.b*.55 + m.r*.45); if (lf > .02 && aa < .05) { T g = hexa(FEUILLES, gP, 1.25, 0.); float a = smoothstep(.16, .26, g.h)*step(.45, lf + g.h*.4); s.c = mix(s.c, mix(g.c, vec3(dot(g.c, vec3(.33))), .35)*vec3(.50, .45, .42), a); s.n = mix(s.n, g.n, a); s.r = mix(s.r, .8, a); s.h += a*.4; } }
#endif
  return s; }
void asphalt(out vec3 col, out vec2 slope, out float rough, float edge){ S s = bitume(edge, vec3(1.), 0.); col = s.c; slope = s.n; rough = s.r; gAO = s.ao; }
`;
const VERT = m => { m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\n#ifdef USE_FLOW\nattribute vec2 aFlow; varying vec2 vFlow;\n#endif\n#ifdef MINERAL\nattribute vec2 att; varying vec2 vAtt;\n#endif')
  .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix*vec4(position, 1.)).xyz;\n#ifdef USE_FLOW\nvFlow = aFlow;\n#endif\n#ifdef MINERAL\nvAtt = att;\n#endif'); };
const SETUP = /* glsl */`gP = vW.xz; gDx = dFdx(gP); gDz = dFdy(gP); vec2 gSlope = vec2(0.); float gRough = .95; { vec3 rd = normalize(vW - cameraPosition); gV = rd.xz/max(-rd.y, .30); float sy = max(uSun.y, .06); gS = uSun.y > .02 ? uSun.xz/sy : vec2(0.);
#ifndef LOWQ
  gPar = smoothstep(7.5, 4.5, length(vViewPosition));
#endif
}
`;
export const patch = (mat, key, head, body, extra) => { mat.onBeforeCompile = s => { Object.assign(s.uniforms, U, mat.userData.u || {}); VERT(s);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON() + head)
    .replace('#include <map_fragment>', SETUP + body + '\n{ float wt = uWet*(.35 + .65*gAO); col *= 1. - .42*wt; gRough = mix(gRough, .16, wt*.85); gSlope *= 1. - .45*wt; }\ndiffuseColor.rgb = max(col, vec3(.004));')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
    .replace('#include <normal_fragment_maps>', extra?.normal ?? 'normal = normalize(normal + (viewMatrix*vec4(gSlope.x, 0., gSlope.y, 0.)).xyz);')
    .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.directDiffuse *= gSh; reflectedLight.directSpecular *= gSh;')
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO*gAO;\n#include <aomap_fragment>');
  if (extra?.after) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + extra.after); };
  mat.customProgramCacheKey = () => key + (Q.low ? '-low' : ''); return mat; };

/** terrain central d'une tuile d'orthophoto ; variante 'eau' ou 'trou' (escaliers) */
export function terrainMaterial(ortho, x0, z0, variant, map) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.defines = { ...m.defines, ...(variant === 'eau' ? { USE_FLOW: '' } : variant === 'trou' ? { HOLES: '' } : {}) };
  m.userData.u = { tOrtho: { value: ortho }, uTile: { value: new THREE.Vector2(x0, z0) }, tSurf: { value: map.surf }, tMt: { value: map.mat }, uWin: { value: map.win } };
  return patch(m, 'ground-terrain-' + (variant || ''), /* glsl */`
uniform sampler2D tOrtho, tSurf, tMt; uniform vec2 uTile; uniform vec3 uWin; uniform float uTime, uEnvOff; uniform vec3 uSky, uTree; uniform vec4 uPier[5];
#ifdef USE_FLOW
varying vec2 vFlow;
#endif
float gWater = 0.;
vec3 photoSol(vec3 c){ return max(mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.22), 0.)*.60; }`, /* glsl */`
  vec2 gu = (vW.xz - uWin.xy)/uWin.z; vec3 mt = texture2D(tMt, gu).rgb, sf = (texture2D(tSurf, gu).rgb*255. - 127.5)/127.5*3.2;
#ifdef HOLES
  if (mt.b > .9) discard;
#endif
  vec2 ou = (vW.xz - uTile)/(uHalf*.5); float dist = length(vViewPosition), nearK = smoothstep(130., 35., dist); vec3 mac = dS(6., vW.xz, 1./24.), mac2 = dS(6., vW.zx, 1./6.3), mac4 = dS(6., vW.xz + 5., 1./1.9);
  float aA = smoothstep(-.10, .10, sf.r + (mac2.r - .5)*.30), aG = smoothstep(-.35, .35, sf.g + (mac2.b - .5)*1.3); vec3 col; S s = S(vec3(.1), .5, vec2(0.), .95, 1., 1.);
  if (aA < .999) {
    vec3 oh = photoSol(texture2D(tOrtho, ou).rgb), oc = photoSol(texture2D(tOrtho, ou, 3.6).rgb); float lo = dot(oc, vec3(.2126, .7152, .0722)), dl = clamp(dot(oh, vec3(.2126, .7152, .0722))/max(lo, .01), .5, 1.6);
    vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix); float steep = smoothstep(.80, .66, wn.y);
    if (nearK < .999 || steep > .01) { vec3 fc = oh; if (steep > .01) { vec3 q3 = vW + (mac2 - .5)*.9; vec2 sx = gDx, sz = gDz, cp = q3.zy*vec2(1., 1.3); float ax = smoothstep(.35, .65, abs(wn.x)/(abs(wn.x) + abs(wn.z) + .001)); gDx = dFdx(cp); gDz = dFdy(cp); T r1 = plain(MOELLON, cp, .13, 0.), r2 = plain(SABLE, cp, .5, 0.); cp = q3.xy*vec2(1., 1.3); gDx = dFdx(cp); gDz = dFdy(cp); T r3 = plain(MOELLON, cp + 5., .13, 0.), r4 = plain(SABLE, cp, .5, 0.); gDx = sx; gDz = sz; vec3 rk = mix(r3.c, r1.c, ax)/uC[MOELLON], rs = mix(r4.c, r2.c, ax)/uC[SABLE]; fc = mix(fc, oc*mix(1., dl, .5)*(.55 + .45*rk)*(.45 + .55*rs), steep*.85); s.n = mix(r3.n, r1.n, ax)*.45*steep; } else fc *= .86 + .28*mac2.b; s.c = fc; }
    if (nearK > .001) {
      // nature du sol d'apres le releve (herbe, gris) et la teinte de la photo ; la photo ne donne plus que la couleur moyenne, la matiere vient du relief
      float g = clamp(mt.r + (mac2.b - .5)*.9*step(.04, mt.r) + (mac4.r - .5)*.35*step(.04, mt.r), 0., 1.), gy = mt.g*(1. - mt.r), cold = smoothstep(-.02, .015, oc.b - oc.r*.92); oc = mix(oc, lo*vec3(1.10, 1., .80), .25 + .75*cold); gy = smoothstep(.15, .85, gy)*(1. - .75*cold)*smoothstep(.035, .085, lo)*smoothstep(-1.5, -3., sf.b); float warm = oc.r/max(oc.g, .01);
      float bright = smoothstep(.10, .21, lo); T ts = hexa(SABLE, gP, 1., 0.); vec3 earth = mix(vec3(.150, .108, .066), vec3(.295, .245, .175), bright)*mix(1., clamp(lo/.15, .7, 1.35), .6); S d = surf(ts, SABLE, earth*(.86 + (mac.r - .5)*.5 + (mac2.g - .5)*.3), .97, .9);
      float gv = clamp(bright*.9 + (mac2.r - .5)*1.5 - .12, 0., .92); if (gv > .02) { T tg = hexa(GALETS, gP, 2.7, gPar*.9); lay(d, surf(tg, GALETS, vec3(.245, .215, .172)*clamp(lo/.17, .7, 1.4)*(.85 + mac.b*.3), .93, 1.3), gv*.72, .30); }
      if (gy > .02) { vec3 gc = mix(vec3(.150, .137, .114), vec3(.30, .282, .245), smoothstep(.12, .27, lo)); gc = mix(gc, oc*lo/max(dot(oc, vec3(.333)), .01), .35)*(.84 + (mac.b - .5)*.5 + (mac2.r - .5)*.35); S f = surf(hexa(FIN, gP, 1., 0.), FIN, gc, .92, .8); S f2 = surf(ts, SABLE, gc*vec3(1.06, 1., .90), .95, .9); lay(f, f2, clamp(.5 + (mac2.g - .5)*2.2, 0., 1.), .5); float ck = dS(7., vW.xz, 1./6.).r; f.c *= 1. - .6*smoothstep(.09, .02, ck)*smoothstep(.5, .6, mac.g)*smoothstep(25., 8., dist); lay(d, f, smoothstep(.15, .95, gy + (mac4.b - .5)*.6 + (mac2.r - .5)*.6), .6); }
      if (g > .02) { T th = hexa(HERBE, gP, 1., gPar*.5); float dry = clamp(.42 + (warm - .98)*2.2 + (mac.r - .5)*1.5 + (mac2.g - .5)*.8, 0., 1.); vec3 gc = mix(vec3(.068, .098, .026), vec3(.165, .148, .066), dry)*clamp(lo/.105, .72, 1.45); S h = surf(th, HERBE, gc, .96, 1.0); h.c = mix(h.c, vec3(dot(th.c, vec3(.2126, .7152, .0722))/uL[HERBE].z)*gc, .25 + dry*.4); h.h = .35 + h.h*.8; lay(d, h, clamp(g*1.25, 0., 1.), .40); }
      if (aG > .004) { T tg = hexa(GALETS, gP, 2.5, gPar); S h = surf(tg, GALETS, mix(vec3(.270, .238, .188), oc, .25)*(.80 + mac.r*.4), .93, 1.35); T tz = ts; S z = surf(tz, SABLE, vec3(.285, .240, .172)*(.8 + mac.r*.4), .97, .9); lay(z, h, clamp(.62 + (mac2.g - .5)*1.6, 0., 1.)*.9, .3); lay(d, z, aG, .35); }
      d.c *= mix(1., dl, .22); s.n = mix(s.n, d.n, nearK); s.c = mix(s.c, d.c, nearK); s.h = d.h; s.r = d.r; s.ao = mix(1., d.ao, nearK); s.sh = d.sh; }
  }
  if (aA > .001) { S b = bitume(sf.r, vec3(1.), 0.); if (aA > .999) s = b; else { b.h = b.h*.5 + .15; lay(s, b, aA, .42); } }
  float wd = mt.b*3.8; s.ao *= mix(.55, 1., smoothstep(-.1, .75, wd)); s.c *= mix(.74, 1., smoothstep(-.05, .5, wd + (mac4.b - .5)*.3)); s.c = mix(s.c, s.c*vec3(.72, .92, .52), smoothstep(.5, .1, wd + (mac4.r - .5)*.4)*smoothstep(.45, .6, mac2.r)*.8);
  col = s.c; gSlope = s.n*smoothstep(120., 25., dist); gRough = s.r; gAO = s.ao; gSh = s.sh;
#ifdef USE_FLOW
  float aW = smoothstep(-.05, .05, sf.b + (mac2.r - .5)*.5), sh0 = smoothstep(-3.1, -1.1, sf.b + (mac2.b - .5)*1.8 + (mac4.r - .5)*.5); float dp = smoothstep(.0, 2.6, sf.b), fl = length(vFlow);
  float t = uTime*.22, p0 = fract(t), p1 = fract(t + .5), w = abs(p0 - .5)*2.; vec2 n = vec2(0.), fd = vFlow; float sp = 3.4*mix(.35, 1., dp), foam = 0., shoal = 0.;
  if (aW > .002) { vec3 bo = texture2D(tOrtho, ou, 1.).rgb*.75; shoal = smoothstep(.05, .17, bo.g)*step(.5, fl);
    n = mix(dS(5., vW.xz - fd*p0*sp, 1./6.).xy, dS(5., vW.xz - fd*p1*sp + 2.7, 1./6.).xy, w) - .5; n += .7*(mix(dS(5., vW.zx - fd.yx*p0*sp*.8 + 1.3, 1./2.3).xy, dS(5., vW.zx - fd.yx*p1*sp*.8, 1./2.3).xy, w) - .5).yx; n += .9*(dS(5., vW.xz - fd*uTime*.5, 1./23.).xy - .5);
    n += .28*(mix(dS(5., vW.xz - fd*p0*sp*.7 + 4.1, 1./.83).xy, dS(5., vW.xz - fd*p1*sp*.7 + 1.9, 1./.83).xy, w) - .5)*smoothstep(26., 6., dist); }
  if (sh0 > .01) { // galets de la berge et du fond, vus a travers l'eau
    vec2 kp = gP; gP += n*.34*aW*dp + gV*.18*aW*dp*0.; T tg = hexa(GALETS, gP, .82, gPar*(1. - aW)); gP = kp; S b = surf(tg, GALETS, vec3(.215, .19, .15)*(.8 + mac.r*.4), .9, 1.2); S o = S(col, .45, gSlope, gRough, gAO, gSh); lay(o, b, sh0, .4); col = o.c; gSlope = o.n; gRough = o.r; gAO = o.ao; gSh = o.sh; }
  float wet = smoothstep(-.55, .02, sf.b + (mac4.b - .5)*.25); col *= mix(1., .48, wet); gRough = mix(gRough, .28, wet);
  if (aW > .002) {
    vec3 bed = texture2D(tOrtho, ou, 1.).rgb*.75; float amp = mix(.07, .19, smoothstep(0., .6, fl))*(1. + shoal*.9)*mix(1., .22, smoothstep(6., 160., dist));
    // piles du pont : sillage en V, remous et ecume
    float pf = 0.; vec2 fn = fl > .01 ? fd/fl : vec2(1., 0.); for (int i = 0; i < 5; i++) { if (uPier[i].w < .5) continue; vec2 q = vW.xz - uPier[i].xy; float al = dot(q, fn), la = dot(q, vec2(-fn.y, fn.x)), sd = abs(la) - uPier[i].z; float bow = exp(-pow((length(q - fn*clamp(al, -6.6, 6.6)) - uPier[i].z - .15)*1.5, 2.)), wk = al > 0. ? exp(-pow((sd - .10*al)/(.35 + al*.05), 2.))*exp(-al/14.) : 0.; pf = max(pf, max(bow, wk*.8)); }
    float ch = (n.x + n.y)*.9, rim = smoothstep(.32, .0, sf.b + (mac4.r - .5)*.35)*smoothstep(.05, .4, fl)*.55; foam = smoothstep(.30, .78, ch + shoal*.30 + (mac2.b - .5)*.9)*shoal*.16 + smoothstep(.30, .95, pf*(.62 + ch*1.6 + (dS(5., vW.zx - fd.yx*p0*sp, 1./1.1).b - .5)*2.4 + (mac4.r - .5)*1.2))*.72 + rim*smoothstep(-.02, .22, ch + (mac4.g - .5)*.8)*.6;
    gSlope = mix(gSlope, n*amp*(1. + pf*1.1), aW); vec3 wc = mix(vec3(.040, .050, .024), bed*vec3(.50, .60, .34), .46 + .10*shoal); wc *= .85 + (mac.r - .5)*.4;
    float cau = pow(clamp(.5 + (dS(5., vW.xz*1.3 + n*.3 - fd*uTime*.2, 1./1.7).b - .5)*2.2, 0., 1.), 2.)*2.; vec3 peb = col*vec3(1.35, 1.32, .92)*(.62 + .5*cau*(1. - dp)); vec3 tr = exp(-vec3(2.2, 1.35, 2.6)*dp*2.1); wc = mix(wc, peb, tr*step(.01, sh0)); if (fl < .5) wc = mix(wc, bed, .55);
    foam = clamp(foam, 0., .9); wc = mix(wc, vec3(.50, .51, .47), foam); col = mix(col, wc, aW); gRough = mix(gRough, .13 + .45*foam + .10*smoothstep(60., 500., dist), aW); gAO = mix(gAO, 1., aW); gSh = mix(gSh, 1., aW); gWater = aW*(1. - foam*.8);
  }
#endif`, variant === 'eau' ? { normal: `normal = normalize((viewMatrix*vec4(mix(normalize(vec3(gSlope.x, 1., gSlope.y)), inverseTransformDirection(normalize(normal + (viewMatrix*vec4(gSlope.x, 0., gSlope.y, 0.)).xyz), viewMatrix), 1. - gWater), 0.)).xyz);`,
    after: /* glsl */`if (gWater > 0.) { vec3 wv = inverseTransformDirection(normalize(-vViewPosition), viewMatrix), wn = inverseTransformDirection(normal, viewMatrix); vec3 rr = reflect(wv, wn); float fz = .02 + .98*pow(1. - clamp(dot(-wv, wn), 0., 1.), 5.);
      float bank = .16 + .10*(dS(6., vW.xz, 1./37.).r - .5)*4.; float sky = smoothstep(bank - .07, bank + .07, abs(rr.y)); reflectedLight.indirectSpecular *= mix(1., mix(.25, 1., sky), gWater); reflectedLight.directSpecular *= mix(1., .75, gWater);
      totalEmissiveRadiance += gWater*fz*mix(uTree, uSky*mix(1.25, .8, clamp(rr.y, 0., 1.)), sky)*uEnvOff; }` } : null);
}
/** lointain : orthophoto seule, meme dominante corrigee */
export const farMaterial = tex => { const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.userData.u = { tFar: { value: tex } };
  return patch(m, 'ground-far', 'uniform sampler2D tFar;', `vec3 col = texture2D(tFar, (vW.xz + 3000.)/6000.).rgb*vec3(1.172, .939, .925); col.b = min(col.b, max(col.g*.95 - max(col.r - col.g, 0.)*.6, col.g*.35)); col = max(mix(vec3(dot(col, vec3(.3, .59, .11))), col, 1.22), 0.)*.60; vec3 fm = dS(6., vW.xz, 1./24.), fm2 = dS(6., vW.zx, 1./6.3); float fd = length(vViewPosition); if (fd < 140.) { T t = hexa(HERBE, gP, 1., 0.); float k = smoothstep(140., 40., fd); col *= mix(vec3(1.), t.c/uC[HERBE]*.5 + .5, k); gSlope = t.n*k; } col *= 1. + (fm.b - .5)*.35 + (fm2.r - .5)*.25;`); };
/** trottoirs, bordures, paves, marches, tablier (att.x = couche, att.y = abscisse en cm, ou distance a l'arete pour les marches). normal : lissee aux aretes des bordures (ground.js) */
export const mineralMaterial = () => { const m = new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, side: THREE.DoubleSide }); m.defines = { ...m.defines, MINERAL: '' };
  return patch(m, 'ground-mineral', 'varying vec2 vAtt; uniform sampler2D tMat, tMatC; uniform float uTime; vec3 gNw = vec3(0.);', /* glsl */`
  float L = floor(vAtt.x + .5); vec3 col; vec3 fn = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(fn, cameraPosition - vW) < 0.) fn = -fn; float dist = length(vViewPosition); vec3 mac = dS(6., vW.xz, 1./24.); bool side = abs(fn.y) < .5; vec3 tU = vec3(1., 0., 0.), tV = vec3(0., 0., 1.);
  if (side) { tU = normalize(vec3(-fn.z, 0., fn.x)); tV = vec3(0., 1., 0.); gP = vec2(dot(vW, tU), vW.y); gDx = dFdx(gP); gDz = dFdy(gP); vec3 rd = normalize(vW - cameraPosition); float vn = max(-dot(rd, fn), .38), sn = dot(uSun, fn); gV = vec2(dot(rd, tU), rd.y)/vn; gS = sn > .02 ? vec2(dot(uSun, tU), uSun.y)/max(sn, .1) : vec2(0.); } vec3 mac2 = dS(6., gP.yx, 1./6.3), mac4 = dS(6., gP + 3., 1./1.9);
  float wd = (max(abs(vW.x), abs(vW.z)) < uHalf*.498 ? texture2D(tMatC, vW.xz/uHalf + .5).b : texture2D(tMat, vW.xz/(2.*uHalf) + .5).b)*3.8; if (wd > 3.4) wd = L > 2.5 && L < 4.5 ? 1. : 0.; float aa = length(gDx) + length(gDz), foot = smoothstep(.0, .55, wd + (mac4.b - .5)*.25);
  S s = S(vec3(.2), .5, vec2(0.), .95, 1., 1.);
  if (L < .5) { T t = hexa(FIN, gP, 1.1, 0.); s = surf(t, FIN, vec3(.225, .213, .190)*(.86 + (mac.r - .5)*.5 + (mac2.b - .5)*.4), .93, .9); T g = hexa(GALETS, gP, 5.5, 0.); lay(s, surf(g, GALETS, vec3(.225, .198, .160), .9, 1.2), clamp(.33 + (mac2.r - .5)*1.6, 0., .85), .35);   // beton use, granulat a nu par plages
    vec2 q = vec2(vW.x*.891 + vW.z*.454, -vW.x*.454 + vW.z*.891)/3.; vec2 e = abs(fract(q) - .5); float j = (.5 - max(e.x, e.y))*3.; float jt = smoothstep(.011 + aa, .005, j)*smoothstep(.05, .01, aa); s.c *= 1. - .6*jt; s.ao *= 1. - .5*jt; }
  else if (L < 1.5) { // bordures : pierre et beton, joints creux, eclats aux aretes, coulures
    float u = vAtt.y/100., id = floor(u), j = min(fract(u), 1. - fract(u)), ha = h21(vec2(id, floor(vW.x/50.) + 3.)); T t = hexa(PIERRE, gP, 1.25, 0.); s = surf(t, PIERRE, vec3(.262, .250, .226)*(.80 + .30*ha + (mac2.b - .5)*.4), .90, .7);
    vec3 vn = normalize(inverseTransformDirection(normalize(vNormal), viewMatrix)); if (dot(vn, fn) < 0.) vn = -vn; float edge = smoothstep(.06, .30, 1. - abs(dot(vn, fn))) + (1. - smoothstep(.35, .92, max(abs(vn.y), 1. - abs(vn.y)))); float chip = clamp(edge, 0., 1.)*smoothstep(.56, .64, mac4.r*.6 + t.h*.45 + (mac2.g - .5)*.5); s.c = mix(s.c, vec3(.33, .30, .25)*(.6 + t.h*.7), chip*.8); s.n += (mac4.rb - .5)*chip*2.; gNw = vn;
    float jt = smoothstep(.008 + aa*.6, .003, j)*smoothstep(.10, .02, aa); s.c *= 1. - .68*jt; s.ao *= 1. - .6*jt; float round_ = smoothstep(.022, .004, j)*(1. - jt)*smoothstep(.03, .006, aa); s.ao *= 1. - .25*round_;
    if (side) { s.c *= mix(.78, 1., smoothstep(-.2, .5, mac4.g)); s.c = mix(s.c, s.c*vec3(.62, .70, .48), smoothstep(.52, .66, mac2.r)*.6); } s.c = mix(s.c, vec3(.055, .053, .05), smoothstep(.60, .70, mac2.b*.6 + mac4.b*.4)*.25); }
  else if (L < 2.5) { gP = vec2(vW.x*.891 + vW.z*.454, -vW.x*.454 + vW.z*.891); mat2 R = mat2(.891, -.454, .454, .891); gDx = dFdx(gP); gDz = dFdy(gP); gV = R*gV; gS = R*gS; T t = plain(PAVES, gP, 1., gPar); s = surf(t, PAVES, mix(vec3(.265, .225, .178), vec3(.235, .222, .195), mac.b)*(.84 + (mac.r - .5)*.5 + (mac2.r - .5)*.3), .84, 1.5); s.n = s.n*R;      // paves de pierre
    s.c = mix(s.c, vec3(.075, .088, .030)*(.6 + t.h), smoothstep(.42, .22, t.h + (mac2.g - .5)*.4)*.55); s.r = mix(s.r, .70, smoothstep(.55, .8, t.h)*.6); s.c *= mix(.66, 1., foot); }
  else if (L < 4.5) { bool cm = L > 3.5; T t = hexa(PIERRE, gP, 1.3, 0.); float ha = h21(vec2(floor(vW.y*6.), 4.)); s = surf(t, PIERRE, vec3(.262, .240, .205)*(.80 + .2*ha + (mac2.b - .5)*.45), .88, .9); s.n *= .55; s.c = mix(s.c, vec3(.250, .230, .198), .30); if (cm) s.c *= .86;
    float e = vAtt.y/100.; if (!side && e < 2.) { vec2 ge = vec2(dFdx(e), dFdy(e)); float al = max(length(ge), 1e-5); float worn = smoothstep(.055, .0, e + (mac4.r - .5)*.03); s.c = mix(s.c, vec3(.36, .335, .285)*(.7 + t.h*.5), worn*.45); }      // nez de marche poli et ecorne
    if (side) { s.ao *= mix(1., .62, smoothstep(.05, .16, e)); s.c *= mix(1., .72, smoothstep(.06, .16, e)); }
    s.c = mix(s.c, vec3(.070, .085, .032)*(.5 + t.h), smoothstep(.56, .70, mac2.r*.7 + mac4.b*.3)*(side ? .55 : .35)); s.c *= mix(.62, 1., foot); }
  else if (L < 5.5) { s = bitume(9., tint(vAtt.y), vAtt.y > .5 ? .8 : 0.); s.c *= mix(.72, 1., foot); }
  else if (L < 6.5) { T t = hexa(FIN, gP, 1., 0.), g = hexa(SABLE, gP, 1., 0.); float big = dS(6., vW.xz, 1./7.3).r - .5, mid = mac4.r - .5, st = smoothstep(.02, .26, big*.8 + mid*.55), pale = smoothstep(.10, .34, -big*.5 - mid*.7);
    vec3 b = vAtt.y > .5 && vAtt.y < 1.5 ? vec3(.300, .252, .176) : vAtt.y > 4.5 ? vec3(.34, .325, .29) : vec3(.27, .262, .24); s = surf(t, FIN, b, .93, .9); s.c *= .55 + .45*g.c/uC[SABLE]; s.n = s.n*.6 + g.n*.5; s.c *= 1. - .34*st; s.c = mix(s.c, vec3(.355, .33, .275)*(.8 + t.h*.35), pale*.4); s.c *= mix(.80, 1., foot); }
  else if (L < 7.5) { s.c = vec3(.060, .057, .052); s.ao = .6; }
  else if (L < 8.5) { vec2 q = vW.xz/.118, i = floor(q), f = abs(fract(q) - .5); float k = mod(i.x + i.y, 2.), a2 = max(fwidth(q.x), fwidth(q.y)), h = h21(i), jd = (.5 - max(f.x, f.y))*.118; T t = hexa(FIN, gP + h*3., 1.6, 0.); vec3 c = mix(vec3(.27, .125, .07), vec3(.40, .30, .19), k)*(.80 + h*.38);   // damier brique / beige : carreaux bombes, joints de sable
    float jt = smoothstep(.0055, .0025, jd)*smoothstep(.7, .2, a2), rd = smoothstep(.012, .003, jd)*smoothstep(.35, .08, a2); s = surf(t, FIN, mix(c, vec3(.325, .205, .125), smoothstep(.5, 1.4, a2)), .80, .5); s.c *= .88 + (mac2.b - .5)*.4; s.n = s.n*.5 + (f.x > f.y ? vec2(sign(fract(q.x) - .5), 0.) : vec2(0., sign(fract(q.y) - .5)))*rd*.55; s.c = mix(s.c, vec3(.20, .165, .120)*(.6 + .6*t.h), jt); s.ao *= 1. - .45*jt; }
  else if (L < 9.5) { s.c = vec3(.06, .045, .038); s.r = .7; }
  else if (L < 10.5) { T t = hexa(HERBE, gP, 1.6, gPar*.5); float dk = vAtt.y/100., a = t.h*.55 + (mac4.r - .5)*1.3 + (mac2.b - .5)*1.1 + .12 - smoothstep(.02, .30, dk)*.55; if (a < .30) discard; s = surf(t, HERBE, mix(vec3(.070, .092, .024), vec3(.150, .128, .060), smoothstep(.4, .7, mac4.g)), .97, 1.); s.c = s.c*(.6 + .4*smoothstep(.30, .42, a)); }   // mousse et herbe au pied des bordures
  else if (L < 11.5) { s = bitume(9., vec3(.72), 0.); }
  else if (L < 12.5) { T t = hexa(FIN, gP, 1.2, 0.); s = surf(t, FIN, vec3(.146, .141, .131)*(.90 + (mac.b - .5)*.40 + (mac2.b - .5)*.35), .93, .9); T g = hexa(ENROBE, gP, 1.5, 0.); lay(s, surf(g, ENROBE, vec3(.140, .135, .125)*(.9 + (mac.b - .5)*.4), .93, .8), clamp(.5 + (mac.g - .5)*2.6, 0., 1.), .5);   // trottoir en enrobe fin
    vec3 ds = dS(7., vW.xz, 1./6.); float ck = smoothstep(.50, .58, mac.r*.5 + mac2.g*.5)*smoothstep(.0045 + aa*.6, .001, ds.r*.1)*smoothstep(.08, .012, aa)*smoothstep(.3, .55, mac4.g); s.c *= 1. - .6*ck; s.ao *= 1. - .4*ck; s.c = mix(s.c, vec3(.05, .049, .047), smoothstep(.66, .70, mac4.b)*smoothstep(.55, .62, mac2.r)*.5); s.c *= mix(.68, 1., foot);
    if (wd < .4) { float a = smoothstep(.40, .02, wd)*smoothstep(.50, .62, mac2.b*.5 + mac4.r*.5); if (a > .02) { T h = hexa(HERBE, gP, 1.5, 0.); lay(s, surf(h, HERBE, vec3(.080, .096, .030), .97, 1.), a*.8, .4); } } }
  else if (L < 13.5) { T t = hexa(SABLE, gP, 1., 0.); s = surf(t, SABLE, vec3(.345, .295, .218)*(.86 + (mac.b - .5)*.4 + (mac2.r - .5)*.3), .97, .9); T g = hexa(GALETS, gP, 3.2, gPar*.8); lay(s, surf(g, GALETS, vec3(.31, .27, .21), .93, 1.2), clamp(.40 + (mac2.g - .5)*1.8, 0., .9), .3); s.c *= mix(.75, 1., foot); }   // stabilise
  else if (L > 14.5) { vec3 a = dS(5., vW.xz + uTime*vec2(.05, .03), 1./2.1), b = dS(5., vW.zx - uTime*vec2(.04, .05), 1./1.3); float c = (a.b + b.b - 1.); s.c = vec3(.045, .30, .40)*(1. + c*.9) + vec3(.10, .16, .16)*smoothstep(.12, .4, c); s.n = (a.rg + b.rg - 1.)*.12; s.r = .06; }   // piscine
  else { T t = hexa(ENROBE, gP, 1., 0.); float w = (t.h - .69)*1.1 + (mac2.b - .5)*1.1; vec3 p = vAtt.y < .5 ? vec3(.035, .13, .34) : vAtt.y < 1.5 ? vec3(.10, .30, .17) : vAtt.y < 2.5 ? vec3(.60, .42, .05) : vAtt.y < 3.5 ? vec3(.33, .225, .195) : vec3(.20, .085, .075); if (w > .40) discard; s = surf(t, ENROBE, p*.95, .78, .6); s.c = mix(p*(.92 + t.h*.12), s.c, .30); s.n *= .75; }   // peintures et enrobes de couleur
  col = s.c; gSlope = s.n*smoothstep(110., 20., dist); gRough = s.r; gAO = s.ao; gSh = s.sh;`, { normal: `{ vec3 bn = L > .5 && L < 1.5 ? gNw : abs(fn.y) > .8 ? inverseTransformDirection(normalize(vNormal), viewMatrix) : fn; if (L > 2.5 && L < 4.5) { float e = vAtt.y/100.; vec3 px = dFdx(vW), py = dFdy(vW); vec3 a = cross(py, fn), b = cross(fn, px); float d = dot(px, a); vec3 ge = (a*dFdx(e) + b*dFdy(e))/(abs(d) > 1e-12 ? d : 1e-12); float l = length(ge); if (l > .2) bn = normalize(fn - ge/l*smoothstep(.022, .0, e)*.9); }
    if (dot(bn, fn) < 0.) bn = -bn; bn = normalize(bn + tU*gSlope.x + tV*gSlope.y); normal = normalize((viewMatrix*vec4(bn, 0.)).xyz); }` }); };
/** marquages : peinture dans les creux de l'enrobe, usee d'abord sur le sommet des granulats */
export const paintMaterial = () => patch(new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -10 }), 'ground-paint', '', /* glsl */`
  float dist = length(vViewPosition), aa = length(gDx) + length(gDz); vec3 m = dS(6., vW.xz, 1./9.), m2 = dS(6., vW.zx, 1./2.1), m3 = dS(7., vW.xz, 1./6.); T t = hexa(ENROBE, gP, 1., 0.); float near = smoothstep(.02, .003, aa), wear = (m.r - .5)*1.25 + (m2.b - .5)*1.0, top = (t.h - uL[ENROBE].w)*mix(.0, 1.25, near);
  float a = wear + top; if (a > .36) discard; if (m3.b*.05 < .0024 && m.g > .56 && aa < .01) discard; float thin = smoothstep(.02, .36, a); vec3 col = mix(vec3(.60, .595, .565)*(.94 + (t.h - .7)*.22), t.c*3.2, thin*.55); col *= 1. - .16*smoothstep(.5, .7, m2.r); gSlope = t.n*.62*smoothstep(60., 12., dist); gRough = .68; gAO = clamp(1. + min(t.h - .69, 0.)*.7, .4, 1.);`);
/** tampons, grilles et chambres en fonte : att = cellule de la planche (0..3), aUv = position dans la piece */
export const ironMaterial = () => { const m = new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }); m.defines = { ...m.defines, USE_UV: '' };
  return patch(m, 'ground-iron', `vec2 cell(vec2 u){ return u; }`, /* glsl */`
  float dist = length(vViewPosition); vec3 m2 = dS(6., vW.xz, 1./3.1), m = dS(6., vW.zx, 1./17.); vec2 c0 = floor(vUv*2.)*.5; gP = vUv; gDx = dFdx(vUv); gDz = dFdy(vUv); vec3 px = dFdx(vW), py = dFdy(vW); float dt = gDx.x*gDz.y - gDx.y*gDz.x; vec3 tu = (px*gDz.y - py*gDx.y)/(abs(dt) > 1e-14 ? dt : 1e-14), tv = (py*gDx.x - px*gDz.x)/(abs(dt) > 1e-14 ? dt : 1e-14); float sc = 1./max(length(tu), 1e-3); tu *= sc; tv = normalize(tv);
  vec3 rd = normalize(vW - cameraPosition); gV = vec2(dot(rd, tu), dot(rd, tv))/max(-rd.y, .25)*sc; gS = uSun.y > .02 ? vec2(dot(uSun, tu), dot(uSun, tv))/max(uSun.y, .1)*sc : vec2(0.); T t = plain(FONTE, gP, 1., gPar*1.6);
  vec3 col = t.c*(.75 + m.r*.6); float dirt = smoothstep(.55, .30, t.h)*smoothstep(.42, .60, m2.b); col = mix(col, vec3(.120, .100, .072), dirt*.6); col = mix(col, vec3(.105, .058, .036), smoothstep(.5, .7, m.b)*.5); gSlope = (tu.xz*t.n.x + tv.xz*t.n.y)*smoothstep(45., 8., dist); gRough = mix(.74, .58, smoothstep(.7, .95, t.h)); gRough = mix(gRough, .92, dirt); gAO = clamp(.30 + t.h*.95, .2, 1.); gSh = t.sh;`, null); };
/** repere tangent de la maconnerie a partir des uv en metres */
const TBN = /* glsl */`vec3 px = dFdx(vW), py = dFdy(vW), fn = normalize(cross(px, py)); if (dot(fn, cameraPosition - vW) < 0.) fn = -fn; gP = vUv*UVK; gDx = dFdx(gP); gDz = dFdy(gP); float dt = gDx.x*gDz.y - gDx.y*gDz.x; dt = abs(dt) > 1e-14 ? dt : 1e-14; vec3 tU = normalize(px*gDz.y - py*gDx.y)*sign(dt), tV = normalize(py*gDx.x - px*gDz.x)*sign(dt); { vec3 rd = normalize(vW - cameraPosition); float vn = max(-dot(rd, fn), .38), sn = dot(uSun, fn); gV = vec2(dot(rd, tU), dot(rd, tV))/vn; gS = sn > .02 ? vec2(dot(uSun, tU), dot(uSun, tV))/max(sn, .1) : vec2(0.); } float dist = length(vViewPosition), aa = length(gDx) + length(gDz);`;
const TBNN = { normal: `normal = normalize((viewMatrix*vec4(normalize(fn + (tU*gSlope.x + tV*gSlope.y)*smoothstep(110., 15., dist)), 0.)).xyz);` };
/** maconnerie du pont : att.x = type (0 brique, 1 pierre, 2 metal, 3 claveaux), uv en metres */
export const masonryMaterial = () => { const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }); m.defines = { ...m.defines, MINERAL: '', USE_UV: '' };
  return patch(m, 'ground-masonry', 'varying vec2 vAtt;\n#define UVK 1.\nfloat gMetal = 0.;', TBN + /* glsl */`
  float L = floor(vAtt.x + .5); vec3 col; vec3 n1 = dS(6., gP, 1./7.), n2 = dS(6., gP.yx + 1.7, 1./1.7); S s = S(vec3(.08), .5, vec2(0.), .6, 1., 1.);
  if (L < .5 || L > 2.5) { T t = plain(BRIQUE, gP, 1., gPar*.75); s = surf(t, BRIQUE, vec3(.355, .182, .118)*(.95 + (n1.r - .5)*.5), .90, 1.0); if (L > 2.5) s.c *= vec3(1.06, .96, .92); s.c = mix(s.c, vec3(dot(s.c, vec3(.3, .6, .1))), .08); float ef = smoothstep(.62, .74, n1.b*.6 + n2.r*.4); s.c = mix(s.c, vec3(.44, .40, .35)*(.7 + t.h*.4), ef*.35); }      // brique, salpetre
  else if (L < 1.5) { bool base = vW.y < 3.45 && abs(fn.y) < .5; if (base) { T t = plain(MOELLON, gP, 1., gPar*.6); s = surf(t, MOELLON, vec3(.285, .250, .195), .93, 1.1); }
    else { vec2 sz = vec2(.86, abs(fn.y) > .5 ? 9. : .42), p = gP; float r = floor(p.y/sz.y); p.x += (mod(r, 2.)*.5 + h21(vec2(r, 5.))*.12)*sz.x; vec2 id = vec2(floor(p.x/sz.x), r), f = fract(p/sz)*sz, e = min(f, sz - f); float j = min(e.x, e.y), h = h21(id), jt = smoothstep(.007 + aa*.5, .003, j)*smoothstep(.14, .03, aa), rn = smoothstep(.020, .004, j)*smoothstep(.03, .006, aa);
      T t = hexa(PIERRE, gP, 1., 0.); s = surf(t, PIERRE, mix(vec3(.345, .312, .245), vec3(.405, .372, .300), h)*(.93 + (n1.r - .5)*.4), .88, .8); s.n = s.n*.8 + (e.x < e.y ? vec2(f.x < sz.x*.5 ? -1. : 1., 0.) : vec2(0., f.y < sz.y*.5 ? -1. : 1.))*rn*.6; s.c = mix(s.c, vec3(.20, .175, .135), jt); s.ao *= 1. - .5*jt; } }   // pierre de taille : joints, aretes adoucies
  else { T t = hexa(FIN, gP, 2.6, 0.); s = surf(t, FIN, vec3(.075, .085, .078), .48, .2); s.n *= .22; float ru = smoothstep(.63, .72, n1.b*.5 + n2.b*.5); s.c = mix(s.c, vec3(.13, .062, .032)*(.6 + t.h*.7), ru*.8); s.r = mix(s.r, .9, ru); gMetal = .55*(1. - ru); }
  if (L < 1.5 || L > 2.5) { // lichens, coulures noires sous les couronnements, limon et algues pres de l'eau
    s.c = mix(s.c, s.c*vec3(.60, .58, .53), smoothstep(.55, .85, n1.b)*.55); if (abs(fn.y) < .5) { float dr = dS(6., vec2(gP.x*1.0, gP.y*.09), 1./1.3).b; s.c *= 1. - .30*smoothstep(.54, .72, dr); } if (abs(fn.y) > .5 && L < 1.5) { float li = smoothstep(.60, .67, n2.b*.7 + n1.r*.3); s.c = mix(s.c, vec3(.36, .35, .25), li*.45); s.c *= 1. - .35*smoothstep(.58, .68, n2.r); }
    float low = smoothstep(4.6, 2.2, vW.y + (n2.r - .5)*2.); s.c = mix(s.c, s.c*vec3(.42, .47, .33), low); s.r = mix(s.r, .6, smoothstep(2.6, 1.8, vW.y)); if (abs(fn.y) > .7 && fn.y < 0.) s.c *= .8; }
  col = s.c; gSlope = s.n; gRough = s.r; gAO = s.ao; gSh = s.sh;`, TBNN); };
/** plancher de la passerelle : lames en travers (u le long du pont, v en travers, en metres) */
export const deckWoodMaterial = () => { const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }); m.defines = { ...m.defines, USE_UV: '' };
  return patch(m, 'ground-wood', '#define UVK 1.\n', TBN + /* glsl */`
  T t = plain(BOIS, gP + vec2(0., floor(gP.x/1.8)*.77), 1., gPar); float id = floor(gP.x/.13846), h = h21(vec2(id, 8.)); vec3 m1 = dS(6., gP, 1./3.7), m2 = dS(6., gP.yx, 1./17.); S s = surf(t, BOIS, vec3(.245, .222, .188)*(.80 + .36*h + (m2.r - .5)*.4), .86, 1.2); s.c = mix(s.c, s.c*vec3(1.05, .92, .74), smoothstep(.5, .7, m1.b)*.7); s.c = mix(s.c, s.c*vec3(.62, .68, .50), smoothstep(.30, .02, min(gP.y, 2.18 - gP.y))*.5);
  // deux vis par appui
  vec2 q = vec2((fract(gP.x/.13846) - .5)*.13846, gP.y); float vy = min(min(abs(q.y - .12), abs(q.y - 1.09)), abs(q.y - 2.06)), v = length(vec2(abs(q.x) - .035, vy)), hd = smoothstep(.0055 + aa*.5, .0040, v)*smoothstep(.02, .004, aa); s.c = mix(s.c, vec3(.17, .165, .155), hd); s.r = mix(s.r, .4, hd); s.c *= 1. - .5*smoothstep(.0095, .006, v)*(1. - hd)*smoothstep(.02, .004, aa);
  vec3 col = s.c; gSlope = s.n; gRough = s.r; gAO = s.ao; gSh = s.sh;`, TBNN); };
