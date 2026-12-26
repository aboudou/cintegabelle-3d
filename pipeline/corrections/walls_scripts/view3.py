"""planche de saisie : PCRS | dalle lidar ; croix tous les 5 m. x0 z0 taille res out [walls.json|cands]"""
import sys; from lib import *; import detect as D; from view2 import slab, COL
def boost(a):
    l=cv2.cvtColor(a,cv2.COLOR_BGR2LAB); L=l[...,0].astype(np.float32); m=cv2.GaussianBlur(L,(0,0),25); g=np.clip((135/np.maximum(m,25)),.8,2.6); l[...,0]=np.clip(L*g,0,255); return cv2.cvtColor(l,cv2.COLOR_LAB2BGR)
def cross(im,x0,z0,res,st=5):
    H,W=im.shape[:2]
    for x in np.arange(np.ceil(x0/st)*st,x0+W*res,st):
        for z in np.arange(np.ceil(z0/st)*st,z0+H*res,st):
            u,v=int((x-x0)/res),int((z-z0)/res); c=(255,255,0) if (x%10 or z%10) else (0,0,255); cv2.line(im,(u-4,v),(u+4,v),c,1); cv2.line(im,(u,v-4),(u,v+4),c,1)
    for x in np.arange(np.ceil(x0/10)*10,x0+W*res,10):
        for v in (12,H//2): cv2.putText(im,str(int(x)),(int((x-x0)/res)+3,v),0,.45,(0,0,0),3,cv2.LINE_AA); cv2.putText(im,str(int(x)),(int((x-x0)/res)+3,v),0,.45,(255,255,255),1,cv2.LINE_AA)
    for z in np.arange(np.ceil(z0/10)*10,z0+H*res,10):
        for u in (2,W//2): cv2.putText(im,str(int(z)),(u,int((z-z0)/res)-3),0,.45,(0,0,0),3,cv2.LINE_AA); cv2.putText(im,str(int(z)),(u,int((z-z0)/res)-3),0,.45,(255,255,255),1,cv2.LINE_AA)
    return im
KC=dict(mur=(0,255,255),muret=(0,200,255),soutenement=(255,0,255),grillage=(255,255,0),cloture_rigide=(255,160,0),lames=(255,255,255),haie=(0,255,0),mur_haie=(120,255,160),mur_grillage=(180,120,255))
def over(im,W,x0,z0,res,lab=True):
    for i,w in enumerate(W['murs']):
        q=np.array(w['pts']); 
        if q[:,0].max()<x0 or q[:,1].max()<z0 or q[:,0].min()>x0+im.shape[1]*res or q[:,1].min()>z0+im.shape[0]*res: continue
        u=((q-[x0,z0])/res).round().astype(int); c=KC.get(w['kind'],(255,255,255)); cv2.polylines(im,[u.reshape(-1,1,2)],False,c,1,cv2.LINE_AA)
        for a in (u[0],u[-1]): cv2.circle(im,tuple(int(v) for v in a),2,c,-1)
        if lab: 
            m=(u[len(u)//2] if len(u)>2 else u.mean(0)).astype(int); s=f"{w.get('id',i)}:{w['h']:.1f}"+(f"/{w['h2']:.1f}" if w.get('h2') else '')
            for col,t in (((0,0,0),3),(c,1)): cv2.putText(im,s,(int(m[0])+3,int(m[1])-3),0,.38,col,t,cv2.LINE_AA)
    for g in W['portails']:
        u=((np.array(g['pts'])-[x0,z0])/res).round().astype(int); cv2.polylines(im,[u.reshape(-1,1,2)],False,(0,0,255) if g['type']=='portail' else (0,120,255),2,cv2.LINE_AA)
    return im
def sheet(x0,z0,w,h,res,W=None,cands=None):
    a=boost(pcrs(x0,z0,x0+w,z0+h,res)) if res<.045 else pcrs(x0,z0,x0+w,z0+h,res); b=slab(x0,z0,x0+w,z0+h,res); k=min(len(a),len(b)); a,b=a[:k],b[:k]
    if W: a=over(a,W,x0,z0,res); b=over(b,W,x0,z0,res,False)
    a=cross(a,x0,z0,res); b=cross(b,x0,z0,res); return np.hstack([a,np.zeros((k,6,3),np.uint8),b])
if __name__=='__main__':
    x0,z0,w,h,res=map(float,sys.argv[1:6]); W=json.load(open(sys.argv[7])) if len(sys.argv)>7 else None; cv2.imwrite(sys.argv[6],sheet(x0,z0,w,h,res,W),[1,90])
