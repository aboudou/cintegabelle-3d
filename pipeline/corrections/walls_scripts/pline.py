"""lignes claires fines du PCRS (couvertines) -> cp.json, a confirmer par le nuage"""
import sys, detect as D; from lib import *; from multiprocessing import Pool; from shapely.geometry import LineString
D.R=.1; K0=D.okern(3.0,[(-.15,.15,1)]); K1=D.okern(3.0,[(.35,.65,1)]); K2=D.okern(3.0,[(-.65,-.35,1)]); MB,MC=np.load('dbat.npy',mmap_mode='r'),np.load('dcar.npy',mmap_mode='r')
def run(a):
    r,c=a; x0,z0=-1000+100*c-4,-1000+100*r-4; im=pcrs(x0,z0,x0+108,z0+108,.1); g=cv2.cvtColor(im,cv2.COLOR_BGR2LAB)[...,0].astype(np.float32)
    s=np.sqrt(cv2.GaussianBlur(g*g,(0,0),12)-cv2.GaussianBlur(g,(0,0),12)**2+30); 
    R=np.stack([(D.f(g,a_)-np.maximum(D.f(g,b),D.f(g,c_)))/s for a_,b,c_ in zip(K0,K1,K2)]); o=R.argmax(0); v=R.max(0)
    H,W=v.shape; yy,xx=np.mgrid[:H,:W]; I=np.clip(((yy*.1+z0+1000)*4).astype(int),0,7999); J=np.clip(((xx*.1+x0+1000)*4).astype(int),0,7999); v[(MB[I,J]<3)|(MC[I,J]<28)]=0
    out=[]
    for p in D.trace(D.hyst(v,o,.75,.35,0)):
        q=np.array(p)[:,::-1].astype(np.float32)
        if len(q)<20: continue
        s_=cv2.approxPolyDP(q.reshape(-1,1,2),2.,False).reshape(-1,2); xy=(s_+.5)*.1+[x0,z0]; L=np.hypot(*np.diff(xy,axis=0).T).sum(); m=xy.mean(0)
        if L>=2.5 and x0+4<=m[0]<x0+104 and z0+4<=m[1]<z0+104: out.append(dict(t='q',pts=np.round(xy,2).tolist(),s=1.,weak=True))
    return out
if __name__=='__main__':
    with Pool(16) as p: C=sum(p.map(run,[(r,c) for r in range(20) for c in range(20)],chunksize=2),[])
    json.dump(C,open('cp.json','w')); print(len(C),sum(LineString(c['pts']).length for c in C))
