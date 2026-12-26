import json, os, numpy as np, cv2
P=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..')); RAW=P+'/pipeline/raw'; S=os.path.dirname(os.path.abspath(__file__))
def pcrs(x0,z0,x1,z1,res=.05):
    """mosaique PCRS -> BGR, res m/px"""
    n=20; W=int(round((x1-x0)/res)); H=int(round((z1-z0)/res)); out=np.zeros((H,W,3),np.uint8)
    for r in range(int((z0+1000)//100),int((z1+1000-1e-6)//100)+1):
        for c in range(int((x0+1000)//100),int((x1+1000-1e-6)//100)+1):
            if not(0<=r<20 and 0<=c<20): continue
            im=cv2.imread(f'{RAW}/pcrs/{r}_{c}.jpg'); X=-1000+100*c; Z=-1000+100*r
            a,b=max(x0,X),min(x1,X+100); u,v=max(z0,Z),min(z1,Z+100)
            s=im[int(round((u-Z)*n)):int(round((v-Z)*n)),int(round((a-X)*n)):int(round((b-X)*n))]
            w,h=int(round((b-x0)/res))-int(round((a-x0)/res)),int(round((v-z0)/res))-int(round((u-z0)/res))
            if s.size==0 or w<=0 or h<=0: continue
            if res!=.05: s=cv2.resize(s,(w,h),interpolation=cv2.INTER_AREA if res>.05 else cv2.INTER_CUBIC)
            i,j=int(round((u-z0)/res)),int(round((a-x0)/res)); out[i:i+h,j:j+w]=s[:H-i,:W-j]
    return out
def ticks(im,x0,z0,res,step=10):
    H,W=im.shape[:2]
    for x in np.arange(np.ceil(x0/step)*step,x0+W*res,step):
        u=int((x-x0)/res); cv2.line(im,(u,0),(u,H),(255,255,0),1); cv2.putText(im,str(int(x)),(u+2,12),0,.45,(0,0,255),1,cv2.LINE_AA)
    for z in np.arange(np.ceil(z0/step)*step,z0+H*res,step):
        v=int((z-z0)/res); cv2.line(im,(0,v),(W,v),(255,255,0),1); cv2.putText(im,str(int(z)),(2,v-2),0,.45,(0,0,255),1,cv2.LINE_AA)
    return im
from functools import lru_cache
@lru_cache(64)
def _pt(r,c):
    f=f'{S}/pts/{r}_{c}.npy'; return np.load(f) if os.path.exists(f) else None
def pts(x0,z0,x1,z1):
    o=[]
    for r in range(max(0,int((z0+1000)//100)),min(19,int((z1+1000)//100))+1):
        for c in range(max(0,int((x0+1000)//100)),min(19,int((x1+1000)//100))+1):
            a=_pt(r,c)
            if a is None: continue
            m=(a['x']>=x0)&(a['x']<x1)&(a['z']>=z0)&(a['z']<z1); o.append(a[m])
    return np.concatenate(o) if o else np.zeros(0,dtype=[('x','f4'),('z','f4'),('y','f4'),('c','u1'),('rn','u1'),('nr','u1'),('i','u2')])
def raster(x0,z0,x1,z1,r=.2,sel=None,how='max'):
    p=pts(x0,z0,x1,z1); 
    if sel is not None: p=p[sel(p)]
    W=int(round((x1-x0)/r));H=int(round((z1-z0)/r)); k=((p['z']-z0)/r).astype(int).clip(0,H-1)*W+((p['x']-x0)/r).astype(int).clip(0,W-1)
    a=np.full(H*W,-1e9 if how=='max' else 1e9,np.float32); (np.maximum if how=='max' else np.minimum).at(a,k,p['y']); a=a.reshape(H,W); a[abs(a)>1e8]=np.nan; return a
def fill(a,maxd=None):
    from scipy.ndimage import distance_transform_edt as edt
    m=np.isnan(a)
    if m.all(): return np.zeros_like(a)
    d,i=edt(m,return_indices=True); b=a[tuple(i)]
    if maxd: b=np.where(d>maxd,np.nan,b)
    return b
def ground(x0,z0,x1,z1,r=.2):
    from scipy.ndimage import gaussian_filter
    g=fill(raster(x0,z0,x1,z1,r,lambda p:(p['c']==2)|(p['c']==9),'min')); return cv2.medianBlur(g.astype(np.float32),5)
def lidview(x0,z0,x1,z1,scale):
    """DSM ombre, couleur = hauteur au-dessus du sol"""
    r=.2; d=fill(raster(x0,z0,x1,z1,r)); g=ground(x0,z0,x1,z1,r); h=d-g
    gx=cv2.Sobel(d,cv2.CV_32F,1,0,ksize=3)/8/r; gz=cv2.Sobel(d,cv2.CV_32F,0,1,ksize=3)/8/r
    sh=np.clip(.62+.38*np.tanh((-gx-gz)*.8),.15,1)
    c=np.zeros(h.shape+(3,),np.float32); hh=np.clip(h,0,3)/3
    lut=cv2.applyColorMap((np.linspace(0,1,256)*255).astype(np.uint8),cv2.COLORMAP_TURBO).reshape(256,3).astype(np.float32); c=lut[(hh*255).astype(int)]
    c[h<.15]=(200,200,200); c[h>3]=(90,60,120)
    im=(c*sh[...,None]).clip(0,255).astype(np.uint8); H,W=im.shape[:2]; return cv2.resize(im,(int(W*r/scale),int(H*r/scale)),interpolation=cv2.INTER_NEAREST)
