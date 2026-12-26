"""cands.json -> auto.json (format walls) ; stations classees, troncons, dedoublonnage"""
import sys; from feat import *; import detect as D; from build import rd
from multiprocessing import Pool
from shapely.geometry import LineString, Polygon, Point, box, MultiLineString
from shapely.strtree import STRtree
from shapely.ops import linemerge, unary_union
RD=[r for r in json.load(open(P+'/public/data/roads.json'))]; RL=[LineString([(p[0],p[2]) for p in r['pts']]) for r in RD]; RT=STRtree(RL)
CAR=[i for i,r in enumerate(RD) if r['nature'] in('Route à 1 chaussée','Rond-point')]
PL=[LineString(r) for r in D.PAR]; PT=STRtree(PL)
BT=D.BT; BLD=D.BLD
MB,MP,MR=[np.load(S+f'/{n}.npy',mmap_mode='r') for n in('dbat','dpar','droad')]
def dm(M,X):
    X=np.atleast_2d(X); j=((X[:,0]+1000)*4).astype(int).clip(0,7999); i=((X[:,1]+1000)*4).astype(int).clip(0,7999); return np.asarray(M[i,j],float)/10
def dmin(tree,geo,p,r):
    I=tree.query(p.buffer(r)); return min((geo[i].distance(p) for i in I),default=99.)
def cls(f,weak=False):
    if f is None: return 'N'
    if f.get('bat',9)<.45 or (f.get('bat',9)<1.5 and f['top']>2.1): return 'N'
    if weak and f['nc']>=2 and f['ns']<=1.45*f['nc'] and f['top']>.2: return 'W'
    if weak and f['nw']>=3 and f['nsw']<=.6*f['nw']: return 'W'
    if weak and f['s1']>.27 and f['s1']>.6*f['s2']: return 'S'
    if f['nc']>=3 and f['ns']<=1.45*f['nc'] and f['top']>.25: return 'W'
    if f['nc']>=5 and f['w']<3.5 and f['top']>.45: return 'H'
    if f['s1']>.42 and f['s1']>.68*f['s2']: return 'S'
    return 'N'
def one(c):
    weak=c.get('weak',False)
    P0=np.array(c['pts'],float); L=LineString(P0).length
    if L<2: return []
    try:
        Q=snap(P0,'haie' if c['t']=='h' else 'mur',.4); q,X,d,k,F=feats(Q)
        for f,b in zip(F,dm(MB,X)):
            if f: f['bat']=b
    except Exception as e: return []
    C=[cls(f,weak) for f in F]; n=len(C); dq=q[1]-q[0] if n>1 else L
    # stations vides isolees comblees (<=2), puis regroupement W/H par vote large
    A=[c_!='N' for c_ in C]; i=0
    while i<n:
        if not A[i]:
            j=i
            while j<n and not A[j]: j+=1
            if i>0 and j<n and j-i<=2:
                for m in range(i,j): A[m]=True
            i=j
        else: i+=1
    S=[]
    for i in range(n):
        if not A[i]: S.append('N'); continue
        w=[C[m] for m in range(max(0,i-4),min(n,i+5)) if A[m] and C[m]!='N']; S.append(max('WHS',key=lambda a_:w.count(a_)))
    out=[]; i=0; s=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]
    while i<n:
        j=i
        while j<n and S[j]==S[i]: j+=1
        if S[i]!='N':
            a=q[i]-dq/2; b=q[j-1]+dq/2
            if b-a>=1.5:
                mid=[tuple(p) for p,t in zip(Q,s) if a+.05<t<b-.05]; f=lambda t:(float(np.interp(t,s,Q[:,0])),float(np.interp(t,s,Q[:,1])))
                pts_=[f(a)]+mid+[f(b)]; G=[F[m] for m in range(i,j) if F[m]]; frac=np.mean([C[m]==S[i] for m in range(i,j)]); ev=np.mean([C[m]!='N' for m in range(i,j)])
                l=LineString(pts_); md=l.interpolate(.5,True); pp=[l.interpolate(t,True) for t in (.1,.3,.5,.7,.9)]
                g=lambda k:float(np.median([x[k] for x in G])) if G else 0.
                tp=np.array([x['top'] for x in G if x['nc']>=2]); 
                out.append(dict(cl=S[i],pts=pts_,L=l.length,frac=float(frac),ev=float(ev),top=g('top'),w=g('w'),nc=g('nc'),ns=g('ns'),s1=g('s1'),step=g('step'),rough=g('rough'),mr=g('mr'),tstd=float(np.median(abs(np.diff(tp)))) if len(tp)>1 else 9.,
                   par=float(np.median(dm(MP,[(p.x,p.y) for p in pp]))),road=float(dm(MR,[(md.x,md.y)])[0]),bat=float(dm(MB,[(md.x,md.y)])[0]),src=c['t'],chain=L,tort=tort(pts_),weak=weak))
        i=j
    return out
def tort(p):
    p=np.array(LineString(p).simplify(.15).coords); d=np.diff(p,axis=0); a=np.arctan2(d[:,1],d[:,0]); t=abs((np.diff(a)+np.pi)%(2*np.pi)-np.pi); L=np.hypot(*d.T).sum(); return float(np.where(t<.25,0,t).sum()/max(L,1))
def parclines():
    s=set()
    for r in D.PAR:
        for a,b in zip(r,r[1:]):
            a=(round(a[0],2),round(a[1],2)); b=(round(b[0],2),round(b[1],2))
            if a!=b: s.add((min(a,b),max(a,b)))
    m=linemerge(MultiLineString([list(x) for x in s])); out=[]
    for l in m.geoms:
        p=np.array(l.simplify(.1).coords); cur=[p[0]]
        for i in range(1,len(p)):
            cur.append(p[i])
            if i<len(p)-1:
                u=p[i]-p[i-1];v=p[i+1]-p[i]
                if np.dot(u,v)<.8*np.hypot(*u)*np.hypot(*v): out.append(cur); cur=[p[i]]
        out.append(cur)
    A=[]
    for c in out:
        l=LineString(c)
        if l.length<2.5: continue
        q=[l.interpolate(t,True) for t in np.linspace(.05,.95,8)]; b=dm(MB,[(p.x,p.y) for p in q]); r=dm(MR,[(p.x,p.y) for p in q])
        if (b.min()<22 or r.min()<9) and max(abs(np.array(c)).ravel())<998: A.append(dict(t='p',pts=[tuple(map(float,x)) for x in c],weak=True,s=1))
    return A
def pcl():
    C=[c for c in json.load(open('cp.json'))]; A=[dict(cl='X',pts=c['pts'],L=LineString(c['pts']).length,frac=1.,par=.5,top=0.) for c in C]
    A=[a for a in A if (lambda b,r:b<25 or r<9)(dm(MB,[a['pts'][0]])[0],dm(MR,[a['pts'][0]])[0])]
    return [dict(t='q',pts=[list(map(float,p)) for p in m['pts']],weak=True,s=1) for m in merge(A,2.,.3)]
def raw(C):
    """chaines : dedoublonne les candidats bruts puis raboute"""
    S=unary_union([b.buffer(28) for b in BLD]+[l.buffer(13) for l in RL]); from shapely.prepared import prep; S=prep(S.simplify(1)); A=[]
    for c in C:
        l=LineString(c['pts'])
        if S.intersects(l.centroid): A.append(dict(cl={'m':'W','h':'H','s':'S'}[c['t']],pts=c['pts'],L=l.length,frac=min(c['s'],1.),par=.5,t=c['t'],top=0.,s=c['s']))
    B={}
    for a in A: p=a['pts'][0]; B.setdefault((int(p[0]//200),int(p[1]//200)),[]).append(a)
    with Pool(18) as p: A=sum(p.map(dedupe,B.values(),chunksize=1),[])
    for a in A: a['t0']=a['cl']; a['cl']='X'
    M=merge(A,2.6,.35); return M
def keep(o):
    L=o['L']; near=o['par']<.8
    if o['bat']>=25 and o['road']>14: return False
    if o['tort']>.3 or (o['top']>2.3 and o['tort']>.12): return False
    if o['weak'] and not(o['ev']>.68 and L>=4 and o['tstd']<.3): return False
    if o['road']>=25 and not(near and o['bat']<25): return False
    sm=o['tstd']<.13
    if o['cl']=='W': return o['ev']>.6 and L>=(2.5 if near else 6) and (sm or near and o['tstd']<.3 or L>=8 and o['tstd']<.2) and (o['bat']<30 or L>8)
    if o['cl']=='H': return o['ev']>.7 and (near and L>=4 or L>=7) and o['tstd']<.3
    if o['cl']=='S': return o['ev']>.65 and o['bat']<18 and near and L>=5
def dedupe(A):
    pr={'W':3,'H':1.6,'S':1}; A=sorted(A,key=lambda o:-(pr[o['cl']]*min(o['L'],25)*(.6+.4*o['frac'])*(1.3 if o['par']<.8 else 1)*(.35 if o.get('weak') else 1))); K=[];G=[]
    from shapely import STRtree as ST
    out=[]; cell={}
    for o in A:
        l=LineString(o['pts']); b=l.bounds; ks=[(a,c) for a in range(int(b[0]//20)-0,int(b[2]//20)+1) for c in range(int(b[1]//20),int(b[3]//20)+1)]
        near={i for k in ks for i in cell.get(k,[])}
        r=l
        for i in near:
            if out[i]['g'].distance(r)<.9: r=r.difference(out[i]['g'].buffer(.9 if o['cl']!='W' or out[i]['cl']!='W' else .6))
            if r.is_empty: break
        for p in (getattr(r,'geoms',[r]) if not r.is_empty else []):
            if p.geom_type=='LineString' and p.length>=(2.5 if p.length<o['L']-.1 else 1.5):
                m=dict(o); m['pts']=list(p.coords); m['g']=p; m['L']=p.length; i=len(out); out.append(m); b=p.buffer(1).bounds
                for a in range(int(b[0]//20),int(b[2]//20)+1):
                    for c in range(int(b[1]//20),int(b[3]//20)+1): cell.setdefault((a,c),[]).append(i)
    return out
def absorb(A):
    H=[a for a in A if a['cl']=='H']; HG=[LineString(a['pts']) for a in H]; T=STRtree(HG); out=[]
    for a in A:
        if a['cl']=='W' and a['top']>1.2:
            l=LineString(a['pts']); 
            for i in T.query(l.buffer(1.8)):
                o=l.intersection(HG[i].buffer(1.8)).length
                if o>.6*l.length and a['top']>H[i]['top']-.55: 
                    if l.length>HG[i].length+3: H[i]['drop']=True; a['cl']='H'
                    else: a['drop']=True
                    break
        out.append(a)
    return [a for a in out if not a.get('drop')]
def merge(A,gap=1.6,ang=.35):
    """raboute les troncons de meme classe dont les bouts se touchent"""
    A=[dict(a) for a in A]; ch=True
    while ch:
        ch=False; E=[]
        for i,a in enumerate(A):
            for e in (0,1):
                p=np.array(a['pts']); t=(p[0]-p[1]) if e==0 else (p[-1]-p[-2]); E.append((i,e,p[0] if e==0 else p[-1],t/max(np.hypot(*t),1e-6)))
        from scipy.spatial import cKDTree
        if not E: break
        T=cKDTree([x[2] for x in E]); used=set(); new=[]; dead=set()
        for x,y in sorted(T.query_pairs(gap),key=lambda ab:np.hypot(*(E[ab[0]][2]-E[ab[1]][2]))):
            i,j=E[x][0],E[y][0]
            if i==j or i in used or j in used or A[i]['cl']!=A[j]['cl']: continue
            c=float(np.dot(E[x][3],E[y][3])); d=np.hypot(*(E[x][2]-E[y][2]))
            if c>(-.2 if d<1.2 else -.8): continue
            if abs(A[i]['top']-A[j]['top'])>.7: continue
            a,b=A[i],A[j]; pa=list(a['pts']) if E[x][1]==1 else list(a['pts'])[::-1]; pb=list(b['pts']) if E[y][1]==0 else list(b['pts'])[::-1]
            wa,wb=a['L'],b['L']; m={k:((a[k]*wa+b[k]*wb)/(wa+wb) if isinstance(a[k],float) else a[k]) for k in a if k not in('pts','g')}
            if d<.5: pb[0]=tuple((np.array(pa[-1])+pb[0])/2); pa=pa[:-1]
            m['pts']=pa+pb; m['L']=LineString(m['pts']).length; used|={i,j}; new.append(m); ch=True
        A=[a for i,a in enumerate(A) if i not in used]+new
    return A
def simp(o):
    l=LineString(o['pts']).simplify(.22); o['pts']=[(round(x,2),round(z,2)) for x,z in l.coords]; return o
if __name__=='__main__':
    C=json.load(open(sys.argv[1])); C=[c for c in C if len(c['pts'])>1]
    C=raw(C); print('chaines',len(C)); json.dump([dict(t=c['t'],pts=[list(map(float,p)) for p in c['pts']],s=1) for c in C],open('chains.json','w'))
    with Pool(18) as p: A=sum(p.map(one,C+parclines()+pcl(),chunksize=30),[])
    json.dump(A,open('trons.json','w'))
    print('troncons',len(A)); A=[a for a in A if keep(a)]; print('gardes',len(A)); A=dedupe(A); A=[a for a in A if a['L']>=2]; A=absorb(merge(A)); 
    A=[simp(a) for a in A if a['L']>=(3 if a['par']<.8 else 4)]
    for a in A: a.pop('g',None)
    json.dump(A,open(sys.argv[2],'w')); import collections; L=collections.Counter()
    for a in A: L[a['cl']]+=a['L']
    print(len(A),dict(L))
