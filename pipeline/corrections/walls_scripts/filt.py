import json,collections,numpy as np
A=json.load(open('all.json')); o=[]; n=collections.Counter()
for w in A['murs']:
    if str(w['id'])[0]!='a': o.append(w); continue
    c,k=w['confiance'],w['kind']; r,g,b=[int(w['teinte'][i:i+2],16) for i in(1,3,5)]; grn=g-max(r,b); L=sum(np.hypot(*np.diff(np.array(w['pts']),axis=0).T))
    bad=(k=='soutenement' and c<.7) or c<.5 or (k in('haie','mur_haie') and c<.68) or (k in('mur','muret') and grn>4 and c<.75) or (k=='haie' and L<4 and c<.8) or (k=='soutenement' and grn>5 and c<.8)
    if bad: n[k]+=L
    else: o.append(w)
A['murs']=o; json.dump(A,open('all.json','w')); print(len(o),{k:round(v) for k,v in n.items()})
