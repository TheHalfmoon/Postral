"""Run the private, synthetic Windows tests on already built artifacts.
Requires the scratch layout in docs/desktop.md and an isolated Ubuntu WSL distribution.
"""
from pathlib import Path as P
import subprocess as sp,sys,os,shutil,hashlib,json,uuid
root=P(__file__).resolve().parents[1]
os.chdir(root)
w=P(os.environ.get('POSTRAL_WORK', root/'.postral-work')).resolve()
w.mkdir(parents=True,exist_ok=True)
os.environ['POSTRAL_WORK']=str(w)
target=P(os.environ.get('CARGO_TARGET_DIR',w/'target')).resolve()
os.environ['CARGO_TARGET_DIR']=str(target)
def as_linux(path):
 return sp.check_output(['wsl.exe','-d','Ubuntu','--','wslpath','-a',P(path).resolve().as_posix()],text=True).strip()

cli=target/'release/postral.exe'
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
 schema=as_linux(w/'schema.sql')
 dest=as_linux(on_disk)
 script=as_linux(root/'tools/pg-fixture.sh')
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
 pkg=P(os.getenv('POSTRAL_PACKAGE_DIR', w/'desktop'))
 version=json.loads((root/'native/tauri.conf.json').read_text('utf8'))['version']
 log=wsl(os.getenv('POSTRAL_WSL_7Z','7z'),'x',as_linux(pkg/f'Postral-{version}-x64-setup.exe'),'-o'+as_linux(w/dest))
 assert sha(exe)==sha(target/'debug/postral-desktop.exe')
 P('evidence/P11/extract.txt').write_bytes(log+b'\n'+sha(exe).encode()+b'  postral-desktop.exe\n')
 node('tools/desktop-check.cjs',exe)
 (w/'last-unpack.txt').write_text(dest)
def server():
 node('--test','--test-reporter=tap','tests/loopback.cjs',env={**os.environ,'POSTRAL_TEST_BROWSER':'1','POSTRAL_PLAYWRIGHT':os.environ.get('POSTRAL_PLAYWRIGHT','playwright'),'CARGO_TARGET_DIR':str(target)},cwd='server',log='P12/loopback.tap')
def web():
 P('evidence/P18').mkdir(parents=True,exist_ok=True)
 node('prototype/journey.cjs')
 shutil.copyfile(P(os.getenv('POSTRAL_UI_DEPS',root/'prototype'))/'screens/report.json','evidence/P18/browser.json')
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
