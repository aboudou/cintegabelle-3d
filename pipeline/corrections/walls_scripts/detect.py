"""candidats lineaires -> cands.json (par zone). usage detect.py x0 z0 x1 z1 out"""
import sys; from lib import *; from multiprocessing import Pool
import shapely; from shapely.geometry import LineString, Polygon, box; from shapely.strtree import STRtree
from skimage.morphology import skeletonize, remove_small_objects
from scipy.ndimage import distance_transform_edt as edt, uniform_filter
R=.2; M=8
BLD=[Polygon(b['ring'],b['holes']).buffer(0) for b in json.load(open(P+'/public/data/buildings.json'))]; BT=STRtree(BLD)
def parcels():
    o=[]
    for f in json.load(open(RAW+'/parcelle.json')):
        g=f['geometry']; 
        for poly in (g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]):
            for ring in poly: o.append([(c[0]-580900,6247000-c[1]) for c in ring])
    return o
PAR=parcels()
def mask(polys,x0,z0,W,H,buf=0):
    m=np.zeros((H,W),np.uint8)
    for p in polys:
        p=p.buffer(buf) if buf else p
        for g in getattr(p,'geoms',[p]): 
            if g.geom_type=='Polygon' and not g.is_empty: cv2.fillPoly(m,[np.round((np.array(g.exterior.coords)-[x0,z0])/R-.5).astype(np.int32)],1)
    return m
def layers(x0,z0,x1,z1):
    g=ground(x0,z0,x1,z1,R); p=pts(x0,z0,x1,z1); H,W=g.shape
    i=((p['z']-z0)/R).astype(int).clip(0,H-1); j=((p['x']-x0)/R).astype(int).clip(0,W-1)
    # sol cote haut : min local pour ne pas etre trompe par une crete classee sol
    gl=cv2.erode(cv2.medianBlur(g,5),np.ones((5,5))); h=p['y']-gl[i,j]
    low=(h>.0)&(h<4.0); top=np.zeros(H*W,np.float32); np.maximum.at(top,(i*W+j)[low],h[low]); top=top.reshape(H,W)
    veg=np.zeros((H,W),np.float32); n=np.zeros((H,W),np.float32); s=(h>.3)&(h<4); np.add.at(veg,(i[s],j[s]),(p['nr'][s]>1)); np.add.at(n,(i[s],j[s]),1)
    return g,gl,top,n,veg
def okern(L,bands,na=16):
    """bands: liste (d0,d1,poids)"""
    K=[]; r=int((L/2+1.5)/R)+1; y,x=np.mgrid[-r:r+1,-r:r+1]*R
    for k in range(na):
        t=np.pi*k/na; u=x*np.cos(t)+y*np.sin(t); v=-x*np.sin(t)+y*np.cos(t); q=np.zeros_like(x)
        for d0,d1,w in bands:
            m=(abs(u)<=L/2)&(v>=d0-1e-6)&(v<d1-1e-6); q+=w*m/max(m.sum(),1)
        K.append(q.astype(np.float32))
    return K
KW=okern(2.6,[(-.2,.2,1)]); KS1=okern(2.6,[(.5,1.3,1)]); KS2=okern(2.6,[(-1.3,-.5,1)]); KH=okern(3.4,[(-.5,.5,1)]); KH1=okern(3.4,[(1.,1.8,1)]); KH2=okern(3.4,[(-1.8,-1.,1)])
KU=okern(2.6,[(.4,.8,1)]);KD=okern(2.6,[(-.8,-.4,1)]);KU2=okern(2.6,[(1.0,1.4,1)]);KD2=okern(2.6,[(-1.4,-1.0,1)])
f=lambda a,k: cv2.filter2D(a,cv2.CV_32F,k,borderType=cv2.BORDER_REPLICATE)
def nms(resp,ori):
    H,W=resp.shape; t=np.pi*ori/16; nx,nz=-np.sin(t),np.cos(t); y,x=np.mgrid[:H,:W].astype(np.float32); keep=np.ones_like(resp,bool)
    for d in (1,2):
        for s in (1,-1): 
            q=cv2.remap(resp,(x+s*d*nx).astype(np.float32),(y+s*d*nz).astype(np.float32),cv2.INTER_LINEAR); keep&=resp>=q-1e-4
    return keep
def hyst(resp,ori,hi,lo,minlen):
    from skimage.measure import label
    k=nms(resp,ori)&(resp>lo); k=cv2.dilate(k.astype(np.uint8),np.ones((3,3)))&(resp>lo*.8); l=label(k,connectivity=2); 
    if l.max()==0: return k.astype(bool)
    mx=np.zeros(l.max()+1); np.maximum.at(mx,l.ravel(),resp.ravel()); mx[0]=0; return skeletonize(mx[l]>hi)
def trace(sk):
    H,W=sk.shape; P=set(map(tuple,np.argwhere(sk))); nb=lambda p:[(p[0]+a,p[1]+b) for a in(-1,0,1) for b in(-1,0,1) if (a or b) and (p[0]+a,p[1]+b) in P]
    deg={p:len(nb(p)) for p in P}; seen=set(); out=[]
    def walk(p,q):
        path=[p,q]; seen.add((p,q)); seen.add((q,p))
        while deg[q]==2:
            n=[r for r in nb(q) if r!=path[-2]]
            if not n: break
            r=n[0]
            if (q,r) in seen: break
            seen.add((q,r)); seen.add((r,q)); path.append(r); q=r
        return path
    for p in P:
        if deg[p]!=2:
            for q in nb(p):
                if (p,q) not in seen: out.append(walk(p,q))
    for p in P:
        if deg[p]==2:
            for q in nb(p):
                if (p,q) not in seen: out.append(walk(p,q))
    return out
def run(a):
    X0,Z0,X1,Z1=a; x0,z0,x1,z1=X0-M,Z0-M,X1+M,Z1+M
    g,gl,top,n,veg=layers(x0,z0,x1,z1); H,W=g.shape; bx=box(x0,z0,x1,z1); near=[BLD[i] for i in BT.query(bx)]
    mb=mask(near,x0,z0,W,H,.35).astype(bool); t=np.minimum(top,1.3); t[mb]=0; occ=(top>.22).astype(np.float32); occ[mb]=0
    rel=cv2.erode(cv2.dilate(top,np.ones((3,3))),np.ones((3,3)))
    A=[f(np.minimum(t,1.0)*(.35+.65*occ),k) for k in KW]; B=[np.maximum(f(np.minimum(t,1.0),k1),f(np.minimum(t,1.),k2)) for k1,k2 in zip(KS1,KS2)]
    rw=np.stack([a-b*.9 for a,b in zip(A,B)]); wi=rw.argmax(0); wr=rw.max(0)
    A=[f(np.minimum(t,1.2),k) for k in KH]; B=[np.maximum(f(t,k1),f(t,k2)) for k1,k2 in zip(KH1,KH2)]
    rh=np.stack([a-b for a,b in zip(A,B)]); hi=rh.argmax(0); hr=rh.max(0)
    U=[f(g,k) for k in KU];D=[f(g,k) for k in KD];U2=[f(g,k) for k in KU2];D2=[f(g,k) for k in KD2]
    st=np.stack([abs(u-d)-1.0*abs(u2-u)-1.0*abs(d-d2) for u,d,u2,d2 in zip(U,D,U2,D2)]); si=st.argmax(0); sr=st.max(0); sr[mb]=0
    # renfort le long du cadastre
    pm=np.zeros((H,W),np.uint8)
    for r in PAR:
        q=np.array(r); 
        if q[:,0].max()<x0 or q[:,0].min()>x1 or q[:,1].max()<z0 or q[:,1].min()>z1: continue
        cv2.polylines(pm,[np.round((q-[x0,z0])/R-.5).astype(np.int32)],False,1,1)
    b=np.where(edt(pm==0)*R<.7,1.6,1.); out=[]
    for typ,r,o,h1,l1 in (('m',wr*b,wi,.42,.2),('h',hr*b,hi,.75,.45),('s',sr*np.sqrt(b),si,.45,.22)):
        for path in trace(hyst(r,o,h1,l1,0)):
            q=np.array(path)[:,::-1].astype(np.float32); 
            if len(q)<6: continue
            v=np.array([r[p] for p in path]); s=cv2.approxPolyDP(q.reshape(-1,1,2),1.1,False).reshape(-1,2)
            xy=(s+.5)*R+[x0,z0]; L=np.hypot(*np.diff(xy,axis=0).T).sum()
            if L<1.4: continue
            c=xy.mean(0)
            if X0<=c[0]<X1 and Z0<=c[1]<Z1: out.append(dict(t=typ,pts=np.round(xy,2).tolist(),s=round(float(v.mean()),2)))
    return out
if __name__=='__main__':
    x0,z0,x1,z1=map(float,sys.argv[1:5]); J=[(a,b,min(a+100,x1),min(b+100,z1)) for a in np.arange(x0,x1,100) for b in np.arange(z0,z1,100)]
    with Pool(12) as p: C=sum(p.map(run,J,chunksize=1),[])
    json.dump(C,open(sys.argv[5],'w')); L={t:sum(LineString(c['pts']).length for c in C if c['t']==t) for t in 'mhs'}; print(len(C),L)
