"""python v.py out.jpg x z size [px] [layers: r=axes b=batiments p=parcelles g=grille j=streets.json] [light] [json]"""
import sys, json, os, functools
import numpy as np, cv2
import os; P=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..'))+'/'
@functools.lru_cache(60)
def tile(r,c):
    f=f'{P}pipeline/raw/pcrs/{r}_{c}.jpg'; a=cv2.imread(f) if os.path.exists(f) else None
    return a if a is not None else np.full((2000,2000,3),60,np.uint8)
def win(x0,z0,x1,z1,red=1):
    """image PCRS BGR de la fenetre, 5 cm*red par px"""
    a,b,c,d=[int(round((v+1000)*20)) for v in (x0,z0,x1,z1)]; out=np.zeros((d-b,c-a,3),np.uint8)
    for r in range(b//2000,(d-1)//2000+1):
        for k in range(a//2000,(c-1)//2000+1):
            if not(0<=r<20 and 0<=k<20): continue
            t=tile(r,k); X0,Z0=k*2000,r*2000; xa,xb,za,zb=max(a,X0),min(c,X0+2000),max(b,Z0),min(d,Z0+2000)
            out[za-b:zb-b,xa-a:xb-a]=t[za-Z0:zb-Z0,xa-X0:xb-X0]
    return out if red==1 else cv2.resize(out,None,fx=1/red,fy=1/red,interpolation=cv2.INTER_AREA)
_c={}
def data(n):
    if n not in _c: _c[n]=json.load(open(n))
    return _c[n]
def parcels():
    if 'par' not in _c:
        out=[]
        for f in data(P+'pipeline/raw/parcelle.json'):
            g=f['geometry'];cs=g['coordinates'];cs=cs if g['type']=='MultiPolygon' else [cs]
            for p in cs: out.append((f['properties']['idu'][8:],[[(q[0]-580900,6247000-q[1]) for q in r] for r in p]))
        _c['par']=out
    return _c['par']
COL=dict(chaussees=(60,60,255),trottoirs=(255,160,0),places=(0,220,255),stationnement=(255,0,255),marquages=(0,255,0),escaliers=(0,140,255),caniveaux=(255,255,0),vert_public=(0,200,0),sans_trottoir=(200,200,200))
def view(out,x,z,size,px=1400,layers='',light=1.0,js=None,step=None):
    h=size/2; x0,z0=x-h,z-h; im=win(x0,z0,x0+size,z0+size); k=px/size
    im=cv2.resize(im,(px,px),interpolation=cv2.INTER_AREA if k<20 else cv2.INTER_CUBIC)
    if light!=1:                      # leve les ombres : gain local d'apres la luminance floue
        L=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32)+1; m=cv2.GaussianBlur(L,(0,0),k*.25); g=np.clip((125/m)**.85,1,5.5)[...,None]; im=np.clip(im*g,0,255).astype(np.uint8)
        if light>=3:
            lab=cv2.cvtColor(im,cv2.COLOR_BGR2LAB); lab[...,0]=cv2.createCLAHE(light,(int(size/4),)*2).apply(lab[...,0]); im=cv2.cvtColor(lab,cv2.COLOR_LAB2BGR)
    T=lambda pts:np.round((np.asarray(pts,float)[:,:2]-[x0,z0])*k).astype(np.int32)
    near=lambda pts:(lambda a:a[:,0].max()>x0-5 and a[:,0].min()<x0+size+5 and a[:,1].max()>z0-5 and a[:,1].min()<z0+size+5)(np.asarray(pts,float))
    if 'p' in layers:
        for i,rs in parcels():
            for r in rs:
                if near(r): cv2.polylines(im,[T(r)],True,(255,255,0),1,cv2.LINE_AA)
    if 'b' in layers:
        for b in data(P+'public/data/buildings.json'):
            if near(b['ring']): cv2.polylines(im,[T(b['ring'])],True,(0,200,255),1,cv2.LINE_AA)
    if 'r' in layers:
        for i,b in enumerate(data(P+'public/data/roads.json')):
            q=[(p[0],p[2]) for p in b['pts']]
            if near(q):
                t=T(q);cv2.polylines(im,[t],False,(0,255,0),1,cv2.LINE_AA)
                ins=[p for p in t if 20<p[0]<px-60 and 20<p[1]<px-20]
                if ins: m=ins[len(ins)//2];cv2.putText(im,f'#{i}',tuple(int(v) for v in m),0,.5,(0,255,0),1,cv2.LINE_AA)
    if 'j' in layers:
        js=js or P+'pipeline/corrections/streets.json'; d=json.load(open(js))
        for ty,col in COL.items():
            for i,e in enumerate(d.get(ty,[])):
                rs=[e['ring']]+e.get('holes',[]) if 'ring' in e else [e['pts']]
                if not near(rs[0]): continue
                cl='ring' in e or ty=='stationnement'
                for r in rs: cv2.polylines(im,[T(r)],cl,col,2 if ty in('chaussees','trottoirs') else 1,cv2.LINE_AA)
        for e in d.get('arbres_publics',[]):
            t=T([(e['x'],e['z'])])[0]; cv2.circle(im,tuple(int(v) for v in t),6,(0,255,0),2)
    s=step or (5 if size<=70 else 10 if size<=150 else 50)
    for v in range(int(np.ceil(x0/s))*s,int(x0+size)+1,s):
        X=int((v-x0)*k); cv2.line(im,(X,0),(X,14),(0,0,255),2); cv2.putText(im,str(v),(X+3,13),0,.45,(0,0,0),3,cv2.LINE_AA); cv2.putText(im,str(v),(X+3,13),0,.45,(255,255,255),1,cv2.LINE_AA)
        for w in range(int(np.ceil(z0/s))*s,int(z0+size)+1,s): cv2.drawMarker(im,(X,int((w-z0)*k)),(0,0,255),cv2.MARKER_CROSS,9,1)
    for v in range(int(np.ceil(z0/s))*s,int(z0+size)+1,s):
        Y=int((v-z0)*k); cv2.line(im,(0,Y),(14,Y),(0,0,255),2); cv2.putText(im,str(v),(2,Y-3),0,.45,(0,0,0),3,cv2.LINE_AA); cv2.putText(im,str(v),(2,Y-3),0,.45,(255,255,255),1,cv2.LINE_AA)
    cv2.imwrite(out,im,[cv2.IMWRITE_JPEG_QUALITY,88])
if __name__=='__main__':
    a=sys.argv; view(a[1],float(a[2]),float(a[3]),float(a[4]),int(a[5]) if len(a)>5 else 1400,a[6] if len(a)>6 else '',float(a[7]) if len(a)>7 else 1.0,a[8] if len(a)>8 else None)
