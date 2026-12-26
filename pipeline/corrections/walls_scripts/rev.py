import sys; from view3 import *; from multiprocessing import Pool
W=json.load(open(sys.argv[1])); X,Z=120,100
def go(a):
    x0,z0=a; res=.08; im=pcrs(x0,z0,x0+X,z0+Z,res); im=boost(im); cv2.imwrite(f'R_{x0}_{z0}.jpg',cross(over(im,W,x0,z0,res),x0,z0,res,10),[1,86])
if __name__=='__main__':
    b=json.load(open(P+'/public/data/buildings.json')); c=np.array([np.mean(q['ring'],0) for q in b]); cells=[]
    for z in range(-1000,1000,100):
        for x in range(-1000,1000,120):
            n=((c[:,0]>=x)&(c[:,0]<x+120)&(c[:,1]>=z)&(c[:,1]<z+100)).sum(); cen=x>=-160 and x+120<=130 and z>=-260 and z+100<=120
            if n>=5 and not cen: cells.append((n,x,z))
    print(len(cells),sorted(cells,reverse=True))
    if len(sys.argv)>2: cells=[(0,*map(int,s.split(','))) for s in sys.argv[2:]]
    with Pool(12) as p: p.map(go,[c[1:] for c in cells])
