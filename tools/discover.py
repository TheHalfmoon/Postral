"""Read-only inventory of the pinned reference, public organization and local integration candidates."""
from pathlib import Path as P
import subprocess as sp,os,sys,json,re,hashlib,urllib.request,concurrent.futures
root=P(__file__).resolve().parents[1]
ref=P(sys.argv[1]).resolve()
out=root/'docs/master-plan-v1'
def git(*args,d=ref):
 return sp.check_output(['git','-C',str(d),*args],text=True,encoding='utf8',stderr=sp.DEVNULL).strip()
def save(f,data):
 (out/f).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
sha=git('rev-parse','HEAD')
assert sha=='fac8de3eda2c79babfba1e962f0e4730479120e7'
files=git('ls-files').splitlines()
assert not git('status','--short','--untracked-files=no')
app='https://github.com/gitroomhq/postiz-app'
sources=[dict(id='S01',repository='postiz-app',url=app,revision=sha,license='AGPL-3.0 (see LICENSE)',basis='public terms plus founder directive §1, no waiver',components='apps, libraries, deployment',decision='fork',integration='preserve baseline, qualify migration per boundary',dependencies='dependencies.json',status='acquired v2.31.0')]
def add(name,url,rev,components,status,lic='unverified',decision='investigate',dep='unresolved'):
 sources.append(dict(id='S%02d'%(len(sources)+1),repository=name,url=url,revision=rev,license=lic,basis='discovery only',components=components,decision=decision,integration='optional contract only, no code imported',dependencies=dep,status=status))
def get(pair):
 name,url=pair
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Postral-Inventory'}),timeout=18) as r:
   return name,json.load(r)
 except Exception as e: return name,dict(error=str(e))
lookups={'org':'https://api.github.com/orgs/gitroomhq/repos?per_page=100','tag':'https://api.github.com/repos/gitroomhq/postiz-app/releases/latest'}
for pkg in ('@postiz/node','@postiz/cli','@postiz/wallets','postiz','postiz-cli','@postiz/mcp'):
 lookups[pkg]='https://registry.npmjs.org/'+pkg.replace('/','%2f')+'/latest'
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool: data=dict(pool.map(get,lookups.items()))
if isinstance(data['org'],list):
 for r in sorted(data['org'],key=lambda x:x['name']):
  if r['name']!='postiz-app':add(r['name'],r['html_url'],r['default_branch']+' (unpinned)',r['description'] or 'unclassified','public metadata',(r.get('license') or {}).get('spdx_id','unknown'))
for name,d in data.items():
 if name not in ['org','tag'] and 'version' in d:add(name,lookups[name],d['version'],d.get('description','npm package'),'npm metadata',d.get('license','unknown'),dep=', '.join(d.get('dependencies',{}).keys()))
# External candidate repositories are outside the public source boundary.
for candidate in json.loads((out/'sources.json').read_text('utf8')):
 if candidate['id'] in {f'S{n}' for n in range(28,36)}:
  assert candidate['url']=='withheld' and not candidate['revision']
  sources.append(candidate)
add('public-api', 'https://github.com/gitroomhq/public-api',None,'.gitmodules declaration without gitlink','not acquired, public lookup unavailable')
for url in ['https://postiz.com/','https://docs.postiz.com/']:add(url.split('/')[2],url,None,'product reference','documentation only, see market review')
save('sources.json',sources)
save('discovery.json',dict(latest={k:v for k,v in data['tag'].items() if k in ['error','tag_name','published_at','prerelease','html_url']},lookups={k:d['error'] for k,d in data.items() if isinstance(d,dict) and 'error' in d},tags=git('tag','--sort=-version:refname').splitlines(),branches=git('branch','-r','--format=%(refname:short) %(objectname)').splitlines(),changes=git('log','--format=%h %s','HEAD..origin/main').splitlines()))
manifest=[]
deps={}
for f in files:
 b=(ref/f).read_bytes()
 manifest.append([f,len(b),hashlib.sha256(b).hexdigest()])
 if f.endswith('package.json'):
  d=json.loads(b)
  deps[f]={k:d[k] for k in ('name','version','license','dependencies','devDependencies','peerDependencies','engines') if k in d}
save('tree.json',manifest)
save('dependencies.json',deps)
print(json.dumps([len(files),len(sources),[s['repository'] for s in sources],json.loads((out/'discovery.json').read_text())['latest']]))
