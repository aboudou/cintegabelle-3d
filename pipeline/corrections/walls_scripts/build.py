"""texte de saisie -> json mesure. build.py in.txt out.json"""
import sys; from measure import *; from multiprocessing import Pool
def rd(f):
    o=[]
    for l in open(f):
        l=l.split('#')[0].strip()
        if not l: continue
        a=l.split(';'); o.append((a[0],a[1],a[2],a[3]=='1',float(a[4]),[tuple(map(float,p.split(','))) for p in a[5].split()],a[6] if len(a)>6 else ''))
    return o
def kind0(k,h): return ('mur' if h>=1 else 'muret') if k in('mur','muret','soutenement') else k
def go(a):
    nom,kind,mat,cv,cf,P,opt=a; o=dict(x.split('=') for x in opt.split()) if opt else {}
    Q=np.asarray(P,float) if o.get('snap')=='0' else snap(P,kind); 
    if o.get('snap')!='0' : Q=snap(Q,kind,.2)
    m=meas(Q,kind); c,L=colour(Q); return nom,kind,mat,cv,cf,Q,o,m,c,L,float(np.max(np.hypot(*(Q-np.asarray(P)).T)))
if __name__=='__main__':
    with Pool(12) as p: R=p.map(go,rd(sys.argv[1]),chunksize=2)
    out=[]
    for nom,kind,mat,cv,cf,Q,o,m,c,L,mv in R:
        h,h2=m['h'],m['h2']; F=lambda k,d: float(o[k]) if k in o else d
        h=F('h',h); h2=F('h2',h2); st=h2-h if h2==h2 else 0; k0=kind
        if kind in('mur','muret','soutenement'): 
            kind='soutenement' if (st>.3 and h<.75*st) or (kind=='soutenement' and st>.3) else 'mur' if max(h,h2 if h2==h2 else 0)>=1. else 'muret'
        w=dict(id=nom,pts=[[round(float(a),2),round(float(b),2)] for a,b in Q],h=round(max(h,0.),2),kind=o.get('kind',kind),matiere=mat,couvertine=cv,ep=F('ep',{'haie':.9,'mur_haie':.25,'grillage':.05,'cloture_rigide':.05}.get(kind,.25)),teinte='#%02x%02x%02x'%tuple(int(x) for x in c),confiance=cf)
        if st>.25 and 'haie'!=kind: w['h2']=round(h2,2)
        if kind=='haie' and m['wid']==m['wid']: w['ep']=round(min(max(m['wid'],.5),1.8),2)
        if len(m['top']) and np.isfinite(m['top']).any() and o.get('snap')!='0' and 'h' not in o:
            T=np.array(m['top'],float); g=np.isfinite(T); T=np.interp(np.arange(len(T)),np.where(g)[0],T[g]); T=np.array([np.median(T[max(0,i-2):i+3]) for i in range(len(T))])
            s=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; w['ysommet']=[round(float(v),2) for v in np.interp(s,m['q'],T)]
        if 'hm' in o: w['hm']=float(o['hm'])
        elif kind in('mur_haie','mur_grillage') and m['hm']==m['hm']: w['hm']=round(min(m['hm'],h),2)
        if 'pcrs' in o: w['pcrs_seul']=True; w.pop('h2',None); w['kind']=kind0(kind,h)
        if 'adosse' in o: w['adosse']=True
        if 'sur' in o: w['sur']=o['sur']
        w['_']=dict(sup=round(m['sup'],2),lo=round(m['hlo'],2),hi=round(m['hhi'],2),mv=round(mv,2),lum=round(L)); out.append(w)
    G=[]
    pf=sys.argv[1].replace('.txt','_portails.txt')
    if os.path.exists(pf): G=[dict(pts=[list(map(float,p.split(','))) for p in l.split(';')[1].split()],type=l.split(';')[0]) for l in open(pf) if l.strip()]
    json.dump(dict(murs=out,portails=G),open(sys.argv[2],'w'))
    if len(sys.argv)>3:
        for w in out: print(f"{w['id']:15s}{w['kind']:12s} h{w['h']:5.2f} h2 {w.get('h2','')} hm {w.get('hm','')} {w['_']} {w['teinte']}")
