"""One constrained Next/Webpack build. Do not starve the desktop of working memory."""
import sys,time,subprocess as sp,json,psutil,os,shutil
from pathlib import Path
d=Path("evidence/P05/build");d.mkdir(parents=True,exist_ok=True)
cmd=[sys.executable,'tools/baseline.py','--postral','frontend']
report={'start_free_mb':psutil.virtual_memory().available//1048576,'command':' '.join(['python',*cmd[1:]])}
if report['start_free_mb']<1900:sys.exit('Insufficient physical memory for a new Next build')
p=sp.Popen(cmd)
root=psutil.Process(p.pid)
low=False;low_sample=0;peak=0;minimum=report['start_free_mb']
while p.poll() is None:
 time.sleep(.75)
 try:sub=root.children(recursive=True)
 except psutil.NoSuchProcess:break
 used=0
 for proc in sub:
  try:used+=proc.memory_info().rss
  except psutil.Error:pass
 peak=max(peak,used//1048576)
 available=psutil.virtual_memory().available//1048576
 minimum=min(minimum,available)
 low_sample=low_sample+1 if available<640 else 0
 if low_sample>=3 or available<320 or psutil.swap_memory().free<500*1048576 or shutil.disk_usage('.').free<1250*1048576:
  low=True
  # Own descendants only. Leave the build recorder alive to write its real exit status.
  for proc in reversed(sub):
   try:proc.terminate()
   except psutil.Error:pass
  break
p.wait(timeout=90)
report.update(peak_process_tree_rss_mb=peak,min_free_mb=minimum,stopped_for_pressure=low)
(d/'memory.json').write_text(json.dumps(report,indent=2))
print(report)
sys.exit(1 if low or p.returncode or json.loads((d/'frontend.json').read_text())['exit'] else 0)
