"""Exercise an actual CLI and worker in a new profile, with no network targets."""
import time,sys,subprocess as sp,math,json,tempfile,sqlite3,platform,shutil,hashlib,os
from pathlib import Path
exe=Path(sys.argv[1]).resolve()
report={'binary':exe.name,'sha256':hashlib.sha256(exe.read_bytes()).hexdigest(),'host':platform.platform(),'cpu':platform.processor(),'bytes':exe.stat().st_size}
def percentiles(a):
 s=sorted(a)
 return dict(samples=len(a),**{f'p{n}':round(s[math.ceil(n*len(s)/100)-1],3) for n in [50,95,99]})
env={k:v for k,v in os.environ.items() if k.upper() in ('SYSTEMROOT','TEMP','TMP','WINDIR','USERPROFILE')}
env['PATH']=os.path.join(os.environ.get('SYSTEMROOT','/usr'),'System32') if os.name=='nt' else '/usr/bin'
with tempfile.TemporaryDirectory(prefix='studio-') as tmp:
 t=Path(tmp);db=t/'profile.db'
 app=t/exe.name;shutil.copy2(exe,app)
 def cli(*args,q=None):
  result=sp.run([str(app),'--db',str(db),*args],input=json.dumps(q),text=True,encoding='utf8',capture_output=True,cwd=tmp,env=env,check=True,timeout=45)
  return json.loads(result.stdout)
 t0=time.perf_counter();assert cli('snapshot')==dict(brands=[],posts=[]);report['new_profile_ms']=(time.perf_counter()-t0)*1000
 brands=[cli('json',q=dict(op='brand',name=n))['id'] for n in ['MedScale','Lagon','بوسترال']]
 def series(action,n):
  vals=[]
  for _ in range(n):
   start=time.perf_counter();action();vals.append((time.perf_counter()-start)*1000)
  return percentiles(vals)
 report['small_snapshot_cli_ms']=series(lambda:cli('snapshot'),30)
 # Time a real worker processing a scheduled fixture with no runtime Node or Docker path.
 key=brands[0];base=dict(brand=key,id='worker-case')
 cli('json',q=dict(base,op='draft',account='threads',body='أهلاً'))
 cli('json',q=dict(base,op='approve',rev=1))
 cli('json',q=dict(base,op='schedule',rev=2,at=int(time.time())+2))
 before=time.perf_counter()
 worker=sp.Popen([str(app),'--db',str(db),'worker'],cwd=tmp,env=env,creationflags=getattr(sp,'CREATE_NO_WINDOW',0))
 try:
  try:import psutil;process=psutil.Process(worker.pid)
  except ImportError:process=None
  time.sleep(1)
  if process:
   report['worker_rss_bytes']=process.memory_info().rss;process.cpu_percent()
  time.sleep(6)
  if process:report['worker_cpu_percent_one_core']=process.cpu_percent()
  assert worker.poll() is None
  assert cli('snapshot')['posts'][0]['state']=='simulated'
 finally:
  worker.terminate();worker.wait(timeout=10)
 report['worker_seconds']=round(time.perf_counter()-before,3)
 assert cli('tick')=={'simulated':0}
 con=sqlite3.connect(db)
 assert con.execute("select count(*) from audit where event='simulated'").fetchone()==(1,)
 start=time.perf_counter()
 with con:
  con.executemany("INSERT INTO posts(brand,id,account,original,body,state,at) VALUES(?,?,?,?,?,?,?)",(
   (brands[i%3],str(i),'threads' if i%2 else 'x',str(i),str(i),'draft' if i<10000 else 'scheduled',0 if i<10000 else int(time.time())+86400+i) for i in range(110000)))
 report['fixture_insert_ms']=round((time.perf_counter()-start)*1000,2)
 report['counts']=cli('verify')
 assert report['counts']['posts']==110001
 report['future_queue_tick_cli_ms']=series(lambda:cli('tick'),20)
 report['calendar_index_sql_ms']=series(lambda:con.execute("SELECT id,at FROM posts WHERE state='scheduled' and at>? ORDER BY at LIMIT 100",(int(time.time()),)).fetchall(),100)
 report['sqlite_bytes_with_wal']=sum(f.stat().st_size for f in t.glob('profile.db*'))
 con.close()
 print(json.dumps(report,indent=2))
 Path('evidence/P20/bench.json').write_text(json.dumps(report,indent=2))
