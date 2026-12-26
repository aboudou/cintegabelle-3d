"""bandes rectifiees le long des axes : s en abscisse, d (gauche < 0, droite > 0) en ordonnee"""
import json, sys, numpy as np, cv2, shapely, functools
from scipy.ndimage import gaussian_filter1d, map_coordinates
from v import win, P, parcels, data
C=json.load(open('chains.json')); NC=len(C); C+=[dict(c,name='P '+c['name']) for c in json.load(open('chains_p.json'))]
DS,DD,W=.1,.05,9.
def resamp(line,ds=DS,sm=2.):
    l=shapely.LineString(line); n=max(3,int(l.length/ds)+1); s=np.linspace(0,l.length,n); p=shapely.get_coordinates(shapely.line_interpolate_point(l,s))
    k=sm/ds; q=p.copy()
    for i in (0,1):
        a=p[:,i]; pad=int(4*k); ext=np.r_[2*a[0]-a[pad:0:-1] if n>pad else np.full(pad,a[0]),a,2*a[-1]-a[-2:-pad-2:-1] if n>pad else np.full(pad,a[-1])]; q[:,i]=gaussian_filter1d(ext,k)[pad:pad+n]
    t=np.gradient(q,axis=0); t/=np.maximum(np.hypot(*t.T),1e-9)[:,None]; return s,q,np.stack([-t[:,1],t[:,0]],1)
@functools.lru_cache(8)
def strip(i):
    """s, p, n(droite), d, image float BGR [d,s]"""
    s,p,n=resamp(C[i]['line']); d=np.arange(-W,W+1e-6,DD); X=p[:,0]+d[:,None]*n[:,0]; Z=p[:,1]+d[:,None]*n[:,1]; out=np.zeros((*X.shape,3),np.float32)
    for a in range(0,len(s),600):                      # par troncons de 60 m : fenetres legeres
        x,z=X[:,a:a+600],Z[:,a:a+600]; x0,z0=np.floor(x.min())-1,np.floor(z.min())-1; im=win(x0,z0,np.ceil(x.max())+1,np.ceil(z.max())+1)
        out[:,a:a+600]=cv2.remap(im,((x-x0)*20-.5).astype(np.float32),((z-z0)*20-.5).astype(np.float32),cv2.INTER_LINEAR)
    return s,p,n,d,out
def lift(im,sg=6):
    L=im.mean(2)+1; m=cv2.GaussianBlur(L,(0,0),sg); return np.clip(im*np.clip((125/m)**.85,1,5.5)[...,None],0,255)
def edges(i):
    """carte de bord (d,s) : gradient + ligne, en unites de bruit local"""
    s,p,n,d,im=strip(i); L=cv2.cvtColor(lift(im).astype(np.uint8),cv2.COLOR_BGR2LAB).astype(np.float32); L=cv2.medianBlur(L[...,0].astype(np.uint8),3).astype(np.float32)[...,None]
    g=gaussian_filter1d(L[...,0],7,axis=1); g1=np.abs(gaussian_filter1d(g,1.6,axis=0,order=1))*1.6; g2=np.abs(gaussian_filter1d(g,1.8,axis=0,order=2))*3.2; e=np.maximum(g1,g2*.8)
    nrm=np.median(e,axis=0)+1; return np.minimum(e/gaussian_filter1d(nrm,30),6)
def dp(e,d,lo,hi,prior,lam=.35,sm=.6):
    """chemin d(s) maximisant e, |pas| <= 1 case par 0,1 m"""
    n=e.shape[1]; idx=np.arange(len(d)); c=-e+lam*np.abs(d[:,None]-prior[None]); c=np.where((d[:,None]<lo[None])|(d[:,None]>hi[None]),50,c); A=np.empty_like(c); A[:,0]=c[:,0]; B=np.zeros(c.shape,np.int8)
    for k in range(1,n):
        a=A[:,k-1]; u=np.r_[1e9,a[:-1]]+sm; v=np.r_[a[1:],1e9]+sm; st=np.stack([a,u,v]); j=st.argmin(0); B[:,k]=np.array([0,-1,1],np.int8)[j]; A[:,k]=st[j,idx]+c[:,k]
    r=np.empty(n,int); r[-1]=A[:,-1].argmin()
    for k in range(n-1,0,-1): r[k-1]=r[k]+B[r[k],k]
    return d[r]
def snap(i,side,ctrl,tol=.3):
    """points de controle [(s,d)] -> courbe accrochee au bord dans une bande de +-tol"""
    s,p,n,d,im=strip(i); a=np.array(ctrl,float); pr=np.interp(s,a[:,0],a[:,1]); r=dp(edges(i),d,pr-tol,pr+tol,pr,lam=2.5); return gaussian_filter1d(r,8)
def show(out,items,sx=13,sy=26,half=7.5,curves=None,light=True):
    """items : [(chaine,s0,s1)]"""
    rows=[]
    B=shapely.STRtree(BP:=[shapely.Polygon(b['ring']) for b in data(P+'public/data/buildings.json')]); PP=shapely.STRtree(PL:=[shapely.LineString(r) for _,rs in parcels() for r in rs])
    for i,s0,s1 in items:
        s,p,n,d,im=strip(i); a,b=int(s0/DS),min(int(s1/DS)+1,len(s)); m=np.abs(d)<=half; I=lift(im[:,a:b])[m]; w=int((b-a)*DS*sx); h=int(2*half*sy); I=cv2.resize(I.astype(np.uint8),(w,h),interpolation=cv2.INTER_AREA)
        lab=cv2.cvtColor(I,cv2.COLOR_BGR2LAB); lab[...,0]=cv2.createCLAHE(2.5,(4,max(1,w//120))).apply(lab[...,0]); I=cv2.cvtColor(lab,cv2.COLOR_LAB2BGR)
        X=lambda v:int((v-s0)*sx); Y=lambda v:int((v+half)*sy)
        # limites cadastrales
        pp=p[a:b]; bx=shapely.LineString(pp).buffer(half)
        def rect(coords):
            q=shapely.get_coordinates(coords) if not isinstance(coords,np.ndarray) else coords; from scipy.spatial import cKDTree
            t=cKDTree(pp); _,k=t.query(q); nn=n[a:b][k]; return np.stack([k*DS*sx,(((q-pp[k])*nn).sum(1)+half)*sy],1).astype(np.int32)
        for g,col in [(PL[k].intersection(bx),(255,255,0)) for k in PP.query(bx)]:
            for q in getattr(g,'geoms',[g]):
                if q.geom_type!='LineString' or q.length<.5: continue
                r=rect(shapely.segmentize(q,.7)); [cv2.line(I,tuple(map(int,u)),tuple(map(int,v)),col,1,cv2.LINE_AA) for u,v in zip(r,r[1:]) if abs(u[0]-v[0])<60]
        for c,col in (curves or {}).get(i,[]): cv2.polylines(I,[np.stack([(s[a:b]-s0)*sx,(np.asarray(c)[a:b]+half)*sy],1).astype(np.int32)],False,col,1,cv2.LINE_AA)
        for v in range(int(np.ceil(s0/5))*5,int(s1)+1,5):
            if v>s[-1]: break
            for w2 in range(-int(half),int(half)+1): cv2.drawMarker(I,(X(v),Y(w2)),(0,0,255) if w2 else (0,255,0),cv2.MARKER_CROSS,5,1)
            if v%10==0:
                for th,cc in ((3,(0,0,0)),(1,(255,255,255))): cv2.putText(I,str(v),(X(v)+2,11),0,.42,cc,th,cv2.LINE_AA)
        for w2 in range(-int(half),int(half)+1):
            for th,cc in ((3,(0,0,0)),(1,(0,255,255))): cv2.putText(I,str(w2),(1,Y(w2)+4),0,.38,cc,th,cv2.LINE_AA)
        q=pp[0]; T=f'#{i} {C[i]["name"][:22]} s{s0:.0f} ({q[0]:.0f},{q[1]:.0f})->({pp[-1][0]:.0f},{pp[-1][1]:.0f})'
        for th,cc in ((3,(0,0,0)),(1,(255,255,255))): cv2.putText(I,T,(30,h-5),0,.42,cc,th,cv2.LINE_AA)
        rows.append(I); rows.append(np.full((6,w,3),255,np.uint8))
    M=max(r.shape[1] for r in rows); cv2.imwrite(out,np.vstack([np.pad(r,((0,0),(0,M-r.shape[1]),(0,0))) for r in rows]),[1,87])
def auto(i):
    s,p,n,d,im=strip(i); e=edges(i); w=(C[i]['w'] or 3)/2; o=np.ones(len(s))
    return [dp(e,d,-o*(w*1.7+.6),-o*max(1.1,w*.62),-o*w*1.05),dp(e,d,o*max(1.1,w*.62),o*(w*1.7+.6),o*w*1.05)]
def showj(out,items,js,sx=10,sy=24,half=6.5):
    """bandes avec contours de js reportes"""
    D=json.load(open(js)); from scipy.spatial import cKDTree
    show(out,items,sx,sy,half); I=cv2.imread(out); y0=0
    for i,s0,s1 in items:
        s,p,n,d,im=strip(i); a,b=int(s0/DS),min(int(s1/DS)+1,len(s)); pp=p[a:b]; nn=n[a:b]; t=cKDTree(pp); bx=shapely.LineString(pp).buffer(half,cap_style='flat'); h=int(2*half*sy)
        for key,col in (('chaussees',(60,60,255)),('trottoirs',(255,160,0)),('places',(0,220,255)),('vert_public',(0,220,0))):
            for e in D[key]:
                for r in [e['ring']]+e['holes']:
                    g=shapely.LineString(r+r[:1])
                    if not g.intersects(bx): continue
                    q=shapely.get_coordinates(shapely.segmentize(g,.5)); _,k=t.query(q); dd=((q-pp[k])*nn[k]).sum(1); tt=np.abs((q-pp[k])[:,0]*nn[k][:,1]-(q-pp[k])[:,1]*nn[k][:,0]); R=np.stack([k*DS*sx,(dd+half)*sy],1)
                    for j in range(len(q)-1):
                        if tt[j]<.3 and tt[j+1]<.3 and max(abs(dd[j]),abs(dd[j+1]))<half and abs(R[j][0]-R[j+1][0])<40: cv2.line(I,(int(R[j][0]),int(R[j][1])+y0),(int(R[j+1][0]),int(R[j+1][1])+y0),col,1,cv2.LINE_AA)
        y0+=h+6
    cv2.imwrite(out,I,[1,87])
if __name__=='__main__':
    out=sys.argv[1]; items=[]
    for a in sys.argv[2:]: i,r=a.split(':'); r=r.split('-'); items.append((int(i),float(r[0]),float(r[1])))
    cv={i:[(c,(60,60,255)) for c in auto(i)] for i in {k[0] for k in items}}; show(out,items,curves=cv)
