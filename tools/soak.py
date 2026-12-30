"""Short dual-process soak. Use with an explicit CLI path only."""
from pathlib import Path
import subprocess as sp,sys,hashlib,time,tempfile,json,sqlite3,os,psutil
exe=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory(prefix='postral-qa-') as home:
 profile=Path(home)/'qa.db'
 cmd=[str(exe),'--db',str(profile)]
 def send(**args):
  return json.loads(sp.check_output(cmd+['json'],input=json.dumps(args).encode(),timeout=30))
 brands=[send(op='brand',name='Brand '+str(i))['id'] for i in range(3)]
 db=sqlite3.connect(profile,timeout=10)
 now=int(time.time());n=120
 with db:
  db.executemany("insert into posts(brand,id,account,original,body,at,state) values (?,?,?,?,?,?,'scheduled')",
  [(brands[i%3],str(i),'x' if i%2==1 else 'threads','sample','sample',now+3+i) for i in range(n)])
 workers=[];samples=[];at=time.monotonic()
 def start():
  child=sp.Popen(cmd+['worker'],cwd=home,creationflags=getattr(sp,'CREATE_NO_WINDOW',0));workers.append(child)
 def stop(child):
  child.terminate();child.wait(timeout=15)
 try:
  start();start()
  while (elapsed:=time.monotonic()-at)<130:
   if elapsed>=55 and len(workers)==2:stop(workers[0]);start()
   live=[w for w in workers if w.poll() is None];assert len(live)==2
   samples.append([round(elapsed,2),db.execute("select count(*) from posts where state='simulated'").fetchone()[0],sum(psutil.Process(w.pid).memory_info().rss for w in live)])
   time.sleep(2)
 finally:
  for w in workers:
   if w.poll() is None:stop(w)
 result={'binary':hashlib.sha256(exe.read_bytes()).hexdigest(),'seconds':round(time.monotonic()-at,2),'workers':2,'restarts':1,'scheduled':n,'states':dict(db.execute("select state,count(*) from posts group by state")),'duplicate_receipts':db.execute("select count(*) from (select id from audit where event='simulated' group by id having count(*)>1)").fetchone()[0],'samples_elapsed_simulated_combined_rss':samples}
 db.close()
 Path('evidence/P20/short-soak.json').write_text(json.dumps(result,indent=2))
 print({k:v for k,v in result.items() if k!='samples_elapsed_simulated_combined_rss'})
 assert result['states']==dict(simulated=n) and result['duplicate_receipts']==0
