// Materiau HD unique des batiments, murs et moulin : matieres en relief (buildings_lib.js), salissures calees sur l'architecture, vitrages a interieur en parallaxe.
import * as THREE from 'three';
import { library, LIB, POM } from './buildings_lib.js';
import { shopAtlas } from './buildings_shops.js';
import { CYG, CYFAC, cyUniforms } from '../cyber/etat.js';
const FW = 512;
/** registre des murs : baies de chaque pan, dans les memes coordonnees que ses uv metriques ; lu par le fragment pour placer coulures, fissures et chaines d'angle */
export const FAC = { walls: [null], tex: { value: null }, n: 0,
  /** baies [[centre, demi-largeur, bas, haut]], quoins : bit 1 gauche, bit 2 droite */
  add(open, u0, u1, quoins = 0) { this.walls.push({ open: open.slice(0, 24), u0, u1, quoins }); return this.walls.length - 1; },
  upload() { const W = this.walls, n = W.length, tot = n + W.reduce((s, w) => s + (w ? w.open.length : 0), 0), H = Math.ceil(tot / FW), d = new Float32Array(FW * H * 4); let at = n; for (let i = 1; i < n; i++) { const w = W[i]; d.set([at, w.open.length + w.quoins * .25, w.u0, w.u1], i * 4); for (const o of w.open) d.set(o, at++ * 4); } this.tex.value?.dispose(); const t = this.tex.value = new THREE.DataTexture(d, FW, H, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; this.n = n; } };
const VERT = `attribute vec4 aCol; attribute vec4 aAux; attribute vec2 aFac; attribute vec3 aMo; varying vec2 vUvB; varying vec3 vCol; varying vec3 vWP; varying vec2 vAux; flat varying float vLay; flat varying float vSeed; flat varying vec2 vFac; uniform vec2 uMo;`;
const GLASS = `
/* piece derriere la vitre : murs, sol, plafond, meuble ; ray d depuis p (x droite, y bas, z dedans) */
vec3 room(vec2 p,vec2 sz,vec3 d,float s,out float dep){ float mx=.5+1.4*h1(s*3.), top=-.35-.25*h1(s*5.), bot=max(sz.y+.25,2.35+top), D=3.+1.8*h1(s*7.); vec3 id=1./max(abs(d),vec3(1e-3)); float tx=(d.x>0.?sz.x+mx-p.x:p.x+mx*(.3+h1(s*8.)))*id.x, ty=(d.y>0.?bot-p.y:p.y-top)*id.y, tz=D*id.z, t=min(tx,min(ty,tz)); vec3 h=vec3(p,0.)+d*t; dep=h.z;
  vec3 wal=mix(mix(vec3(.62,.58,.50),vec3(.55,.60,.60),step(.6,h1(s*13.))),vec3(.66,.52,.42),step(.82,h1(s*19.))), c;
  if(t==ty){ if(d.y>0.){ float b=fract(h.x/.14); c=mix(vec3(.30,.19,.11),vec3(.36,.24,.15),h1(floor(h.x/.14)))*(1.-.5*step(.95,b)); } else c=vec3(.72,.70,.66); }
  else { c=wal; float u=t==tz?h.x:h.z, y=bot-h.y; c*=1.-.35*step(y,.12); float k=h1(s*23.); if(t==tz){ float cx=sz.x*(.2+.6*k); if(k>.35){ vec2 q=abs(vec2(u-cx,y-1.55))-vec2(.32,.24); float f=max(q.x,q.y); c=mix(c,vec3(.16,.10,.06),step(f,0.)); c=mix(c,mix(vec3(.45,.50,.48),vec3(.52,.40,.30),vn(vec2(u,y)*7.+s*40.)),step(f,-.045)); }
      float fx=sz.x*(1.-.9*k), fh=.75+1.2*step(.6,h1(s*29.)); if(abs(u-fx)<.75&&y<fh){ c=mix(vec3(.24,.15,.09),vec3(.40,.36,.30),step(.7,h1(s*31.))); float gv=abs(fract((u-fx)/.5)-.5); c*=1.-.5*step(.47,gv); c*=.8+.3*y/fh; } }
    else if(y<.8&&u>1.1&&u<2.7) c=vec3(.26,.20,.16); }
  c*=1.-.35*smoothstep(.5,0.,min(min(abs(h.y-top),abs(bot-h.y)),t==tz?.5:D-h.z)); return c; }
`;
const FRAG = `
bEmi=vec3(0.); bAo=1.; bSh=1.; bSpec=1.; vec3 base, tint=pow(vCol,vec3(2.2));
vec2 P=vUvB*2.52, gx=dFdx(P), gy=dFdy(P), ufw=fwidth(vUvB); vec3 wx=dFdx(vWP), wy=dFdy(vWP), wN=cross(wx,wy); wN=dot(wN,wN)>1e-20?normalize(wN):vec3(0.,1.,0.); vec3 wV=cameraPosition-vWP; float dist=length(wV); wV/=dist; if(dot(wN,wV)<0.) wN=-wN;
vec3 q1=cross(wy,wN), q0=cross(wN,wx), Tu=q1*gx.x+q0*gy.x, Bv=q1*gx.y+q0*gy.y; Tu=dot(Tu,Tu)>0.?normalize(Tu):vec3(1.,0.,0.); Bv=dot(Bv,Bv)>0.?normalize(Bv):vec3(0.,-1.,0.); bT=Tu; bB=Bv;
int L=int(vLay+.5); bNrm=vec3(0.,0.,1.);
if(L<30){ vec3 vt=vec3(dot(wV,Tu),dot(wV,Bv),dot(wV,wN)), lt=vec3(0.,0.,-1.);
  #if NUM_DIR_LIGHTS > 0
  { vec3 l=(vec4(directionalLights[0].direction,0.)*viewMatrix).xyz; lt=vec3(dot(l,Tu),dot(l,Bv),dot(l,wN)); }
  #endif
  float hg=vAux.x, ht=vAux.y, y=-P.y, vert=1.-abs(wN.y); int cnt=0, at=0; vec4 hd=vec4(0.);
  if(vFac.x>.5){ int f=int(vFac.x+.5); hd=texelFetch(bxFac,ivec2(f%${FW},f/${FW}),0); at=int(hd.x+.5); cnt=int(hd.y); int qb=int(fract(hd.y)*4.+.5);   // chaines d'angle en brique sur galets et moellons
    if(qb>0){ float r=floor(y/.322), w=.30+.16*mod(r,2.)+.012*(vn(vec2(y*9.,r))-.5), e=min((qb&1)>0?P.x-hd.z:9.,(qb&2)>0?hd.w-P.x:9.); if(e<w){ L=0; bAo=.72+.28*smoothstep(0.,.02,w-e); } } }
  float cl=uTM[L].z, dn=4.+uTL[L].z*220.; float near=(1.-smoothstep(dn,dn*1.6,dist)); bool obj=cl>4.5; vec2 uvq=obj?vUvB:P;
  surf(L,uvq,obj?dFdx(vUvB):gx,obj?dFdy(vUvB):gy,vt,lt,obj?0.:near,vSeed); base=sAl; bRgh=uTM[L].y; if(L==5){ float ms=smoothstep(.50,.78,fb(P*.30+vSeed*23.)+.12*smoothstep(1.,0.,hg)+.10*smoothstep(1.4,0.,ht)); base=mix(mix(base,vec3(.60),.72),base,ms*(.35+.65*h1(vSeed*41.))); } bNrm.xy=sN; bAo*=sAo; bSh=sSh; float lm=dot(base,vec3(.3,.55,.15));
  if(cl>3.5&&cl<4.5){ float t=L==7?.30:mix(.06,.40,pow(h1(vSeed*61.),1.7))+.10*(fb(P*1.3+vSeed*70.)-.5); float pk=min(tint.r,min(tint.g,tint.b))>.93?0.:smoothstep(t-.03,t+.03,sAux+.05*(vn(P*3.)-.5)); vec3 bare=mix(base,vec3(lm)*vec3(1.05,1.,.93),.55)*.9; vec3 pt=tint*(.72+.95*lm)*(.94+.12*vn(P*vec2(2.,.8)+vSeed*9.)); if(L==7&&pk<.5&&min(tint.r,min(tint.g,tint.b))>.93) bare=base; base=mix(bare,pt,pk); bRgh=mix(.86,.52,pk); bAo*=1.-.35*pk*(1.-smoothstep(t+.02,t+.07,sAux)); }
  else base*=tint;
  if(L==5){ // enduit ancien : tombe par plaques, davantage au pied ; la brique apparait 1,5 cm derriere
    float thr=mix(.66,.98,h1(vSeed*77.)), e=fb(P*.42+vSeed*50.)+.13*smoothstep(1.1,0.,hg)-thr+(sH-.5)*.09+(vn(P*11.)-.5)*.035;
    if(e>-.02){ float kk=smoothstep(0.,.006+fwidth(e),e); vec3 b0=base; vec2 n0=sN; float a0=sAo; if(kk>.01){ vec2 pb=P-vt.xy/max(vt.z,.2)*.014*near; surf(1,pb,gx,gy,vt,lt,near*.8,vSeed); base=mix(b0,sAl*vec3(1.02,1.,.97)*(.72+.28*smoothstep(0.,.045,e)),kk); bNrm.xy=mix(n0,sN,kk); bAo=mix(a0,sAo*(.5+.5*smoothstep(0.,.05,e)),kk); bSh=mix(bSh,sSh,kk); } else base*=1.+.10*smoothstep(-.02,0.,e); } }
  if(cl>.5&&cl<2.5&&vert>.4){ // murs : grandes nuances, coulures sous appuis, fissures aux angles, pied humide, egout
    vec2 g=vec2(vWP.x*.7+vWP.z*.71,vWP.y); float m1=fb(g*.38+vSeed*3.), m2=fb(g*1.6+4.); base*=.86+.22*m1+.08*m2; base*=mix(vec3(1.),vec3(1.05,1.,.93),(m2-.5)*.8);
    float st=0., cr=0.; if(dist<30.) for(int i=0;i<cnt&&i<24;i++){ int j=at+i; vec4 o=texelFetch(bxFac,ivec2(j%${FW},j/${FW}),0); float ax=abs(P.x-o.x), dx=ax-o.y, dy=o.z-y; if(dx>1.2||dy>2.2||y-o.w>1.4) continue; float s=h1(o.x*3.1+o.z*1.7), sd=sign(P.x-o.x);
      if(dy>0.&&dx<.3){ float len=.5+1.5*vn(vec2(P.x*9.,s*9.)), fall=smoothstep(len,0.,dy), e=dx-.05; float dr=exp(-e*e*260.)*(.65+.35*sd*(s-.5)*2.); float ws=smoothstep(.12,-.05,dx)*smoothstep(.45,.9,vn(vec2(P.x*17.+s*9.,y*.6)))*.7; st+=(dr*(.55+.45*vn(vec2(P.x*60.,y*2.)))+ws)*fall*(.6+.6*s)*smoothstep(0.,.05,dy+.02); }
      if(cl>1.5&&vSeed>.25){ float a=y-o.w, k=h1(o.x*7.7+o.w+sd); if(a>-.02&&a<1.1&&k>.86){ float xx=a*(.35+.5*k)+(vn(vec2(a*8.,k*30.))-.5)*.13; cr=max(cr,(1.-smoothstep(.0008,.0022+length(gx)*.7,abs(dx-xx)))*smoothstep(1.1,.2,a)*.8); } } }
    base*=1.-min(st,1.)*vec3(.46,.48,.52); base*=1.-cr*.75;
    float line=.22+1.05*fb(vec2(g.x*.55,vSeed*20.))*(.5+.9*h1(vSeed*15.)), dp=smoothstep(1.,.45,hg/line+.25*(m2-.5)); base*=mix(vec3(1.),vec3(.70,.68,.62),dp*.75); float sl=smoothstep(.75,.95,hg/line)*smoothstep(1.35,1.02,hg/line); base=mix(base,base*1.12+.03,sl*.6*step(.4,vn(g*7.)));
    float pl=smoothstep(.30,0.,hg+.18*(vn(g*vec2(6.,2.))-.5)); base=mix(base,base*vec3(.50,.47,.40),pl*.7); float alg=smoothstep(.5,0.,hg)*smoothstep(.45,.7,m2)*smoothstep(.1,.8,-wN.z); base=mix(base,base*vec3(.60,.72,.45),alg*.7);
    float eg=vn(vec2(g.x*5.,g.y*.22+vSeed*9.))*.6+vn(vec2(g.x*17.,g.y*.35))*.4; base*=1.-.34*smoothstep(1.9,.1,ht)*smoothstep(.42,.85,eg); }
  else if(cl>2.5&&cl<3.5&&wN.y>.3){ float r=fb(vWP.xz*.45)*.7+vn(vWP.xz*2.3)*.3, nd=smoothstep(.05,.5,-wN.z); base*=.80+.36*r; if(L==8||L==9){ float ms=smoothstep(.52,.74,fb(vWP.xz*1.1+7.)*.75+.32*nd*(1.-sH*.6)+.08*(.5-sH)); base=mix(base,mix(vec3(.10,.115,.045),vec3(.17,.17,.075),vn(vWP.xz*31.)),ms*.62); bRgh=mix(bRgh,1.,ms); base*=mix(.62,1.,smoothstep(.05,.45,sH)); } }
  else if(vFac.y>.5&&vFac.y<98.&&cl<.5) { float d=vn(vec2(P.x*13.,P.y*1.3+vSeed*20.)); base*=.90+.14*d; }
  if(uCy.z>0.&&vFac.y<98.){ float ck=cyAt(vWP); if(ck>0.||uCy.w>0.) cyMur(ck,vWP,P,hg,ht,vFac.x>.5?vec2(P.x-hd.z,hd.w-P.x):vec2(9.),vSeed,L,uNight,base,bRgh,bNrm,bAo,bEmi); }
}
else if(L==35){ base=tint; bRgh=.5; bEmi=tint*vec3(1.,.82,.6)*uNight*2.2; }
else { vec2 sz=max(vAux,vec2(.1)), p=vUvB*sz, fw=max(ufw*sz*.75,vec2(.0012)); vec3 T=normalize(cross(vec3(0,1,0),wN)); vec3 vt=vec3(dot(wV,T),wV.y,max(dot(wV,wN),.12)), d=vec3(-vt.x,vt.y,vt.z); vec2 par=d.xy/d.z;
  float wood=1.-smoothstep(.05-fw.x,.05+fw.x,min(p.x,sz.x-p.x)); wood=max(wood,1.-smoothstep(.055-fw.y,.055+fw.y,min(p.y,sz.y-p.y))); bool shop=L==32, sta=L==33; float un=step(33.5,vLay);
  float nc=shop?max(1.,floor(sz.x/1.35+.5)):(sz.x<.72?1.:max(2.,floor(sz.x/.72+.5))); if(un>.5) nc=1.; float ic=floor(p.x/sz.x*nc), cx=fract(p.x/sz.x*nc); cx=min(cx,1.-cx)*sz.x/nc; if(nc>1.5) wood=max(wood,1.-smoothstep(.04-fw.x,.04+fw.x,cx)); float ir=0.;
  if(L==30){ float nr=max(2.,floor(sz.y/.44+.5)); ir=floor(p.y/sz.y*nr); float cy=fract(p.y/sz.y*nr); cy=min(cy,1.-cy)*sz.y/nr; wood=max(wood,.97*(1.-smoothstep(.013-fw.y,.013+fw.y,cy))); }
  if(L==36) wood=0.;
  float s=vSeed, lit=step(h1(s*91.),uLit), ck=cyAt(vWP); vec3 warm=mix(mix(vec3(1.,.56,.25),vec3(1.,.76,.50),h1(s*17.)),cyFen(s),ck), rm=vec3(0.), em=vec3(0.); float dep, day=1.-uNight;
  // vitrage : chaque carreau a son gauchissement
  float pane=h2(vec2(ic,ir)+s*31.); vec2 wv=vec2(vn(p*vec2(5.,2.3)+pane*40.),vn(p*vec2(3.1,4.7)+pane*70.+9.))-.5; float old=L==30?1.:.25; bNrm=vec3((wv*.030+(vec2(pane,fract(pane*7.3))-.5)*.016)*old,1.);
  if(shop){ float tr=floor(s*8.), fl=vFac.y*.01, W=5.2, H=3.; float X0=p.x-sz.x*.5+W*.5, Y0=fl+sz.y-p.y;   // Y : hauteur au-dessus du sol du magasin
    float t=3.1/d.z; vec3 h=vec3(X0,Y0,0.)+vec3(d.x,-d.y,d.z)*t; vec3 idv=vec3(d.x,-d.y,d.z); float tx=(idv.x>0.?W-X0:X0)/max(abs(idv.x),1e-3), ty=(idv.y>0.?H-Y0:Y0)/max(abs(idv.y),1e-3); vec3 c; float g=1.;
    if(t<tx&&t<ty) c=texture(bxShop,vec3(h.x/W,1.-h.y/H,tr*3.)).rgb; else if(ty<tx){ h=vec3(X0,Y0,0.)+idv*ty; if(idv.y<0.){ vec2 q=fract(h.xz/.4); c=mix(vec3(.46,.43,.38),vec3(.38,.35,.31),step(.5,h2(floor(h.xz/.4))))*(1.-.4*step(.97,max(q.x,q.y))); } else { c=vec3(.75); g=1.+3.*step(abs(h.z-1.6),.09)*step(.15,fract(h.x/1.5))*step(fract(h.x/1.5),.85); } } else { h=vec3(X0,Y0,0.)+idv*tx; c=texture(bxShop,vec3(h.z/W+.1,1.-h.y/H,tr*3.)).rgb*.8; }
    vec4 k=vec4(0.); { vec3 q=vec3(X0,Y0,0.)+idv*(1.75/d.z); if(q.x>0.&&q.x<W&&q.y<H&&q.y>0.) k=texture(bxShop,vec3(q.x/W,1.-q.y/H,tr*3.+1.)); c=mix(c,k.rgb,k.a); g=mix(g,1.,k.a); }
    { vec3 q=vec3(X0,Y0,0.)+idv*(.42/d.z); if(q.x>0.&&q.x<W&&q.y<H&&fl>.2){ k=texture(bxShop,vec3(q.x/W,1.-q.y/H,tr*3.+2.)); c=mix(c,k.rgb,k.a); } }
    rm=c*.16; em=c*g*mix(vec3(1.,.93,.82),cyAcc(s+.2)*1.5+.35,ck)*uShop*mix(.12,1.15,uNight); }
  else if(sta){ vec2 q=vec2(p.x+p.y*.6,p.x-p.y*.6)*5.5, di=floor(q), df=abs(fract(q)-.5); float ld=smoothstep(.43,.47,max(df.x,df.y)), hh=h2(di+floor(s*50.)); vec3 g=hh<.35?vec3(.10,.16,.36):hh<.6?vec3(.36,.08,.06):hh<.8?vec3(.38,.28,.08):vec3(.14,.24,.16); rm=mix(g*.35,vec3(.03),ld); if(sz.x>1.) wood=max(wood,band(p.x-sz.x*.5,.07,fw.x)); em=mix(g*2.4,vec3(0.),ld)*.5*.35*step(uLit,.9)*uNight*1.5; }
  else { rm=room(p,sz,d,s,dep); float fall=1./(1.+dep*dep*.35); vec3 lamp=vec3(.4,.35,.3)+1.1/(1.+pow(dep-1.6,2.)*.8); em=rm*warm*lamp*lit*uNight*1.35; rm*=.05+.22*fall;
    float cu=un>.5&&L!=34?1.:h1(s*33.); vec2 q=p+par*.10; float qx=q.x/sz.x, ed=abs(qx-.5)*2., a=0.; float ff=q.x*38.+3.*sin(q.x*9.+s*40.)+s*40.; float fo=.62+.38*(.5+.5*sin(ff))*(.75+.25*sin(ff*2.3+1.)); vec3 cc=vec3(.74,.72,.66); if(qx>0.&&qx<1.){
      if(cu<.30){ a=.72+.16*sin(ff); a*=smoothstep(-.02,.02,q.y); }                                                                   // voilage plein
      else if(cu<.50){ float w=.36+.18*q.y/sz.y*step(.4,cu); a=smoothstep(1.-w-.02,1.-w,ed)*.97; cc=mix(vec3(.66,.60,.50),vec3(.45,.30,.24),step(.42,cu)); }  // rideaux ouverts
      else if(cu<.64){ float yb=sz.y*.52; a=step(yb,q.y)*.8; cc=vec3(.80,.78,.73)*(1.-.25*step(abs(q.y-yb-.02),.012)); fo=mix(fo,1.,.4); }                       // brise-bise
      else if(cu<.76){ float yb=sz.y*(.25+.6*h1(s*51.)); a=step(q.y,yb); cc=vec3(.70,.66,.57)*(1.-.3*step(abs(q.y-yb+.02),.018)); fo=.95; } }                      // store
    rm=mix(rm,cc*fo*.55,a); em=mix(em,cc*fo*warm*lit*uNight*.62,a*.9);
    if(false){ float ox=sz.x*(.2+.6*h1(s*73.)); vec2 o=vec2(q.x-ox,sz.y-.055-q.y); if(abs(o.x)<.07&&o.y<.13&&o.y>0.){ rm=vec3(.20,.09,.05); em*=.2; } else if(length((o-vec2(0.,.24))*vec2(1.,.8))<.13+.04*sin(atan(o.y-.24,o.x)*9.)){ rm=vec3(.035,.075,.022); em*=.15; } } }
  if(ck>0.&&!shop&&!sta&&h1(s*47.)>.80){ em=mix(em,cyEcran(p,sz,s)*lit*mix(.3,1.,uNight),ck); rm*=1.-.8*ck; }
  float sal=smoothstep(.55,.95,vn(p*7.+s*9.))*.05+.03*smoothstep(.12,.0,sz.y-p.y); rm=mix(rm,vec3(.32,.30,.27),sal*day);                       // poussiere
  // au-dessus de la ligne des toits d'en face la vitre voit le ciel, dessous une facade
  vec3 nn=normalize(wN+T*bNrm.x+vec3(0.,1.,0.)*bNrm.y), R=reflect(-wV,nn); float az=R.x*3.1+R.z*4.3, sk=.42+.10*vn(vec2(az*2.,s))+.07*step(.5,fract(az*1.7)), sky=smoothstep(sk-.015,sk+.015,R.y), fr=.06+.94*pow(1.-max(dot(wV,nn),0.),5.); vec3 fac=mix(vec3(.40,.31,.23),vec3(.34,.20,.14),step(.5,fract(az*.6)))*(.75+.5*vn(vec2(az*9.,R.y*14.)))*(R.y<-.02?.45:1.);
  bSpec=mix(.12,1.9,sky)*(1.-wood*.6); vec3 rfl=fac*(1.-sky)*fr*.34*day; if(shop) rfl*=.8;
  base=mix(rm*(1.-fr),tint*mix(vec3(.9),vec3(.12,.14,.16),ck),wood); bRgh=mix(.045,.55,wood); bEmi=(1.-wood)*(em*(1.-fr)+rfl)+vec3(.05,.9,1.)*cyFront(vWP)*1.2; if(shop) bEmi+=wood*tint*warm*uShop*uNight*.06; if(wood>.5) bNrm=vec3(0.,0.,1.); bT=T; bB=vec3(0.,-1.,0.); }
diffuseColor.rgb=base;`;
/** a appeler dans onBeforeCompile ; U : uniformes communs */
export function patch(s, U, q) {
  Object.assign(s.uniforms, U); cyUniforms(s);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef MORPH_DET
transformed+=aMo*smoothstep(uMo.x,uMo.y,distance(cameraPosition,position));
#endif
vUvB=uv; vCol=aCol.rgb; vWP=transformed; vAux=aAux.yz*.01; vLay=aAux.x; vSeed=aAux.w/32000.; vFac=aFac;`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vUvB; varying vec3 vCol; varying vec3 vWP; varying vec2 vAux; flat varying float vLay; flat varying float vSeed; flat varying vec2 vFac; uniform float uNight,uLit,uShop; uniform highp sampler2D bxFac; uniform highp sampler2DArray bxShop;
${POM(q)}`).replace('#include <lights_pars_begin>', `#include <lights_pars_begin>
${LIB}
float band(float d,float w,float a){ return 1.-smoothstep(w-a,w+a,abs(d)); }
${GLASS}
${CYG}${CYFAC}
vec3 bEmi,bNrm,bT,bB; float bRgh,bAo,bSh,bSpec;`).replace('#include <map_fragment>', FRAG).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=bRgh;')
    .replace('#include <normal_fragment_maps>', `{ vec3 t=(viewMatrix*vec4(bT,0.)).xyz, b=(viewMatrix*vec4(bB,0.)).xyz; float z=sqrt(max(.04,1.-min(dot(bNrm.xy,bNrm.xy),.96))); normal=normalize(t*bNrm.x-b*bNrm.y+normal*z); }`)
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=bEmi;').replace('#include <aomap_fragment>', `#include <aomap_fragment>
{ float sh=mix(bSh,1.,uNight); reflectedLight.directDiffuse*=sh; reflectedLight.directSpecular*=sh; reflectedLight.indirectDiffuse*=bAo; reflectedLight.indirectSpecular*=bAo*bSpec; }`);
}
export async function hdMaterial(ctx) {
  const lib = await library(ctx), U = { ...lib, uNight: ctx.uniforms.night, uLit: { value: 0 }, uShop: { value: 1 }, bxFac: FAC.tex, bxShop: { value: shopAtlas() }, uMo: { value: new THREE.Vector2(30, 46) } }, q = ctx.quality; FAC.upload();
  const mk = det => { const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); if (det) m.defines = { ...m.defines, MORPH_DET: 1 }; m.name = det ? 'facades_detail' : 'facades'; m.onBeforeCompile = s => patch(s, U, q); m.customProgramCacheKey = () => 'fac2' + (det ? 'd' : '') + q; return m; };
  return { material: mk(false), detail: mk(true), U };
}
