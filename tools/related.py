"""Pin local research snapshots without importing or executing their code."""
from pathlib import Path
import json,subprocess,sys
d=Path('docs/master-plan-v1');rows=json.loads((d/'sources.json').read_text('utf8'))
for p in sorted(Path(sys.argv[1]).iterdir()):
 if not (p/'.git').exists(): continue
 def git(*a):return subprocess.check_output(['git','-C',str(p),*a],text=True,encoding='utf-8').strip()
 row=next(r for r in rows if r['repository']==p.name)
 tree=git('ls-tree','--name-only','HEAD').splitlines()
 row.update(revision=git('rev-parse','HEAD'),status='shallow Git objects acquired for reference, no code imported',components=', '.join(tree[:32]),basis='public repository inspection only')
 if 'LICENSE' in tree:row['license']=git('show','HEAD:LICENSE').splitlines()[0].strip()
 if 'package.json' in tree:
  pkg=json.loads(git('show','HEAD:package.json'));row['dependencies']=', '.join(pkg.get('dependencies',{}))
  print(p.name,pkg.get('name'),pkg.get('license'),list(pkg.get('dependencies',{}))[:8])
 print(p.name,row['license'],row['revision'])
(d/'sources.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
