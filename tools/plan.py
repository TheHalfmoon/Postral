"""Materialize PRD, parity and work orders. Do not infer tested behavior from a filename."""
from pathlib import Path
import re,json,hashlib
from acceptance import bind
d=Path('docs/master-plan-v1')
def read(n):return json.loads((d/n).read_text('utf-8'))
def write(n,v):(d/n).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n','utf8',newline='\r\n')
if not (d/'tree.sha256').is_file() or not (d/'tree.json').is_file() or hashlib.sha256((d/'tree.json').read_bytes()).hexdigest()!=(d/'tree.sha256').read_text().strip():
 raise SystemExit('Missing or stale inventory. Run python tools/tree.py first')
tree={f for f,size,h in read('tree.json')}
charter=(d/'mandate.txt').read_text('utf-8')
sections={m[1]:m[2] for m in re.finditer(r'(?ms)^(\d\d)\. [^\n]+\n=+\n(.*?)(?=^\d\d\. [^\n]+\n=+\n|\Z)',charter)}
assert all(f'{i:02}' in sections for i in range(43))
rows="""00|00 02 03 05 06 07 08 09 10|A|SYS|Review|Establish decision authority|docs/master-plan-v1|Plan and trace validation|Detect missing edges and cycles, independent reread|Unsupported parity claim|Reopen finding
01|01 04 11|B|SRC|Custodian|Recover the exact source|tools/discover.py|Pin release tree and compare tracked blobs|Check tag SHA, licenses, Git links, clean reference|Inaccessible auxiliary source|Discard working copy only
02|12 13|D|REL|QA|Reproduce acquired behavior|package.json|Frozen install and baseline comparison|Build all entry points and run existing tests plus fixtures|Unmet peer or unavailable service|Recreate detached worktree
03|14|C|UX|Brand|See one independent identity|apps/frontend|Transform internal symbols and owned assets|Compile imports, scan render, binaries and locale catalogs|Broken third-party coordinate|Revert transformation commit
04|15 35|C|PRIV|Platform|Control data transfers|apps/backend|Opt in by endpoint and protect credentials|Fresh install records no upstream traffic, no private draft export|Offline or unconfigured integration|Disable integration and restore defaults
05|16|D|FUNC|QA|Retain existing workflows|apps|Replay reference fixture corpus|Match every in-scope response and user journey|Unsupported reference feature|Route back to retained TS
06|17|E|SYS|Core|Run without cloud services|native/src|Single command domain, typed adapters|Run CLI offline and compare contracts|Runtime unavailable|Keep TS active
07|19|E|REL|Scheduler|Avoid duplicate publication|native/src|Persist versioned claims and receipts|Race workers, restart in flight, hold late and ambiguous jobs|Lost acknowledgement|Fence new workers, reconcile receipts
08|20|E|DATA|Storage|Keep durable private work|native/migrations|Versioned transactions and snapshot recovery|Import twice, compare keys, counts and restore into fresh file|Interrupted upgrade or damaged snapshot|Stop writers and select validated previous snapshot
09|18|E|SYS|Media|Process local attachments|native/src|Run bounded local media converter|Check dimensions, reject malformed input, clean partials|Codec missing|Preserve originals
10|23|H|FUNC|Adapters|Understand channel constraints|libraries/nestjs-libraries|Keep TS contracts through native replay|Validate every registered adapter and sandbox receipt separately|Expired consent or rate limit|Disable writes for affected account
11|21|F|UX|Desktop|Use a standalone app|native|Bundle WebView and Rust|Install, launch, close, restart, uninstall on clean host|WebView missing or interrupted shutdown|Install previous build with compatible storage
12|22|G|SYS|Server|Share calendars safely|docker-compose.yaml|Private topology with PostgreSQL and workers|Two-member isolation and restore on clean install|Second worker or DB loss|Restore former task owner and backup
13|24|F|UX|Design|Navigate without friction|prototype|Tokens, accessible focus and resilient states|Keyboard and mobile width journeys, contrast and system theme|Long text or absent data|Return to last tested UI
14|25|E|DATA|Core|Separate portfolio brands|native/src|Scope all mutations and account keys|Attempt cross-brand changes, review aggregate scope|Stale switch while editing|Reject stale edit and reload
15|26|D|FUNC|Studio|Compose reusable content|apps/frontend|Carry counter, variations, editorial rules and previews|Compare content roundtrip and limits for each channel|Oversized or mixed-direction content|Preserve draft and block action
16|27|E|AI|AI|Use optional assistance|native/src|Consent-scoped local model adapter|Verify disabled path and synthetic inference, offline fallback retains draft|Model timeout|Cancel and retain original
17|28 29|E|API|Agents|Automate approved work|apps/sdk|Versioned command, SDK and restricted MCP|Exercise allow/deny, idempotency, revocation and audit|Out-of-scope write|Revoke access, retain audit
18|30|F|UX|Localization|Work in Arabic and English|prototype|Translate and isolate bidi runs with Riyadh formatting|Compare locale keys, actual RTL workflow and human review|Missing key or ambiguous time|Fallback to explicit locale with draft intact
19|31|I|UX|Mobile|Access from phone|apps/mobile|Expo paired client with shared contracts|Device pairing, revoke, offline draft and notification tests|Expired pairing|Revoke pairing without remote edits
20|32 33|E|PERF|Performance|Trust performance budgets|evidence|Instrument percentiles and endurance|Compare all §32 targets on documented hardware and §33 load|Memory pressure or clock jump|Revert unproven optimization
21|34|J|REL|QA|Install across target systems|evidence|Clean VM test matrix|Pass package, upgrade, restore and removal per architecture|Platform unavailable|Keep affected platform closed
22|36|J|REL|Review|Challenge delivery claims|evidence|Independent fresh reading of source and logs|Log each discrepancy against exact revision|Missing reviewer or stale evidence|Reopen gate
23|37|J|REL|Engineering|Resolve confirmed discrepancies|evidence|Fix by cause and add regression|Reproduce before, rerun after and review changes|Regression|Revert failing change
24|38 39 40|J|REL|Release|Inspect a candidate|docs/master-plan-v1|Assemble local packages, dashboard, evidence and SBOM|Compare hashes, source offer, readiness and clean install|Artifact drift|Withdraw candidate locally
25|41 42|J|REL|Release|Recover a verified handoff|evidence|Archive and record recovery commands|Restore archive in fresh path and rerun acceptance|Missing authorization or artifact|Keep release private and return to P23"""
deps=['01','','01','00 02','00 02','03 04','00 02','08','06','06','02 06','07 13','04 06','00 02','08','13 14','14','06 14','13','12 17','07 11','11 12 18','05 09 10 15 16 17 19 20 21','22','23','24']
# Edges mean the prerequisite outcome needed to start a slice. Delivery still requires full closure.
status=read('progress.json') if (d/'progress.json').exists() else {}
orders=[];reqs=[];parity=[]
def match(x):return sorted(f for f in tree if re.search(x,f,re.I))
anchor=['README.md','LICENSE','package.json','logo.tsx','auth.controller','posts.controller','count.length','post.workflow.v1.1.3','schema.prisma','media.controller','social.*provider.ts$','apps/frontend/package','docker-compose','new-layout/logo','schema.prisma','count.length','copilot.controller','apps/sdk/package','locales/ar/','apps/sdk/package','package.json','jest.config','README.md','README.md','LICENSE','README.md']
for row in rows.splitlines():
 n,ss,gate,kind,owner,need,path,method,test,failure,rollback=row.split('|'); w='P'+n
 src=match(anchor[int(n)]);assert src,(w,anchor[int(n)])
 base=dict(order=w,architecture='Plan.md#detailed-implementation-plan',gate=gate,owner=owner,priority='P0' if n in '00 01 02 03 04 05 07 08 14 21 22 23 24 25'.split() else 'P1',need=need,implementation=path,verification=test,evidence='evidence/'+w,source=src)
 orders.append(dict(base,id=w,dependencies=['P'+k for k in deps[int(n)].split()],approach=method,acceptance=test,failure=failure,rollback=rollback,status=status.get(w,'NOT_STARTED'),sections=ss.split()))
 for section in ss.split():
  chunks=[s.strip()[2:] for s in sections[section].splitlines() if s.startswith('- ')]
  if section in ('16','18','19','20','21','22','23','24','25','26','27','28','29','30','31','33','34','35'): items=chunks
  else:items=[]
  for i,item in enumerate([method]+list(dict.fromkeys(items))):
   rid=f'PR-{kind}-{section}{i:02}'
   reqs.append(dict(base,id=rid,reference='mandate.txt §'+section,behavior=item,acceptance=(item+' • '+test if i else test),dependencies=orders[-1]['dependencies'],status=status.get(rid,'NOT_STARTED')))
   if section=='16' and i:
    pattern={'Account creation':'auth.controller','Authentication':'/auth/','Organizations':'organization','Workspaces':'organization','Permissions':'polic|permission','Team management':'team|user.organization','Brand management':'organization','Social account connections':'integrations.controller','Content composer':'new-launch','Drafts':'posts.service','Scheduling':'post.workflow','Bulk scheduling':'bulk','Recurring content':'autopost','Calendar':'calendar','Content queues':'queue|post.workflow','Publishing history':'posts.repository','Platform-specific content':'new-launch/providers','Media management':'media.controller','Video publishing':'video','Image publishing':'media.controller','Analytics':'analytics.controller','AI writing':'copilot','Notifications':'notifications.controller','Approvals':'approval|comments','Comments':'comment','Collaboration':'comment|team','Webhooks':'webhooks.controller','Public API':'public.controller','SDK':'apps/sdk','CLI':'apps/commands','MCP':'start.mcp','Browser extension':'apps/extension/manifest.json','Administrative features':'admin.controller','Import and export':'import|export','Self-hosting':'docker-compose'}[item]
    paths=match(pattern)
    if item=='Bulk scheduling':paths=match(r'/(posts\.controller|create\.post\.dto)\.ts$')
    if item=='AI writing':paths=match(r'/(copilot\.controller|openai\.service|mastra\.service)\.ts$')
    reqs[-1]['source']=paths or ['mandate.txt §16']
    parity.append(dict(id=rid,feature=item,source=paths,reference='candidate' if paths else 'needs inspection',status=status.get(rid,'NOT_STARTED')))
for x in orders:x['requirements']=[r['id'] for r in reqs if r['order']==x['id']]
for f in match(r'\.controller\.ts$'):
 parity.append(dict(id='SRC-'+hashlib.sha256(f.encode()).hexdigest()[:10],feature=f.split('/')[-1],source=[f],reference='tracked controller',status='NOT_STARTED',order='P05'))
pending={r['id']:set(r['dependencies']) for r in orders};layers=[]
while pending:
 ready=sorted(k for k,v in pending.items() if not v);assert ready,'unknown dependency or cycle '+str(pending)
 layers.append(ready)
 for k in ready:del pending[k]
 for v in pending.values():v.difference_update(ready)
assert len(set(r['id'] for r in reqs))==len(reqs)
assert all(x['requirements'] for x in orders)
assert set(sum([o['sections'] for o in orders],[]))==set(sections)
credits=read('credit.json') if (d/'credit.json').exists() else {}
order_proof=read('order-evidence.json') if (d/'order-evidence.json').exists() else {}
for o in orders:
 if o['id'] in order_proof:o['evidence']=order_proof[o['id']]
for r in reqs+parity:
 if r['id'] in credits:r.update(credits[r['id']])
bind(orders,reqs,parity)
write('register.json',dict(orders=orders,requirements=reqs,layers=layers,parity=parity))
print(len(reqs),'requirements',len(orders),'orders',len(parity),'parity rows',len(layers),'dependency layers')
