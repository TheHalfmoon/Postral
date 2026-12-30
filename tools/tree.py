"""Recompute the pinned tree directly from immutable Git objects."""
import json,hashlib,subprocess as sp
from pathlib import Path
sha='fac8de3eda2c79babfba1e962f0e4730479120e7'
def git(*args):return sp.check_output(['git',*args]).decode('utf8').strip()
tree_id='6f77abbb596cc4581063bd4926987b94f358d8b0'
assert git('rev-parse','postral-plan-public-v1~1^{tree}')==tree_id
d=Path('docs/master-plan-v1')
raw=git('ls-tree','-r','-z',tree_id).strip('\0').split('\0')
pairs=[(r.split('\t',1)[0].split()[-1],r.split('\t',1)[1]) for r in raw]
p=sp.Popen(['git','cat-file','--batch'],stdin=sp.PIPE,stdout=sp.PIPE)
tree=[];deps={}
for obj,f in pairs:
 p.stdin.write((obj+'\n').encode());p.stdin.flush()
 oid,kind,length=p.stdout.readline().split()
 assert kind==b'blob' and oid.decode()==obj
 b=p.stdout.read(int(length)); assert len(b)==int(length) and p.stdout.read(1)==b'\n'
 tree.append([f,len(b),hashlib.sha256(b).hexdigest()])
 if f.endswith('package.json'):
  data=json.loads(b)
  deps[f]={k:data[k] for k in ('name','version','license','dependencies','devDependencies','peerDependencies','engines') if k in data}
p.stdin.close();assert p.wait()==0
for n,v in [('tree',tree),('dependencies',deps)]:
 (d/(n+'.json')).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
(d/'tree.sha256').write_text(hashlib.sha256((d/'tree.json').read_bytes()).hexdigest()+'\n')
print(sha,len(tree),len(deps))
