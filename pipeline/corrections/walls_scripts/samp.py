import sys; from view3 import *; from shapely.geometry import LineString
W=json.load(open('all.json'))['murs']; r=np.random.default_rng(int(sys.argv[1])); w=[x for x in W if str(x['id'])[0]=='a']; L=np.array([LineString(x['pts']).length for x in w]); I=r.choice(len(w),24,replace=False,p=L/L.sum()); rows=[]
for k,i in enumerate(I):
    l=LineString(w[i]['pts']); c=l.interpolate(r.uniform(.2,.8),True); x0,z0=round(c.x*20)/20-7,round(c.y*20)/20-7; im=cv2.resize(boost(pcrs(x0,z0,x0+14,z0+14,.05)),(380,380),interpolation=cv2.INTER_CUBIC); q=l.intersection(__import__('shapely').box(x0,z0,x0+14,z0+14)); s=380/14
    for t in np.arange(0,q.length,1.6):
        a,b=l.interpolate(l.project(__import__('shapely').Point(q.interpolate(t).coords[0]))),0; u=(int((a.x-x0)*s),int((a.y-z0)*s)); cv2.circle(im,u,2,(255,0,255),-1)
    cv2.putText(im,f"{k} {w[i]['id']} {w[i]['kind']} {w[i]['h']} c{w[i]['confiance']}",(3,14),0,.45,(0,0,0),3); cv2.putText(im,f"{k} {w[i]['id']} {w[i]['kind']} {w[i]['h']} c{w[i]['confiance']}",(3,14),0,.45,(0,255,255),1); rows.append(im)
cv2.imwrite(sys.argv[2],np.vstack([np.hstack(rows[j:j+6]) for j in range(0,24,6)]),[1,88])
