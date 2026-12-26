import sys, json, src_centre, zones1, zones2, zones3, av6, os
from lib import *
r=src_centre.r; AX=av6.AX; CH=[c['nature'] for c in strip.C]
TOUT=box(-999.5,-999.5,999.5,999.5); IMP=shapely.Point(141,-782).buffer(35)
BIC={95,114,88,62,96,89,49,140,139,144,193,195,196,174,45,52,47,76,94,148,37,60,80,72,113,121}                # chemins en enduit superficiel
GRAV={i for i,c in enumerate(strip.C) if c['nature'].startswith('Route emp')}|{83,103,150,161}
for k,(a,b) in AX.items():
    i=int(str(k).rstrip('b')); 
    if i in av6.PRIVE or i in av6.ABSENTES: continue
    if i==129: continue                                                                                              # impasse deja traitee
    m,t=('gravier','beige') if i in GRAV else ('bicouche','gris_clair') if i in BIC and str(k)!='37' else ('enrobe','noir' if i in(93,101) else 'rose' if i==112 else 'gris')
    r.rib(i,a,b,m,t,cad=i in av6.CAD)
    if i in BIC|GRAV and strip.C[i]['L']>30: r.no([tuple(p) for p in sd(i,f'0 0, {strip.C[i]["L"]-1} 0',8)],'accotement en herbe, sans trottoir')
# chemins et sentiers non revetus : bande nominale recalee a l'oeil sur la trace visible
SENT={}
if os.path.exists('trottoirs_av.py'): import trottoirs_av; trottoirs_av.zone(r,SENT)
zones1.zone(r); zones2.zone(r); zones3.zone(r)
BASSE={('bicouche','gris_clair'),('gravier','beige'),('enrobe','noir'),('enrobe','rose'),('bicouche','beige')}
r.C=[c for c in r.C if (c[1],c[2]) in BASSE]+[c for c in r.C if (c[1],c[2]) not in BASSE]            # les voies secondaires s'arretent au bord des principales
# carrefours : comble les jours entre deux troncons (noeuds du reseau), hors ilots
def joints():
    C=shapely.union_all([P2(g) for g,m,t,c in r.C if not c],grid_size=.001); N=[]
    for c in strip.C[:strip.NC]:
        if c['nature'].startswith('Route'): N+=[shapely.Point(c['line'][0]).buffer(14),shapely.Point(c['line'][-1]).buffer(14)]
    N=unary_union(N); F=C.buffer(1.8).buffer(-1.8).difference(C).intersection(N).difference(unary_union([h.buffer(.3) for h in r.hole]))
    HH=unary_union(r.hole).buffer(.05); F=unary_union([F]+[Polygon(h).difference(HH) for p in polys(C.buffer(.02)) for h in p.interiors if Polygon(h).area<60 and Polygon(h).difference(HH).buffer(-.15).area<25])
    r.C.insert(0,(P2(F).intersection(E0.buffer(1.5)).buffer(.05),'enrobe','gris',False)); return F.area
if __name__=='__main__':
    import fin; q=np.array(fin.STAT); print('recalage : %.0f m de bords, %.0f m nets, correction moyenne %.3f m'%(q[:,0].sum(),q[:,2].sum(),q[:,1].sum()/q[:,2].sum()))
    print('joints',round(joints()))
    for L in (r.S,r.M,r.N,r.G): L[:]=[e for e in L if LineString(e['pts']).centroid.distance(IMP)>0]
    o=r.build((-999.5,-999.5,999.5,999.5),BATI.union(IMP)); f='tout.json'; o['piscines']=zones3.piscines(); json.dump(o,open(f,'w')); print({k:len(v) for k,v in o.items()})
