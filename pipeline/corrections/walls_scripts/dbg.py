import sys; from auto import *
C=[c for c in json.load(open('call.json')) if len(c['pts'])>1]; W={w['id']:w for w in json.load(open('centre_raw.json'))['murs']}
G=[LineString(c['pts']) for c in C]; T=STRtree(G)
for n in sys.argv[1:]:
    l=LineString(W[n]['pts']); print('##',n,W[n]['kind'],round(l.length))
    for i in T.query(l.buffer(1)):
        o=G[i].intersection(l.buffer(1)).length
        if o>1.5:
            R=one(C[i]); q,X,d,k,F=feats(snap(np.array(C[i]['pts']),'haie' if C[i]['t']=='h' else 'mur',.4)); 
            print(' ',C[i]['t'],'L%.1f'%G[i].length,'ov%.1f'%o,''.join(cls(f) for f in F),[(r['cl'],round(r['L'],1),'par%.1f'%r['par'],'fr%.2f'%r['frac'],'ts%.2f'%r['tstd'],'rd%.0f b%.0f'%(r['road'],r['bat']),keep(r)) for r in R], [(int(f['nc']),int(f['ns']),round(f['w'],1)) for f in F if f][:6])
