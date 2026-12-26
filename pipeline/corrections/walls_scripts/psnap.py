"""recalage lateral sur la couvertine visible au PCRS (murs, murets, soutenements)"""
from shad import *; from shapely.geometry import LineString
SUN=np.array([.82,.57]); T_=np.arange(-1.3,1.301,.05)
def offs_p(a,b):
    L=np.hypot(*(b-a)); n=int(L/.2)
    if L<2.5: return None
    d=(b-a)/L; N=np.array([-d[1],d[0]]); X=a+d*((np.arange(n)+.5)*L/n)[:,None]; A=np.nan_to_num(lum(X[:,None,:]+T_[None,:,None]*N),nan=128.).astype(np.float32)
    A=cv2.blur(A,(1,5)); sd=A.std(axis=1,keepdims=True)+6; Z=(A-A.mean(axis=1,keepdims=True))/sd; best=[]
    s=np.sign(N@SUN) or 1; k=lambda t:int(round((t+1.3)/.05)); R=[]
    for t in np.arange(-.75,.751,.05):
        c=Z[:,k(t)-1:k(t)+2].mean(1); sh=Z[:,k(t-s*.32)-1:k(t-s*.32)+2].mean(1); su=Z[:,k(t+s*.32)-1:k(t+s*.32)+2].mean(1)   # sh = cote ombre
        R.append(np.median(c-sh)*.6+np.median(c-su)*.4-.25*abs(t))
    R=np.array(R); i=R.argmax(); 
    return (float(np.arange(-.75,.751,.05)[i]),float(R[i]),float(R[15]))
def one(w):
    if w['kind'] not in('mur','muret','soutenement') or w.get('sur_pont') or w.get('adosse'): return w,None
    P0=np.array(w['pts'],float); O=[offs_p(P0[i],P0[i+1]) for i in range(len(P0)-1)]
    if not any(O): return w,None
    ok=[o if o and o[1]>.85 and o[1]>o[2]+.15 else None for o in O]; 
    if not any(ok): return w,(0,max(o[1] for o in O if o))
    med=np.average([o[0] for o in ok if o]); off=[o[0] if o else med for o in ok]; n=np.c_[-np.diff(P0[:,1]),np.diff(P0[:,0])]; n/=np.hypot(*n.T)[:,None]; Q=P0.copy()
    for j in range(len(P0)):
        a=off[j-1]*n[j-1] if j>0 else None; b=off[j]*n[j] if j<len(P0)-1 else None
        if a is None or b is None: Q[j]=P0[j]+(b if a is None else a); continue
        cr=n[j-1,0]*n[j,1]-n[j-1,1]*n[j,0]
        Q[j]=P0[j]+(np.linalg.solve(np.array([n[j-1],n[j]]),[off[j-1],off[j]]) if abs(cr)>.35 else (a+b)/2)
    mv=np.hypot(*(Q-P0).T)
    if mv.max()>1.2: return w,None
    w=dict(w); w['pts']=[[round(float(x),2),round(float(z),2)] for x,z in Q]; return w,(float(np.mean(np.abs(off))),max(o[1] for o in O if o))
if __name__=='__main__':
    A=json.load(open('all_presnap.json')); M=[w for w in A['murs'] if not(w['kind']=='grillage' and w['id'][0]=='a' and dm(MR,[tuple(p) for p in w['pts']]).min()<7)]; print(len(A['murs'])-len(M),'grillages en bord de voie retires')
    M.sort(key=lambda w:(w['pts'][0][1]//100,w['pts'][0][0]//100))
    with Pool(16) as p: R=p.map(one,M,chunksize=12)
    for nm,f in (('centre',lambda w:w['id'][0]!='a'),('auto',lambda w:w['id'][0]=='a')):
        d=[r[0] for w,r in R if r and f(w)]; print(nm,len(d),'recalage median %.2f p80 %.2f, bouges %.0f%%'%(np.median(d),np.percentile(d,80),100*np.mean(np.array(d)>0)))
    A['murs']=[w for w,_ in R]; json.dump(A,open('all.json','w'))
