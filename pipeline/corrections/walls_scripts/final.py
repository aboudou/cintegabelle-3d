"""aall.json -> autow.json au format livrable (mesures, genre, couleur, coins, filtres)"""
import sys, collections; from auto import *; from build import *
from shapely.geometry import box
CX=box(-160,-260,120,120); IMP=Point(141,-782).buffer(35); MCAR=np.load('dcar.npy',mmap_mode='r')
def corners(A,g=1.8):
    E=[(i,e) for i in range(len(A)) for e in (0,-1)]; P_=np.array([A[i]['pts'][e] for i,e in E]); T=cKDTree(P_)
    for x,y in sorted(T.query_pairs(g),key=lambda ab:np.hypot(*(P_[ab[0]]-P_[ab[1]]))):
        (i,e),(j,f)=E[x],E[y]
        if i==j or 'H' in(A[i]['cl'],A[j]['cl']): continue
        p,q=np.array(A[i]['pts'][e]),np.array(A[j]['pts'][f]); u=p-np.array(A[i]['pts'][1 if e==0 else -2]); v=q-np.array(A[j]['pts'][1 if f==0 else -2]); u/=np.hypot(*u); v/=np.hypot(*v); cr=u[0]*v[1]-u[1]*v[0]
        if abs(cr)>.35:
            t=((q-p)[0]*v[1]-(q-p)[1]*v[0])/cr; X=p+u*t
            if np.hypot(*(X-p))<g and np.hypot(*(X-q))<g: A[i]['pts'][e]=tuple(X); A[j]['pts'][f]=tuple(X)
        elif np.hypot(*(p-q))<1.2: X=(p+q)/2; A[i]['pts'][e]=tuple(X); A[j]['pts'][f]=tuple(X)
    return A
def woods():
    h=np.load(RAW+'/mnh_core.npy').astype(np.float32); h=np.nan_to_num(h,nan=0); v=(h[:4000,:4000]>3.2).astype(np.float32); b=cv2.resize(np.asarray(MB),(4000,4000),interpolation=cv2.INTER_NEAREST); v[b<12]=0; return cv2.blur(v,(29,29))
def isolated(A):
    V=woods(); vf=lambda p:float(V[int(np.clip((p.y+1000)*2,0,3999)),int(np.clip((p.x+1000)*2,0,3999))])
    G=[LineString(a['pts']) for a in A]; T=STRtree(G); out=[]
    for i,a in enumerate(A):
        ends=[Point(a['pts'][0]),Point(a['pts'][-1])]; nb=sum(any(j!=i and G[j].distance(p)<1.6 for j in T.query(p.buffer(1.6))) for p in ends); bn=(dm(MB,[a['pts'][0],a['pts'][-1]])<1.1).sum(); a['lien']=int(nb+bn); car=dm(MCAR,[ (G[i].centroid.x,G[i].centroid.y)])[0]
        L=G[i].length
        if a['lien']==0 and L<6: continue
        wd=np.mean([vf(G[i].interpolate(t,True)) for t in (.1,.5,.9)]); dc=dm(MCAR,[(G[i].centroid.x,G[i].centroid.y)])[0]
        if wd>.5 and dc>9 and not(a['cl']=='W' and a['tstd']<.08 and L>7): continue
        if a['cl']=='H' and a['par']>.8 and L<9 and dc>7: continue
        if a['cl']=='H' and L<5 and a['lien']==0: continue
        if a['bat']>22 and dc>12 and a['cl']!='W': continue
        if L<5.5 and 1.15<a['top']<2.0 and car<7 and a['lien']<2 and a['cl']!='S': continue
        if a['cl']=='H' and a['top']>2.8 and L<8 and a['par']>.8: continue
        out.append(a)
    return out
def straight(a):
    l=LineString(a['pts']); 
    if l.length<5 or len(a['pts'])<3: return a
    X=np.array([l.interpolate(t).coords[0] for t in np.arange(0,l.length,.4)]); r=np.random.default_rng(0); best=(0,None)
    for _ in range(60):
        i,j=r.integers(0,len(X),2)
        if np.hypot(*(X[i]-X[j]))<l.length*.35: continue
        u=(X[j]-X[i])/np.hypot(*(X[j]-X[i])); dv=abs((X[:,0]-X[i,0])*-u[1]+(X[:,1]-X[i,1])*u[0]); n=(dv<.18).mean()
        if n>best[0]: best=(n,(X[i],u,dv.max()))
    if best[0]>=.6 and best[1][2]<1.1:
        o,u,_=best[1]; t=[(np.array(p)-o)@u for p in (a['pts'][0],a['pts'][-1])]; a['pts']=[tuple(o+u*t[0]),tuple(o+u*t[1])]
    return a
def fin(a):
    cl=a['cl']; kind={'W':'mur','H':'haie','S':'soutenement'}[cl]; Q=np.array(a['pts'],float)
    if len(Q)<2 or np.isnan(Q).any(): return None
    m=meas(Q,kind); c,Lu=colour(Q); r,g,b=c; h=m['h']; st_=(m['h2']-h) if m['h2']==m['h2'] else 0.
    if h!=h: return None
    grn=g-max(r,b); _,_,_,_,F=feats(Q,1.); F=[f for f in F if f]; nc=np.median([f['nc'] for f in F]) if F else 0; ns=np.median([f['ns'] for f in F]) if F else 0; ro=np.median([f['rough'] for f in F]) if F else 0
    if cl=='W':
        if h>.75 and (ns>nc or ro>.3) and h>1.2: kind='mur_haie' if m['hm']==m['hm'] and m['hm']<h-.3 else ('haie' if grn>3 else 'mur')
        elif h>.8 and nc<5 and ro>.2: kind='grillage'
        elif st_>.3 and h<.75*st_: kind='soutenement'
        else: kind='mur' if max(h,h+st_ if st_>.3 else 0)>=1 else 'muret'
    if cl=='H' and m['hm']==m['hm'] and .35<m['hm']<h-.6 and m['wid']<1.5: kind='mur_haie'
    if cl=='S': kind='soutenement' if st_>.3 else None
    if kind is None or (kind!='soutenement' and h<.17): 
        if st_>.35: kind='soutenement'
        else: return None
    red=(r-b)>32 and r>g+12; mat='brique' if red and kind!='haie' else 'enduit' if (Lu>150 and kind in('mur','muret')) else 'inconnu'
    conf=.35+.25*min(a['ev'],1)+.15*(a['par']<.8)+.1*min(a['L']/12,1)+.05*min(a['lien'],2)-(.1 if a.get('weak') else 0)-(.12 if cl=='S' else 0)-(.1 if a['tstd']>.2 else 0)
    w=dict(pts=[[round(float(x),2),round(float(z),2)] for x,z in Q],h=round(max(h,0),2),kind=kind,matiere=mat,couvertine=bool(Lu>140 and kind in('mur','muret','soutenement')),ep=.25,teinte='#%02x%02x%02x'%tuple(int(x) for x in c),confiance=round(float(np.clip(conf,.2,.9)),2))
    if kind=='haie' and m['wid']==m['wid']: w['ep']=round(min(max(m['wid'],.5),1.8),2)
    if kind=='grillage': w['ep']=.05
    if st_>.25 and kind!='haie': w['h2']=round(h+st_,2)
    if kind=='mur_haie' and m['hm']==m['hm']: w['hm']=round(min(m['hm'],h),2)
    T=np.array(m['top'],float); gd=np.isfinite(T)
    if gd.any():
        T=np.interp(np.arange(len(T)),np.where(gd)[0],T[gd]); T=np.array([np.median(T[max(0,i-2):i+3]) for i in range(len(T))]); s=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; w['ysommet']=[round(float(v),2) for v in np.interp(s,m['q'],T)]
    w['_']=dict(cl=cl,top=round(a['top'],2),L=round(a['L'],1),lien=a['lien'],par=round(a['par'],1),grn=round(float(grn)),road=round(a['road'],1)); return w
from scipy.spatial import cKDTree
if __name__=='__main__':
    A=json.load(open('aall.json')); n=len(A); A=isolated(A); 
    for a in A: a['pts']=[tuple(p) for p in a['pts']]
    A=[straight(a) for a in A]; A=corners(A); full=len(sys.argv)>1
    if not full: A=[a for a in A if not CX.contains(LineString(a['pts']).centroid) and not IMP.contains(LineString(a['pts']).centroid)]
    with Pool(18) as p: W=[w for w in p.map(fin,A,chunksize=20) if w]
    if not full:
        for a in json.load(open('shad.json')):
            l=LineString(a['pts']); 
            if dm(MCAR,[p for p in a['pts']]).min()<2.6 or CX.contains(l.centroid) or IMP.contains(l.centroid) or (a['bat']>24.5 and a['road']>14): continue
            c,Lu=colour(a['pts']); solid=a['br']>9; k=('muret' if a['H']<.95 else 'mur') if solid and (a['H']<.8 or a['w']>=.75) else 'grillage'; h=float(np.clip(a['top'] if a['ntop']>.3 and a['top']<2 else (a['H'] if k!='grillage' else max(a['H'],1.2)),.3,1.6))
            W.append(dict(pts=[[round(x,2),round(z,2)] for x,z in a['pts']],h=round(h,2),kind=k,matiere='inconnu',couvertine=solid,ep=.2 if k!='grillage' else .05,teinte='#%02x%02x%02x'%tuple(int(x) for x in c),confiance=.45 if a['hit']<.3 else .55,pcrs_seul=bool(a['hit']<.3),_=dict(src='ombre',br=round(a['br']),w=round(a['w'],2))))
    json.dump(W,open('autoW.json','w'))
    W.sort(key=lambda w:(w['pts'][0][1]//100,w['pts'][0][0])); 
    for i,w in enumerate(W): w['id']=i
    json.dump(dict(murs=W,portails=[]),open('autow_full.json' if full else 'autow.json','w')); L=collections.Counter()
    for w in W: L[w['kind']]+=LineString(w['pts']).length
    print(n,'->',len(W),{k:round(v) for k,v in L.items()})
