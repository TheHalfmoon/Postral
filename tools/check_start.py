from pathlib import Path
import json,hashlib,subprocess as sp,sys
def read(p):return json.loads(Path(p).read_text(encoding='utf-8-sig'))
def check():
 d=Path('docs/master-plan-v1')
 s=read(d/'sources.json')[0]
 assert s['revision']=='fac8de3eda2c79babfba1e962f0e4730479120e7'
 assert sp.check_output(['git','rev-parse','postral-plan-public-v1~1^{tree}'],text=True).strip()=='6f77abbb596cc4581063bd4926987b94f358d8b0'
 t=read(d/'tree.json');assert len(t)==1115
 c='libraries/helpers/src/utils/count.length.ts'
 h=next(x[2] for x in t if x[0]==c)
 assert h==hashlib.sha256(Path('prototype/count.length.ts').read_bytes()).hexdigest()
 assert read('evidence/P00/fixture.json')==dict(sha256=h,equal=True,tests=6)
 assert 'claim=1 duplicate=0 bleed=0 held=1' in Path('evidence/P00/probe.txt').read_text(encoding='utf8')
 assert (d/'Plan.md').read_text('utf8').splitlines().count('## Detailed Implementation Plan')==1
 sp.run([sys.executable,'-B','tools/plan.py'],check=True)
 a=read(d/'register.json')
 assert len(a['orders'])==26 and len(a['layers'])==11
 assert sum(len(r['requirements']) for r in a['orders'])==len(a['requirements'])
 assert all(r['source'] for r in a['requirements'])
 print('P01 inventory and P02a helper and storage evidence verified. No P02b or production assertion.')
if __name__=='__main__':check()
