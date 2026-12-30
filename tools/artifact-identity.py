"""Record exact brand terms from build products independently of the raw source scanner."""
from pathlib import Path as P
from identity_scan import KEYS,BRAND,DESTINATION
from collections import Counter
import subprocess as sp,json,re
ref='6f77abbb596cc4581063bd4926987b94f358d8b0:apps/frontend/'
paths=['public/postiz-text.svg','public/postiz.svg','src/components/new-layout/logo.tsx','src/components/ui/logo-text.component.tsx','src/app/(app)/(preview)/p/[id]/page.tsx']
glyphs=set()
for p in paths:
 data=sp.check_output(['git','show',ref+p]).decode('utf8')
 glyphs.update(d[:50] for d in re.findall(r'\bd="([^"]{80,})"',data))
assert len(glyphs)>=4
current=P('apps/frontend/.next')
roots=[current/'static',current/'server',P('apps/frontend/src'),P('apps/frontend/public'),P('prototype/index.html'),P('extensions/local-draft/dist')]
records=[]
for folder in roots:
 assert folder.exists(),folder
 hits=Counter()
 detail=dict(root=folder.as_posix(),files=0,terms={},unknown=[],assetMatches=[],destinations=[])
 for p in sorted(folder.rglob('*')) if folder.is_dir() else [folder]:
  if p.suffix not in ('.js','.cjs','.mjs','.json','.ts','.tsx','.jsx','.html','.css','.svg') or not p.is_file():continue
  detail['files']+=1
  s=p.read_text('utf8',errors='replace')
  if DESTINATION.search(s):detail['destinations'].append(p.as_posix())
  if any(token in s for token in glyphs):detail['assetMatches'].append(p.as_posix())
  for m in BRAND.finditer(s):
   start,end=m.span()
   left=re.search(r'[\w-]*$',s[max(0,start-105):start])[0]
   right=re.match(r'[\w-]*',s[end:end+105])[0]
   term=left+m[0]+right
   prefix=s[max(0,start-45):start];suffix=s[end:end+30]
   if term in KEYS and term!='gitroom':category='translation-key'
   elif term=='gitroom' and re.match(r"""["']?\s*:""",suffix):category='translation-key'
   elif term in ('featured_by_gitroom','FEATURED_BY_GITROOM'):category='access-contract'
   elif term=='postiz' and re.search(r"""agent\s*[:=]\s*['"]$""",prefix):category='agent-contract'
   elif term=='postiz' and prefix.endswith('@') and suffix.startswith('/wallets'):category='wallet-dependency'
   else:
    category='review'
    detail['unknown'].append(dict(file=p.as_posix(),offset=start,term=term))
   hits[(category,term)]+=1
 detail['terms']=[dict(category=k,term=t,matches=n) for (k,t),n in sorted(hits.items())]
 records.append(detail)
result={'scope':'Exact text, known destination patterns and upstream SVG path prefixes only. A translation key match requires rendered review. Binary resources and live traffic are outside this check.','glyphPrefixes':len(glyphs),'records':records}
target=P('evidence/P03/compiled-context.json')
target.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
for r in records:print(r['root'],r['files'],'files',len(r['unknown']),'for review',len(r['destinations']),'destination flags',len(r['assetMatches']),'glyph flags')
if any(r['unknown'] or r['destinations'] or r['assetMatches'] for r in records):raise SystemExit(1)
