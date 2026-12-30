"""Recheck archived checksums and HTML bindings. Run from the committed Postral checkout."""
from pathlib import Path as P
import json,hashlib,sys,subprocess as sp,zipfile
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
out=P(sys.argv[1]).resolve()
manifest=json.loads((out/'Postral-Manifest.json').read_text('utf8'))
assert manifest['commit']==sp.check_output(['git','rev-parse','HEAD'],text=True).strip()
assert not sp.check_output(['git','status','--porcelain'])
names=set()
for row in (out/'SHA256SUMS.txt').read_text('utf8').splitlines():
 digest,name=row.split('  ',1)
 assert name==P(name).name and name not in names
 assert digest==sha(out/name),name
 names.add(name)
assert names==set(manifest['artifacts'])|{'Postral-Manifest.json'}
assert names|{'SHA256SUMS.txt'}=={p.name for p in out.iterdir()}
for name,info in manifest['artifacts'].items():
 assert info['sha256']==sha(out/name)
 assert info['bytes']==(out/name).stat().st_size
assert sha(out/'Postral-Studio.html')==sha(P('prototype/index.html'))
assert sha(out/'Postral-Engineering-Report.md')==sha(P('docs/founder-report.md'))
assert sha(out/'Postral-Master-Plan.md')==sha(P('docs/master-plan-v1/Plan.md'))
with zipfile.ZipFile(out/'Postral-Source.zip') as src:
 assert len(src.infolist())==manifest['archived_blobs']
 for p in ['LICENSE','README.md','docs/master-plan-v1/register.json','docs/master-plan-v1/dashboard.html','docs/master-plan-v1/qualification.json','docs/founder-report.md','evidence/P24/binaries.json','evidence/P24/sbom.cdx.json','tools/identity_transform.py','native/Cargo.lock','server/Cargo.lock','pnpm-lock.yaml','tools/handoff.py']:
  assert src.read('Postral/'+p)==P(p).read_bytes(),p
sp.run(['node','tools/check-dashboard.cjs',str(out/'Postral-Dashboard.html')],check=True)
print('Verified',len(names),'digests, all handoff files, and dashboard navigation at',manifest['commit'])
