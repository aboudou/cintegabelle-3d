"""ecart entre bord saisi et bord mesure sur l'image (max de gradient a +-0,8 m), points au soleil et contraste net ; et largeur BD TOPO contre relevee"""
import json,numpy as np,cv2,shapely
from shapely.geometry import Polygon,LineString,Point
from shapely.ops import unary_union
from scipy.ndimage import gaussian_filter1d
from v import win
D=json.load(open('tout.json')); C=json.load(open('chains.json')); rng=np.random.default_rng(1); U=unary_union([Polygon(e['ring'],e['holes']) for e in D['chaussees']]).buffer(.03)
def run(pred,n=1500):
    res=[]; B=[LineString(r) for p in getattr(U,'geoms',[U]) for r in [p.exterior,*p.interiors]]; L=np.array([b.length for b in B]); tries=0
    while tries<n:
        tries+=1; b=B[rng.choice(len(B),p=L/L.sum())]; s=rng.uniform(1,max(1.1,b.length-1)); p,q=b.interpolate(s-.6),b.interpolate(s+.6); m=b.interpolate(s); t=np.array([q.x-p.x,q.y-p.y]); l=np.hypot(*t)
        if l<1.17 or not pred(m.x,m.y): continue
        t/=l; nn=np.array([-t[1],t[0]]); W=win(m.x-3,m.y-3,m.x+3,m.y+3).astype(np.float32); o=np.arange(-1.6,1.601,.05); a=np.arange(-.6,.61,.1)
        X=((m.x+o[:,None]*nn[0]+a*t[0])-(m.x-3))*20-.5; Z=((m.y+o[:,None]*nn[1]+a*t[1])-(m.y-3))*20-.5; I=cv2.remap(W,X.astype(np.float32),Z.astype(np.float32),1).mean(2)
        if I.min()<70: continue
        pr=gaussian_filter1d(np.median(I,1),1.5); g=np.abs(np.gradient(pr)); z=np.abs(o)<=.8; k=np.argmax(g*z)
        if g[k]<5 or g[k]<3.5*np.median(g): continue
        res.append(abs(o[k]))
    r=np.array(res); return dict(points=len(r),mediane=round(float(np.median(r)),2),p80=round(float(np.percentile(r,80)),2),sous_15cm=round(float((r<=.15).mean()),2))
ce=lambda x,z:-160<x<120 and -260<z<120
print('centre',run(ce,30000)); print('reste',run(lambda x,z:not ce(x,z),12000))
rows=[]
for c in C:
    if not c['nature'].startswith('Route à') or c['L']<60 or not c['w']: continue
    l=LineString(c['line']); w=[]
    for s in np.arange(5,l.length-5,5):
        p,q=l.interpolate(s-.5),l.interpolate(s+.5); n=np.array([-(q.y-p.y),q.x-p.x]); m=np.array([p.x,p.y]); g=LineString([m-9*n,m+9*n]).intersection(U); g=[h for h in getattr(g,'geoms',[g]) if h.length>1 and h.distance(Point(m))<1.5]
        if g: w.append(g[0].length)
    if len(w)>5: rows.append((round(float(np.median(w))-c['w'],1),c['name'],c['w'],round(float(np.median(w)),1),c['L']))
rows.sort(key=lambda r:-abs(r[0])); print(*rows[:16],sep='\n'); e=np.array([r[0] for r in rows]); print('ecart median abs',np.median(np.abs(e)),'sur',len(rows))
