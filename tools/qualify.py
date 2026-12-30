"""Run the private, synthetic Windows tests on already built artifacts.
Requires the scratch layout in docs/desktop.md and an isolated Ubuntu WSL distribution.
"""
from pathlib import Path as P
import subprocess as sp,sys,os,shutil,hashlib,json,uuid
w=P('D:/Postral-work')
cli=w/'target/release/postral.exe'
def sha(path):return hashlib.sha256(P(path).read_bytes()).hexdigest()
def run(*args,log=None,env=None,cwd=None):
 print('Running',*args,flush=True)
 p=sp.run(list(map(str,args)),env=env,cwd=cwd,stdout=sp.PIPE,stderr=sp.STDOUT,timeout=360)
 print(p.stdout.decode('utf8','replace')[-750:],flush=True)
 p.check_returncode()
 if log:P('evidence',log).write_bytes(p.stdout)
 return p.stdout
def node(*args,**kw):return run('node',*args,**kw)
def py(*args,**kw):return run(sys.executable,'-B','-X','utf8',*args,**kw)
def wsl(*args,**kw):return run('wsl.exe','-d','Ubuntu','--',*args,**kw)
def pg():
 uid=uuid.uuid4().hex
 on_disk=w/('export-'+uid+'.json')
 schema='/mnt/d/Postral-work/schema.sql'
 dest='/mnt/d/Postral-work/'+on_disk.name
 script='/mnt/d/Postral/tools/pg-fixture.sh'
 wsl('bash',script,schema,dest,log='P08/pg.txt')
 before=sha(on_disk)
 try:wsl('bash',script,schema,dest)
 except sp.CalledProcessError as e:
  assert e.returncode==2 and b'Use a fresh export file.' in e.stdout
 else:raise RuntimeError('existing export accepted')
 assert sha(on_disk)==before
 P('evidence/P08/no-clobber.json').write_text(json.dumps({'rejected':True,'before':before,'after':sha(on_disk)},indent=2))
 py('tools/test-import.py',on_disk,cli)
def desktop():
 node('tools/desktop-package.cjs')
 dest='unpack-'+uuid.uuid4().hex
 exe=w/dest/'postral-desktop.exe'
 log=wsl('/mnt/d/Postral-work/installer-tools/extract/usr/lib/7zip/7z','x','/mnt/d/Postral-work/desktop/Postral-0.1.0-x64-setup.exe','-o/mnt/d/Postral-work/'+dest)
 assert sha(exe)==sha(w/'target/debug/postral-desktop.exe')
 P('evidence/P11/extract.txt').write_bytes(log+b'\n'+sha(exe).encode()+b'  postral-desktop.exe\n')
 node('tools/desktop-check.cjs',exe)
 (w/'last-unpack.txt').write_text(dest)
def server():
 node('--test','--test-reporter=tap','tests/loopback.cjs',env={**os.environ,'POSTRAL_TEST_BROWSER':'1','POSTRAL_PLAYWRIGHT':str(w/'node_modules/playwright'),'CARGO_TARGET_DIR':str(w/'target')},cwd='server',log='P12/loopback.tap')
def web():
 P('evidence/P18').mkdir(parents=True,exist_ok=True)
 node('prototype/journey.cjs')
 shutil.copyfile(w/'ui/screens/report.json','evidence/P18/browser.json')
 node('tools/check-locales.cjs')
def identity():
 py('tools/identity_test.py','-v',log='P03/identity-tests.txt')
 py('tools/identity_scan.py',log='P03/scan.json')
 node('tools/identity_syntax.cjs',log='P03/syntax.txt')
def client():
 node('tools/differential.cjs',cli)
 node('--experimental-strip-types','tools/test-agents.mjs',cli,env={**os.environ,'POSTRAL_FFMPEG_DIR':str(P(shutil.which('ffmpeg')).parent)},log='P17/release.txt')
 node('extensions/local-draft/test.cjs',cli,log='P17-extension/final.txt')
def bench():py('tools/bench.py',cli)
def soak():py('tools/soak.py',cli)
actions={f.__name__:f for f in [identity,pg,client,desktop,server,web,bench,soak]}
for name in sys.argv[1:] or actions:actions[name]()
