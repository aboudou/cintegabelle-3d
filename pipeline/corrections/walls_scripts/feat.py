from measure import *
def feats(P,step=.8,half=.6):
    """par station : dict de traits (crete, largeur, ressaut...)"""
    q,X,d,k,st=stations(P,step,half,2.0); out=[]
    for r in st:
        if not r['ok']: out.append(None); continue
        g=np.array(r['g']); hi=np.nanmax(g); lo=np.nanmin(g); v,y=r['v'],r['y']; a=(y>hi+.22)&(y<hi+3.6); va,ya=v[a],y[a]; f=dict(hi=hi,lo=lo,step=(hi-lo) if np.isfinite(g).all() else 0.,both=bool(np.isfinite(g).all()))
        aw=(y>hi+.12)&(y<hi+1.2); vw=v[aw]; f['nw']=max((abs(vw-t)<.2).sum() for t in (-.3,-.15,0.,.15,.3)); f['nsw']=((abs(vw)>.5)&(abs(vw)<1.2)).sum()
        # crete
        b=(0,0.)
        for t in np.arange(-.5,.51,.1):
            c=(abs(va-t)<.2).sum(); s=c-1.5*abs(t)
            if s>b[0]: b=(s,t,c)
        t=b[1]; f['t']=t; f['nc']=(abs(va-t)<.2).sum(); f['ns']=((abs(va-t)>.35)&(abs(va-t)<1.05)).sum(); f['nl']=(abs(v-t)<.2).sum()
        c=abs(va-t)<(.25); f['top']=np.percentile(ya[c],85)-hi if c.any() else 0; f['w']=np.percentile(va,90)-np.percentile(va,10) if len(va)>3 else 0; f['n']=len(va)
        cc=r['c'][a][c]; f['cveg']=np.mean((cc>=3)&(cc<=5)) if len(cc) else 0; f['c2']=np.mean((cc==2)) if len(cc) else 0; f['mr']=np.mean(r['nr'][a]>1) if len(va) else 0; f['rough']=np.std(ya[c]) if c.sum()>2 else 0
        # ressaut concentre
        G=r['c']==2; L=lambda a0,b0:(np.median(y[G&(v>a0)&(v<b0)]) if (G&(v>a0)&(v<b0)).sum()>=2 else np.nan)
        n1,n2,o1,o2=L(-.85,-.3),L(.3,.85),L(-1.7,-1.),L(1.,1.7); f['s1']=abs(n2-n1) if np.isfinite(n1+n2) else 0.; f['s2']=abs(o2-o1) if np.isfinite(o1+o2) else f['s1']
        out.append(f)
    return q,X,d,k,out
