"""clotures basses/ajourees : ligne d'ombre etroite et droite le long du cadastre (PCRS seul + tirs epars du nuage) -> shad.json"""
import sys; from auto import *
@lru_cache(12)
def tileL(r,c): return cv2.cvtColor(cv2.imread(f'{RAW}/pcrs/{r}_{c}.jpg'),cv2.COLOR_BGR2LAB)[...,0]
def lum(X):
    x,z=X[...,0],X[...,1]; o=np.full(x.shape,np.nan,np.float32); r=((z+1000)//100).astype(int); c=((x+1000)//100).astype(int); ok=(r>=0)&(r<20)&(c>=0)&(c<20)
    for q in np.unique((r*20+c)[ok]):
        m=ok&(r*20+c==q); im=tileL(int(q)//20,int(q)%20); i=((z[m]+1000-100*(q//20))*20).astype(int).clip(0,1999); j=((x[m]+1000-100*(q%20))*20).astype(int).clip(0,1999); o[m]=im[i,j]
    return o
OF=np.arange(-3.4,3.401,.05)
def go(c):
    P_=np.array(c['pts'],float); q,X,d,k=dens(P_,.2); n=len(q)
    if n<22: return []
    N=np.c_[-d[:,1],d[:,0]]; A=lum(X[:,None,:]+OF[None,:,None]*N[:,None,:]); 
    from scipy.ndimage import uniform_filter1d, median_filter
    A=uniform_filter1d(np.nan_to_num(A,nan=128.),9,axis=0); mid=abs(OF)<=1.0; ok=np.zeros(n,bool); off=np.zeros(n); wid=np.zeros(n); br=np.zeros(n)
    b=dm(MB,X)
    for i in range(n):
        a=A[i]; j=np.where(mid)[0][a[mid].argmin()]; Lm=a[j]; 
        # bande sombre
        l=j; th=Lm+.5*(np.median(a[36:-36])-Lm)
        while l>0 and a[l-1]<th: l-=1
        r=j
        while r<len(a)-1 and a[r+1]<th: r+=1
        if l<=2 or r>=len(a)-3: continue
        sL,sR=np.median(a[max(0,l-10):l]),np.median(a[r+1:r+11]); w=(r-l+1)*.05
        if min(sL,sR)-Lm>13 and .12<=w<=2.5 and b[i]>.6:
            # cote soleil = est/sud-est : direction de l'ombre (-.82,-.57)
            s=-np.sign(np.dot(N[i],[-.82,-.57])) or 1; e=OF[r] if s>0 else OF[l]; ok[i]=True; off[i]=e+s*.08; wid[i]=w; br[i]=(a[r+1:r+7].max() if s>0 else a[max(0,l-6):l].max())-np.median(a[36:-36])
    out=[]; i=0; g=uniform_filter1d(ok.astype(float),15)>.6
    while i<n:
        j=i
        while j<n and g[j]==g[i]: j+=1
        if g[i] and (j-i)*.2>=5:
            m=np.arange(i,j)[ok[i:j]]; o=off[m]; md=np.median(o); s=np.polyfit(q[m],o,1) if len(m)>5 else (0,md); res=o-np.polyval(s,q[m]); 
            if np.median(abs(res))<.09 and np.mean(abs(res)<.2)>.72 and (np.median(wid[m])<1. or np.median(br[m])>9) and abs(md)<(.95 if np.median(wid[m])<1 else .8):
                e=lambda t:tuple((np.array([np.interp(q[t],q,X[:,0]),np.interp(q[t],q,X[:,1])])+N[t]*np.polyval(s,q[t])).tolist()); a_,b_=i,j-1; Q=np.array([e(a_),e(b_)]); 
                if np.hypot(*(Q[1]-Q[0]))<4.5: i=j; continue
                nn=N[(i+j)//2]; w=float(np.median(wid[m])); H=w/max(abs(np.dot(nn,[-.82,-.57])),.35)/1.46
                _,_,_,_,F=feats(Q,1.); F=[f for f in F if f]; hit=np.mean([f['nw']>=1 for f in F]) if F else 0; tops=[f['top'] for f in F if f['nc']>=1]
                out.append(dict(pts=Q.tolist(),L=float(np.hypot(*(Q[1]-Q[0]))),w=w,H=float(H),br=float(np.median(br[m])),hit=float(hit),top=float(np.median(tops)) if tops else 0.,ntop=len(tops)/max(len(F),1),road=float(dm(MR,Q).min()),bat=float(dm(MB,Q).min())))
        i=j
    return out
if __name__=='__main__':
    C=parclines(); C.sort(key=lambda c:(c['pts'][0][1]//100,c['pts'][0][0]//100))
    with Pool(18) as p: A=sum(p.map(go,C,chunksize=12),[])
    print(len(A),sum(a['L'] for a in A)); G=[LineString(a['pts']) for a in json.load(open('aall.json'))]; T=STRtree(G); K=[]
    for a in A:
        l=LineString(a['pts']); c=sum(l.intersection(G[i].buffer(1.)).length for i in T.query(l.buffer(1.)))
        if c<.35*l.length: K.append(a)
    print('nouveaux',len(K),sum(a['L'] for a in K)); json.dump(K,open('shad.json','w'))
    json.dump(dict(murs=[dict(id=i,pts=a['pts'],h=a['H'],h2=a['hit'],kind='grillage') for i,a in enumerate(K)],portails=[]),open('shadw.json','w'))
