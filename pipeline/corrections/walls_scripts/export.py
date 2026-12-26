import sys; from lib import *
W=json.load(open(sys.argv[1])); ex=(sys.argv[3:] and True)
for w in W['murs']: w.pop('_',None)
o=dict(murs=W['murs'],portails=W['portails']); 
if 'supprimer' in W: o['supprimer']=W['supprimer']
s='{"murs":[\n'+',\n'.join(json.dumps(w,separators=(',',':'),ensure_ascii=False) for w in o['murs'])+'\n],"portails":[\n'+',\n'.join(json.dumps(w,separators=(',',':')) for w in o['portails'])+'\n]'+(',"supprimer":'+json.dumps(o['supprimer'],ensure_ascii=False) if 'supprimer' in o else '')+'}\n'
json.loads(s); open(P+'/pipeline/corrections/'+sys.argv[2],'w').write(s)
