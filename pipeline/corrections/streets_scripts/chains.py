"""axes -> chaines de rues (memes noms/natures, noeuds de degre 2 fusionnes), decoupees dans [-1000,1000]"""
import json, collections, numpy as np, shapely
from v import P
R=json.load(open(P+'public/data/roads.json')); BOX=shapely.box(-999,-999,999,999)
import sys
PIED=len(sys.argv)>1; SK={'Sentier','Escalier'}
E=[r for r in R if (r['nature'] in SK)==PIED]
deg=collections.Counter()
for r in E: deg[r['a']]+=1; deg[r['b']]+=1
key=lambda r:(r['name'] or '', r['nature'].startswith('Route à'))
used=set(); inc=collections.defaultdict(list)
for i,r in enumerate(E): inc[r['a']].append(i); inc[r['b']].append(i)
xy=lambda r:[(p[0],p[2]) for p in r['pts']]
def ang(u,v): return np.degrees(np.arccos(np.clip(np.dot(u,v)/np.linalg.norm(u)/np.linalg.norm(v),-1,1)))
C=[]
for i,r in enumerate(E):
    if i in used: continue
    used.add(i); line=xy(r); ends=[r['a'],r['b']]; ids=[R.index(r)]
    for side in (1,0):
        while True:
            n=ends[side]; t=np.subtract(line[-1],line[-2]) if side else np.subtract(line[0],line[1]); best=None
            for j in inc[n]:
                if j in used or key(E[j])!=key(r): continue
                q=xy(E[j]); q=q if E[j]['a']==n else q[::-1]; a=ang(t,np.subtract(q[1],q[0]))
                if a<50 and (best is None or a<best[0]): best=(a,j,q)
            if not best: break
            _,j,q=best; used.add(j); ids.append(R.index(E[j])); ends[side]=E[j]['b'] if E[j]['a']==n else E[j]['a']
            line=line+q[1:] if side else q[::-1][:-1]+line
    g=shapely.LineString(line).intersection(BOX)
    for h in getattr(g,'geoms',[g]):
        if h.geom_type=='LineString' and h.length>6: C.append(dict(name=r['name'] or '',nature=r['nature'],w=max([R[k]['width'] or 0 for k in ids]),ids=ids,line=np.round(np.array(h.coords),2).tolist(),L=round(h.length)))
C.sort(key=lambda c:min(np.hypot(p[0]+40,p[1]+60) for p in c['line']))
if __name__=='__main__':
    json.dump(C,open('chains_p.json' if PIED else 'chains.json','w'))
    for i,c in enumerate(C): print(i,c['name'],c['nature'][:14],c['w'],c['L'],[round(v) for v in c['line'][0]],[round(v) for v in c['line'][-1]])
    print(len(C),sum(c['L'] for c in C))
