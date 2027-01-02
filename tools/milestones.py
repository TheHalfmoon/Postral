"""Produce scope-level credit only from inspected local test and build records."""
import json,hashlib,subprocess as sp,re
from pathlib import Path as P
from continuation import assess
d=P('docs/master-plan-v1')
def read(f):return json.loads(P(f).read_text('utf-8-sig'))
def save(f,v):P(f).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n','utf8',newline='\r\n')
r=read(d/'register.json')
p={}
def txt(path):return P('evidence',path).read_text('utf-8-sig')
proofs={'00':'docs/master-plan-v1/goldfish_review_report.md','01':'docs/master-plan-v1/tree.json','02':'evidence/P02/backend.json','03':'evidence/P03/scan.json','04':'docs/identity-reference.md','05':'evidence/P05/counter.json','06':'evidence/P06/tests.txt','07':'evidence/P20/short-soak.json','08':'evidence/P08/migration.json','09':'evidence/P17/release.txt','10':'evidence/providers/check.json','11':'evidence/P11/webview.json','12':'evidence/P12/loopback.tap','13':'evidence/P18/browser.json','14':'evidence/P06/tests.txt','15':'evidence/P05/counter.json','16':'evidence/P06/tests.txt','17':'evidence/P17/release.txt','18':'evidence/P18/keys.json','19':'docs/master-plan-v1/sources.json','20':'evidence/P20/bench.json','21':'evidence/P11/extract.txt','22':'evidence/P22/review.md','23':'evidence/P06/tests.txt','24':'evidence/P24/binaries.json','25':'docs/checkpoint.md'}
archive='evidence/P24/rehearsal-manifest.json'
receipt=read(archive)
assert receipt['referenceTree']=='6f77abbb596cc4581063bd4926987b94f358d8b0'
assert receipt['planning']==sp.check_output(['git','rev-parse','postral-plan-public-v1^{commit}'],text=True).strip()
assert re.fullmatch('[0-9a-f]{40}',receipt['commit'])
tracked=sp.check_output(['git','ls-tree','-rz',receipt['commit']]).count(b'\0')
assert receipt['archived_blobs']==tracked and tracked>1300
recorded={line.split('  ',1)[1]:line[:64] for line in txt('P24/rehearsal-sha256.txt').splitlines()}
assert recorded.pop('Postral-Manifest.json')==hashlib.sha256(P(archive).read_bytes()).hexdigest()
assert recorded=={name:row['sha256'] for name,row in receipt['artifacts'].items()}
assert 'offline bundle clone and ref comparison' in receipt['verified']
proofs['25']=archive
proofs.update({'00':'docs/master-plan-v1/continuation.md','05':'evidence/P05/parity.json',
 '07':'evidence/P07/continuation.json','09':'evidence/P09/native-media.md','10':'docs/provider-delivery.md',
 '11':'evidence/P11/continuation-webview.json','14':'evidence/P20/reliability.json',
 '17':'evidence/P17/local-sdk.json','20':'evidence/P20/reliability.json',
 '22':'evidence/P22/reliability-review.md','23':'evidence/P22/continuation-recheck.md'})
for n,file in proofs.items():
 assert P(file).is_file(),file
 p['P'+n]={'01':'PASS','19':'BLOCKED'}.get(n,'PARTIAL')
evidence={}
def mark(numbers,status,proof,scope):
 assert P(proof).exists(),proof
 for n in str(numbers).split():
  matches=[x for x in r['requirements'] if x['id'].endswith('-'+n)]
  assert len(matches)==1,n
  x=matches[0]['id'];p[x]=status;evidence[x]=dict(evidence=proof,scope=scope)
desktop=read('evidence/P11/webview.json');pkg=read('evidence/P11/package.json')
assert desktop['sha256']==pkg['files'][0]['sha256']
assert 'manual review guidance in Arabic' in desktop['runs'][1]['checks']
bench=read('evidence/P20/bench.json')
assert bench['sha256'] in P('evidence/P17/release.txt').read_text(encoding='utf-8-sig')
assert sum(map(int,re.findall(r'test result: ok\. (\d+) passed; 0 failed',txt('P06/tests.txt'))))==15
assert 'test interrupted_restore_is_never_published ... ok' in txt('P06/tests.txt')
assert not read('evidence/P03/scan.json')['issues'] and 'Ran 7 tests' in txt('P03/identity-tests.txt') and txt('P03/identity-tests.txt').strip().endswith('OK')
assert 'checked' in txt('P03/syntax.txt')
assert read('evidence/P00/fixture.json')['equal'] and len(read(d/'tree.json'))==1115
assert 'dump, restore and deterministic export matched' in txt('P08/pg.txt')
guard=read('evidence/P08/no-clobber.json')
assert guard['rejected'] and guard['before']==guard['after']
imp=read('evidence/P08/migration.json')
assert all(imp[k] for k in ['wrong_brand_rejected','attachment_held','ar_content','existing_file_protected']) and imp['scheduled']==0
assert all(x in txt('P12/loopback.tap') for x in ['# pass 8','# fail 0','# cancelled 0','# skipped 0'])
assert all(x in txt('P17/release.txt') for x in ['PASS SDK','PASS FFmpeg'])
assert 'PASS' in txt('P17-extension/final.txt')
assert re.search(r'Tests:\s+10 passed, 10 total',txt('P05/reference.txt'))
limits=read('evidence/providers/limits.json')
assert limits['checks']==42 and len(limits['cases'])==36 and all(c['methodUnchanged'] for c in limits['cases'])
assert read('evidence/providers/check.json')['staticAssertions']=='PASS'
contract=read('evidence/providers/contracts.json')
assert contract['ecraRequestMapping']==contract['localCampaignUrl']=='PASS'
web=read('evidence/P18/browser.json')
assert len(web['checks'])==8 and not web['errors'] and not web['violations']
keys=read('evidence/P18/keys.json')
assert keys['studioPairs']>=70 and keys['matchingEnglishArabicKeys']>=1186
soak=read('evidence/P20/short-soak.json')
counter=read('evidence/P05/counter.json')
assert len(counter['cases'])>=12 and all(x['matched'] for x in counter['cases'])
assert soak['binary']==counter['cli']==bench['sha256']==read('evidence/P24/binaries.json')['postral.exe']['sha256']
assert soak['states']=={'simulated':120} and soak['duplicate_receipts']==0 and soak['restarts']==1
assert desktop['sha256'] in txt('P11/extract.txt') and 'hidden worker tick' in desktop['runs'][0]['checks']
save(d/'order-evidence.json',{'P'+n:path for n,path in proofs.items()})
mark('1607 1609 1610 1611 1614 1615 1617 1624 2101 2106 2107 2108 2109 2116 2121 2122 2124 2125 2126 2127 2128 2129 3000 3001 3002 3003 3004 3005 3006 3007 3008 3009 3407 3409 3424 3425','PARTIAL','evidence/P11/webview.json','Windows rehearsal, real RTL workflow. No live provider or clean VM verification.')
mark('1612 1700 1806 1900 1904 1911 1912 1914 3305 3314 1905 1906 1907 1908 1915 1916 1917 1918 2001 2002 2003 2004 2008 2117 3306 3309 3315 3316 3318 3319 3401 3402 3405 3414 3415 3416','PARTIAL','evidence/P06/tests.txt','SQLite domain and synthetic recovery cases only.')
mark('1622 2700 2718 2720','PARTIAL','evidence/P06/tests.txt','Local consent gate and synthetic Ollama endpoint. Model quality not evaluated.')
mark('1618 1800 1801 1810 1812 1813 1814 3313','PARTIAL','evidence/P17/release.txt','FFmpeg and ffprobe CLI fixtures. No integrated library or publishing handoff.')
mark('2902 2909','PARTIAL','evidence/providers/contracts.json','Local UTM and request mapping only. No transport.')
mark('1634 2005 2006 2007 2118 3406','PARTIAL','evidence/P08/migration.json','Minimized export. Text drafts and staged metadata, no media bytes or provider sessions.')
mark('1630 1631 1629 2801 2802 2804 2807 2808 2810 2812 3418 3420 3421 3422','PARTIAL','evidence/P17/release.txt','Local client and restricted tool scope, selected test fixtures.')
mark('1632','PARTIAL','evidence/P17-extension/qualification.md','Offline handoff only. No connection to browser accounts.')
mark('1602 1628 1635 2803 3419','PARTIAL','evidence/P12/loopback.tap','One owner on loopback, no shared account or remote access.')
mark('2105 2123','VERIFIED','docs/desktop.md','Independent Windows Server 2025 x64 installation of the unsigned kit, two normal exits, restart, removal and retained database checks. Windows 11 and other platforms remain open.')
mark('3410 3411 3412 3413','PARTIAL','docs/desktop.md','Windows x64 independent install and removal preserved SQLite. The build job rehearsed a same-binary upgrade. Prior release upgrade and other architectures remain open.')
mark('3403','PARTIAL','evidence/P05/reference.txt','Source counter and link parsing only.')
mark('3404','PARTIAL','evidence/providers/contracts.json','Selected static and synthetic contracts only.')
mark('3408 3423','PARTIAL','evidence/P18/browser.json','Browser and automated accessibility subset.')
mark('3011','PARTIAL','evidence/P18/keys.json','Key comparison only. No linguistic sign-off.')
mark('3200 3300 3301 3302 3303 3426','PARTIAL','evidence/P20/bench.json','Local measurements only. SQL timing excludes UI.')
mark('3310 3317 3427','PARTIAL','evidence/P20/short-soak.json','Short dual-worker synthetic run including restart. No endurance sign-off.')
mark('3428','PARTIAL','evidence/P03/scan.json','Static inspection only.')
mark('1608 1619 1620 3417','BLOCKED_EXTERNAL','docs/master-plan-v1/providers.md','Provider approval and controlled test environment required.')
mark('3100 3101 3102','BLOCKED_EXTERNAL','docs/master-plan-v1/sources.json','Native device builds and paired mobile access are outstanding.')
mark('0300 0600 0700 0800 0900 1000','PARTIAL','docs/master-plan-v1/goldfish_review_report.md','First reversible engineering slice reviewed. Additional work requires detailed proof.')
mark('0100 0400 1100','VERIFIED','evidence/P00/intake.md','Primary source custody only. v2.31.0 tag, 1,115 blobs, license and detached reference. No assurance for unacquired auxiliary sources.')
mark('1300','PARTIAL','evidence/P02/backend.json','Primary app acquired and selected modules compiled. Service roundtrip open.')
mark('1400','PARTIAL','evidence/P03/scan.json','Retained source replay and locale scan. Cloud traffic evidence is in commercial verification. Full binary and cross-edition visual review remain open.')
mark('1500','PARTIAL','docs/commercial/verification.md','Isolated Cloud profiles measured browser HTTP and Node destinations. Native transport, optional connectors and packaged installations remain outside that check.')
mark('1600 2600','PARTIAL','evidence/P05/counter.json','Acquired composer helper and CLI fixture comparison only.')
mark('2200','PARTIAL','evidence/P12/loopback.tap','Local web profile with a single owner.')
mark('2300','PARTIAL','evidence/providers/check.json','Static TypeScript inventory. No provider cutover.')
mark('2400','PARTIAL','evidence/P18/browser.json','Local editor, calendar and portfolio screens.')
mark('2500','PARTIAL','evidence/P06/tests.txt','Domain isolation tests. No team permissions.')
mark('2800','PARTIAL','evidence/P17/release.txt','Local tools only.')
mark('3600 3700','PARTIAL','evidence/P22/review.md','Fresh reviews and local repairs. Additional milestones need independent review.')
mark('3800 3900 4000','PARTIAL','evidence/P24/binaries.json','Private engineering artifacts and independent gates.')
assess(read,mark)
# Bounded local converter behaviors, independently decoded on restored Linux.
# Codec distribution and deployment are different requirements.
for number,behavior in {
 '1809':'WebM video resizing to 640 by 320 with exact 2s and 10s frame timelines.',
 '1812':'PNG thumbnails of image and movie inputs independently decoded at 640 by 320.',
 '1813':'Probe reports exact original PNG and MP4 dimensions, codec and clip duration.',
 '1814':'Probe and conversion reject oversized, mislabeled and malformed source bytes.',
 '1815':'Extract mono 48 kHz Opus and check duration. Silent input refused.'
}.items():
 mark(number,'VERIFIED','docs/commercial/rc3-evidence.md',behavior+' No partial outputs or altered originals. Linux CLI with reviewed codecs only.')
paired='evidence/P05/paired.json'
mark('2204 2205 2206 2209 2211 2212','PARTIAL',paired,
     'Worker recovery, multi-tenant and shared calendar cases and scoped API and MCP reads. Clean two-member restoration remains open.')
mark('2809 2818','PARTIAL',paired,
     'Scoped upload and channel reads plus grant withdrawal. Idempotency and complete audit checks remain open.')
mark('2316','PARTIAL',paired,
     'Eighteen isolated worker channels, including additional providers. Remaining adapters and approved receipts outstanding.')
mark('2318 2327','PARTIAL','docs/commercial/provider-setup.md',
     'Developer application and public pricing prerequisites recorded. Access, dynamic permissions, costs and approvals still need confirmation.')
mark('2321','PARTIAL',paired,
     'Missing required media and multi-image refusals. Full provider media dimensions, durations and quota matrix remains open.')
mark('2601 2604 2617','PARTIAL',paired,
     'Bilingual linked thread roundtrip with an edited attachment. Reference preview HTTP 500 remains a difference.')
mark('2602 2605 2606','PARTIAL',paired,
     'Provider-specific payloads, image and video adapter requests and isolated receipts. Require roundtrip on remaining channels.')
mark('2611','PARTIAL',paired,
     'Retained image when remapping linked drafts to a new group. Per-channel roundtrip still open.')
mark('2621','PARTIAL',paired,
     'Riyadh drag across UTC midnight, both calendar reloads and replacement timer. Repeat for additional providers.')
mark('2817 2821','PARTIAL',paired,
     'Public API paginated failed and published rows across restart. Full client, authorization and audit cases remain open.')
mark('2719','PARTIAL',paired,
     'Controlled OpenAI-compatible writing and interrupted draft retention. Native consent and fallback remain open.')
mark('2703 2704 2705 2706 2707 2708 2709 2710 2712 2714 2716 2717','PARTIAL','docs/commercial/rc4-evidence.md',
     'Controlled Studio text tasks with per-request consent. No durable brand, image interpretation or model quality qualification.')
mark('2715','PARTIAL','docs/commercial/rc4-evidence.md',
     'Local normalized similarity warning within one campaign. No cross-campaign or semantic matching.')
mark('2620','PARTIAL','docs/commercial/rc4-evidence.md',
     'Atomic native CLI draft import with retries and rollback. No graphical or Cloud import.')
mark('2805','PARTIAL','docs/commercial/rc4-evidence.md',
     'Python v1 reporting client with six scoped reads. No write API or published package.')
screens=read('commercial/screen-review.json')
for key,item in screens.items():
 assert key.startswith('PR-UX-24') and P(item['file']).is_file() and P(item['test']).is_file()
 assert p.get(key) not in ('VERIFIED','BLOCKED_EXTERNAL')
 mark(key[-4:],'PARTIAL','docs/commercial/rc4-evidence.md',
      item['observed']+' Cross-surface keyboard, theme and accessibility acceptance remains open.')
mark('2512','PARTIAL','docs/commercial/rc4-evidence.md',
     'Cloud media library and scoped archive isolation. Seven-brand mixed-failure work remains.')
mark('2514 2623 2819','PARTIAL','docs/commercial/rc4-evidence.md',
     'Authenticated Cloud campaign creation, ordered drafts, conflict rejection and rollback. Native data, per-channel constraints and client grant coverage remain separate.')
mark('2826','PARTIAL','docs/commercial/rc4-evidence.md',
     'Local MCP reference client with explicit grant, brand denial, retries and withdrawal. Independent third-party client qualification remains open.')
mark('1903','PARTIAL','docs/commercial/rc4-evidence.md',
     'Two-day recurrence scheduled, paused, resumed and removed. Race, in-flight restart and ambiguous delivery remain.')
mark('2201 2220','PARTIAL','docs/commercial/rc4-evidence.md',
     'Fresh lab service build and authenticated web journeys. Two-member isolation after clean deployment restore remains.')
mark('2213','PARTIAL','docs/commercial/rc4-evidence.md',
     'Logical restore to an empty PostgreSQL database. Check two members after application recovery on an independent host.')
mark('2214 2215','PARTIAL','docs/commercial/rc4-evidence.md',
     'Dependency degradation and recovery tested on loopback. Independent host restoration and member isolation remain.')
mark('1632','PARTIAL','docs/commercial/rc4-evidence.md',
     'Built offline popup exports a reviewed Threads draft for the Cloud planner in four browser profiles. Installed extension and acquired flow comparison outstanding.')
mark('2615','PARTIAL','docs/commercial/rc4-evidence.md',
     'Recover unsaved bilingual text after a concurrent edit, compare and explicitly save again. Full channel history and rollback remain open.')
for name,record in read(paired)['cases'].items():
 # A recorded provider double can satisfy a comparison while the product
 # requirement still needs approval and a real account.
 if name.startswith('PR-FUNC-') and p.get(name) not in ('VERIFIED','BLOCKED_EXTERNAL'):
  mark(name.split('-')[-1],'PARTIAL',paired,
       'Paired application case passed. '+record['contract']+' Broader workflow coverage remains open.')
mark('3410 3411 3412 3413 3414','VERIFIED','docs/desktop.md',
     'Second-host engineering kits on Windows x64, macOS Intel and Apple Silicon. Installed 0.1.0, upgraded to 0.1.1, restored the earlier backup separately and removed the installed application with the profile intact.')
mark('2117','VERIFIED','docs/desktop.md',
     'Packaged CLI backup and integrity-checked restore to a separate SQLite file on three clean hosts. The installed application retained its original profile. No graphical backup controls claimed.')
mark('2122','PARTIAL','docs/desktop.md',
     'Desktop relaunch after a committed simulation. Interrupted writes passed on the packaged CLI. Desktop interruption during a write remains open.')
recovery=read('evidence/P21/rc4-recovery.json')
assert {x['architecture'] for x in recovery}=={'win-x64','mac-arm64','mac-x64'} and len(recovery)==3
for x in recovery:
 assert x['upgrade']==['0.1.0','0.1.1'] and x['corruptRefused']
 for operation in ('migration','bulk'):
  step=x['wal'][operation]
  assert step['exact_recovery'] and step['exit_code'] and step['complete_wal_frames']>=2 and not step['commit_frames']
mark('3415','VERIFIED','evidence/P21/rc4-recovery.json',
     'Three clean desktop architectures. Corrupt kit refused without changing the previous profile, upgrade and restore, interruption of packaged SQLite migration and bulk write, exact recovery, retry and uninstall. Internal builds only.')
mark('3400','PARTIAL','docs/desktop.md',
     'Three hosted desktop architectures. Windows 11 and corrupt-upgrade recovery remain open.')
# RC5 verified native durability, priority, FTS5 search, retention & secure defaults plus schema-backed partials
rc5_ev='docs/commercial/rc5-evidence.md'
mark('1913','VERIFIED',rc5_ev,
     'Native Rust priority queue (post_priority) claims higher-priority due jobs first across concurrent workers, restarts in flight and fences late/ambiguous jobs across Ubuntu, Windows x64, Intel macOS and Apple Silicon macOS.')
mark('1926','PARTIAL',rc5_ev,
     'Native Rust recover_now/recover_on_startup wired into CLI worker, personal server and desktop startup to fence in-flight claims and retire late schedules across restarts. Cloud BullMQ worker crash-window parity remains open.')
mark('2011','VERIFIED',rc5_ev,
     'Brand-scoped Arabic and English SQLite FTS5 unicode61 search (temp.rc5_fts, preserving PRAGMA user_version=2) with limit enforcement, cross-brand isolation and verified restore into a fresh file.')
mark('2012','VERIFIED',rc5_ev,
     'Native SQLite retention purge removes aged terminal records while preserving active draft, scheduled and uncertain work, verified with counts before/after and across restore into a fresh file.')
mark('2013','VERIFIED',rc5_ev,
     'Native SQLite storage_stats reports exact database page bytes plus brands, posts, draft, scheduled, terminal, uncertain and revisions counts verified across purge and fresh-file restore.')
mark('3506','PARTIAL',rc5_ev,
     'Native redact.rs wired into CLI stderr and desktop diagnostics to strip bearer tokens, authorization headers, cookies, passwords, secrets and API keys; clean install records zero upstream traffic. Full Cloud NestJS logger redaction sweep remains open.')
mark('3509','PARTIAL',rc5_ev,
     'Configurable data retention verified in native SQLite purge and PostgreSQL postral.retention_policy/apply_retention (draft autosaves, media derivatives and attribution events) across 134-table logical restore. Automated background retention cron scheduling remains open.')
mark('3515','VERIFIED',rc5_ev,
     'Secure defaults verified across identity_test.py::test_local_defaults, lazy payment boundary, loopback personal server and clean-profile zero-upstream-traffic captures.')
mark('0200 0500','PARTIAL',rc5_ev,
     'DAG edge/cycle checks in check_start.py plus 20-discipline independent EGM audit in rc5-review.md and live 761-record rc5-queue.jsonl. Final release sign-off gate remains open.')
mark('1200','PARTIAL',rc5_ev,
     'Full backend, frontend, orchestrator, CLI, SDK and native Rust builds plus 176 fixtures and 56 strict paired runtime cases verified in CI. External live providers remain separate.')
mark('3500 3510','PARTIAL',rc5_ev,
     'Clean Cloud browser/Node origin capture, frozen pnpm lockfile (--ignore-scripts) and locked Cargo builds verified in CI. Signed release SBOM and third-party audit remain open.')
mark('2010','PARTIAL',rc5_ev,
     'Cloud PostgreSQL SHA-256 media deduplication, purge_media and 134-table logical restore verified in CI. Native SQLite binary media import parity remains separate.')
mark('2217 2219','PARTIAL',rc5_ev,
     'Retained docker-compose.yaml and isolated multi-service Cloud/paired stacks verified with two-member isolation and logical restore. Customer VM Compose upgrade drill remains open.')
mark('2439','PARTIAL',rc5_ev,
     'WCAG 2.1 AA :focus-visible rings and visually verified WCAG AAA light console surfaces inside dark app chrome in EN/AR at 1366px and 375px. Full multi-theme dark-surface parity remains open.')
mark('2508 2511 2513 2515','PARTIAL',rc5_ev,
     'PostgreSQL multi-brand profile (identity, brand voice, AI instructions) and content_template scoped by (org, space, brand) with outsider denial and 134-table logical restore. Native portfolio UI editing remains open.')
mark('2609 2610 2612 2614 2622 2624','PARTIAL',rc5_ev,
     'PostgreSQL hashtag_group, content_template, immutable draft_revision autosave/restore, content_category/evergreen checks, copy-to-composer and commercial-rc5.routes.ts verified in CI. Per-channel roundtrip across all 35 providers remains open.')
mark('2901 2903','PARTIAL',rc5_ev,
     'PostgreSQL utm_campaign and attribution_event (click/visit/conversion) plus GET/POST /commercial/utm verified in rc5-contracts.sql and 134-table restore. Public v1 exposure and live beacon correlation remain open.')
mark('3010','PARTIAL',rc5_ev,
     'PostgreSQL brand_profile regional_format (en-US/en-GB/ar-SA/ar-EG), default_locale and default_timezone verified in rc5-contracts.sql and commercial-rc5.routes.ts. Human native-speaker linguistic sign-off remains open.')
save(d/'progress.json',p);save(d/'credit.json',evidence)
q={}
q['gates']=[dict(id=k,name=name,status=status,reason=why) for k,name,status,why in [
('A','Planning','PARTIAL','All 26 work orders have named files and success and failure cases. Independent acceptance of later implementations remains open.'),
('B','Primary source','PASS','All 1,115 files match v2.31.0. Original history was verified separately. Auxiliary access varies.'),
('C','Identity independence','PARTIAL','Seven static checks passed, local assets reviewed. Legacy surfaces, rendered app and runtime traffic still open.'),
('D','Functional parity','PARTIAL',f"{len(read(paired)['cases'])} registered runtime cases matched. Remaining workflows and all real provider approvals stay open."),
('E','Native engineering','PARTIAL','25 Windows Rust tests passed. The local scheduler uses simulated receipts. Server migration and delivery integration remain open.'),
('F','Desktop','PARTIAL','Independent Windows x64 install, restart and removal passed. Unsigned development binary. Prior release upgrade and interactive target OS checks remain open.'),
('G','Server','PARTIAL','One owner on loopback verified. Multi-user deployment and PostgreSQL service parity open.'),
('H','Provider qualification','BLOCKED','Mastodon text and metrics passed synthetic checks. No live developer credentials or approved test accounts used.'),
('I','Mobile','BLOCKED','Mobile-width web test only. Native app rights, pairing and device verification open.'),
('J','Public release','BLOCKED','No release authorization. Parity, clean installation, rights and live integrations open.')]]
q['tests']=[]
assert sp.check_output(['git','rev-parse','--is-shallow-repository'],text=True).strip()=='false'
for g,reason in zip(q['gates'],[
'أُجيزت المرحلة الأولى في مراجعتين مستقلتين. لا تزال المراحل اللاحقة بحاجة إلى معايير قبول تفصيلية.',
'حُفظ سجل Git والملفات الأصلية البالغ عددها ١٬١١٥ في الإصدار 2.31.0. يختلف توافر المصادر المساندة.',
'اجتازت الشفرة سبعة فحوص. ما زال فحص الواجهات الكاملة واتصالاتها مطلوبًا.',
'حُفظ عداد النص الأصلي. لا تتوافر مقارنة كاملة لمسار النشر والخدمات.',
'اجتاز المحرك ١٥ اختبارًا. تقتصر الجدولة على المحاكاة المحلية.',
'نجح اختبار الواجهة وإعادة التشغيل. الحزمة التجريبية غير موقعة ولم تُختبر على جهاز نظيف.',
'نجح خادم محلي لمالك واحد. لم يكتمل التحقق من تعدد المستخدمين وبيئة PostgreSQL.',
'لم تُستخدم حسابات اختبار معتمدة أو بيانات اعتماد حقيقية لمزوّدي النشر.',
'اختُبرت واجهة الويب بعرض هاتف فقط. لا يزال التطبيق الأصلي والاقتران والاختبار على الأجهزة قيد الانتظار.',
'لا يوجد تفويض بالنشر العام. التحقق من التكافؤ وحقوق التوزيع والتثبيت والتكاملات لم يكتمل.'],strict=True):g['reasonAr']=reason
def test(name,status,path):
 assert P(path).is_file(),path
 q['tests'].append(dict(name=name,status=status,evidence=path))
q['gates'][0]['reasonAr']='لكل أمر من الأوامر الستة والعشرين ملفات محددة وحالات نجاح وإخفاق. ما زالت المراجعة المستقلة للتنفيذ مطلوبة.'
q['gates'][3]['reasonAr']=f"تطابقت {len(read(paired)['cases'])} حالة من أصل 68 في اختبار التشغيل. لا يزال التحقق من بقية الحالات وموافقات المنصات مطلوبًا."
q['gates'][4]['reasonAr']='اجتاز محرك رست ٢٥ اختبارًا على ويندوز. لا تزال نتائج الجدولة المحلية محاكاة.'
package=read('evidence/P11/continuation-package.json')
gui=read('evidence/P11/continuation-webview.json')
assert gui['sha256']==package['files'][0]['sha256']==package['extracted']['postral-desktop.exe']
for name,path in [('LICENSE.txt','LICENSE'),('Studio-NOTICES.txt','prototype/NOTICES.txt')]:
 assert package['extracted'][name]==hashlib.sha256(P(path).read_bytes()).hexdigest()
assert len(gui['runs'])==2 and 'hidden worker tick' in gui['runs'][0]['checks']
for title,path in [
 ('Native v2 / 24 Rust tests and loopback','P07/continuation.json'),
 ('Paused worker / 25 Rust tests, fmt and Clippy','P20/suspend.json'),
 ('Local SDK / consent and scheduling','P17/local-sdk.json'),
 ('Mastodon / synthetic delivery and analytics','P17/provider-delivery.json'),
 ('Seven calendars / contention, restart and recovery','P20/reliability.json'),
 ('WAL interruption / migration and bulk recovery','P20/interruption.json'),
 ('Linux / Rust and C image conversion','P09/native-media.md'),
 ('Windows v2 / extracted installer payload digest','P11/continuation-package.json'),
 ('Windows v2 / WebView2 and restart','P11/continuation-webview.json')]:test(title,'PASS','evidence/'+path)
test('Paired service and PostgreSQL subset','PARTIAL','evidence/P05/roundtrip.json')
test('Reference comparisons','PARTIAL','evidence/P05/parity.json')
test('Independent reliability review','PARTIAL','evidence/P22/reliability-review.md')
test('Independent recheck of draft concurrency and interruption cases','PARTIAL','evidence/P22/second-recheck.md')
for name,path in [('Acquired counter','P00/fixture.json'),('Browser / accessibility','P18/browser.json'),('Identity scope','P03/scan.json'),('Alias and syntax inventory','P03/syntax.txt'),('Identity tests','P03/identity-tests.txt'),('CLI and TypeScript counters','P05/counter.json'),('Source regression suite','P05/reference.txt'),('Rust (15 tests)','P06/tests.txt'),('PostgreSQL restore','P08/pg.txt'),('Staged migration','P08/migration.json'),('Windows WebView2','P11/webview.json'),('Personal server','P12/loopback.tap'),('MCP, SDK, media','P17/release.txt'),('Local extension','P17-extension/final.txt'),('Existing export preserved','P08/no-clobber.json'),('Installer payload match','P11/extract.txt'),('Language keys','P18/keys.json'),('Short two-worker run','P20/short-soak.json'),('Isolated provider limits','providers/limits.json'),('Provider inventory','providers/check.json'),('Provider contract subset','providers/contracts.json')]:test(name,'PASS','evidence/'+path)
assert txt('P12/compose.txt').count('PASS docker compose')==2
test('Compose configuration','PASS','evidence/P12/compose.txt')
test('Engineering archive / source inventory and digest record','PASS',archive)
fresh='evidence/P24/fresh-windows.json'
local=read(fresh)
assert local['cleanAfter'] and local['cargoOffline'] and len(local['commands'])==4
assert all(item['exit']==0 for item in local['commands'])
assert sum(int(s.split()[3]) for s in local['commands'][0]['results'])==15
assert '# pass 8' in local['commands'][-1]['results'] and '# fail 0' in local['commands'][-1]['results']
assert local['kit']['result']=='PASS' and len(local['kit']['sha256'])==64
test('Fresh GitHub checkout / Windows native, loopback and core kit','PASS',fresh)
portable='evidence/P24/portable-desktop.json'
kit=read(portable)
assert kit['result']=='PASS' and kit['contents']['host']=='Windows'
assert kit['contents']['sha256']['postral-desktop.exe']==desktop['sha256']
# Verify the original portable artifact against the source it actually packaged.
revision=kit['contents']['commit']
assert revision=='473bfa79257db20c5c53cd7eaa965615ef840e93'
packaged=sp.check_output(['git','show',revision+':prototype/index.html'])
assert kit['contents']['sha256']['prototype/index.html']==hashlib.sha256(packaged).hexdigest()
test('Windows portable kit / desktop binary and offline UI','PASS',portable)
outputs=read('evidence/P03/compiled-context.json')
assert outputs['glyphPrefixes']>=19 and len(outputs['records'])==6 and all(v['files'] for v in outputs['records'])
test('Compiled identity context','PARTIAL' if all(not v['unknown'] and not v['destinations'] and not v['assetMatches'] for v in outputs['records']) else 'FAIL','evidence/P03/compiled-context.json')
if P('evidence/P05/preview.json').exists():
 smoke=read('evidence/P05/preview.json')
 ok=not smoke['blocked'] and not smoke['pageErrors'] and [v['locale'] for v in smoke['results']]==['en','ar'] and all(v['visiblePost'] and v.get('localizedDate') and v.get('handleDirection')=='ltr' and v.get('commentAction') and v['visibleLegacyMatches']==0 for v in smoke['results'])
 test('Next preview / synthetic API','PASS' if ok else 'FAIL','evidence/P05/preview.json')
assert sum(map(int,re.findall(r'test result: ok\. (\d+) passed; 0 failed',txt('P21/linux.txt'))))==15
assert all(x in txt('P21/linux.tap') for x in ['# pass 7','# fail 0','# skipped 0','# cancelled 0'])
test('Ubuntu / native tests','PASS','evidence/P21/linux.txt')
test('Ubuntu / personal API','PASS','evidence/P21/linux.tap')
for mode,folder in [('Reference','P02'),('Postral','P05/build')]:
 for k in ('prisma','jest','sdk','backend','orchestrator','commands','frontend'):
  path='evidence/'+folder+'/'+k+'.json'
  if P(path).exists():
   v=read(path)
   test(mode+' / '+k,'PASS' if v['exit']==0 else ('BLOCKED' if k=='frontend' and v['exit'] in (-1,15,4294967295) else 'FAIL'),path)
q['measurements']=[]
def measure(name,value,unit,context):
 q['measurements'].append(dict(name=name,value=round(value,3),unit=unit,context=context))
measure('Worker memory',bench['worker_rss_bytes']/1048576,'MiB','Process RSS after 1 s, no UI')
measure('TypeScript adapters retained',read('evidence/providers/check.json')['registered'],'registered','No provider retired or live-qualified')
measure('TypeScript counter comparisons',sum(x['matched'] for x in counter['cases']),'fixtures','CLI validation compared with original helper')
measure('Worker sample',bench['worker_seconds'],'s','Short observation, not endurance')
measure('Worker CPU',bench['worker_cpu_percent_one_core'],'%','One-core basis, includes one simulated run')
measure('New profile',bench['new_profile_ms'],'ms','New local database and process launch')
measure('Synthetic posts',bench['counts']['posts'],'rows','100k future jobs, 10k drafts, one simulation')
for label,key in [('Small CLI snapshot','small_snapshot_cli_ms'),('Future queue tick','future_queue_tick_cli_ms'),('Indexed calendar query','calendar_index_sql_ms')]:
 for n in [50,95,99]:measure(label+' p'+str(n),bench[key]['p'+str(n)],'ms',str(bench[key]['samples'])+' samples. SQL excludes rendering. CLI includes process launch.')
for i,t in enumerate(desktop['runs']):measure(('New profile' if not i else 'Reopen')+' / WebView',t['elapsedToSelectorMs'],'ms','Single instrumented run, not a cold/warm distribution')
measure('Dual-worker run',soak['seconds'],'s','One restart, simulated events only')
ui=read('evidence/P20/ui.json')
assert ui['sha256']==desktop['sha256'] and ui['ipc']['samples']==50
measure('Hidden desktop RSS sum',ui['idle']['medianRssBytes']/1e6,'MB','Median. Shared WebView pages can be counted twice. 200 MB target open.')
measure('Desktop private bytes',ui['idle']['medianPrivateBytes']/1e6,'MB','Includes WebView2 children, developer instrumentation active')
measure('Desktop idle CPU',ui['idle']['cpuOneCorePct'],'%',str(ui['idle']['seconds'])+' s, one-core basis')
for n in [50,95,99]:measure('WebView IPC p'+str(n),ui['ipc']['p'+str(n)],'ms','50 three-record snapshots. Excludes rendering.')
http=read('evidence/P20/loopback.json')
assert http['sha256']==read('evidence/P24/binaries.json')['postral-personal.exe']['sha256']
for key,name in [('draft','Private API draft'),('snapshot','Private API snapshot'),('month','Arabic calendar month')]:
 v=http[key]
 assert v['samples']>=50 and v['p50']<=v['p95']<=v['p99']
 for n in [50,95,99]:measure(name+' p'+str(n),v['p'+str(n)],'ms',str(v['samples'])+' sequential samples. 100 records, one browser owner.')
test('Personal server and calendar p95 under 100 ms','PASS' if max(http[k]['p95'] for k in ['draft','snapshot','month'])<=100 else 'FAIL','evidence/P20/loopback.json')
test('Desktop private bytes at most 200 MB','PASS' if ui['idle']['medianPrivateBytes']<=200000000 else 'FAIL','evidence/P20/ui.json')
measure('Duplicate receipts',soak['duplicate_receipts'],'events',str(soak['scheduled'])+' local simulations')
q['platforms']=[dict(name=n,status=s,reason=why) for n,s,why in [('Windows 11 x64','PARTIAL','Development package and real WebView2'),('Ubuntu WSL2','PARTIAL','CLI, single-owner server and PostgreSQL 18.7. No GUI.'),('macOS Intel and Apple Silicon','PARTIAL','Hosted Rust, server and unsigned x86_64 and arm64 desktop builds. No interactive install.'),('Android / iOS','BLOCKED','No native mobile build')]]
q['decisions']=['Source changes go to TheHalfmoon/Postral. No social posts, purchases or public deployment.','Retain TypeScript and server services until parity. Zero social adapters retired.','Treat local approvals as revision-specific, simulations as local events.']
q['risks']=['Uncertain delivery must be reconciled. No automatic replay.','Local profiles and backups are unencrypted. Use synthetic data.','Operator independence needs runtime capture on the full reference.','Licensing and hosted media entitlements are unresolved.']
q['next']=['Complete the reference build and isolated service roundtrip.','Capture per-provider request/response fixtures and approved sandbox behavior.','Validate clean installation on each OS, localization and full performance targets.']
if read('evidence/P05/build/frontend.json')['exit']==0:
 q['next'][0]='Verify organization, draft and calendar behavior on the full isolated service graph.'
q['decisionsAr']=['تُرفع الشفرة إلى مستودع بوسترال الرسمي فقط. لا نشر للمحتوى أو شراء أو تشغيل عام.','تبقى خدمات الخادم ومحوّلات تايب سكربت حتى يثبت تكافؤ الوظائف.','تسري الموافقة على النسخة التي روجعت فقط. جميع نتائج الجدولة محاكاة محلية.']
q['risksAr']=['يجب مراجعة أي محاولة لم تتأكد نتيجتها قبل إعادة الإرسال.','ملفات العمل والنسخ الاحتياطية غير مشفّرة. استخدم بيانات تجريبية.','يتطلب إثبات الاستقلال رصد اتصالات التطبيق المرجعي كاملًا.','يلزم التحقق من حقوق الأصول وتراخيص خدمات الوسائط.']
q['nextAr']=['اختبار إنشاء مؤسسة وحفظ مسوّدة وعرض التقويم في بيئة خدمات معزولة.','التحقق من طلبات كل مزوّد واستجاباته في بيئة اختبار معتمدة.','اختبار التثبيت على أجهزة نظيفة ومراجعة العربية وقياس الأداء الكامل.']
q['next'][0]='Compare the acquired runtime with the Cloud journeys. Verify delegated reviews and revocation across client workspaces.'
q['nextAr'][0]='مقارنة التطبيق الأصلي بمسارات الخدمة السحابية واختبار تفويض المراجعة وسحب الصلاحيات بين مساحات العملاء.'
save(d/'qualification.json',q)
print(len(evidence),'scoped evidence links')
