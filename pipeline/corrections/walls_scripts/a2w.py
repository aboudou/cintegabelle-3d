import json,sys
A=json.load(open(sys.argv[1])); K=dict(W='mur',H='haie',S='soutenement')
json.dump(dict(murs=[dict(id=i,pts=a['pts'],h=max(a['top'],0),h2=a['top']+a['step'] if a['step']>.3 else None,kind=K[a['cl']]) for i,a in enumerate(A)],portails=[]),open(sys.argv[2],'w'))
