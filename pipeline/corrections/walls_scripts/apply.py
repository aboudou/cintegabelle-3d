"""autow.json + edits.txt -> reste.json (hors centre)"""
from build import *; from final import dm,MB,MCAR; from shapely.geometry import LineString, Point
def turn(p):
    p=np.array(p,float); d=np.diff(p,axis=0); a=np.arctan2(d[:,1],d[:,0]); t=abs((np.diff(a)+np.pi)%(2*np.pi)-np.pi); return t[t>.6].sum()/np.hypot(*d.T).sum()
if __name__=='__main__':
    W=json.load(open('autow.json'))['murs']; G=[LineString(w['pts']) for w in W]; dead=set(); nb=0; nz=0; add=[]; por=[]
    for l in open('edits.txt'):
        l=l.split('#')[0].strip()
        if not l: continue
        if l[0]=='-':
            p=Point(*map(float,l[1:].strip().split(','))); d=[(g.distance(p),i) for i,g in enumerate(G) if i not in dead]; m=min(d)
            if m[0]<2: dead.add(m[1])
            else: print('rien a supprimer',l,round(m[0],1))
        elif l[0]=='+': add.append('m%d;'%len(add)+l[1:].strip())
        elif l[0]=='P': t,p=l[1:].strip().split(';'); por.append(dict(pts=[list(map(float,q.split(','))) for q in p.split()],type=t))
    open('manu.txt','w').write('\n'.join(add)+'\n'); open('manu_portails.txt','w').write('')
    import subprocess; subprocess.run([sys.executable,'build.py','manu.txt','manu.json'],stderr=subprocess.DEVNULL); M=json.load(open('manu.json'))['murs']; UM=[LineString(m['pts']) for m in M]
    out=[]
    for i,w in enumerate(W):
        if i in dead: continue
        # l'ajout manuel remplace l'auto en doublon
        if w['kind']=='soutenement' and w['h']<.12 and w.get('h2',0)<.95: nb+=1; continue   # talus de fosse
        if w['_'].get('src')=='ombre' and w['confiance']<.5 and dm(MCAR,[tuple(p) for p in w['pts']]).min()<7: nb+=1; continue
        if w['kind']!='soutenement' and dm(MB,[(G[i].interpolate(t,True).x,G[i].interpolate(t,True).y) for t in (.2,.5,.8)]).max()<.3: nb+=1; continue
        if len(w['pts'])>4 and turn(w['pts'])>.3 and w['kind']!='haie': nz+=1; continue
        g=G[i]; c=sum(g.intersection(u.buffer(1.)).length for u in UM if u.distance(g)<1)
        if c>.6*g.length: continue
        out.append(w)
    json.dump(dict(murs=out+M,portails=por),open('reste.json','w')); print('regles',nb,'zigzags',nz,'suppr',len(dead),'ajouts',len(M),'->',len(out)+len(M))
