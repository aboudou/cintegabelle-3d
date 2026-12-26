"""PCRS+candidats | lidar(<3 m)+candidats. x0 z0 x1 z1 res out cands"""
import sys; from lib import *; import detect as D
from PIL import Image, ImageDraw, ImageFont
def slab(x0,z0,x1,z1,res):
    g,gl,top,n,veg=D.layers(x0-2,z0-2,x1+2,z1+2); k=int(2/.2); top=top[k:-k,k:-k]; g=g[k:-k,k:-k]; v=(veg/np.maximum(n,1))[k:-k,k:-k]
    lut=cv2.applyColorMap((np.linspace(0,1,256)*255).astype(np.uint8),cv2.COLORMAP_TURBO).reshape(256,3)
    c=lut[(np.clip(top,0,2.2)/2.2*255).astype(int)].copy().astype(np.float32); c[top<.15]=170
    gx=cv2.Sobel(g,cv2.CV_32F,1,0,ksize=3)/8/.2; gz=cv2.Sobel(g,cv2.CV_32F,0,1,ksize=3)/8/.2; sh=np.clip(.75+.5*np.tanh((-gx-gz)*1.2),.2,1.25); c=(c*sh[...,None]).clip(0,255).astype(np.uint8)
    return cv2.resize(c,(int(round((x1-x0)/res)),int(round((z1-z0)/res))),interpolation=cv2.INTER_NEAREST)
COL=dict(m=(0,255,255),h=(0,255,0),s=(255,0,255))
def draw(im,C,x0,z0,res,ids=True):
    for i,c in enumerate(C):
        q=np.array(c['pts']); 
        if q[:,0].max()<x0 or q[:,1].max()<z0 or q[:,0].min()>x0+im.shape[1]*res or q[:,1].min()>z0+im.shape[0]*res: continue
        u=((q-[x0,z0])/res).astype(int); cv2.polylines(im,[u.reshape(-1,1,2)],False,COL[c['t']],1,cv2.LINE_AA)
        if ids: m=u[len(u)//2] if len(u)>2 else u.mean(0).astype(int); cv2.putText(im,str(i),(int(m[0])+3,int(m[1])-3),0,.42,(0,0,0),3,cv2.LINE_AA); cv2.putText(im,str(i),(int(m[0])+3,int(m[1])-3),0,.42,COL[c['t']],1,cv2.LINE_AA)
    return im
if __name__=='__main__':
    x0,z0,x1,z1=map(float,sys.argv[1:5]); res=float(sys.argv[5]); C=json.load(open(sys.argv[7])) if len(sys.argv)>7 else []
    a=ticks(pcrs(x0,z0,x1,z1,res),x0,z0,res,10); b=ticks(slab(x0,z0,x1,z1,res),x0,z0,res,10); h=min(len(a),len(b)); a=draw(a[:h],C,x0,z0,res,True); b=draw(b[:h],C,x0,z0,res,False)
    cv2.imwrite(sys.argv[6],np.hstack([a,b]),[1,88])
