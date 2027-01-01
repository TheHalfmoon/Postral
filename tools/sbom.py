"""Generate component-level CycloneDX inventory, including build and target-specific dependencies."""
from pathlib import Path
import tomllib,json,hashlib,base64,urllib.parse,subprocess,yaml
version=json.loads(Path('native/tauri.conf.json').read_text('utf8'))['version']
inventory={}
def add(kind,n,v,f,h=''):
 p='pkg:'+kind+'/'+urllib.parse.quote(n,safe='/')+'@'+urllib.parse.quote(v,safe='.+-')
 c=inventory.setdefault(p,dict(type='library',name=n,version=v,purl=p,properties=[]))
 c['properties'].append(dict(name='postral:lockfile',value=f))
 if h.startswith('sha512-'):c['hashes']=[dict(alg='SHA-512',content=base64.b64decode(h[7:]).hex())]
 if len(h)==64:c['hashes']=[dict(alg='SHA-256',content=h)]
for f in ['native/Cargo.lock','server/Cargo.lock']:
 for x in tomllib.loads(Path(f).read_text())['package']:
  if 'source' in x:add('cargo',x['name'],x['version'],f,x.get('checksum',''))
f='pnpm-lock.yaml'
for id,x in yaml.load(Path(f).read_text('utf8'),Loader=getattr(yaml,'CSafeLoader',yaml.SafeLoader))['packages'].items():
 n,_,v=id.rpartition('@');assert n and v,id
 add('npm',n,v,f,x['resolution'].get('integrity',''))
for f in ['prototype/package-lock.json']:
 for k,x in json.loads(Path(f).read_text())['packages'].items():
  if k:add('npm',k.split('node_modules/')[-1],x['version'],f,x.get('integrity',''))
out=Path('evidence/P24');out.mkdir(exist_ok=True)
(out/'sbom.cdx.json').write_text(json.dumps(dict(bomFormat='CycloneDX',specVersion='1.5',version=1,metadata={'component':dict(name='Postral',version=version+'-engineering',type='application')},components=[inventory[k] for k in sorted(inventory)]),indent=2))
print(len(inventory),'unique package URLs in workspace locks')
