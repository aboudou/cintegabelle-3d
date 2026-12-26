import numpy as np,cv2,json,shapely
from shapely.geometry import Polygon,Point
from orth import ortho
ortho(0,0,10,10); M=ortho.M; k=4.096
hsv=cv2.cvtColor(M,cv2.COLOR_BGR2HSV); b,g,r=[M[...,i].astype(int) for i in range(3)]
m=((b-r>32)&(g-r>22)&(hsv[...,2]>105)).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8)); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
from v import P
B=shapely.union_all([Polygon(q['ring']).buffer(0) for q in json.load(open(P+'public/data/buildings.json'))])
cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); out=[]
for c in cs:
    a=cv2.contourArea(c)/k/k
    if not 5<a<130: continue
    q=(c[:,0]+.5)/k-1000; p=Polygon(q).buffer(0)
    if p.intersection(B).area>.35*p.area: continue
    (cx,cy),(w,h),an=cv2.minAreaRect(c); rf=cv2.contourArea(c)/max(w*h,1); 
    if max(w,h)/max(min(w,h),1)>3.4 or rf<.55: continue
    x,z=cx/k-1000,cy/k-1000; rnd=max(w,h)/min(w,h)<1.18 and rf<.86
    ring=list(Point(x,z).buffer(np.sqrt(a/np.pi)+.1,quad_segs=4).exterior.coords)[:-1] if rnd else [tuple(t) for t in cv2.boxPoints(((x,z),(w/k,h/k),an))]
    if not rnd and rf<.8: ring=list(shapely.simplify(p,.3).exterior.coords)[:-1] if p.geom_type=='Polygon' else ring
    out.append(dict(x=x,z=z,a=a,rnd=bool(rnd),ring=[[round(float(u),2),round(float(v),2)] for u,v in ring]))
out.sort(key=lambda o:(round(o['z']/200),o['x'])); json.dump(out,open('pools_raw.json','w')); print(len(out))
n=12; s=18; px=130; S=np.zeros((px*((len(out)+n-1)//n),px*n,3),np.uint8)
for i,o in enumerate(out):
    I=ortho(o['x']-s/2,o['z']-s/2,s,px).copy(); cv2.polylines(I,[np.round((np.array(o['ring'])-[o['x']-s/2,o['z']-s/2])*px/s).astype(np.int32)],True,(0,0,255),1,cv2.LINE_AA); cv2.putText(I,str(i),(2,14),0,.45,(255,255,255),1); I[:,-1]=255; I[-1]=255
    S[i//n*px:(i//n+1)*px,i%n*px:(i%n+1)*px]=I
cv2.imwrite('pools.jpg',S,[1,88])
