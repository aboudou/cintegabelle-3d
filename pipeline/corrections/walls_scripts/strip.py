import io,urllib.request,laspy,time,numpy as np; from lib import *; from laspy.copc import CopcReader,Bounds
class H(io.RawIOBase):
    def __init__(s,u): s.u=u;s.p=0;s.n=0; s.L=int(urllib.request.urlopen(urllib.request.Request(u,method='HEAD',headers={'User-Agent':'town3d/0.1'})).headers['Content-Length'])
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.p
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.L+o; return s.p
    def read(s,n=-1):
        if n<0: n=s.L-s.p
        if n==0: return b''
        for k in range(8):
            try:
                b=urllib.request.urlopen(urllib.request.Request(s.u,headers={'Range':f'bytes={s.p}-{s.p+n-1}','User-Agent':'town3d/0.1'}),timeout=60).read(); break
            except Exception as e: time.sleep(1.5*(k+1))
        s.p+=len(b); s.n+=len(b); return b
    def readinto(s,b): d=s.read(len(b)); b[:len(d)]=d; return len(d)
for t,(n0,n1) in {'0579_6248':(6247000,6248000),'0579_6247':(6246000,6247000)}.items():
    h=H(f'https://data.geopf.fr/telechargement/download/LiDARHD-NUALID/NUALHD_1-0__LAZ_LAMB93_IQ_2024-12-20/LHD_FXX_{t}_PTS_LAMB93_IGN69.copc.laz'); r=CopcReader(h)
    p=r.query(bounds=Bounds(mins=np.array([579900,n0]),maxs=np.array([580000,n1]))); x=np.asarray(p.x)-580900; z=6247000-np.asarray(p.y); Z=6247000-n1; m=(x<-900)&(z>=Z)&(z<Z+1000)
    a=np.empty(m.sum(),dtype=[('x','f4'),('z','f4'),('y','f4'),('c','u1'),('rn','u1'),('nr','u1'),('i','u2')])
    a['x']=x[m];a['z']=z[m];a['y']=np.asarray(p.z)[m]-190;a['c']=np.asarray(p.classification)[m];a['rn']=np.asarray(p.return_number)[m];a['nr']=np.asarray(p.number_of_returns)[m];a['i']=np.asarray(p.intensity)[m]
    k=((a['z']+1000)//100).astype(int)
    for q in np.unique(k): np.save(f'{S}/pts/{q}_0.npy',a[k==q])
    print(t,len(a),h.n//10**6,'Mo lus',flush=True)
