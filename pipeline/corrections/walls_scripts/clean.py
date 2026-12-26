"""all.json -> nettoie : batiments, chaussees, doublons"""
import collections
from auto import *
A=json.load(open('all.json')); RC=[(LineString([(p[0],p[2]) for p in r['pts']]),r) for r in RD if r['car'] and r['nature'] in('Route à 1 chaussée','Rond-point') and not r['bridge']]; RT2=STRtree([x[0] for x in RC]); out=[]; nb=nr=nd=0
def cut(w,l,parts):
    o=[]
    for p in parts:
        v=dict(w); 
        if 'ysommet' in w:
            P0=np.array(w['pts']); s=np.r_[0,np.cumsum(np.hypot(*np.diff(P0,axis=0).T))]; v['ysommet']=[round(float(np.interp(l.project(Point(c)),s,w['ysommet'])),2) for c in p.coords]
        v['pts']=[[round(x,2),round(z,2)] for x,z in p.coords]; o.append(v)
    return o
for w in A['murs']:
    l=LineString(w['pts'])
    if w.get('adosse') or w.get('sur_pont'): out.append(w); continue
    r=l; bad=[BLD[i] for i in BT.query(l) if BLD[i].intersects(l)]; ib=sum(l.intersection(b.buffer(-.25)).length for b in bad)
    if ib>.3: r=r.difference(unary_union([b.buffer(-.05) for b in bad])); nb+=1
    for i in RT2.query(l):
        if RC[i][0].intersects(r): r=r.difference(RC[i][0].buffer((RC[i][1]['width'] or 4)/2+.6)); nr+=1
    if r is l: out.append(w); continue
    pa=[p for p in getattr(r,'geoms',[r]) if p.geom_type=='LineString' and p.length>=2]
    out+=cut(w,l,pa)
G=[LineString(w['pts']) for w in out]; T=STRtree(G); dead=set()
rank=lambda i:(not str(out[i]['id']).startswith('a'),out[i]['confiance'],G[i].length)
for i in range(len(G)):
    for j in T.query(G[i].buffer(.7)):
        if j<=i or i in dead or j in dead: continue
        a,b=(i,j) if rank(i)<rank(j) else (j,i)          # a = le moins sur
        o=G[a].intersection(G[b].buffer(.7)).length
        if o>1.2 and o>.3*min(G[a].length,G[b].length) and not str(out[a]['id']).startswith(('pont','bd','eg')) :
            r=G[a].difference(G[b].buffer(.7)); r=max(getattr(r,'geoms',[r]),key=lambda q:q.length) if not r.is_empty else r; nd+=1
            if r.is_empty or r.length<2: dead.add(a)
            else: out[a]=cut(out[a],G[a],[r])[0]; G[a]=LineString(out[a]['pts'])
out=[w for i,w in enumerate(out) if i not in dead]; seen=collections.Counter()
for w in out: 
    seen[w['id']]+=1
    if seen[w['id']]>1: w['id']=f"{w['id']}_{seen[w['id']]}"
A['murs']=out; json.dump(A,open('all.json','w')); print('bat',nb,'route',nr,'doublons',nd,'->',len(out))
