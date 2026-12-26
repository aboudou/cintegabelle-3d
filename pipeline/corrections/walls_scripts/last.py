import collections
from shad import *; from shapely.geometry import LineString
A=json.load(open('all.json')); n=collections.Counter(); out=[]
for w in A['murs']:
    if w['id'][0]=='a' and w['kind'] in('mur','muret'):
        q,X,d,k=dens(w['pts'],.4); N=np.c_[-d[:,1],d[:,0]]; lo=X.min(0)-2; hi=X.max(0)+2; key=tuple(np.floor(lo*20)/20)+tuple(np.ceil(hi*20)/20); im=pcrs(*key).astype(float); g=[]
        for t in np.arange(-.3,.31,.1):
            Y=X+N*t; j=((Y[:,0]-key[0])/.05).astype(int).clip(0,im.shape[1]-1); i=((Y[:,1]-key[1])/.05).astype(int).clip(0,im.shape[0]-1); c=im[i,j]; g.append(c[:,1]-np.maximum(c[:,0],c[:,2]))
        gf=np.mean(np.array(g)>5); L=LineString(w['pts']).length
        if w['h']<.35 and (w['confiance']<.7 or gf>.45) : n['bas_retire']+=L; continue
        if gf>.55 and w['h']>.7: w['kind']='haie'; w['couvertine']=False; w['matiere']='inconnu'; w['ep']=.9; w.pop('h2',None); n['mur->haie']+=L
        elif gf>.55: n['muret_herbe']+=L; continue
    out.append(w)
A['murs']=out
# supprimer : ne garder que ce qui reste justifie apres filtrage
G=[LineString(w['pts']) for w in out]; T=STRtree(G); S_=[]
for s in A['supprimer']:
    l=LineString(s['pts'])
    if s['raison'].startswith(('double','c est')):
        c=sum(any(G[k].distance(p)<2 for k in T.query(p.buffer(2))) for p in (l.interpolate(t,True) for t in np.linspace(.02,.98,25)))/25
        if c<.5: n['suppr_annule']+=1; continue
        s['couvert']=round(c,2)
    S_.append(s)
A['supprimer']=S_; json.dump(A,open('final.json','w')); print({k:round(v) for k,v in n.items()},len(out),len(S_))
json.dump(dict(murs=[w for w in out if w['id'][0]!='a' and not(w['id'][0]=='m' and w['id'][1:].isdigit()) and w['id'] not in('passerelle','pont_n2')],portails=json.load(open('centre_raw.json'))['portails']),open('centre_final.json','w'))
