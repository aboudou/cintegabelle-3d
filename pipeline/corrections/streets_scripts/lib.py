"""saisie du releve : primitives en x,z ou en (s,d) le long des axes ; assemblage en couches sans recouvrement"""
import json, numpy as np, shapely
from shapely.geometry import Polygon, LineString, MultiPolygon, box
from shapely.ops import unary_union
import strip
from v import P, parcels, data
MNT=np.load(P+'pipeline/raw/mnt_core.npy')
def alt(x,z): return float(MNT[int(np.clip(round(z+1000),0,2000)),int(np.clip(round(x+1000),0,2000))])
PARC=unary_union([Polygon(r[0],r[1:]).buffer(0) for _,r in parcels()]); BD=[Polygon(b['ring'],b['holes']).buffer(0) for b in data(P+'public/data/buildings.json')]
import os,sys
def bati(): return unary_union(BD)                                   # public/data/buildings.json : emprises corrigees, font foi
BATI=bati(); shapely.prepare(BATI)
E0=box(-1000,-1000,1000,1000).difference(PARC)                      # espace public cadastral
E=unary_union([E0,BATI]).buffer(.6,join_style='mitre').buffer(-.6,join_style='mitre').difference(BATI)   # comble les jours < 1,2 m entre domaine public et pied reel des facades
def pts(t): return [tuple(map(float,q.split())) for q in t.split(',')] if isinstance(t,str) else [tuple(q) for q in t]
_ax={}
def ax(i):
    if i not in _ax: _ax[i]=strip.resamp(strip.C[i]['line'])
    return _ax[i]
def sd(i,c,step=1.):
    """'s d, s d' -> points x,z (densifies le long de l'axe)"""
    s,p,n=ax(i); c=np.array(pts(c)); o=[]
    for (s0,d0),(s1,d1) in zip(c,c[1:]):
        k=max(1,int(abs(s1-s0)/step)); o+=[(s0+(s1-s0)*t/k,d0+(d1-d0)*t/k) for t in range(k)]
    o.append(tuple(c[-1])); o=np.array(o); g=lambda a:np.interp(o[:,0],s,a); return list(map(tuple,np.stack([g(p[:,0])+o[:,1]*g(n[:,0]),g(p[:,1])+o[:,1]*g(n[:,1])],1)))
def sdq(i,s0,s1,d0,d1): return [q for q in (sd(i,f'{s0} {d0}, {s0+.01} {d0}')[0],sd(i,f'{s1} {d0}, {s1+.01} {d0}')[0],sd(i,f'{s1} {d1}, {s1+.01} {d1}')[0],sd(i,f'{s0} {d1}, {s0+.01} {d1}')[0])]
def smooth(p,closed=False,ang=38,step=.8):
    """adoucit (Chaikin) les sommets peu marques ; garde les angles vifs"""
    p=np.array(p,float)
    for _ in range(2):
        n=len(p); o=[]
        for i in range(n):
            if not closed and i in (0,n-1): o.append(p[i]); continue
            a,b,c=p[i-1],p[i],p[(i+1)%n]; u,v=b-a,c-b; lu,lv=np.hypot(*u),np.hypot(*v)
            if lu<1e-6 or lv<1e-6: continue
            t=np.degrees(np.arccos(np.clip(u@v/lu/lv,-1,1)))
            if t>ang or t<2: o.append(b); continue
            o+=[b-u*.25,b+v*.25]
        p=np.array(o)
    return p
def pol(t,sm=True): 
    q=pts(t); g=Polygon(smooth(q,True) if sm else q); return g if g.is_valid else g.buffer(0)
def polys(g,a=.05): return [p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>a] if g is not None and not g.is_empty else []
def P2(g):
    """ne garde que les polygones, geometrie valide"""
    if g.geom_type in('Polygon','MultiPolygon') and g.is_valid: return g
    g=shapely.make_valid(g); L=[p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type=='Polygon' and p.area>1e-6]; return unary_union(L) if L else Polygon()
def _loc(b,a):
    if a.is_empty or b.is_empty: return Polygon()
    x0,y0,x1,y1=a.bounds; return P2(shapely.clip_by_rect(b,x0-1,y0-1,x1+1,y1+1))
_diff=lambda a,b:(lambda a:P2(shapely.difference(a,_loc(b,a),grid_size=.001)))(P2(a))
_inter=lambda a,b:(lambda a:P2(shapely.intersection(a,_loc(b,a),grid_size=.001)))(P2(a))
_uni=lambda a,b:P2(shapely.union(P2(a),P2(b),grid_size=.001))
class Rel:
    def __init__(s): s.C=[];s.T=[];s.Pl=[];s.V=[];s.B=[];s.S=[];s.M=[];s.X=[];s.G=[];s.A=[];s.N=[];s.hole=[]
    def ch(s,g,matiere='enrobe',teinte='gris',cad=False): s.C.append((g if hasattr(g,'area') else pol(g),matiere,teinte,cad))
    def rib(s,i,L,R,matiere='enrobe',teinte='gris',cad=True):
        """chaussee entre deux bords (s,d) ; 'F' = jusqu'a la limite cadastrale"""
        import fin; L,R=[[tuple(q) for q in fin.recale(i,pts(t))] for t in (L,R)]
        a=sd(i,L) ; b=sd(i,R); s.C.append((Polygon(list(smooth(a))+list(smooth(b))[::-1]).buffer(0),matiere,teinte,cad))
    def tr(s,g,matiere='enrobe',teinte='gris',bordure='haute',cad=False): s.T.append((g if hasattr(g,'area') else pol(g),matiere,teinte,bordure,cad))
    def trs(s,i,c,w=2.5,matiere='enrobe',teinte='gris',bordure='haute',cad=True,back=.6):
        """trottoir : bande au dela du bord c=(s,d), large de w (coupee par la chaussee et la facade)"""
        c=pts(c); sg=1 if np.mean([q[1] for q in c])>0 else -1; a=sd(i,[(u,d-sg*back) for u,d in c]); b=sd(i,[(u,d+sg*w) for u,d in c]); s.T.append((Polygon(a+b[::-1]).buffer(0),matiere,teinte,bordure,cad))
    def pl(s,g,matiere='enrobe',teinte='gris',motif=None): s.Pl.append((g if hasattr(g,'area') else pol(g),matiere,teinte,motif))
    def vt(s,g,nature='gazon'): s.V.append((g if hasattr(g,'area') else pol(g),nature))
    def st(s,q,**k): s.S.append(dict(pts=[list(map(float,x)) for x in (pts(q) if isinstance(q,str) else q)],**k))
    def bay(s,i,s0,s1,d0,d1,n=1,**k):
        """n places en long entre s0 et s1, profondeur d0..d1 (d0,d1 : nombre ou (debut,fin))"""
        f=lambda d,t:d[0]+(d[1]-d[0])*t if isinstance(d,tuple) else d
        for j in range(n):
            a,b=j/n,(j+1)/n; u,v=s0+(s1-s0)*a,s0+(s1-s0)*b; q=[sd(i,[(u,f(d0,a)),(u+.01,f(d0,a))])[0],sd(i,[(v,f(d0,b)),(v+.01,f(d0,b))])[0],sd(i,[(v,f(d1,b)),(v+.01,f(d1,b))])[0],sd(i,[(u,f(d1,a)),(u+.01,f(d1,a))])[0]]; s.st(q,**k)
    def mk(s,type,q,**k): s.M.append(dict(type=type,pts=[list(map(float,x)) for x in (pts(q) if isinstance(q,str) else q)],**k))
    def esc(s,q,largeur,marches=None,**k):
        q=pts(q); a,b=alt(*q[0]),alt(*q[-1]); L=LineString(q).length; s.X.append(dict(pts=[list(map(float,x)) for x in q],largeur=largeur,marches=marches or max(2,int(round(abs(a-b)/.16))),denivele=round(abs(a-b),2),**k))
    def can(s,q,largeur=.4,**k): s.G.append(dict(pts=[list(map(float,x)) for x in pts(q)],largeur=largeur,**k))
    def arb(s,t): s.A+=[dict(x=x,z=z) for x,z in pts(t)]
    def no(s,q,nature): s.N.append(dict(pts=[list(map(float,x)) for x in pts(q)],nature=nature))
    def build(s,window=None,batis=None):
        W=box(*window) if window else None; clean=lambda g:(lambda h:h.buffer(-.04,join_style='mitre').buffer(.04,join_style='mitre') if not h.is_empty else h)(P2(g))
        cl=lambda g,cad:_inter(g,E) if cad else g
        H=unary_union(s.hole) if s.hole else Polygon()
        done=Polygon(); out=dict(chaussees=[],trottoirs=[],places=[],stationnement=[],marquages=[],escaliers=[],caniveaux=[],vert_public=[],arbres_publics=[],sans_trottoir=[])
        B=batis or BATI
        def put(key,g,a,**k):
            for p in polys(clean(g),a):
                p=shapely.simplify(p,.02); 
                if p.geom_type!='Polygon' or not p.is_valid: p=max(polys(shapely.make_valid(p)),key=lambda q:q.area)
                r=lambda c:[[round(x,2),round(z,2)] for x,z in list(c.coords)[:-1]]
                out[key].append(dict(ring=r(p.exterior),holes=[r(h) for h in p.interiors],**k))
        # chaussees : par (matiere, teinte), les dernieres saisies l'emportent sur les precedentes
        from collections import OrderedDict
        grp=OrderedDict()
        for g,m,t,c in s.C: grp.setdefault((m,t),[]).append(cl(g,c))
        U=[(k,P2(shapely.union_all([P2(q) for q in v],grid_size=.001)).buffer(.05,join_style='mitre').buffer(-.05,join_style='mitre')) for k,v in grp.items()]
        for k,g in U[::-1]:
            g=_diff(_diff(_diff(g,done),H),B); g=_inter(g,W) if W else g; put('chaussees',g,.4,matiere=k[0],teinte=k[1]); done=_uni(done,g)
        X=unary_union([LineString(x['pts']).buffer(x['largeur']/2,cap_style='flat') for x in s.X]) if s.X else Polygon()
        s.done=done
        for (g,n) in s.V:
            g=_diff(_diff(g,done),B); g=_inter(g,W) if W else g; put('vert_public',g,.3,nature=n); done=_uni(done,g)
        for (g,m,t,mo) in s.Pl:
            g=_diff(_diff(g,done),B); g=_inter(g,W) if W else g; k=dict(matiere=m,teinte=t); k.update(motif=mo) if mo else 0; put('places',g,.5,**k); done=_uni(done,g)
        for (g,m,t,b,c) in s.T:
            g=_diff(_diff(_diff(cl(g,c),done),B),X); g=_inter(g.buffer(-.12).buffer(.12),g); g=_inter(g,W) if W else g; put('trottoirs',g,.25,matiere=m,teinte=t,bordure=b); done=_uni(done,g)
        def cm(k):
            o=[]
            for e in out[k]:
                p=Polygon(e['ring'],e['holes']); 
                if p.is_valid: o.append(e); continue
                for q in polys(shapely.set_precision(shapely.make_valid(p).buffer(-.012).buffer(.01),.01),.25):
                    if q.is_valid: o.append(dict(e,ring=[[round(x,2),round(z,2)] for x,z in list(q.exterior.coords)[:-1]],holes=[[[round(x,2),round(z,2)] for x,z in list(h.coords)[:-1]] for h in q.interiors]))
            out[k]=o
        L=out['chaussees']; T=shapely.STRtree(G:=[shapely.make_valid(Polygon(e['ring'],e['holes'])) for e in L])
        for i,j in zip(*T.query(G,predicate='overlaps')):
            if i<j:
                g=_diff(_diff(G[j],G[i].buffer(.02)),Polygon()); p=max(polys(g),key=lambda q:q.area,default=None)
                if p is not None and p.area>.5*G[j].area and p.is_valid: G[j]=p; L[j]['ring']=[[round(x,2),round(z,2)] for x,z in list(p.exterior.coords)[:-1]]; L[j]['holes']=[[[round(x,2),round(z,2)] for x,z in list(h.coords)[:-1]] for h in p.interiors]
        for k in ('chaussees','trottoirs','places','vert_public'): cm(k)
        ok=lambda q:W is None or W.buffer(1).contains(LineString(q).centroid)
        R=lambda e:dict(e,pts=[[round(x,2),round(z,2)] for x,z in e['pts']])
        for key,L in (('stationnement',s.S),('marquages',s.M),('escaliers',s.X),('caniveaux',s.G),('sans_trottoir',s.N)): out[key]=[R(e) for e in L if ok(e['pts'])]
        out['arbres_publics']=[dict(x=round(a['x'],2),z=round(a['z'],2)) for a in s.A if W is None or W.contains(shapely.Point(a['x'],a['z']))]
        return out
