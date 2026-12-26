"""orv.py out px taille x,z ... : BD ORTHO seule, grille 10/50 m, contours"""
import sys,cv2,numpy as np,json
from orth import ortho
D=json.load(open('tout.json'))
def one(x,z,s,px,step):
    x0,z0=x-s/2,z-s/2; I=ortho(x0,z0,s,px).copy(); k=px/s; I=np.clip(255*(I/255.)**.75,0,255).astype(np.uint8)
    for key,col in (('chaussees',(60,60,255)),('trottoirs',(255,160,0)),('places',(0,220,255))):
        for e in D[key]:
            for r in [e['ring']]+e['holes']:
                a=np.array(r)
                if a[:,0].max()<x0 or a[:,0].min()>x0+s or a[:,1].max()<z0 or a[:,1].min()>z0+s: continue
                cv2.polylines(I,[np.round((a-[x0,z0])*k).astype(np.int32)],True,col,1,cv2.LINE_AA)
    for v in np.arange(np.ceil(x0/step)*step,x0+s,step):
        for w in np.arange(np.ceil(z0/step)*step,z0+s,step): cv2.drawMarker(I,(int((v-x0)*k),int((w-z0)*k)),(0,255,255),cv2.MARKER_CROSS,7,1)
        for t,c in ((3,(0,0,0)),(1,(255,255,255))): cv2.putText(I,f'{v:.0f}',(int((v-x0)*k)+2,12),0,.42,c,t)
    for w in np.arange(np.ceil(z0/step)*step,z0+s,step):
        for t,c in ((3,(0,0,0)),(1,(255,255,255))): cv2.putText(I,f'{w:.0f}',(1,int((w-z0)*k)-2),0,.42,c,t)
    return I
if __name__=='__main__':
    px=int(sys.argv[2]); s=float(sys.argv[3]); L=[one(*map(float,a.split(',')),s,px,50 if s>200 else 10) for a in sys.argv[4:]]
    while len(L)%2 and len(L)>1: L.append(L[0]*0)
    cv2.imwrite(sys.argv[1],np.vstack([np.hstack(L[i:i+2]) for i in range(0,len(L),2)]) if len(L)>1 else L[0],[1,87])
