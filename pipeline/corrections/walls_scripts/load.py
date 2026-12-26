import laspy,sys,numpy as np; from lib import *; from multiprocessing import Pool
import glob
D=RAW+'/lidar'; os.makedirs(S+'/pts',exist_ok=True)
def run(f):
    l=laspy.read(f); x=np.asarray(l.x)-580900; z=6247000-np.asarray(l.y); m=(x>=-1000)&(x<1000)&(z>=-1000)&(z<1000); e0,n1=[int(v) for v in os.path.basename(f).split('_')[2:4]]; X=e0*1000-580900; Z=6247000-n1*1000; m&=(x>=X)&(x<X+1000)&(z>=Z)&(z<Z+1000)
    a=np.empty(m.sum(),dtype=[('x','f4'),('z','f4'),('y','f4'),('c','u1'),('rn','u1'),('nr','u1'),('i','u2')])
    a['x']=x[m];a['z']=z[m];a['y']=np.asarray(l.z)[m]-190;a['c']=np.asarray(l.classification)[m];a['rn']=np.asarray(l.return_number)[m];a['nr']=np.asarray(l.number_of_returns)[m];a['i']=np.asarray(l.intensity)[m]
    k=((a['z']+1000)//100).astype(int).clip(0,19)*20+((a['x']+1000)//100).astype(int).clip(0,19); o=np.argsort(k,kind='stable'); a=a[o];k=k[o]
    out={}
    for q in np.unique(k): 
        i,j=np.searchsorted(k,[q,q+1]); np.save(f'{S}/pts/{q//20}_{q%20}.npy',a[i:j])
    return os.path.basename(f),len(a),dict(zip(*map(lambda v:v.tolist(),np.unique(a['c'],return_counts=True))))
if __name__=='__main__':
    with Pool(4) as p:
        for r in p.imap_unordered(run,glob.glob(D+'/*.laz')): print(r)
