"""orth.py out x z size : PCRS a gauche, BD ORTHO 2025 a droite (contours tout.json)"""
import sys,cv2,numpy as np,json
from v import win,P
def ortho(x0,z0,s,px):
    M=np.zeros((8192,8192,3),np.uint8) if not hasattr(ortho,'M') else ortho.M
    if not hasattr(ortho,'M'):
        for r in range(4):
            for c in range(4): M[r*2048:r*2048+2048,c*2048:c*2048+2048]=cv2.imread(f'{P}pipeline/raw/ortho_{r}_{c}.jpg')
        ortho.M=M
    k=4.096; a,b=(x0+1000)*k,(z0+1000)*k; T=np.float32([[s*k/px,0,a],[0,s*k/px,b]]); return cv2.warpAffine(M,T,(px,px),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP)
def go(out,L,s,px=800,tr=True):
    D=json.load(open('tout.json')); rows=[]
    for x,z in L:
        x0,z0=x-s/2,z-s/2; A=cv2.resize(win(x0,z0,x0+s,z0+s),(px,px),interpolation=cv2.INTER_AREA); B=ortho(x0,z0,s,px); k=px/s
        for I in (A,B):
            if tr:
                for key,col in (('chaussees',(60,60,255)),('trottoirs',(255,160,0)),('places',(0,220,255))):
                    for e in D[key]:
                        for r in [e['ring']]+e['holes']:
                            a=np.array(r)
                            if a[:,0].max()<x0 or a[:,0].min()>x0+s or a[:,1].max()<z0 or a[:,1].min()>z0+s: continue
                            cv2.polylines(I,[np.round((a-[x0,z0])*k).astype(np.int32)],True,col,1,cv2.LINE_AA)
            cv2.putText(I,f'({x:.0f},{z:.0f}) {s:.0f} m',(8,20),0,.6,(0,0,0),3); cv2.putText(I,f'({x:.0f},{z:.0f}) {s:.0f} m',(8,20),0,.6,(255,255,255),1)
        rows.append(np.hstack([A,np.full((px,6,3),255,np.uint8),B]))
    cv2.imwrite(out,np.vstack(rows),[1,86])
if __name__=='__main__': go(sys.argv[1],[tuple(map(float,a.split(','))) for a in sys.argv[3:]],float(sys.argv[2]))
