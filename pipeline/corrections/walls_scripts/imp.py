from auto import *; from measure import meas
T={'mur NO courbe':[(127.5,-811),(124.5,-810),(123.7,-801),(126,-797),(132,-792)],'mur SO courbe':[(113,-795),(117,-795),(122,-793),(126,-789)],'mur+haie centre':[(143.5,-783.5),(155,-779)],'mur-haie allee':[(159,-781),(170,-793)],'mur E':[(160,-777),(155,-773),(152.5,-772.5),(149.5,-767.5),(152,-753)],'cloture allee':[(144.6,-790),(144,-784)],'grillage S':[(131,-782),(108.5,-758)],'grillage SO':[(107,-757),(97,-771)]}
A=[LineString(a['pts']) for a in json.load(open('aall.json'))]; U=unary_union([a.buffer(1) for a in A]); a=b=0
for k,p in T.items():
    l=LineString(p); c=l.intersection(U).length; a+=c;b+=l.length; q=snap(np.array(p,float),'mur',.5); m=meas(q,'mur'); print(f"{k:16s} L{l.length:5.1f} rappel {c/l.length:.2f} h {m['h']:.2f} h2 {m['h2']:.2f} hm {m['hm']:.2f}")
print('rappel impasse %.2f'%(a/b))
