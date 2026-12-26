// Mode 2077 : etat partage par tous les modules. L'onde part du promeneur : a l'interieur du rayon le village est en 2077, au-dela il est d'aujourd'hui.
import * as THREE from 'three';
/** u : x, z de l'origine, rayon (0 = mode eteint), intensite du front d'onde */
export const CY = { on: false, u: { value: new THREE.Vector4(0, 0, 0, 0) }, t: { value: 0 }, night: { value: 0 },
  /** ce point est-il deja passe en 2077 ? */
  has(x, z) { const u = CY.u.value; return u.z > 0 && (x - u.x) ** 2 + (z - u.y) ** 2 < u.z * u.z; } };
export const cyUniforms = s => { s.uniforms.uCy = CY.u; s.uniforms.uCyT = CY.t; };
/** couleurs du mode, en lineaire : cyan, magenta, rouge, ambre, jaune acide, violet, blanc froid */
export const NEON = [[.06, .85, 1], [1, .06, .42], [1, .07, .05], [1, .42, .05], [.92, .85, .04], [.42, .12, 1], [.62, .95, 1]];
const V3 = c => `vec3(${c.map(v => v.toFixed(3)).join()})`;
/** GLSL commun : part de 2077 au point p, couleur d'accent, front d'onde */
export const CYG = `
uniform vec4 uCy; uniform float uCyT;
float cyAt(vec3 p){ return uCy.z<=0.?0.:1.-smoothstep(uCy.z-3.,uCy.z,distance(p.xz,uCy.xy)); }
float cyFront(vec3 p){ return uCy.w<=0.?0.:uCy.w*exp(-abs(distance(p.xz,uCy.xy)-uCy.z)*.45); }
float cyH(float n){ return fract(sin(n*91.17+4.1)*24634.6345); }
vec3 cyAcc(float s){ float h=cyH(s*13.7+2.); return h<.32?${V3(NEON[0])}:h<.55?${V3(NEON[1])}:h<.68?${V3(NEON[2])}:h<.80?${V3(NEON[3])}:h<.88?${V3(NEON[4])}:h<.94?${V3(NEON[5])}:${V3(NEON[6])}; }
`;
/** GLSL des batiments (demande h1, h2, vn) : beton prefabrique, tole nervuree, panneaux laques, ou matiere d'origine noircie ; rampes lumineuses calees sur l'architecture */
export const CYFAC = `
float cyLine(float d,float w,float a){ return 1.-smoothstep(w,w+a,abs(d)); }
/* P metres sur le pan, hg hauteur au sol, ht distance sous le toit, e distance aux angles du pan */
void cyMur(float k,vec3 wp,vec2 P,float hg,float ht,vec2 e,float s,int L,float nuit,inout vec3 al,inout float rg,inout vec3 nr,inout float ao,inout vec3 em){
  float y=-P.y, st=h1(s*57.3+.7), lm=dot(al,vec3(.3,.55,.15)); vec2 fw=max(fwidth(P),vec2(1e-4)); float aa=max(fw.x,fw.y), nq=vn(P*vec2(1.1,.35)+s*40.), nf=vn(P*vec2(9.,1.4)+s*7.); vec3 b=al, em0=vec3(0.); float r=rg; vec3 n=nr;
  bool mur=L<8||L==22||L==24, toit=L>7&&L<12, volet=L==12||L==13||L==23||L==26, porte=L==14||L==15||L==16||L==27||L==28;
  if(mur){
    if(st<.36){ b=al*vec3(.40,.45,.48); r=min(r,.7); }                                                       // brique, galets, enduit : la matiere du village, noircie
    else if(st<.68){ vec2 S=vec2(2.1,1.15), q=P/S; float rw=floor(y/S.y); q.x+=.5*mod(rw,2.); vec2 c=vec2(floor(q.x),rw), f=abs(fract(vec2(q.x,y/S.y))-.5); vec2 d=(.5-f)*S; float dj=min(d.x,d.y), t=h2(c+floor(s*90.));
      b=vec3(.90,1.,1.02)*mix(.070,.165,t)*(.55+.9*lm+.25*nq); r=mix(.78,.55,t); float j=cyLine(dj,.007,aa*1.2); b*=1.-.8*j; ao*=1.-.4*j; n=mix(n*vec3(.35,.35,1.),vec3(0.,0.,1.),j);
      float bo=length(d-vec2(.09)); b*=1.-.6*cyLine(bo,.013,aa); if(t>.93){ b=vec3(.42,.33,.02)*(.7+.5*nq); r=.5; } }              // un panneau jaune de temps en temps
    else if(st<.88){ float w=.17, x=fract(P.x/w), vis=1.-smoothstep(.25,.6,fw.x/w); vec3 c=st<.74?vec3(.045,.052,.058):st<.80?vec3(.030,.085,.088):st<.84?vec3(.105,.028,.030):vec3(.12,.085,.030);
      n=normalize(vec3(cos(x*6.2832)*.55*vis,0.,1.)); b=c*(.65+.7*nq); float ro=smoothstep(.62,.9,nf*.6+nq*.55); b=mix(b,vec3(.10,.038,.014),ro*.8); r=mix(.34,.85,ro); float jh=abs(fract(y/2.4)-.5)*2.4; b*=1.-.7*cyLine(1.2-jh,.012,aa); }
    else { vec2 S=vec2(1.2,2.4), q=vec2(P.x,y)/S, d=(.5-abs(fract(q)-.5))*S; float t=h2(floor(q)+floor(s*70.)), j=cyLine(min(d.x,d.y),.006,aa); vec3 c=cyAcc(s+.31); b=mix(vec3(.022,.026,.032),c*.055+.010,step(.55,t)); r=.16; n=vec3(0.,0.,1.); b*=1.-.7*j; }
    b*=mix(.62,1.,smoothstep(0.,.9,hg+.35*nq)); b=mix(b,b*vec3(.60,.62,.55),smoothstep(.45,.9,nf)*smoothstep(1.8,.0,ht)*.8);        // pied noirci, coulures sous le toit
    float hz=h1(s*19.); if(hz>.83&&hg<.42){ float q=step(.5,fract((P.x+y)/.34)); b=mix(vec3(.015),vec3(.50,.36,.015),q)*(.55+.6*nq); r=.6; }
    // rampes : sous la corniche, au-dessus du rez-de-chaussee, aux angles ; la lumiere bave un peu sur le mur
    vec3 A=cyAcc(s), B=cyAcc(s+.53); float ph=.75+.25*sin(uCyT*2.1+s*60.), run=smoothstep(.80,1.,fract(P.x*.045-uCyT*.16+s)), vac=step(.94,h1(floor(uCyT*7.)+s*31.))*step(.72,h1(s*83.));
    float l1=h1(s*23.)>.42?1.:0., l2=h1(s*29.)>.55?1.:0., l3=h1(s*37.)>.62?1.:0.; float d1=ht-.62, d2=hg-3.02, d3=min(e.x,e.y)-.07;
    em0+=l1*A*(cyLine(d1,.016,aa)*(3.2+5.*run)+.16*exp(-abs(d1)*3.6)*ph)*(1.-.8*vac);
    em0+=l2*B*(cyLine(d2,.013,aa)*2.6+.10*exp(-abs(d2)*4.5));
    em0+=l3*A*step(.5,hg)*step(.7,ht)*(cyLine(d3,.013,aa)*3.4+.14*exp(-abs(d3)*4.))*step(hg,9.);
  } else if(toit){
    b=al*vec3(.38,.44,.48); r=min(r,.55); float t=h1(s*41.+floor(vn(wp.xz*.03)*4.)); if(t>.55&&distance(wp.xz,vec2(-12.,-86.))>30.){ vec2 S=vec2(1.05,1.75), q=P/S, d=(.5-abs(fract(q)-.5))*S; float j=cyLine(min(d.x,d.y),.018,aa), g=cyLine(abs(fract(P.x/.175)-.5)*.175,.002,aa); // toiture solaire
      b=mix(vec3(.008,.016,.040),vec3(.10,.11,.12),j); b+=.012*g; r=mix(.10,.45,j); n=vec3(0.,0.,1.); em0+=vec3(.05,.55,.8)*.05*step(.985,h1(floor(q.x)*3.1+floor(q.y)*7.7+s))*(.5+.5*sin(uCyT*3.+q.x)); }
  } else if(volet){ float x=fract(P.y*2.); b=vec3(.040,.045,.050)*(.7+.5*lm)+cyAcc(s)*.006; r=.42; }
  else if(porte){ b=vec3(.038,.043,.050)*(.6+1.1*lm); r=.36; em0+=vec3(.02,.5,.6)*.03; }
  else { b=al*vec3(.26,.30,.33); r=min(r,.5); }
  al=mix(al,b,k); rg=mix(rg,r,k); nr=mix(nr,n,k); em+=em0*k*mix(.45,1.,nuit)+vec3(.05,.9,1.)*cyFront(wp)*1.6;
}
/* couleur d'une fenetre allumee en 2077 */
vec3 cyFen(float s){ float h=h1(s*71.); return h<.34?vec3(.35,.95,1.05):h<.52?vec3(1.15,.30,.72):h<.70?vec3(1.15,.62,.22):h<.82?vec3(.55,1.05,.62):h<.9?vec3(.62,.38,1.2):vec3(1.05,1.05,1.); }
/* fenetre-ecran : barres et trame ; p en metres depuis le coin haut gauche */
vec3 cyEcran(vec2 p,vec2 sz,float s){ float c=floor(p.x/.07), v=.25+.7*vn(vec2(c*.9+s*50.,uCyT*1.7)), y=1.-p.y/sz.y, on=step(y,v)*step(.18,fract(p.x/.07))*step(.25,fract(p.y/.035)); return cyFen(s*1.7)*(on*1.1+.10)*(.85+.15*sin(p.y*180.+uCyT*9.)); }
`;
