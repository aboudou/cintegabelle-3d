"""cartes de distance 0,25 m : batiments, parcelles, axes de route (dm, max 25 m)"""
from lib import *; import detect as D; from scipy.ndimage import distance_transform_edt as edt
N=8000; R=.25
def lines(LL,t=1):
    m=np.zeros((N,N),np.uint8)
    for l in LL: cv2.polylines(m,[np.round((np.array(l)+1000)/R-.5).astype(np.int32)],False,1,t)
    return m
def save(n,m): d=edt(m==0)*R*10; np.save(n,np.minimum(d,255).astype(np.uint8))
if __name__=='__main__':
    m=np.zeros((N,N),np.uint8)
    for b in D.BLD:
        for g in getattr(b,'geoms',[b]): cv2.fillPoly(m,[np.round((np.array(g.exterior.coords)+1000)/R-.5).astype(np.int32)],1)
    save('dbat.npy',m); save('dpar.npy',lines(D.PAR)); rd=json.load(open(P+'/public/data/roads.json')); save('droad.npy',lines([[(p[0],p[2]) for p in r['pts']] for r in rd]))
    save('dcar.npy',lines([[(p[0],p[2]) for p in r['pts']] for r in rd if r['car'] and 'hauss' in r['nature'] or r['nature']=='Rond-point']))
