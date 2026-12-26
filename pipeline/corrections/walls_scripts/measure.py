"""calage et mesure d'une polyligne sur le nuage + PCRS"""
from lib import *
def dens(P,step):
    P=np.asarray(P,float); s=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; n=max(1,int(round(s[-1]/step))); q=(np.arange(n)+.5)*s[-1]/n
    X=np.c_[np.interp(q,s,P[:,0]),np.interp(q,s,P[:,1])]; k=np.clip(np.searchsorted(s,q)-1,0,len(P)-2); d=np.diff(P,axis=0)[k]; d/=np.hypot(*d.T)[:,None]; return q,X,d,k
def stations(P,step=1.,half=.7,W=1.8):
    P=np.asarray(P,float); a=P.min(0)-3; b=P.max(0)+3; p=pts(a[0],a[1],b[0],b[1]); q,X,d,k=dens(P,step); out=[]
    from scipy.spatial import cKDTree
    T=cKDTree(np.c_[p['x'],p['z']]) if len(p) else None
    for x,t in zip(X,d):
        r=dict(ok=False); out.append(r)
        if T is None: continue
        I=T.query_ball_point(x,2.0); c=p[I]; 
        if len(c)<8: continue
        u=(c['x']-x[0])*t[0]+(c['z']-x[1])*t[1]; v=-(c['x']-x[0])*t[1]+(c['z']-x[1])*t[0]; m=(abs(u)<half)&(abs(v)<W); c=c[m];v=v[m];y=c['y'].astype(float); r.update(v=v,y=y,c=c['c'],nr=c['nr'],n=len(c))
        G=[]
        for sg in (-1,1):
            s=(v*sg>.42)&(v*sg<1.7); g=s&(c['c']==2); 
            if g.sum()>=2: G.append(np.percentile(y[g][np.argsort(abs(v[g]))[:12]],30))
            else: G.append(np.nan)
        if np.isfinite(G).all() and abs(G[0]-G[1])>7.5: G[int(np.argmin(G))]=np.nan
        if not np.isfinite(G).any():
            c4=p[T.query_ball_point(x,4.)]; c4=c4['y'][c4['c']==2]
            if len(c4)>3: G=[float(np.percentile(c4,40))]*2
        r['g']=G; r['ok']=np.isfinite(G).any()
    return q,X,d,k,out
def offs(st,kind,lim=.5):
    """decalage lateral de la crete"""
    o=[]
    for r in st:
        if not r['ok']: o.append(np.nan); continue
        hi=np.nanmax(r['g']); lo=np.nanmin(r['g']); v,y=r['v'],r['y']
        if kind=='haie':
            w=(y>hi+.5)&(y<hi+3)&(abs(v)<1.4); o.append(float(np.median(v[w])) if w.sum()>=4 else np.nan); continue
        best=(-1,np.nan)
        for t in np.arange(-lim,lim+.01,.05):
            m=abs(v-t)<.16; a=np.clip(y[m]-hi,0,1.2)
            s=a.sum()*.5+np.sum(a>.2) - .35*np.sum(np.clip(y[(abs(v-t)>.3)&(abs(v-t)<.7)]-hi,0,1.2)>.2) - 2.*abs(t)
            if hi-lo>.5: # ressaut
                L=1 if r['g'][1]<r['g'][0] else -1
                s+= .6*(np.sum((L*(v-t)>.12)&(L*(v-t)<.9)&(y<lo+.35*(hi-lo)))+np.sum((L*(v-t)<-.05)&(L*(v-t)>-.8)&(y>hi-.35*(hi-lo))))-.6*(np.sum((L*(v-t)>.12)&(y>hi-.2))+np.sum((L*(v-t)<-.05)&(y<lo+.3*(hi-lo))))
            if s>best[0]: best=(s,t)
        o.append(best[1] if best[0]>.8 else np.nan)
    return np.array(o)
def snap(P,kind,lim=.5):
    P=np.asarray(P,float); q,X,d,k,st=stations(P); o=offs(st,kind,lim); Q=P.copy(); n=np.c_[-np.diff(P[:,1]),np.diff(P[:,0])]; n/=np.hypot(*n.T)[:,None]; A=[]
    s=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]
    for i in range(len(P)-1):
        m=(k==i)&np.isfinite(o)
        if m.sum()<1: 
            m=np.isfinite(o)&(abs(q-(s[i]+s[i+1])/2)<4)
            A.append((np.median(o[m]) if m.sum() else 0.,0.)); continue
        x=(q[m]-s[i])/(s[i+1]-s[i])-.5; c0=np.median(o[m]); w=abs(o[m]-c0)<.25; 
        sl=np.polyfit(x[w],o[m][w],1)[0] if w.sum()>=5 and s[i+1]-s[i]>5 else 0.
        A.append((np.mean(o[m][w]) if w.any() else c0,float(np.clip(sl,-.5,.5))))
    for j in range(len(P)):
        L=[A[j-1][0]+A[j-1][1]*.5] if j>0 else []; R=[A[j][0]-A[j][1]*.5] if j<len(P)-1 else []
        if L and R:
            a,b=L[0]*n[j-1],R[0]*n[j]; cr=n[j-1,0]*n[j,1]-n[j-1,1]*n[j,0]
            if abs(cr)>.35: # intersection
                M=np.array([n[j-1],n[j]]); Q[j]=P[j]+np.linalg.solve(M,[L[0],R[0]])
            else: Q[j]=P[j]+(a+b)/2
        else: Q[j]=P[j]+(L[0]*n[j-1] if L else R[0]*n[j])
    mv=np.hypot(*(Q-P).T); b=mv>.9; Q[b]=P[b]+(Q[b]-P[b])*(.9/mv[b])[:,None]
    return Q
_c={}
def meas(P,kind):
    q,X,d,k,st=stations(P,1.); H=[];H2=[];T=[];sup=[];vg=[];HM=[];gm=[]
    for r in st:
        if not r['ok']: sup.append(0); T.append(np.nan); continue
        g=np.array(r['g']); hi=np.nanmax(g); lo=np.nanmin(g); w=.28 if 'haie' not in kind else .6
        m=(abs(r['v'])<w)&(r['y']>hi-.15)&(r['y']<hi+(3.3 if kind=='haie' else 2.9)); y=r['y'][m]
        if kind in('mur','muret','soutenement','lames','cloture_rigide','grillage'): 
            y=y[(r['c'][m]!=5)|(r['nr'][m]==1)] if len(y) else y
        t=np.percentile(y,85) if len(y)>=2 else (y.max() if len(y) else np.nan); T.append(t); H.append(t-hi); H2.append(hi-lo if np.isfinite(g).all() else np.nan); sup.append((y>hi+.2).sum()); gm.append((hi,lo))
        a=(abs(r['v'])<.7)&(r['y']>hi+.25)&(r['y']<hi+3); vg.append(np.mean(r['nr'][a]>1) if a.sum() else np.nan)
        s=(abs(r['v'])<.2)&(r['y']>hi+.1)&(r['y']<hi+1.9)&(r['nr']==1); HM.append(np.median(r['y'][s])-hi if s.sum()>=2 else np.nan)
    f=lambda a:float(np.nanmedian(a)) if len(a) and np.isfinite(a).any() else float('nan')
    HI=np.array([np.nanmax(r['g']) if r['ok'] else np.nan for r in st]); T=np.where(np.array(T)>HI+f(H)+.4,HI+f(H),T); T=np.where(T<HI-.05,HI+max(f(H),0),T)
    wd=[]
    for r in st:
        if r['ok']:
            hi=np.nanmax(r['g']); a=r['v'][(r['y']>hi+.5)&(r['y']<hi+3)&(abs(r['v'])<1.8)]
            if len(a)>4: wd.append(np.percentile(a,92)-np.percentile(a,8))
    return dict(wid=f(wd),h=f(H),hlo=float(np.nanpercentile(H,20)) if np.isfinite(H).any() else float('nan'),hhi=float(np.nanpercentile(H,80)) if np.isfinite(H).any() else float('nan'),h2=f(H)+f(H2),sup=float(np.mean(np.array(sup)>=1)),veg=f(vg),hm=f(HM),top=T,q=q,n=len(st))
def colour(P,w=.12):
    P=np.asarray(P,float); a=P.min(0)-1; b=P.max(0)+1; key=tuple(np.floor(a*20)/20)+tuple(np.ceil(b*20)/20); im=pcrs(*key); q,X,d,k=dens(P,.1); C=[]
    for t in np.arange(-w,w+.01,.05):
        x=X+np.c_[-d[:,1],d[:,0]]*t; j=((x[:,0]-key[0])/.05).astype(int).clip(0,im.shape[1]-1); i=((x[:,1]-key[1])/.05).astype(int).clip(0,im.shape[0]-1); C.append(im[i,j])
    C=np.concatenate(C).astype(float); L=C.mean(1); m=C[(L>=np.percentile(L,50))&(L<=np.percentile(L,85))].mean(0)[::-1]; return m,float(np.median(L))
