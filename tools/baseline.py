"""Run original compile steps without telemetry hooks or publication. Use only in the disposable working clone."""
from pathlib import Path
import json,sys,os,time,subprocess as sp,shutil
root=Path.cwd()
adapted='--postral' in sys.argv
ev=root/('evidence/P05/build' if adapted else 'evidence/P02')
ev.mkdir(parents=True,exist_ok=True)
env={k:v for k,v in os.environ.items() if k.upper() in 'SYSTEMROOT PATH APPDATA LOCALAPPDATA USERPROFILE HOMEDRIVE HOMEPATH TMP TEMP WINDIR COMSPEC PATHEXT PROGRAMDATA PROGRAMFILES PROGRAMFILES(X86) PROCESSOR_ARCHITECTURE NUMBER_OF_PROCESSORS'.split()}
env.update(CI='true',NEXT_TELEMETRY_DISABLED='1',CHECKPOINT_DISABLE='1',PRISMA_HIDE_UPDATE_MESSAGE='true',NODE_OPTIONS='--max-old-space-size=4096',NEXT_PUBLIC_BACKEND_URL='http://localhost:3000',NEXT_PUBLIC_FRONTEND_URL='http://localhost:4200',FRONTEND_URL='http://localhost:4200',BACKEND_INTERNAL_URL='http://localhost:3000',DATABASE_URL='postgresql://localhost:5432/postral_fixture')
assert not (root/'.env').exists()
steps=[('prisma','.','prisma generate --schema libraries/nestjs-libraries/src/database/prisma/schema.prisma'),('jest','.','jest --coverage --detectOpenHandles --reporters=default --reporters=jest-junit --runInBand'),('sdk','apps/sdk','tsup'),('backend','apps/backend','nest build'),('orchestrator','apps/orchestrator','nest build'),('commands','apps/commands','nest build'),('frontend','apps/frontend','next build')]
for title,cwd,cmd in steps:
 if [k for k in sys.argv[1:] if not k.startswith('--')] and title not in sys.argv[1:]:continue
 if adapted:
  heap=4096 if title=='frontend' else 3200
  env.update(POSTRAL_LOW_MEMORY='1',NODE_OPTIONS=f'--max-old-space-size={heap}',RAYON_NUM_THREADS='2',NEXT_TELEMETRY_DISABLED='1')
  if title=='frontend':cmd+=' --webpack'
 exe,*args=cmd.split()
 runner=root/'node_modules/.bin'/(exe+('.cmd' if os.name=='nt' else ''))
 rev=sp.check_output(['git','rev-parse','HEAD'],text=True).strip()
 before=time.monotonic();print(title,flush=True)
 try:
  with (ev/(title+'.log')).open('wb') as log:
   rc=sp.run([str(runner),*args],cwd=cwd,env={**env,'NODE_ENV':'test' if title=='jest' else 'production'},stdout=log,stderr=sp.STDOUT,timeout=None if adapted and title=='frontend' else 1200).returncode
  if adapted and title=='jest' and rc==0:
   shutil.copyfile(ev/'jest.log',ev.parent/'reference.txt')
 except (OSError,sp.TimeoutExpired) as ex:
  rc=-1;(ev/(title+'.log')).write_text(str(ex))
 meta=dict(cwd=cwd,command=cmd,exit=rc,seconds=round(time.monotonic()-before,2),revision=rev)
 (ev/(title+'.json')).write_text(json.dumps(meta,indent=2))
 print(meta,flush=True)
