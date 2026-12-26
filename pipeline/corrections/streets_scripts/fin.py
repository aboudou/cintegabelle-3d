"""recalage fin d'un bord (s,d) sur l'image : correction bornee, mediane glissante sur 4 m, nulle si le bord n'est pas net"""
import numpy as np, strip, functools
from scipy.ndimage import gaussian_filter1d, median_filter, uniform_filter1d
@functools.lru_cache(6)
def carte(i):
    s,p,n,d,im=strip.strip(i); L=im.mean(2); g=gaussian_filter1d(L,6,axis=1); G=np.abs(gaussian_filter1d(g,1.5,axis=0,order=1)); sol=gaussian_filter1d(gaussian_filter1d(L,6,axis=1),6,axis=0); return s,d,G,sol
STAT=[]
def recale(i,c,R=.3):
    """c=[(s,d)] -> meme bord, densifie au metre et corrige"""
    c=np.array(c,float)
    if np.ptp(c[:,0])<8 or np.any(np.diff(c[:,0])<=0): return c
    s,d,G,sol=carte(i); a,b=np.searchsorted(s,[max(c[0,0],0),min(c[-1,0],s[-1])]); S=s[a:b]
    if len(S)<60: return c
    D0=np.interp(S,c[:,0],c[:,1]); o=np.arange(-R,R+1e-6,.05); J=np.clip(np.round((D0[None]+o[:,None]-d[0])/.05).astype(int),0,len(d)-1); K=np.arange(a,b)[None]; g=G[J,K]; k=g.argmax(0); mx=g.max(0)
    Lum=sol[J[len(o)//2],K[0]]; slope=np.abs(np.gradient(D0,S)); inn=(k>0)&(k<len(o)-1); ok=inn&(mx>4)&(mx>2.2*np.median(g,0))&(Lum>85)&(slope<.25)&(np.abs(D0)<8.6)
    off=np.where(ok,o[k],np.nan); w=20; pad=np.pad(off,w,constant_values=np.nan); V=np.lib.stride_tricks.sliding_window_view(pad,2*w+1); f=np.isfinite(V).mean(1)
    med=np.zeros(len(S)); q=f>.45
    if q.any(): med[q]=np.nanmedian(V[q],axis=1); sp=np.nanpercentile(V[q],80,axis=1)-np.nanpercentile(V[q],20,axis=1); t=med[q]; t[sp>.22]=0; med[q]=t
    med=gaussian_filter1d(med,8); STAT.append((len(S)*.1,float(np.abs(med)[q].sum()*.1),float(q.sum()*.1))); r=[(S[j],D0[j]+med[j]) for j in range(0,len(S),10)]+[(S[-1],D0[-1]+med[-1])]
    pre=[tuple(x) for x in c if x[0]<S[0]-1e-6]; post=[tuple(x) for x in c if x[0]>S[-1]+1e-6]; return np.array(pre+r+post)
