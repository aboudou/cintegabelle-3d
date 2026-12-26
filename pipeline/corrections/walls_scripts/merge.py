import collections
"""centre + reste -> walls.json, portails auto, pont, liste supprimer"""
from auto import *; import copy
C=json.load(open('centre_raw.json')); W=json.load(open('reste.json')); IMP=Point(141,-782).buffer(35); CX=box(-160,-260,120,120)
cen=[w for w in C['murs'] if w['id'] not in('pont_n','pont_s','passerelle')]; M=cen[:]; CG=[LineString(w['pts']) for w in cen]
for w in W['murs']:
    l=LineString(w['pts']); 
    if IMP.contains(l.centroid) or l.intersection(IMP).length>.6*l.length: continue
    c=sum(l.intersection(g.buffer(1.2)).length for g in CG if g.distance(l)<1.2)
    if c>.45*l.length: continue
    if CX.contains(l.centroid) : continue
    if c>0: 
        r=l
        for g in CG:
            if g.distance(l)<1.2: r=r.difference(g.buffer(1.2))
        r=max(getattr(r,'geoms',[r]),key=lambda q:q.length)
        if r.length<l.length*.95:
            if r.length<2: continue
            w=dict(w); w.pop('ysommet',None); w['pts']=[[round(x,2),round(z,2)] for x,z in r.coords]
    M.append(w)
# parapets du pont : altitude du tablier (classe 17)
def deck(P_):
    o=[]
    for x,z in P_:
        p=pts(x-3,z-3,x+3,z+3); d=p['y'][p['c']==17]; g=p['y'][(p['c']==2)]; o.append(float(np.median(d)) if len(d)>4 else float(np.percentile(g,90)) if len(g) else np.nan)
    return o
def line(P_,n=12): l=LineString(P_); return [tuple(l.interpolate(t,True).coords[0]) for t in np.linspace(0,1,n)]
for i,(P_,k,mat,h,ep,t) in dict(pont_n=([(39.6,104.9),(137,188.9),(149.8,200)],'muret','brique',1.05,.35,'#a2938b'),pont_n2=([(149.8,200),(154.5,204.6),(157.5,206.2),(160,207)],'muret','brique',1.05,.35,'#a2806f'),pont_s=([(34.6,110),(157.3,216.2)],'muret','brique',1.05,.35,'#a59793'),passerelle=([(33.2,111.6),(155.6,217.4)],'cloture_rigide','inconnu',1.1,.05,'#999491')).items():
    Q=line(P_) if len(P_)<4 else P_; y=np.array(deck(Q)); g=np.isfinite(y); y=np.interp(np.arange(len(y)),np.where(g)[0],y[g]); print(i,np.round(y,1))
    M.append(dict(id=i,pts=[[round(a,2),round(b,2)] for a,b in Q],h=h,kind=k,matiere=mat,couvertine=k=='muret',ep=ep,teinte=t,confiance=.85,ysommet=[round(float(v)+h,2) for v in y],sur_pont=True))
for w in M:
    w['h']=round(min(w['h'],3.5),2)
    if w.get('h2') and w['h2']>7: w['h2']=7.
# portails : trouees entre bouts de murs le long d'une voie
G=[LineString(w['pts']) for w in M]; T=STRtree(G); por=copy.deepcopy(C['portails']+W['portails']); PG=[LineString(p['pts']) for p in por]
E=[]
for i,w in enumerate(M):
    if w['kind']=='haie' or str(w['id']).startswith('pont') or w['id']=='passerelle': continue
    p=np.array(w['pts'],float)
    for e,(a,b) in enumerate(((p[0],p[1]),(p[-1],p[-2]))): t=a-b; E.append((i,e,a,t/max(np.hypot(*t),1e-6)))
from scipy.spatial import cKDTree
K=cKDTree([x[2] for x in E]); used=set(); n0=len(por)
for x,y in sorted(K.query_pairs(6.),key=lambda q:np.hypot(*(E[q[0]][2]-E[q[1]][2]))):
    i,j=E[x][0],E[y][0]; a,b=E[x][2],E[y][2]; d=np.hypot(*(a-b))
    if i==j or x in used or y in used or d<.9 or 1.8<d<2.5: continue
    u=(b-a)/d
    if np.dot(u,E[x][3])<.8 or np.dot(-u,E[y][3])<.8: continue      # aligne avec les deux murs
    m=(a+b)/2; l=LineString([a+u*.15,b-u*.15])
    if dm(MR,[m])[0]>11 or dm(MB,[m])[0]<.8 or any(G[k].distance(l)<.1 for k in T.query(l)) or any(g.distance(l)<1.5 for g in PG): continue
    used|={x,y}; por.append(dict(pts=[[round(float(v),2) for v in a],[round(float(v),2) for v in b]],type='portail' if d>=2.5 else 'portillon',auto=True)); PG.append(l)
print('portails',n0,'+',len(por)-n0,collections.Counter(p['type'] for p in por))
# couches affichees aujourd'hui
D_=P+'/public/data/'; osm=json.load(open(D_+'osm.json')); hd=json.load(open(D_+'vegetation_hedges.json')); sup=[]
UW=STRtree(G); 
def cover(l,b=1.6): return sum(1 for t in np.linspace(.02,.98,25) if any(G[k].distance(l.interpolate(t,True))<b for k in UW.query(l.interpolate(t,True).buffer(b))))/25
def ev(P_):
    F=[f for f in feats(P_,1.,.8)[4] if f]; return np.mean([(f['top']>.35 and f['n']>=3) or f['s1']>.4 or f['nw']>=3 for f in F]) if F else 0
for n,e in enumerate(osm):
    b=e['tags'].get('barrier')
    if e['t']=='w' and b in('wall','fence','retaining_wall') and max(abs(np.array(e['pts'])).ravel())<999:
        l=LineString(e['pts']); c=cover(l); v=ev(e['pts']); r='double un mur releve' if c>.5 else 'rien au nuage ni au PCRS' if v<.35 else None
        print('osm',n,b,round(l.length),'couvert %.2f preuve %.2f'%(c,v),r or 'garder')
        if r: sup.append(dict(source='osm.json',index=n,barrier=b,raison=r,pts=e['pts']))
Hs=collections.Counter()
for n,h in enumerate(hd):
    p=[(h['p'][i],h['p'][i+1]) for i in range(0,len(h['p']),3)]; l=LineString(p); 
    if max(abs(np.array(p)).ravel())>998 or l.length<2: continue
    c=cover(l,2.); F=[f for f in feats(p,1.,.8)[4] if f]; v=np.mean([f['top']>.5 or f['n']>=5 for f in F]) if F else 1
    hw=np.mean([M[k]['kind'] in('haie','mur_haie') for k in UW.query(l.buffer(2)) if G[k].distance(l)<2] or [0]); r=None
    if v<.3: r='pas de haie (nuage 2022)'
    elif c>.55 and hw>=.5: r='double une haie relevee'
    elif c>.6: r='c est un mur ou une cloture'
    Hs[r]+=l.length
    if r: sup.append(dict(source='vegetation_hedges.json',index=n,raison=r,pts=[[round(a,1),round(b,1)] for a,b in p]))
print('haies affichees',{k:round(v) for k,v in Hs.items()})
seen={}
for i,w in enumerate(M): w['id']=str(w['id']) if isinstance(w['id'],str) else f"a{i}"
json.dump(dict(murs=M,portails=por,supprimer=sup),open('all.json','w')); print(len(M),'murs')
