// Materiau procedural de l'eglise et de son parvis : un seul appel de rendu pour toutes les maconneries. Motifs calcules en metres dans le fragment
// (briques foraines irregulieres, patine relevee sur la photo de la facade), filtres selon la distance. uv = (s, -y) / 2,52 comme le reste des batiments.
import * as THREE from 'three';
import { lib, LIB, POM } from './buildings_lib.js';
/** couches : FACADE lit sa patine dans les coordonnees de la facade ouest (u, y) */
export const T = { FACADE: 0, BRIQUE: 1, VOUSSOIR: 2, ROUGE: 3, PIERRE: 4, MARCHE: 5, DALLE: 6, PORTE: 7, PIN: 8, LISSE: 9, GLACIS: 10, ENDUIT: 11 };
const GLSL = `
varying vec2 vP; varying vec3 vC; varying vec3 vW; flat varying float vL;
float h1(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)+.13); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.31+p.y*3.17); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return vn(p)*.5+vn(p*2.07+3.1)*.3+vn(p*4.3+7.7)*.2; }
vec3 S(float r,float g,float b){ return pow(vec3(r,g,b)/255.,vec3(2.2)); }
float box(vec2 p,vec2 c,vec2 h){ vec2 q=abs(p-c)-h; return 1.-smoothstep(0.,.02,max(q.x,q.y)); }
/* appareil : h assise, L longueur, j joint ; x = joint 0..1, y = tirage de la brique, z = relief */
vec3 brk(vec2 p,vec2 fw,float h,float L,float j,float rough){
  p.y+=rough*.022*(vn(vec2(p.x*1.1,p.y*.8))-.5)+rough*.012*(vn(vec2(p.x*4.,p.y*3.))-.5);
  float r=floor(p.y/h), fy=(p.y/h-r-.5)*h, Lr=L*(1.+rough*.55*(h1(r*17.3)-.5)), x=p.x/Lr+(rough>.5?h1(r*3.7)*7.:mod(r,2.)*.5), c=floor(x), fx=(x-c-.5)*Lr, id=h2(vec2(c,r)+.5), l=Lr;
  if(rough>.5&&id<.24){ float s=step(0.,fx); fx=abs(fx)-Lr*.25; l=Lr*.5; id=h2(vec2(c+s*.37+9.,r)); }
  float jw=j*(1.-.0*rough+rough*.55*(vn(p*3.3)-.5)), my=1.-smoothstep(jw*.5-fw.y*.75,jw*.5+fw.y*.75,h*.5-abs(fy)), mx=1.-smoothstep(jw*.42-fw.x*.75,jw*.42+fw.x*.75,l*.5-abs(fx));
  float k=smoothstep(.3,.85,fw.y/h), k2=smoothstep(.35,.8,fw.x/L), m=mix(max(my,mix(mx,j/L,k2)),j/h+j/L,k); return vec3(m,mix(id,.5,k*.85),(1.-m)*(1.-k)); }
vec3 brique(float id){ vec3 c=mix(S(142.,86.,66.),S(162.,104.,82.),fract(id*7.3)); c=mix(c,S(108.,62.,50.),step(.66,id)*.85); c=mix(c,S(198.,136.,104.),step(.88,id)*.85); c=mix(c,S(84.,62.,54.),step(id,.055)*.85); return c; }
const vec4 BAIE[4]=vec4[4](vec4(4.,40.25,1.,0.),vec4(7.73,40.6,1.,0.),vec4(11.37,40.25,.9,0.),vec4(21.5,38.95,.55,0.));
const vec4 TROU[11]=vec4[11](vec4(10.55,49.06,.24,.07),vec4(12.5,49.17,.13,.08),vec4(12.4,48.45,.12,.07),vec4(14.36,49.27,.15,.09),vec4(2.42,41.67,.13,.045),vec4(8.35,41.1,.08,.05),vec4(20.7,39.9,.08,.07),vec4(15.4,38.95,.05,.05),vec4(7.2,42.5,.05,.05),vec4(6.,48.9,.05,.05),vec4(23.2,38.1,.05,.05));
vec3 gAlb; float gH, gR;
void motif(){ vec2 p=vP, fw=max(fwidth(p),vec2(1e-4)); float lay=floor(vL+.5); vec3 wn=normalize(cross(dFdx(vW),dFdy(vW))); float up=smoothstep(.5,.9,abs(wn.y)); vec3 tint=pow(vC,vec3(2.2)); gH=0.; gR=.94; float n1=fb(p*.42+1.7), n2=fb(p*1.35+9.), n3=fb(p*5.);
  if(lay<2.5||(lay>9.5&&lay<10.5)){
    float ghost=0., bay=0., rad=0., drk=0.; vec2 q=p; float LL=.37, J=.024;
    if(lay<.5){ // portail mure a gauche, petites baies murees, trous de boulin
      vec2 g=p-vec2(3.47,34.75); ghost=(1.-smoothstep(1.1,1.16,g.y>0.?length(g):abs(g.x)))*step(30.9,p.y); LL=mix(LL,1.15,step(.5,ghost));
      for(int i=0;i<4;i++){ vec2 b=p-BAIE[i].xy; float R=length(b), a=atan(b.x,b.y), k=step(abs(b.x),.5)*step(-1.75,b.y); if(b.y>-.03&&R<.5&&R>.235){ float s=abs(fract(a*R/.075+.5)-.5)*.075; bay=BAIE[i].z; rad=1.-smoothstep(.006,.014,s); } else if(k>.5&&b.y<=0.) drk=max(drk,.35*BAIE[i].z*(1.-smoothstep(.0,.035,abs(abs(b.x)-.25)))); } }
    vec3 b; if(lay>1.5&&lay<2.5){ float s=.078, r=floor(p.y/s), f=abs(fract(p.y/s)-.5)*s, m=1.-smoothstep(.008-fw.y*.7,.008+fw.y*.7,s*.5-f); float k=smoothstep(.3,.85,fw.y/s); b=vec3(mix(m,.2,k),mix(h1(r*5.1),.5,k*.8),(1.-m)*(1.-k)); } else b=brk(q,fw,p.y>37.3&&lay<.5?.077:.0855,LL,p.y>37.3&&lay<.5?.027:J,1.);
    if(bay>0.){ b.x=mix(b.x,.25+.5*rad,step(.05,bay)); b.y=mix(b.y,.5,.8); } if(lay>9.5) b.x*=.45;
    vec3 mo=mix(S(212.,194.,172.),S(236.,222.,202.),n3), br=brique(b.y); br*=.84+.34*n3; if(ghost>.5) mo=mix(mo,S(205.,182.,158.),.5); vec3 c=mix(br,mo,b.x*.92); if(bay>0.) c=mix(c,c*vec3(1.04,1.03,1.02),bay);
    c*=(lay>.5&&lay<1.5?vec3(.80,.755,.72):mix(vec3(.88,.865,.85),vec3(1.03,1.02,1.),b.x))*(1.02+.34*n1); c*=.86+.28*vn(p*vec2(5.,16.)+3.); c=mix(c,c*vec3(.55,.5,.5),drk);
    float G=.10+.35*smoothstep(.55,.75,n2)*smoothstep(.45,.6,n1), Lc=0., D=0.;
    if(lay<.5){ float u=p.x,y=p.y; float w=n1*.65+n2*.35;
      float top=step(46.,y), mid=step(37.3,y)*(1.-top);
      G=max(G,mid*smoothstep(40.6,43.8,y+(w-.5)*10.+smoothstep(12.,20.,u)*2.8)*.88); G=max(G,mid*.8*smoothstep(.42,.62,w)*smoothstep(2.6,1.2,abs(u-1.9))*smoothstep(1.9,.8,abs(y-42.2)));
      G=max(G,mid*.75*smoothstep(.36,.6,w)*smoothstep(2.4,.9,abs(u-12.2))*smoothstep(41.6,40.,y)); G=max(G,mid*.6*smoothstep(.45,.62,n2)*smoothstep(15.,21.,u)); G=max(G,mid*.62*smoothstep(.50,.60,n2*.6+vn(p*3.1+2.)*.4)); G=max(G,top*(.80+.2*n1)); G=max(G,(1.-mid)*(1.-top)*(.55*smoothstep(1.6,.2,u)*smoothstep(1.3,.3,abs(y-32.7))+.35*smoothstep(35.6,36.5,y)*n2*1.6));
      float hb=smoothstep(42.6,45.6,y+(n1-.5)*3.); Lc=mid*hb*smoothstep(.40,.60,n2)*(.45+.75*smoothstep(.4,.6,n3)); Lc=max(Lc,mid*smoothstep(.5,.12,abs(u-12.3-.12*(vn(vec2(y*2.,1.))-.5))+(41.-y)*.10)*step(y,41.4)*smoothstep(38.9,39.8,y)*smoothstep(.3,.5,n3)*1.1);
      Lc=max(Lc,mid*.8*smoothstep(.5,.62,n3)*smoothstep(.55,.0,abs(length(p-vec2(12.6,42.9))-2.12))*step(y,42.));
      D=.55*smoothstep(.35,.0,45.95-y)*mid*smoothstep(.3,.6,n2)+.42*smoothstep(36.05,36.42,y)*(1.-mid)*(1.-top)*(.4+n2)+top*.10+.3*top*smoothstep(.5,.0,y-46.); D+=.30*mid*smoothstep(.45,.75,vn(vec2(u*2.6,y*.25)))*smoothstep(40.5,45.,y);
      D=max(D,.35*smoothstep(30.95,30.3,y)); for(int i=0;i<11;i++) D=max(D,.88*box(p,TROU[i].xy,TROU[i].zw)); }
    else if(lay>9.5){ G=.85; c*=1.35; Lc=.85*smoothstep(.46,.64,n2)*smoothstep(.38,.55,n3); D=.12; }
    else if(lay>.5&&lay<1.5){ float st=vn(vec2(p.x*2.2,p.y*.2)); G=max(G,.45*smoothstep(.5,.8,st)); D=.12*st; }
    if(bay>0.) G=max(G,.5); float lum=dot(c,vec3(.3,.5,.2)); float ru=.45+.85*vn(p*vec2(6.,17.))*(.7+.6*vn(p*vec2(1.7,3.1)+5.)); vec3 gr=(lum*vec3(1.16,1.05,.96)+S(70.,66.,60.)*.35)*ru; c=mix(c,gr,clamp(G,0.,1.)); c=mix(c,mix(S(150.,104.,46.),S(120.,98.,52.),n3)*(.55+.6*n2),clamp(Lc,0.,1.)*.72); c*=1.-clamp(D,0.,.93); gAlb=c*tint; gH=b.z*.006+n3*.002; }
  else if(lay<3.5){ vec3 b=brk(p,fw,.074,.235,.011,0.); vec3 c=mix(S(118.,74.,60.),S(146.,96.,80.),b.y); c=mix(c,S(94.,56.,50.),step(.82,b.y)*.7); c=mix(c,S(150.,118.,104.),b.x*.75); c*=.78+.4*n1; c=mix(c,c*.55,.6*smoothstep(.45,.75,fb(vec2(p.x*1.7,p.y*.5)))); gAlb=c*tint; gH=b.z*.003; }
  else if(lay<4.5){ vec3 c=mix(S(212.,210.,200.),S(238.,236.,226.),n2); float st=smoothstep(.42,.8,fb(vec2(p.x*7.,p.y*1.3))); c=mix(c,S(104.,102.,92.),st*.65); c=mix(c,mix(S(120.,116.,92.),S(96.,94.,80.),n3),up*(.45+.45*n2)); gAlb=c*tint; gH=n3*.004; gR=.88; }
  else if(lay<5.5){ vec3 c=mix(S(158.,152.,134.),S(128.,122.,106.),n2); c=mix(c,S(80.,76.,64.),(1.-up)*(.5+.45*n1)); c=mix(c,S(96.,104.,78.),.35*smoothstep(.5,.75,n2)*(1.-up)); c*=.85+.3*n3; gAlb=c*tint; gH=n3*.004; }
  else if(lay<6.5){ float red=max(1.-smoothstep(.53,.56,abs(p.y-3.55)),(1.-smoothstep(.62,.65,min(abs(p.x-7.6),abs(p.x-17.))))*step(p.y,3.6))*step(1.2,p.x)*step(p.x,26.); vec3 c;
    if(red>.5){ vec3 b=brk(p.yx,fw.yx,.11,.22,.008,0.); c=mix(S(112.,66.,54.),S(136.,84.,68.),b.y); c=mix(c,S(120.,102.,92.),b.x*.8); }
    else { float r=floor(p.y/.52), o=h1(r*5.3)*.8, w=.62+.3*h1(r*2.1), x=(p.x+o)/w, i=floor(x); vec2 f=vec2(abs(fract(x)-.5)*w,abs(fract(p.y/.52)-.5)*.52); float m=max(1.-smoothstep(.006-fw.x,.008+fw.x,w*.5-f.x),1.-smoothstep(.006-fw.y,.008+fw.y,.26-f.y)); c=mix(S(158.,152.,140.),S(182.,176.,162.),h2(vec2(i,r))); c=mix(c,S(104.,100.,90.),m*.7*(1.-smoothstep(.1,.4,fw.x))); }
    c*=.78+.4*fb(p*.9); gAlb=c*tint; gH=n3*.003; }
  else if(lay<7.5){ float w=.2, i=floor(p.x/w), f=abs(fract(p.x/w)-.5)*w; float m=1.-smoothstep(.002,.005+fw.x,w*.5-f); vec3 c=S(142.,90.,62.)*(.93+.12*h1(i*3.3)); float us=smoothstep(.45,.72,fb(vec2(p.x*9.,p.y*1.1))+.38*smoothstep(33.2,31.,p.y)-.12); c=mix(c,S(156.,118.,80.),us*.55); c=mix(c,S(58.,42.,34.),.35*smoothstep(.6,.85,fb(vec2(p.x*14.+4.,p.y*1.6)))); c=mix(c,c*.45,m*.55); gAlb=c*tint; gR=.7; gH=-m*.0015; }
  else if(lay<8.5){ float g=fb(vec2(p.x*2.2,p.y*30.)); gAlb=mix(S(168.,146.,104.),S(136.,114.,76.),g)*tint; gR=.8; }
  else if(lay<9.5){ gAlb=tint*(.9+.2*n3); gR=.8; }
  else { vec3 c=tint*(.82+.34*n2); c=mix(c,c*vec3(.45,.45,.43),.75*smoothstep(.5,.72,n1*.6+n3*.4)); c=mix(c,S(196.,180.,164.),.55*smoothstep(.62,.68,vn(p*2.1+4.))); gAlb=c; gH=n3*.003; } }
`;
/** version HD : memes dessins et memes patines, mais briques, pierres et bois viennent des matieres photographiees, avec parallaxe et auto-ombrage */
const HD = (() => { const cut = (s, a, b) => { if (!s.includes(a)) console.error('[eglise] motif absent', a.slice(0, 50)); return s.replace(a, () => b); }; let s = GLSL.slice(GLSL.indexOf('vec3 S(float r')).replace('varying vec2 vP;', '');
  s = cut(s, 'vec3 gAlb; float gH, gR;', `vec3 gAlb, gT, gB; vec2 gN; float gH, gR, gAo, gSh, gNr; vec3 gVt, gLt;
void frame(){ vec3 x=dFdx(vW), y=dFdy(vW), n=normalize(cross(x,y)), v=cameraPosition-vW; float d=length(v); v/=d; vec2 a=dFdx(vP), b=dFdy(vP); vec3 q1=cross(y,n), q0=cross(n,x), t=q1*a.x+q0*b.x, w=-(q1*a.y+q0*b.y); gT=dot(t,t)>0.?normalize(t):vec3(1.,0.,0.); gB=dot(w,w)>0.?normalize(w):vec3(0.,-1.,0.); gVt=vec3(dot(v,gT),dot(v,gB),abs(dot(v,n))); gLt=vec3(0.,0.,-1.);
  #if NUM_DIR_LIGHTS > 0
  vec3 l=(vec4(directionalLights[0].direction,0.)*viewMatrix).xyz; gLt=vec3(dot(l,gT),dot(l,gB),dot(l,n));
  #endif
  gNr=1.-smoothstep(9.,14.,d); gN=vec2(0.); gAo=1.; gSh=1.; }
vec3 ph(int L,vec2 p,float k){ vec2 q=vec2(p.x,-p.y)*k; surf(L,q,vec2(dFdx(vP.x),-dFdx(vP.y))*k,vec2(dFdy(vP.x),-dFdy(vP.y))*k,gVt,gLt,gNr,.37); gN=sN; gAo=sAo; gSh=sSh; return sAl; }`);
  s = cut(s, 'void motif(){ vec2 p=vP,', 'void motif(){ frame(); vec2 p=vP,');
  s = cut(s, 'c*=(lay>.5&&lay<1.5?', `if(bay<.05){ float up2=step(37.3,p.y)*step(lay,.5); vec3 f=ph(lay>1.5&&lay<2.5?0:1,p,lay>1.5&&lay<2.5?.82:mix(.86,.95,up2)); float jt=smoothstep(.62,.42,sH); f=mix(f*(.80+.45*n3),mix(S(206.,188.,166.),S(232.,216.,194.),n3)*(.55+.45*sAo),jt*.80); c=f*vec3(1.24,1.12,1.02); b=vec3(jt*.7,.5,0.); if(ghost>.5) c=mix(c,S(205.,182.,158.),.18); if(lay>9.5) c=mix(c,c*vec3(.8),.4); }
    c*=(lay>.5&&lay<1.5?`);
  s = cut(s, 'c*=.86+.28*vn(p*vec2(5.,16.)+3.);', '');
  s = cut(s, 'gAlb=c*tint; gH=b.z*.006+n3*.002; }', 'gAlb=c*tint; gH=bay>.05?b.z*.006:0.; }');
  s = cut(s, 'c*=.78+.4*n1; c=mix(c,c*.55,', 'c=mix(ph(0,p,.87)*vec3(.62,.50,.50),c,.35); c*=.86+.4*n1; c=mix(c,c*.55,');
  s = cut(s, 'gAlb=c*tint; gH=b.z*.003; }', 'gAlb=c*tint; }');
  s = cut(s, 'gAlb=c*tint; gH=n3*.004; gR=.88; }', '{ vec3 k=ph(24,p,1.); c*=.42+.68*dot(k,vec3(.33)); vec3 m=ph(5,p*1.7,1.); c*=.55+.62*dot(m,vec3(.33)); } gAlb=c*tint; gR=.88; }');
  s = cut(s, 'c*=.85+.3*n3; gAlb=c*tint; gH=n3*.004; }', 'c*=.85+.3*n3; { vec3 k=ph(17,p,.8); c*=.25+.85*dot(k,vec3(.33)); } gAlb=c*tint; gH=0.; }');
  s = cut(s, 'c*=.78+.4*fb(p*.9); gAlb=c*tint; gH=n3*.003; }', 'c*=.78+.4*fb(p*.9); { vec3 k=ph(17,p,.8); c*=.25+.85*dot(k,vec3(.33)); } gAlb=c*tint; gH=0.; }');
  s = cut(s, 'c=mix(c,c*.45,m*.55); gAlb=c*tint; gR=.7; gH=-m*.0015; }', '{ vec3 k=ph(28,p,1.); c*=.35+3.1*dot(k,vec3(.33)); } c=mix(c,c*.45,m*.55); gAlb=c*tint; gR=.7; gH=-m*.0015; }');
  s = cut(s, 'gAlb=mix(S(168.,146.,104.),S(136.,114.,76.),g)*tint; gR=.8; }', 'gAlb=mix(S(168.,146.,104.),S(136.,114.,76.),g)*tint*(.4+2.8*dot(ph(28,p.yx,1.),vec3(.33))); gR=.8; }');
  s = cut(s, 'gAlb=c; gH=n3*.003; } }', '{ vec3 k=ph(5,p,1.); c*=.3+1.15*k; } gAlb=c; gH=0.; } }'); return s; })();
export function churchMaterial(ctx) {
  if (lib.now) { const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.name = 'eglise'; m.onBeforeCompile = s => { Object.assign(s.uniforms, lib.now, { uNight: ctx.uniforms.night });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; attribute vec4 aAux; varying vec2 vP; varying vec3 vC; varying vec3 vW; flat varying float vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=vec2(uv.x,-uv.y)*2.52; vC=aCol.rgb; vW=position; vL=aAux.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying vec2 vP; varying vec3 vC; varying vec3 vW; flat varying float vL;\n' + POM(ctx.quality)).replace('#include <lights_pars_begin>', '#include <lights_pars_begin>\n' + LIB + HD).replace('#include <map_fragment>', 'motif(); diffuseColor.rgb=gAlb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_maps>', `
{ vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec2 dH=vec2(dFdx(gH),dFdy(gH)); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); vec3 g=sign(det)*(dH.x*r1+dH.y*r2); float a=abs(det); vec3 nn=a*normal-g*min(1.,a*1.6/(length(g)+1e-9)); if(a>0.) normal=normalize(nn); vec3 t=(viewMatrix*vec4(gT,0.)).xyz, b=(viewMatrix*vec4(gB,0.)).xyz; normal=normalize(t*gN.x-b*gN.y+normal*sqrt(max(.04,1.-min(dot(gN,gN),.96)))); }`).replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{ float k=mix(gSh,1.,uNight); reflectedLight.directDiffuse*=k; reflectedLight.directSpecular*=k; reflectedLight.indirectDiffuse*=gAo; reflectedLight.indirectSpecular*=gAo; }'); }; m.customProgramCacheKey = () => 'eglise-hd1'; return m; }
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.name = 'eglise';
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; attribute vec4 aAux; varying vec2 vP; varying vec3 vC; varying vec3 vW; flat varying float vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=vec2(uv.x,-uv.y)*2.52; vC=aCol.rgb; vW=position; vL=aAux.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL).replace('#include <map_fragment>', 'motif(); diffuseColor.rgb=gAlb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_maps>', `
{ vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec2 dH=vec2(dFdx(gH),dFdy(gH)); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); vec3 g=sign(det)*(dH.x*r1+dH.y*r2); float a=abs(det); vec3 nn=a*normal-g*min(1.,a*1.6/(length(g)+1e-9)); if(a>0.) normal=normalize(nn); }`);
  }; m.customProgramCacheKey = () => 'eglise8'; return m;
}
