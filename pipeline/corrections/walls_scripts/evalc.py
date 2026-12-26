"""rappel/precision de auto contre la saisie manuelle du centre"""
import sys; from lib import *; from shapely.geometry import LineString, box; from shapely.ops import unary_union
W=json.load(open('centre_raw.json'))['murs']; A=json.load(open(sys.argv[1])); tol=.8; Z=box(-155,-255,45,115)
T=[LineString(w['pts']).intersection(Z) for w in W]; G=[LineString(a['pts']).intersection(Z) for a in A]; UA=unary_union([g.buffer(tol) for g in G]); UT=unary_union([t.buffer(tol) for t in T])
r=sum(t.intersection(UA).length for t in T)/sum(t.length for t in T); p=sum(g.intersection(UT).length for g in G)/sum(g.length for g in G); print('rappel %.2f precision %.2f'%(r,p))
import collections; m=[(w['id'],w['kind'],round(w['h'],1),round(t.length),round(t.intersection(UA).length/t.length,2)) for w,t in zip(W,T) if t.length>3 and t.intersection(UA).length/t.length<.5]; print('manques',m)
for c in 'WHS': g=[x for x,a in zip(G,A) if a['cl']==c]; print(c,round(sum(x.length for x in g)),'prec %.2f'%(sum(x.intersection(UT).length for x in g)/max(1,sum(x.length for x in g))))
