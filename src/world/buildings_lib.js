// Matieres HD des batiments : tableaux de textures assembles sur le GPU (pipeline/buildings_tex_hd.py) et fonctions GLSL communes aux
// maisons, aux murs, au moulin et a l'eglise. tA = albedo + hauteur ; tN = normale xy, occlusion, auxiliaire (ecaillage, taches, lichen).
import * as THREE from 'three';
/** couche L -> [serie+rang, largeur m, hauteur m, profondeur m, assises (0 : decalage libre, -1 : aucun), rugosite, classe]
 *  classes : 0 teinte simple, 1 maconnerie, 2 enduit, 3 toit, 4 bois peint, 5 objet (uv 0..1) */
const D = [
  ['a0', 2.8, 1.8, .012, 28, .92, 1], ['a1', 3.9, 2.7, .022, 38, .93, 1], ['a2', 2.8, 2.4, .040, 4, .86, 1], ['a3', 2, 2, .030, 0, .92, 1], ['a4', 2, 2, .0025, 0, .93, 2], ['a5', 3, 3, .006, 0, .95, 2],
  ['b0', 2.5, 2.4, .006, 12, .95, 1], ['a8', 1.8, 1.8, .007, -1, .72, 4], ['a7', 4.6, 4.6, .055, -1, .88, 3], ['b1', 2.52, 2.52, .045, -1, .84, 3], ['b2', 2.52, 2.52, 0, -1, .5, 3], ['b3', 2, 2, .006, 0, .97, 3],
  ['b10', 0, 0, 0, -1, .62, 5], ['b11', 0, 0, 0, -1, .6, 5], ['b12', 0, 0, 0, -1, .5, 5], ['b13', 0, 0, 0, -1, .5, 5], ['b14', 0, 0, 0, -1, .75, 5], ['b4', 1.6, 1.6, .001, 0, .8, 0], ['b5', 0, 0, 0, -1, .9, 5], ['b6', 1, 1, 0, 0, .4, 0],
  ['b7', 2.52, 2.52, .006, -1, .5, 0], ['b17', 2.52, 2.52, .008, -1, .55, 0], ['b8', 2.5, 2.4, .005, 12, .9, 1], ['b9', 2.52, 2.52, .005, -1, .42, 0], ['a6', 1.3, 1.3, .0045, 0, .96, 2], ['b15', 1.2, 1.2, .004, -1, .88, 0], ['b16', .36, .36, .020, -1, .6, 0], ['a8', 1.8, 1.8, .005, -1, .6, 4], ['b18', .96, 1.8, 0, -1, .6, 4]];
const NA = 9, NB = 19;
const img = async u => createImageBitmap(await (await fetch(u)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
const src = b => { const t = new THREE.Texture(b); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
/** assemble une serie de n couches de cote N */
async function assemble(ctx, serie, n, N) {
  const R = ctx.renderer, U = { c: { value: null }, n: { value: null }, h: { value: null }, k: { value: 0 }, ao: { value: 1 } }, an = Math.min(8, R.capabilities.getMaxAnisotropy());
  const mk = cs => { const t = new THREE.WebGLArrayRenderTarget(N, N, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: cs === THREE.SRGBColorSpace ? Math.min(4, an) : 2, colorSpace: cs }); return t; }, A = mk(THREE.SRGBColorSpace), Q = mk(THREE.NoColorSpace);
  const m = new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `uniform highp sampler2D c,n,h; uniform float k,ao; const int N=${N};
float H(ivec2 p,int o){ int m=N/2; return texelFetch(h,ivec2((p.x%m+m)%m+o*m,(p.y%m+m)%m),0).r; }
float B(vec2 q,int o){ q-=.5; ivec2 i=ivec2(floor(q)); vec2 f=fract(q); return mix(mix(H(i,o),H(i+ivec2(1,0),o),f.x),mix(H(i+ivec2(0,1),o),H(i+ivec2(1,1),o),f.x),f.y); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec2 q=gl_FragCoord.xy*.5; float z=B(q,0);
 if(k<.5){ vec3 a=texelFetch(c,p,0).rgb; gl_FragColor=vec4(mix(a/12.92,pow((a+.055)/1.055,vec3(2.4)),step(.04045,a)),z); return; }
 float s=0.; for(int i=0;i<24;i++){ float a=float(i)*2.39996,r=2.+float(i)*float(N)/2048.*1.15; s+=clamp((B(q+vec2(cos(a),sin(a))*r,0)-z)*2.4,-.05,1.); } gl_FragColor=vec4(texelFetch(n,p,0).r,texelFetch(n,p+ivec2(N,0),0).r,clamp(1.-s/24.*1.5*ao,0.,1.),B(q,1)); }` });
  const sc = new THREE.Scene(), cam = new THREE.Camera(), me = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); me.frustumCulled = false; sc.add(me); const old = R.getRenderTarget();
  const files = Array.from({ length: n }, (_, i) => Promise.all(['c', 'n', 'h'].map(k => img(`${ctx.baseUrl}tex/buildings_hd_${serie}${i}_${k}.webp`))));
  for (let i = 0; i < n; i++) { const b = await files[i], t = b.map(src); [U.c.value, U.n.value, U.h.value] = t; for (const [k, T] of [[0, A], [1, Q]]) { T.texture.generateMipmaps = i === n - 1 || !i; U.k.value = k; U.ao.value = Math.min(1, .12 + Math.max(...D.filter(d => d[0] === serie + i).map(d => d[1] ? d[3] : .02)) * 45); R.setRenderTarget(T, i); R.render(sc, cam); } t.forEach(x => x.dispose()); b.forEach(x => x.close()); }
  R.setRenderTarget(old); m.dispose(); me.geometry.dispose(); return [A.texture, Q.texture];
}
/** bruit : r = valeurs blanches 256 x 256 (vn interpole en douceur), g = fbm a trois octaves (32 unites pour 256 px) */
function noiseTex() { const N = 256, d = new Uint8Array(N * N * 4); let s = 9173; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, W = Float32Array.from({ length: N * N }, r), oct = n => { const g = Float32Array.from({ length: n * n }, r); return (x, y) => { const u = x * n / N, v = y * n / N, i = Math.floor(u), j = Math.floor(v), e = u - i, f = v - j, a = e * e * (3 - 2 * e), b = f * f * (3 - 2 * f), q = (p, o) => g[((o + n) % n) * n + (p + n) % n]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }; }, A = oct(32), B = oct(64), C = oct(128); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; d[k] = W[y * N + x] * 255; d[k + 1] = (A(x, y) * .5 + B(x, y) * .3 + C(x, y) * .2) * 255; d[k + 3] = 255; } const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
let shared = null;
/** uniformes deja assembles (null en quality=low) */
export const lib = { now: null };
/** uniformes communs (une seule fois par page) */
export function library(ctx) {
  return shared ||= (async () => { const t0 = performance.now(), [a, b] = await Promise.all([assemble(ctx, 'a', NA, 2048), assemble(ctx, 'b', NB, 1024)]); console.info('[matieres]', Math.round(performance.now() - t0), 'ms');
    return lib.now = { bxNz: { value: noiseTex() }, bxA2: { value: a[0] }, bxN2: { value: a[1] }, bxA1: { value: b[0] }, bxN1: { value: b[1] }, uTL: { value: D.map(d => new THREE.Vector4(d[1] ? 1 / d[1] : 1, d[2] ? 1 / d[2] : 1, d[3], d[4])) }, uTM: { value: D.map(d => new THREE.Vector4(d[0][0] === 'a' ? +d[0].slice(1) : -1 - d[0].slice(1), d[5], d[6], 0)) } }; })();
}
/** GLSL : surf(couche, uv metriques, ...) remplit sAl, sN, sAo, sAux, sH, sSh */
export const LIB = `
precision highp sampler2DArray; uniform sampler2DArray bxA2,bxN2,bxA1,bxN1; uniform vec4 uTL[${D.length}], uTM[${D.length}];
float h1(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)+.13); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.31+p.y*3.17); }
uniform highp sampler2D bxNz;
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return textureLod(bxNz,(i+f+.5)/256.,0.).r; }
/* trois octaves en une lecture : le canal g contient le fbm precalcule, periode 32 */
float fb(vec2 p){ return textureLod(bxNz,p/32.,0.).g; }
float bxH(float k,vec2 p,float l){ return k>-.5?textureLod(bxA2,vec3(p,k),l).a:textureLod(bxA1,vec3(p,-1.-k),l).a; }
vec3 sAl; vec2 sN; float sAo,sAux,sH,sSh; vec2 sOf;
vec4 bxA(float k,vec2 p,vec2 x,vec2 y){ return k>-.5?textureGrad(bxA2,vec3(p,k),x,y):textureGrad(bxA1,vec3(p,-1.-k),x,y); }
vec4 bxN(float k,vec2 p,vec2 x,vec2 y){ return k>-.5?textureGrad(bxN2,vec3(p,k),x,y):textureGrad(bxN1,vec3(p,-1.-k),x,y); }
/* p en metres (ou 0..1 pour un objet), gx gy : ses derivees ; vt, lt : vue et soleil dans le repere (u, v, normale) ; near : 0 loin, 1 pres */
void surf(int L,vec2 p,vec2 gx,vec2 gy,vec3 vt,vec3 lt,float near,float seed){
  vec4 T=uTL[L]; float k=uTM[L].x, D=T.z; vec2 uv=p*T.xy, x=gx*T.xy, y=gy*T.xy, o1=vec2(0.), o2=vec2(0.); float w=0.;
  if(T.w>-.5){ float l=(vn(p*.55+seed*37.)*.65+vn(p*1.7+seed*11.)*.35)*9., i=floor(l), f=l-i; w=T.w>.5?smoothstep(.36,.64,f):smoothstep(.28,.72,f); o1=vec2(h1(i+seed*5.),h1(i*1.7+9.)); o2=vec2(h1(i+1.+seed*5.),h1((i+1.)*1.7+9.)); if(T.w>.5){ o1.y=floor(o1.y*T.w)/T.w; o2.y=floor(o2.y*T.w)/T.w; } }
  vec2 od=w>.5?o2:o1; sSh=1.; sOf=vec2(0.);
  if(near>.01&&D>0.){
    float lo=floor(max(0.,log2(max(length(x),length(y))*(k>-.5?2048.:1024.))+.35)), z=max(vt.z,.16), n=ceil(mix(POM_MAX,POM_MIN,z)); vec2 dv=-vt.xy/z*D*near*T.xy/n; float st=1./n, r=1., pr=1., h=bxH(k,uv+od,lo), ph=h; vec2 c=vec2(0.);
    for(int i=0;i<int(n);i++){ if(h>=r) break; pr=r; ph=h; r-=st; c+=dv; h=bxH(k,uv+od+c,lo); }
    float a=h-r, b=pr-ph, q=clamp(b/max(a+b,1e-4),0.,1.); if(r<1.) c-=dv*(1.-q); sOf=c; uv+=c; float hh=mix(ph,h,q);
    #if NUM_DIR_LIGHTS > 0
    if(near>.25&&lt.z>.02&&D>.002){ vec2 dl=lt.xy/max(lt.z,.12)*D*near*T.xy*(1.-hh)/6.; float dh=(1.-hh)/6., s=0.; vec2 e=uv+od; float t=hh; for(int i=1;i<6;i++){ e+=dl; t+=dh; s=max(s,(bxH(k,e,lo+1.)-t)*(1.-float(i)*.12)); } sSh=1.-near*smoothstep(.01,.16,s); }
    #endif
  }
  vec4 a1=vec4(0.),n1=a1; if(w<.99){ a1=bxA(k,uv+o1,x,y); n1=bxN(k,uv+o1,x,y); } if(w>.01){ vec4 a2=bxA(k,uv+o2,x,y), n2=bxN(k,uv+o2,x,y); if(w>.99){ a1=a2; n1=n2; } else { float q=T.w>.5||D>.02?smoothstep(.3,.7,w+(a2.a-a1.a)*.5):w; a1=mix(a1,a2,q); n1=mix(n1,n2,q); } }
  sAl=a1.rgb; sH=a1.a; sN=n1.xy*2.-1.; sAo=n1.z; sAux=n1.w;
  if(near>.5&&uTM[L].z<2.5){ vec2 d=p*2.9; vec2 g=textureGrad(bxN2,vec3(d,6.),gx*2.9,gy*2.9).xy*2.-1.; sN+=g*.35*smoothstep(.5,1.,near); }
}`;
export const POM = q => `#define POM_MAX ${q === 'low' ? 8 : 22}.\n#define POM_MIN ${q === 'low' ? 4 : 7}.\n`;
