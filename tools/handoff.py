"""Create a private handoff in a fresh folder. Use a clean committed tree."""
from pathlib import Path as P
from zipfile import ZipFile,ZIP_DEFLATED
import json,sys,tempfile,shutil,subprocess as sp,hashlib,os,tarfile
root=P.cwd()
w=P(sys.argv[1]).resolve();out=P(sys.argv[2]).resolve()
if out.exists() and any(out.iterdir()):raise SystemExit('Choose an empty output directory')
out.mkdir(parents=True,exist_ok=True)
def git(*args):return sp.check_output(['git',*args])
def digest(data):return hashlib.sha256(data).hexdigest()
def sha(path):return digest(P(path).read_bytes())
assert not git('status','--porcelain').strip()
head=git('rev-parse','HEAD').decode().strip()
assert head==git('rev-parse','refs/heads/main').decode().strip()
proof=json.loads(P('evidence/P24/binaries.json').read_text())
version=json.loads(P('native/tauri.conf.json').read_text('utf8'))['version']
paths=[w/'target/debug/postral-desktop.exe',w/'target/release/postral.exe',w/'target/debug/postral-personal.exe',w/f'desktop/Postral-{version}-x64-setup.exe',w/'Postral-Draft.zip',P('prototype/index.html')]
if paths[3].name not in proof:
 raise SystemExit(f'Missing verified installer evidence for {paths[3].name} in evidence/P24/binaries.json')
for p in paths:assert proof[p.name]['sha256']==sha(p),p
for p in paths[3:5]:shutil.copyfile(p,out/p.name)
shutil.copyfile(paths[-1],out/'Postral-Studio.html')
for d in ['docs/founder-report.md','docs/master-plan-v1/dashboard.html','docs/master-plan-v1/Plan.md']:
 target={'founder-report.md':'Postral-Engineering-Report.md','dashboard.html':'Postral-Dashboard.html','Plan.md':'Postral-Master-Plan.md'}[P(d).name]
 s=P(d).read_text('utf8')
 if d.endswith('.html'):
  assert '"base":"../../"' in s
  s=s.replace('"base":"../../"','"base":"'+root.as_uri()+'/"',1)
 if d.endswith('.html'):(out/target).write_text(s,encoding='utf8',newline='\n')
 else:shutil.copyfile(d,out/target)
name='Postral-Windows-x64.zip'
with ZipFile(out/name,'x',compression=ZIP_DEFLATED,compresslevel=6) as z:
 for p in paths[:3]:z.write(p,'Postral/'+p.name)
 for f in ['LICENSE','prototype/NOTICES.txt','docs/desktop.md','docs/personal-server.md','docs/local-api.md','docs/migration-and-operations.md','docs/founder-report.md','evidence/P24/binaries.json','evidence/P24/sbom.cdx.json','extensions/local-draft/README.md','packages/local-sdk/index.ts','packages/local-sdk/package.json','packages/local-sdk/tsconfig.json']:
  z.write(f,'Postral/'+f)
 z.write('docs/start-here.txt','Postral/START-HERE.txt')
 z.writestr('Postral/REVISION.txt',head+'\n')
with ZipFile(out/name) as z,tempfile.TemporaryDirectory(dir=w) as t:
 assert z.testzip() is None
 z.extractall(t)
 for p in paths[:3]:assert sha(P(t)/'Postral'/p.name)==sha(p)
 exe=P(t)/'Postral/postral.exe'
 cmd=[exe,'--db',P(t)/'new.db']
 env={k:v for k,v in os.environ.items() if k.upper() in ('SYSTEMROOT','TEMP','TMP','WINDIR','USERPROFILE')}
 env['PATH']=str(P(env['SYSTEMROOT'])/'System32')
 def run(args,body=None):return json.loads(sp.check_output(args,input=json.dumps(body).encode() if body else None,cwd=t,env=env,timeout=40))
 b=run(cmd+['json'],{'op':'brand','name':'Sample'})
 assert run(cmd+['snapshot'])['brands'][0]['id']==b['id']
 saved=P(t)/'saved.db';recovered=P(t)/'restored.db'
 run(cmd+['backup',saved]);run([exe,'restore',saved,recovered])
 assert run([exe,'--db',recovered,'verify'])['brands']==1
with ZipFile(out/paths[4].name) as z:assert z.testzip() is None and 'manifest.json' in z.namelist()
print('Verified private Windows archive and isolated CLI backup and restore',flush=True)
linux=out/'Postral-Linux-x64.tar.gz'
files={p:w/'linux'/p for p in ['postral','postral-personal']}
for p in files.values():
 assert sha(p) in P('evidence/P21/linux.txt').read_text('utf8'),p
files['START-HERE.md']=P('docs/linux.md')
for p in ['LICENSE','prototype/NOTICES.txt','docs/local-api.md','docs/personal-server.md','docs/founder-report.md','evidence/P21/linux.txt','evidence/P21/linux.tap','evidence/P24/sbom.cdx.json']:
 files[p]=P(p)
with tarfile.open(linux,'x:gz') as tar:
 for key,p in files.items():
  meta=tar.gettarinfo(str(p),'Postral/'+key)
  meta.mode=0o755 if key in ['postral','postral-personal'] else 0o644
  with p.open('rb') as f:tar.addfile(meta,f)
with tarfile.open(linux,'r:gz') as tar:
 for key,p in files.items():assert digest(tar.extractfile('Postral/'+key).read())==sha(p)
print('Verified Ubuntu engine and server package',flush=True)
source=out/'Postral-Source.zip'
# Read blobs from the committed tree, including files subject to export-ignore.
lines=git('ls-tree','-rz',head).rstrip(b'\0').split(b'\0')
entries=[]
for line in lines:
 meta,path=line.split(b'\t',1);mode,kind,oid=meta.split()
 assert kind==b'blob'
 entries.append((path.decode('utf8'),oid.decode('ascii')))
with ZipFile(source,'x',compression=ZIP_DEFLATED,compresslevel=5) as z,sp.Popen(['git','cat-file','--batch'],stdin=sp.PIPE,stdout=sp.PIPE) as reader:
 for f,oid in entries:
  reader.stdin.write((oid+'\n').encode('ascii'));reader.stdin.flush()
  actual,kind,size=reader.stdout.readline().split()
  assert actual.decode()==oid and kind==b'blob'
  blob=reader.stdout.read(int(size))
  assert reader.stdout.read(1)==b'\n'
  z.writestr('Postral/'+f,blob)
 reader.stdin.close()
 assert reader.wait()==0
with ZipFile(source) as z:
 assert z.testzip() is None and len(entries)==len(z.infolist())
 for f,oid in entries:
  data=z.read('Postral/'+f)
  assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==oid,f
print('All archived source blobs match',len(entries),flush=True)
bundle=out/'Postral-History.bundle'
git('bundle','create',str(bundle),'refs/heads/main','refs/tags/postral-plan-public-v1')
git('bundle','verify',str(bundle))
with tempfile.TemporaryDirectory(dir=w) as t:
 git('clone','--quiet','--bare','--branch','main',str(bundle),t)
 for ref in ['refs/heads/main','refs/tags/postral-plan-public-v1']:
  assert git('-C',t,'rev-parse',ref)==git('rev-parse',ref)
 git('-C',t,'fsck','--connectivity-only')
report={'commit':head,'planning':git('rev-parse','postral-plan-public-v1^{commit}').decode().strip(),'upstream':'fac8de3eda2c79babfba1e962f0e4730479120e7','referenceTree':git('rev-parse','postral-plan-public-v1~1^{tree}').decode().strip(),'archived_blobs':len(entries),'verified':['source content against Git blob IDs','ZIP and TAR contents and binary hashes','extracted Windows CLI brand, snapshot, backup, restore and verify','offline bundle clone and ref comparison'],'distribution':'private unsigned engineering rehearsal only','artifacts':{p.name:{'bytes':p.stat().st_size,'sha256':sha(p)} for p in sorted(out.iterdir())}}
(out/'Postral-Manifest.json').write_text(json.dumps(report,indent=2)+'\n','utf8')
(out/'SHA256SUMS.txt').write_text(''.join(sha(p)+'  '+p.name+'\n' for p in sorted(out.iterdir()) if p.name!='SHA256SUMS.txt'),'utf8')
print('Archive checks complete',head,len(entries))
