// Constructeur de maillage fusionne + materiau unique (texture array) des batiments.
import * as THREE from 'three';
import { jetable } from '../core/lite.js';
import { CYG, CYFAC, cyUniforms } from '../cyber/etat.js';
export const L = { BRICK: 0, BRICK_OLD: 1, GALET: 2, MOELLON: 3, ENDUIT: 4, ENDUIT_OLD: 5, PARPAING: 6, BARDAGE: 7, CANAL: 8, ROMANE: 9, TOLE: 10, GRAVIER: 11, VOLET: 12, PERSIENNE: 13, PORTE: 14, GARAGE: 15, PORTAIL: 16, LISSE: 17, GENOISE: 18, METAL: 19,
  LAMES: 20, MADRIER: 21, PARPAING_PEINT: 22, VOLET_ROULANT: 23, GRATTE: 24, PIERRE: 25, PERSIENNES: 26, BOIS: 27, BOISL: 28,
  VERRE: 34, LAMPE: 35, VERRE_NU: 36, VITRE: 30, VITRE_MOD: 31, VITRINE: 32, VITRAIL: 33 };
export const M = 1 / 2.52;                                         // metres -> uv
export const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255];
export const hash = (a, b = 0) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** tampon de sommets extensible ; aux = [couche, hauteur/sol (cm), distance sous toit (cm), graine] */
export class Block {
  constructor() { this.n = 0; this.m = 0; this.cap = 0; this.icap = 0; this.grow(40000); this.growI(60000); this.col = [255, 255, 255]; this.layer = 17; this.seed = 0; this.fac = 0; this.flag = 0; }
  grow(c) { const o = this, g = (T, k, a) => { const b = new T(c * k); if (a) b.set(a); return b; }; o.p = g(Float32Array, 3, o.p); o.nr = g(Int8Array, 4, o.nr); o.uv = g(Float32Array, 2, o.uv); o.c = g(Uint8Array, 4, o.c); o.a = g(Int16Array, 4, o.a); o.f = g(Uint16Array, 2, o.f); o.cap = c; }
  growI(c) { const b = new Uint32Array(c); if (this.i) b.set(this.i); this.i = b; this.icap = c; }
  mat(layer, col, seed) { this.layer = layer; if (col) this.col = col; if (seed !== undefined) this.seed = (seed * 32000) | 0; return this; }
  v(x, y, z, nx, ny, nz, u, v, hg = 200, ht = 200) {
    if (this.n >= this.cap) this.grow(this.cap * 2); const n = this.n++, a = n * 3, b = n * 4, c = n * 2;
    this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; this.nr[b] = nx * 127; this.nr[b + 1] = ny * 127; this.nr[b + 2] = nz * 127; this.uv[c] = u; this.uv[c + 1] = v;
    this.c[b] = this.col[0]; this.c[b + 1] = this.col[1]; this.c[b + 2] = this.col[2]; this.a[b] = this.layer; this.a[b + 1] = Math.max(-300, Math.min(300, hg)) * 100; this.a[b + 2] = Math.max(-300, Math.min(300, ht)) * 100; this.a[b + 3] = this.seed; this.f[c] = this.fac; this.f[c + 1] = this.flag; return n;
  }
  t(a, b, c) { if (this.m + 3 > this.icap) this.growI(this.icap * 2); this.i[this.m++] = a; this.i[this.m++] = b; this.i[this.m++] = c; }
  /** quad ABCD (sens direct vu de face), normale calculee ; uv : [u0,v0,u1,v1] (A=u0v1 bas gauche ... C=u1v0) */
  quad(A, B, C, D, uv, hg, ht) {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
    if (!uv) uv = [0, 0, Math.hypot(ux, uy, uz) * M, Math.hypot(vx, vy, vz) * M];
    const a = this.v(...A, nx, ny, nz, uv[0], uv[3], hg, ht); this.v(...B, nx, ny, nz, uv[2], uv[3], hg, ht); this.v(...C, nx, ny, nz, uv[2], uv[1], hg, ht); this.v(...D, nx, ny, nz, uv[0], uv[1], hg, ht); this.t(a, a + 1, a + 2); this.t(a, a + 2, a + 3);
  }
  /** polygone plan quelconque : pts [[x,y,z]], proj 2D [[a,b]] , normale n, uvs [[u,v]], extra [[hg,ht]] */
  poly(pts, p2, n, uvs, extra, holes2) {
    const T = THREE.ShapeUtils.triangulateShape(p2.map(q => new THREE.Vector2(q[0], q[1])), (holes2 || []).map(h => h.map(q => new THREE.Vector2(q[0], q[1]))));
    const s = this.n; for (let k = 0; k < pts.length; k++) this.v(pts[k][0], pts[k][1], pts[k][2], n[0], n[1], n[2], uvs[k][0], uvs[k][1], extra?.[k][0], extra?.[k][1]);
    for (const [a, b, c] of T) { const A = pts[a], B = pts[b], C = pts[c], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2]; if (Math.abs(d) < 1e-7) continue; d > 0 ? this.t(s + a, s + b, s + c) : this.t(s + a, s + c, s + b); }
  }
  mesh(material) {
    const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nr.slice(0, n * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4, true)); g.setAttribute('aAux', new THREE.BufferAttribute(this.a.slice(0, n * 4), 4)); g.setAttribute('aFac', new THREE.BufferAttribute(this.f.slice(0, n * 2), 2)); g.setIndex(new THREE.BufferAttribute(this.i.slice(0, this.m), 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    const me = new THREE.Mesh(g, material); me.castShadow = me.receiveShadow = true; me.matrixAutoUpdate = false; return me;
  }
}
/** plan de facade : u vers la droite vu de dehors, y altitude, d = saillie */
export class Face {
  constructor(B, x, z, rx, rz) { this.B = B; this.x = x; this.z = z; this.rx = rx; this.rz = rz; this.nx = -rz; this.nz = rx; }     // n = r x haut
  P(u, y, d = 0) { return [this.x + this.rx * u + this.nx * d, y, this.z + this.rz * u + this.nz * d]; }
  rect(u0, y0, u1, y1, d, uv) { this.B.quad(this.P(u0, y0, d), this.P(u1, y0, d), this.P(u1, y1, d), this.P(u0, y1, d), uv === 1 ? [0, 0, 1, 1] : uv || [u0 * M, -y1 * M, u1 * M, -y0 * M]); }
  /** boite entre les saillies d0<d1 ; f : 'f' face, 't' dessus, 'b' dessous, 's' cotes */
  box(u0, y0, u1, y1, d0, d1, f = 'ftbs', uv) {
    const B = this.B, P = (u, y, d) => this.P(u, y, d);
    if (f.includes('f')) this.rect(u0, y0, u1, y1, d1, uv);
    if (f.includes('t')) B.quad(P(u0, y1, d1), P(u1, y1, d1), P(u1, y1, d0), P(u0, y1, d0), [u0 * M, 0, u1 * M, (d1 - d0) * M]);
    if (f.includes('b')) B.quad(P(u0, y0, d0), P(u1, y0, d0), P(u1, y0, d1), P(u0, y0, d1), [u0 * M, 0, u1 * M, (d1 - d0) * M]);
    if (f.includes('s')) { B.quad(P(u0, y0, d0), P(u0, y0, d1), P(u0, y1, d1), P(u0, y1, d0), [0, -y1 * M, (d1 - d0) * M, -y0 * M]); B.quad(P(u1, y0, d1), P(u1, y0, d0), P(u1, y1, d0), P(u1, y1, d1), [0, -y1 * M, (d1 - d0) * M, -y0 * M]); }
  }
  /** contour d'une baie (sens direct depuis le bas gauche). arc : 0 droit, fleche en metres ; ogive si arc > demi-largeur */
  outline(cx, y0, w, h, arc = 0, off = 0, seg = 0) {                 // off : bande d'encadrement, pieds-droits verticaux et arc concentrique
    const a = w / 2 + off, y = y0 + h - arc, p = [[cx - a, y0 - 0], [cx + a, y0 - 0]]; if (!arc) return [...p, [cx + a, y + off], [cx - a, y + off]];
    const hw = w / 2, n = seg || (w > 1.6 ? 12 : 8);
    if (arc <= hw + 1e-3) { const R = (hw * hw + arc * arc) / (2 * arc), cy = y + arc - R, t0 = Math.asin(Math.min(1, (hw + off) / (R + off))); for (let k = 0; k <= n; k++) { const t = t0 - 2 * t0 * k / n; p.push([cx + Math.sin(t) * (R + off), cy + Math.cos(t) * (R + off)]); } }
    else { const R = (hw * hw + arc * arc) / (2 * hw), m = n / 2, ta = Math.asin(Math.min(1, arc / R)); for (let s = 1; s >= -1; s -= 2) for (let k = 0; k <= m; k++) { const t = ta * (s > 0 ? k / m : 1 - k / m); if (s < 0 && !k) continue; p.push([cx + s * (hw - R + Math.cos(t) * (R + off)), y + Math.sin(t) * (R + off)]); } }
    return p;
  }
  /** tableau (epaisseur du mur) + remplissage au fond */
  reveal(o, depth, floor = true) { const n = o.length; for (let k = floor ? 0 : 1; k < n; k++) { const a = o[k], b = o[(k + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) * M; this.B.quad(this.P(b[0], b[1], -depth), this.P(a[0], a[1], -depth), this.P(a[0], a[1], 0), this.P(b[0], b[1], 0), [0, 0, l, depth * M]); } }
  fill(o, d, w, h) {                                              // w,h : si vitre, dimensions passees au shader
    let u0 = 1e9, u1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [u, y] of o) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const n = [this.nx, 0, this.nz]; this.B.poly(o.map(q => this.P(q[0], q[1], d)), o, n, o.map(q => [(q[0] - u0) / (u1 - u0), (y1 - q[1]) / (y1 - y0)]), o.map(() => [w || u1 - u0, h || y1 - y0]));
  }
  /** encadrement en bande autour d'une baie, sans l'appui */
  band(cx, y0, w, h, arc, bw, d, rot = false) {
    const a = this.outline(cx, y0, w, h, arc, 0), b = this.outline(cx, y0, w, h, arc, bw), n = a.length; let s = 0;
    for (let k = 1; k < n; k++) { const i = k, j = (k + 1) % n, l = Math.hypot(b[j][0] - b[i][0], b[j][1] - b[i][1]) * M, uv = rot ? [0, s, bw * M, s + l] : null;
      const A = this.P(a[i][0], a[i][1], d), Bq = this.P(b[i][0], b[i][1], d), C = this.P(b[j][0], b[j][1], d), D = this.P(a[j][0], a[j][1], d);
      if (rot) { const q = this.B, st = q.n, N = [this.nx, 0, this.nz]; q.v(...A, ...N, 0, s); q.v(...Bq, ...N, bw * M, s); q.v(...C, ...N, bw * M, s + l); q.v(...D, ...N, 0, s + l); q.t(st, st + 1, st + 2); q.t(st, st + 2, st + 3); } else this.B.quad(A, Bq, C, D, [0, s, bw * M, s + l]);
      { const L0 = Math.hypot(a[j][0] - a[i][0], a[j][1] - a[i][1]); if (L0 > .4) { const q = this.B, e = [(a[j][0] - a[i][0]) / L0, (a[j][1] - a[i][1]) / L0], pt = [a[i], b[i], b[j], a[j]]; for (let v = 0; v < 4; v++) { const p = pt[v], t = (p[0] - a[i][0]) * e[0] + (p[1] - a[i][1]) * e[1], P3 = this.P(p[0], p[1], d); for (let z = q.n - 4; z < q.n; z++) if (Math.abs(q.p[z * 3] - P3[0]) + Math.abs(q.p[z * 3 + 1] - P3[1]) + Math.abs(q.p[z * 3 + 2] - P3[2]) < 1e-3) { q.uv[z * 2] = v === 1 || v === 2 ? bw * M : 0; q.uv[z * 2 + 1] = s + t * M; } } } }   // joints d'equerre sur les parties droites
      this.B.quad(this.P(b[i][0], b[i][1], d), this.P(b[i][0], b[i][1], 0), this.P(b[j][0], b[j][1], 0), this.P(b[j][0], b[j][1], d), [0, s, d * M, s + l]); s += l; }
  }
}
async function strip(url, colorSpace, aniso) {
  const im = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), W = im.width, n = im.height / W, c = new OffscreenCanvas(W, im.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const t = jetable(new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, W, im.height).data.buffer), W, W, n)); im.close(); t.format = THREE.RGBAFormat; t.colorSpace = colorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
/** quality=low : ancien materiau et ancienne texture ; sinon materiau HD */
export async function makeMaterial(ctx) { return ctx.quality === 'low' ? lowMaterial(ctx) : (await import('./buildings_mat.js')).hdMaterial(ctx); }
async function lowMaterial(ctx) {
  const an = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()), b = ctx.baseUrl + 'tex/', [alb, nrm] = await Promise.all([strip(b + (ctx.mini ? 's/' : '') + 'buildings_alb.webp', THREE.SRGBColorSpace, an), strip(ctx.texUrl + 'buildings_nrm.webp', THREE.NoColorSpace, an)]);
  const U = { tAlb: { value: alb }, tNrm: { value: nrm }, uNight: ctx.uniforms.night, uLit: { value: 0 }, uShop: { value: 1 } }, m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); cyUniforms(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aCol; attribute vec4 aAux; attribute vec2 aFac; varying vec2 vUvB; varying vec3 vCol; varying vec3 vWP; varying vec2 vAux; flat varying float vLay; flat varying float vSeed; flat varying float vEgl;`).replace('#include <begin_vertex>', `#include <begin_vertex>
vUvB = uv; vCol = aCol.rgb; vWP = position; vAux = aAux.yz * .01; vLay = aAux.x > 23.5 && aAux.x < 29.5 ? (aAux.x < 24.5 ? 4. : aAux.x < 25.5 ? 17. : aAux.x < 26.5 ? 20. : 7.) : aAux.x; vSeed = aAux.w / 32000.; vEgl = aFac.y;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray tAlb, tNrm; uniform float uNight, uLit, uShop;
varying vec2 vUvB; varying vec3 vCol; varying vec3 vWP; varying vec2 vAux; flat varying float vLay; flat varying float vSeed; flat varying float vEgl;
float h1(float n){ return fract(sin(n*127.1+3.7)*43758.5453); } float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)+.13); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.31+p.y*3.17); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float band(float d,float w,float a){ return 1.-smoothstep(w-a,w+a,abs(d)); }
${CYG}${CYFAC}
vec3 bEmi; vec3 bNrm; float bRgh, bAo2=1.;`).replace('#include <map_fragment>', `
bEmi=vec3(0.); vec3 uvl=vec3(vUvB,min(vLay,23.)); vec3 al=texture(tAlb,uvl).rgb, nt=texture(tNrm,uvl).xyz; bNrm=vec3(nt.xy*2.-1.,1.); bRgh=nt.z; vec3 tint=pow(vCol,vec3(2.2)), base;
if(vLay>4.5&&vLay<5.5){ float k=smoothstep(.52,.70,vn(vec2(vWP.x*.7+vWP.z*.71+vSeed*50.,vWP.y)*.42)); al=mix(texture(tAlb,vec3(vUvB,4.)).rgb,al,k); nt=mix(texture(tNrm,vec3(vUvB,4.)).xyz,nt,k); bNrm=vec3(nt.xy*2.-1.,1.); }
base=al*tint;
vec3 gx=dFdx(vWP), gy=dFdy(vWP); vec2 ux=dFdx(vUvB), uy=dFdy(vUvB); vec3 wN=normalize(cross(gx,gy)); vec3 wV=normalize(cameraPosition-vWP); if(dot(wN,wV)<0.) wN=-wN;
if(vLay<29.5){ float al2=vWP.x*.7+vWP.z*.71, vert=1.-abs(wN.y); float mac=vn(vec2(al2,vWP.y)*.45)*.6+vn(vec2(al2,vWP.y)*1.7)*.4;
  if(vLay<7.5){ base*=.90+.2*mac; float g=smoothstep(1.1,0.,vAux.x+.5*mac-.25); base*=mix(vec3(1.),vec3(.66,.64,.58),g*.75); float st=vn(vec2(al2*4.,vWP.y*.35+vSeed*9.)); base*=1.-.30*smoothstep(1.7,0.,vAux.y)*smoothstep(.35,.9,st); }
  else if(vLay<11.5){ float r=vn(vWP.xz*.5)*.6+vn(vWP.xz*2.3)*.4; base*=.84+.32*r; }
  if(uCy.z>0.&&vEgl<98.){ float ck=cyAt(vWP); if(ck>0.||uCy.w>0.) cyMur(ck,vWP,vUvB*2.52,vAux.x,vAux.y,vec2(9.),vSeed,int(vLay+.5),uNight,base,bRgh,bNrm,bAo2,bEmi); } }
else if(vLay>34.5&&vLay<35.5){ base=tint; bRgh=.5; bNrm=vec3(0,0,1); bEmi=tint*vec3(1.,.82,.6)*uNight*2.2; }
else { vec2 sz=max(vAux,vec2(.1)), p=vUvB*sz, fw=max(fwidth(p)*.75,vec2(.002)); vec3 T=normalize(cross(vec3(0,1,0),wN)); vec3 vt=vec3(dot(wV,T),wV.y,max(dot(wV,wN),.15)); vec2 par=vec2(-vt.x,vt.y)/vt.z;
  float wood=1.-smoothstep(.05-fw.x,.05+fw.x,min(p.x,sz.x-p.x)); wood=max(wood,1.-smoothstep(.055-fw.y,.055+fw.y,min(p.y,sz.y-p.y))); float shop=step(31.5,vLay)*step(vLay,32.5), sta=step(32.5,vLay)*step(vLay,33.5), un=step(33.5,vLay);
  float nc=shop>.5?max(1.,floor(sz.x/1.35+.5)):(sz.x<.72?1.:max(2.,floor(sz.x/.72+.5))); if(un>.5) nc=1.; float cx=fract(p.x/sz.x*nc); cx=min(cx,1.-cx)*sz.x/nc; if(nc>1.5) wood=max(wood,1.-smoothstep(.04-fw.x,.04+fw.x,cx));
  if(vLay<30.5){ float nr=max(2.,floor(sz.y/.44+.5)); float cy=fract(p.y/sz.y*nr); cy=min(cy,1.-cy)*sz.y/nr; wood=max(wood,.95*(1.-smoothstep(.013-fw.y,.013+fw.y,cy))); }
  vec2 q=p+par*.22; float lit=step(h1(vSeed*91.),uLit); float ck=cyAt(vWP); vec3 warm=mix(mix(vec3(1.,.55,.22),vec3(1.,.74,.45),h1(vSeed*17.)),cyFen(vSeed),ck); vec3 room=vec3(.022,.021,.02)+.02*h1(vSeed*5.); float glow;
  if(shop>.5){ vec2 c=vec2(p+par*.7)*vec2(6.5,2.1); vec2 ci=floor(c), cf=fract(c); float it=h2(ci+floor(vSeed*77.)); vec3 ic=mix(vec3(.62,.50,.36),vec3(h2(ci+3.),h2(ci+7.),h2(ci+11.)),.35); float sh=step(.93-.62*it,cf.y)*step(cf.y,.93)*step(.10,cf.x)*step(cf.x,.92)*step(.18,it); float bd=step(.93,cf.y); room=mix(vec3(.030,.027,.024),ic*.13,sh)+bd*vec3(.05,.04,.03); it=max(it*sh,.35*bd); warm=mix(vec3(1.,.82,.6),cyAcc(vSeed+.2)*1.5+.35,ck); glow=(.32+.8*it)*(.6+.4*vUvB.y); lit=uShop; }
  else { float cu=vLay>35.5?1.:h1(vSeed*33.), ed=abs(q.x/sz.x-.5)*2.; float fold=.8+.2*sin(q.x*46.+vSeed*40.); float cur=cu<.45?smoothstep(.45,.52,ed)*fold:cu<.72?fold*(.75+.25*step(.5,vUvB.y)):0.; room+=cur*vec3(.30,.285,.25); glow=.42+.5*cur+.25*(1.-vUvB.y); if(cu>.72){ float obj=step(.62,vUvB.y+.12*vn(q*5.)); glow*=1.-.45*obj; } }
  vec3 R=reflect(-wV,wN); vec3 sky=R.y>0.?mix(vec3(.78,.84,.9),vec3(.22,.42,.74),sqrt(R.y)):mix(vec3(.55,.52,.47),vec3(.2,.19,.17),min(1.,-R.y*2.)); sky*=.8+.35*vn(R.xz*3.+R.y*5.+vSeed); float fr=.07+.93*pow(1.-max(dot(wV,wN),0.),5.);
  if(sta>.5){ vec2 d=vec2(p.x+p.y*.6,p.x-p.y*.6)*5.5; vec2 di=floor(d); vec2 df=abs(fract(d)-.5); float ld=smoothstep(.43,.47,max(df.x,df.y)); float hh=h2(di+floor(vSeed*50.)); vec3 g=hh<.35?vec3(.10,.16,.36):hh<.6?vec3(.36,.08,.06):hh<.8?vec3(.38,.28,.08):vec3(.14,.24,.16); room=mix(g*.35,vec3(.03),ld); float mu=band(p.x-sz.x*.5,.07,fw.x); if(sz.x>1.) wood=max(wood,mu); warm=mix(g*2.4,vec3(0.),ld); glow=.5; lit=.35*step(uLit,.9); }
  base=mix(room,tint*mix(vec3(.9),vec3(.12,.14,.16),ck),wood); bRgh=mix(.07,.6,wood); bEmi=(1.-wood)*(sky*fr*.75*(1.-uNight)+warm*glow*lit*uNight*1.5)+wood*tint*warm*lit*uNight*.10*shop; bNrm=vec3(0,0,1); }
diffuseColor.rgb=base;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=bRgh;').replace('#include <normal_fragment_maps>', `
{ vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec3 q1p=cross(q1,normal), q0p=cross(normal,q0); vec3 T=q1p*ux.x+q0p*uy.x, Bv=q1p*ux.y+q0p*uy.y; float det=max(dot(T,T),dot(Bv,Bv)); float sc=det==0.?0.:inversesqrt(det);
  bNrm.z=sqrt(max(.05,1.-dot(bNrm.xy,bNrm.xy))); normal=normalize(T*sc*bNrm.x-Bv*sc*bNrm.y+normal*bNrm.z); }`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=bEmi;');
  };
  return { material: m, U };
}
