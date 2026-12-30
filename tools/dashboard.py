"""Generate an offline bilingual dashboard from the maintained Postral registers."""
from pathlib import Path
from argparse import ArgumentParser
import json,re

root = Path(__file__).resolve().parents[1]
docs = root/'docs/master-plan-v1'
parser = ArgumentParser()
parser.add_argument('--root',default='../../',help='Relative evidence and repository root, resolved from dashboard.html')
args=parser.parse_args()
if not re.fullmatch(r'(?:[.\w -]+/)*[.\w -]*',args.root):
    parser.error('Use a relative directory with / separators')
def load(name,optional=False):
    file=docs/(name+'.json')
    if optional and not file.is_file(): return {}
    return json.loads(file.read_text(encoding='utf-8-sig'))
reg=load('register')
qual=load('qualification',True)
pr=load('providers')
sources=load('sources')
paths=set()
for row in reg['orders']+reg['requirements']+reg['parity']+qual.get('tests',[]):
    for path in [*row.get('source',[]),*row.get('files',[]),row.get('evidence'),row.get('implementation'),row.get('comparison',{}).get('evidence')]:
        if path and isinstance(path,str): paths.add(path)
paths.update('docs/master-plan-v1/'+x for x in ['Plan.md','mandate.txt','engineering.md','market.md','providers.md','providers.json','sources.json','register.json','qualification.json'])
paths.update(['evidence/providers/check.json','evidence/providers/contracts.json'])
paths.update(p['file'] for p in pr['providers'])
def exists(path):
    local=(root/path).resolve()
    return local.is_relative_to(root) and local.exists()
data=dict(**reg,q=qual,providers=pr['providers'],revision=pr['revision'],sources=sources,
          docs='docs/master-plan-v1/',base=args.root.rstrip('/')+'/' if args.root else './',
          links=sorted(x for x in paths if exists(x)))
payload=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
page=r'''<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>Postral · Engineering</title>
<style>
:root{--ink:#142a36;--dim:#536b77;--line:#d8e3e5;--tint:#ecf4f3;--accent:#086c63;--paper:#fff;--shade:#f4f7f8}
*{box-sizing:border-box}body{margin:0;color:var(--ink);background:var(--shade);font:15px/1.55 "Segoe UI",Tahoma,Arial,sans-serif}
html[lang=ar] body{font:16px/1.75 Tahoma,"Segoe UI",Arial,sans-serif}
button,input,select{font:inherit;color:inherit;border:1px solid var(--line);background:#fff;border-radius:8px;padding:9px 14px;max-width:100%}
button,summary,select{cursor:pointer}button:hover,summary:hover{color:var(--accent);border-color:#83bdb5}
a{color:#00695e;text-underline-offset:3px}button:focus-visible,a:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #d1840c;outline-offset:3px}
main,article,section,aside,header,div{min-width:0}h1,h2,h3,p{margin:0}h1{font-size:clamp(29px,4vw,40px);line-height:1.25;font-weight:650;letter-spacing:-.03em}html[lang=ar] h1{letter-spacing:0}
h2{font-size:19px;font-weight:650}h3{font-size:16px}small,.dim{color:var(--dim);font-size:14px}bdi,a,code{overflow-wrap:anywhere}
code,.mono{font:13px/1.55 Consolas,monospace;direction:ltr;unicode-bidi:isolate}
aside{background:#102934;color:#e3eeee;position:fixed;inset:0 auto 0 0;width:234px;display:flex;flex-direction:column;gap:22px;padding:27px 16px 22px;overflow:auto}
[dir=rtl] aside{inset:0 0 0 auto}
.brand,.flex,.bar,nav button,.metric-head{display:flex;align-items:center;gap:12px}
.brand{margin-inline:8px;color:#fff;font:600 25px "Segoe UI",sans-serif;letter-spacing:-1px}
.brand svg{width:36px;height:36px}
nav{display:grid;gap:5px}nav button,aside button{background:none;border-color:transparent;color:#dbebeb;text-align:start}
nav button{font-weight:500;white-space:nowrap;padding:11px}nav svg{width:19px;height:19px;flex:none}
nav button[aria-current=page]{background:#24515a;color:white;box-shadow:inset 3px 0 #9ee9d7}
[dir=rtl] nav button[aria-current=page]{box-shadow:inset -3px 0 #9ee9d7}
aside button:hover{color:#fff;background:#244751;border-color:#4d7478}
aside footer{margin-block-start:auto;padding:12px;color:#b9d2d7;font-size:13px;border-top:1px solid #294650}
aside footer code{display:block;color:#fff;margin-top:4px}
.shell{margin-inline-start:234px}.wrap{max-width:1520px;margin:auto;padding:24px clamp(18px,4vw,64px) 50px}
.bar,.metric-head{justify-content:space-between}.bar{margin-block-end:28px;flex-wrap:wrap}.crumb{font-weight:600;color:var(--dim);font-size:14px}
#lang{font-weight:600;padding:6px 14px;border-radius:20px}.intro{margin-block:6px 24px;color:var(--dim);max-width:80ch}
.metrics,.split,.gates,.stack,.docs{display:grid;gap:15px}.metrics{grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:24px}
.gates{grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));margin-block:13px 25px}
.split{grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:18px}
article,.card,details{background:var(--paper);border:1px solid var(--line);border-radius:13px;padding:18px 20px}
article h2{margin-bottom:12px}.metric strong{font-size:32px;font-weight:630;line-height:1.3}.metric .dim{display:block;margin-bottom:6px}.metric span{color:var(--dim);margin-inline-start:6px}
.metric-head{align-items:start;flex-wrap:wrap}.gate h3{margin-block:12px 5px}.gate bdi.dim{display:block}
.gate .mono{background:var(--tint);font-weight:700;padding:2px 9px;border-radius:5px}
.badge{display:inline-flex;gap:6px;align-items:center;padding:3px 9px;font-size:13px;font-weight:600;border-radius:16px;background:#edf1f3;color:#415867;white-space:normal;overflow-wrap:anywhere}
.badge:before{content:"";width:6px;height:6px;background:currentColor;border-radius:50%;flex:none}.good{background:#ddf5ea;color:#126447}.warn{background:#fff0cb;color:#825200}.bad{background:#fce7e4;color:#a02d28}.active{background:#e1effb;color:#1e5386}
.filters,.chips,.docs{display:flex;gap:9px;flex-wrap:wrap;align-items:center}.filters{margin-bottom:12px}.filters input{flex:2 1 220px;min-width:0}.filters select{flex:1 1 130px;min-width:0}.chips button{font-size:14px;padding:5px 10px}.chips button[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:white}
details{padding:0;overflow-wrap:anywhere}summary{padding:15px 18px}summary::marker{color:var(--accent)}summary .mono{color:var(--accent);font-weight:650;margin-inline:4px 10px}summary bdi{font-weight:550}
.row{display:inline-flex;vertical-align:middle;align-items:center;gap:12px;justify-content:space-between;width:calc(100% - 26px)}
.row .badge{flex:none}.row>span{min-width:0}details[open] summary{border-bottom:1px solid var(--line)}
dl{display:grid;grid-template-columns:minmax(105px,20%) 1fr;margin:0;padding:12px 20px 18px;gap:9px 18px}dt{color:var(--dim);font-size:14px}dd{margin:0;min-width:0}dd button,.inline{font-size:14px;padding:2px 8px;margin:2px;color:var(--accent)}
.item{padding-block:12px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}.item:last-child{border:0;padding-bottom:0}.item:first-of-type{padding-top:2px}
.item .dim{display:block;margin-top:4px}.docs{margin:16px 0}.docs a{background:white;border:1px solid var(--line);border-radius:8px;padding:6px 11px;text-decoration:none}
.empty{margin:14px 0;color:var(--dim)}.stack{gap:9px}.space{margin-block:20px 12px}
.flow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:18px 0}.flow article{border-top:3px solid #269488;padding:16px}.flow p{margin:10px 0}
.track{border-inline-start:2px solid #96bdb7;padding-inline-start:18px;margin-inline-start:10px}.track h3{position:relative;margin-block:16px 6px;font-size:14px;color:var(--dim)}.track h3:before{content:"";position:absolute;inset-inline-start:-25px;top:5px;width:11px;height:11px;background:#18776e;border-radius:50%}
.track button{margin:3px;padding:7px 11px;text-align:start}.track .mono{font-weight:bold;color:var(--accent);margin-inline-end:6px}
#records{margin-top:12px}.notice{border-inline-start:4px solid #cd951f;padding:10px 14px;background:#fff6df;margin-block-end:18px}
@media(max-width:1100px){.metrics,.flow{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:880px){aside,[dir=rtl] aside{position:static;width:auto;padding:15px 16px 10px;gap:12px;overflow:visible}nav{display:flex;overflow:auto;padding:4px}nav button{padding:8px 10px}aside footer{display:none}.shell{margin:0}.wrap{padding:16px}.bar{margin-bottom:18px}.brand{font-size:22px}.brand svg{width:30px;height:30px}}
@media(max-width:610px){.split,.flow{grid-template-columns:1fr}.metrics{gap:9px}.metric{padding:13px}.metric strong{font-size:25px}.metric .dim{font-size:13px}.row{align-items:flex-start;flex-direction:column;gap:6px}dl{display:block}dt{margin-top:9px}.bar{gap:6px}.crumb{max-width:65%}summary{padding:13px}.filters select{flex-basis:100px}.filters input{flex-basis:100%}}
@media print{aside,.bar,.filters{display:none}.shell{margin:0}.wrap{padding:0}article,details{break-inside:avoid}}
</style></head><body>
<aside><div class="brand" dir="ltr"><svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#a6efdb"/><path d="M9 28V8h12a7 7 0 1 1 0 14h-4l4-5a2 2 0 1 0 0-4h-7v15z" fill="#102934"/></svg>Postral</div><nav></nav><footer></footer></aside>
<div class="shell"><div class="wrap"><header class="bar"><div class="crumb"></div><button id="lang"></button></header><main id="main" tabindex="-1"></main></div></div>
<script id="data" type="application/json">__PAYLOAD__</script>
<script>
'use strict';
const d=JSON.parse(document.querySelector('#data').textContent),q=d.q,main=document.querySelector('#main'),links=new Set(d.links);
const $=s=>document.querySelector(s),list=x=>Array.isArray(x)?x:[],t=(en,ar)=>arabic?ar:en;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const b=s=>'<bdi dir="auto">'+esc(s??'—')+'</bdi>',code=s=>'<code>'+esc(s)+'</code>';
let arabic=new URLSearchParams(location.search).get('lang')==='ar',page='home',query='',picked='',gate='',focusId='';
const tabs={
 home:['Overview','نظرة عامة','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
 map:['Architecture','البنية التقنية','M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4 M6 16v-4h12v4'],
 orders:['Work orders','أوامر العمل','M5 4h14v17H5z M9 8h6 M9 12h6 M9 16h4'],
 requirements:['Traceability','تتبّع المتطلبات','M6 5h12 M6 12h12 M6 19h12 M3 5h.1 M3 12h.1 M3 19h.1'],
 parity:['Feature parity','تكافؤ الوظائف','M3 7h18l-4-4 M21 17H3l4 4'],
 providers:['Providers','مزوّدو النشر','M8 4v5 M16 4v5 M5 9h14v2a7 7 0 0 1-14 0z M12 18v4'],
 sources:['Source inventory','سجل المصادر','M3 6h7l2 2h9v12H3z'],
 qa:['Qualification','نتائج التأهيل','M3 20h18 M6 16V9 M12 16V4 M18 16v-5'],
 issues:['Risks & actions','المخاطر والإجراءات','M12 3 2 21h20z M12 9v5 M12 17v.1']
};
const labels={PASS:'اجتاز',PASSED:'اجتاز',PARTIAL:'جزئي',FAIL:'أخفق',FAILED:'أخفق',BLOCKED:'متعذّر',NOT_APPLICABLE:'لا ينطبق',NOT_STARTED:'لم يبدأ',IN_PROGRESS:'قيد التنفيذ',UNKNOWN:'غير معروف',UNVERIFIED:'لم يُتحقق',DONE:'مكتمل',COMPLETE:'مكتمل',COMPLETED:'مكتمل',PENDING:'قيد الانتظار',UNTESTED:'لم يُختبر',SKIPPED:'تم تخطّيه','public metadata':'بيانات عامة','acquired v2.31.0':'تم الحصول عليه v2.31.0'};
Object.assign(labels,{
'BLOCKED_EXTERNAL':'بانتظار متطلبات خارجية','IMPLEMENTED':'مُنفّذ','VERIFIED':'تم التحقّق','UNAVAILABLE_IN_SOURCE':'غير متاح في المصدر',
'npm metadata':'بيانات حزمة npm','not acquired, public lookup unavailable':'لم يتم الحصول عليه، والبحث العام غير متاح',
'documentation only, see market review':'توثيق فقط، راجع دراسة السوق','no readable Git HEAD':'تعذّرت قراءة مرجع Git HEAD',
'shallow Git objects acquired for reference, no code imported':'مرجع Git جزئي دون استيراد شفرة','tracked path review':'مراجعة مسار مسجّل',
'IN_REVIEW':'قيد المراجعة','READY':'جاهز','OPEN':'مفتوح','PLANNED':'مخطّط له'});
const status=s=>arabic&&labels[s]?labels[s]:String(s||'UNVERIFIED').replaceAll('_',' ');
const isDone=s=>['PASS','PASSED','COMPLETE','DONE','COMPLETED','VERIFIED'].includes(s);
const badge=s=>'<span class="badge '+(isDone(s)?'good':['FAIL','FAILED','BLOCKED'].includes(s)?'bad':s==='PARTIAL'?'warn':s==='IN_PROGRESS'?'active':'')+'">'+b(status(s||'UNVERIFIED'))+'</span>';
const navButton=(dest,id,title=id)=>'<button class="inline" data-go="'+dest+'" data-id="'+esc(id)+'">'+b(title)+'</button>';
const file=path=>links.has(path)?'<a target="_blank" rel="noopener" dir="ltr" href="'+esc(d.base+path.split('/').map(encodeURIComponent).join('/'))+'">'+esc(path)+'</a>':code(path);
const docs=names=>'<div class="docs">'+names.filter(n=>links.has(d.docs+n)).map(n=>'<a target="_blank" rel="noopener" href="'+esc(d.base+d.docs+n)+'">'+esc(n)+'</a>').join('')+'</div>';
const empty=()=>'<p class="empty">'+t('No records supplied.','لم تُسجّل بيانات بعد.')+'</p>';
const heading=(title,intro)=>'<h1>'+title+'</h1><p class="intro">'+intro+'</p>';
const metric=(label,n,total)=>'<article class="metric"><small class="dim">'+label+'</small><bdi dir="ltr"><strong>'+esc(n)+'</strong>'+(total==null?'':'<span>/ '+esc(total)+'</span>')+'</bdi></article>';
const section=(name,content)=>'<article><h2>'+name+'</h2>'+(content||empty())+'</article>';
const items=arr=>list(arr).map(x=>'<div class="item">'+b(x)+'</div>').join('');
const gates=list(q.gates),gateNames=['اكتمال التخطيط','اكتمال جمع المصادر','استقلال هوية المنتج','تكافؤ الوظائف','اكتمال المكوّنات الأصلية','جاهزية سطح المكتب','جاهزية الخادم','تأهيل المزوّدين','جاهزية الجوّال','جاهزية الإصدار العام'];
const gateName=g=>arabic&&/^[A-J]$/.test(g.id)?gateNames[g.id.charCodeAt(0)-65]:g.name;
const title=key=>t(...tabs[key]),count=a=>a.filter(x=>isDone(x.status)).length;
const gatesHtml=arr=>arr.map(g=>'<article class="gate"><div class="metric-head"><span class="mono">'+esc(g.id)+'</span>'+badge(g.status)+'</div><h3>'+b(gateName(g))+'</h3><bdi class="dim" dir="auto">'+esc(arabic&&g.reasonAr?g.reasonAr:g.reason)+'</bdi></article>').join('');
const docsPanel=()=>docs(['Plan.md','mandate.txt','engineering.md','market.md','providers.md','register.json','sources.json','providers.json','qualification.json']);
function overview(){
 const registered=d.providers.filter(p=>p.registered);
 return heading(t('Engineering readiness','الجاهزية الهندسية'),t('Each release decision has its own evidence. Counts reflect the saved records.','لكل قرار إصدار أدلته الخاصة. تعكس الأعداد السجلات المحفوظة.'))+
 '<div class="metrics">'+metric(t('Work orders complete','أوامر العمل المكتملة'),count(d.orders),d.orders.length)+metric(t('Requirements complete','المتطلبات المكتملة'),count(d.requirements),d.requirements.length)+metric(t('Parity rows passed','بنود التكافؤ المجتازة'),d.parity.filter(x=>x.status==='PASS').length,d.parity.length)+metric(t('Registered adapters qualified','المحوّلات المسجّلة المؤهلة'),registered.filter(x=>x.qualification==='PASS').length,registered.length)+'</div>'+
 '<h2>'+t('Release gates','بوابات الإصدار')+'</h2>'+(gates.length?'<div class="gates">'+gatesHtml(gates)+'</div>':'<p class="notice">'+t('No qualification decisions recorded yet.','لم تُسجّل قرارات التأهيل بعد.')+'</p>')+
 '<div class="split">'+section(t('Next actions','الإجراءات التالية'),items(q.next))+section(t('Open risks','المخاطر القائمة'),items(q.risks))+'</div>'+
 '<h2>'+t('Project records','سجلات المشروع')+'</h2>'+docsPanel();
}
function architecture(){
 const boundaries=[
 ['Interfaces','الواجهات','TypeScript · WebView · Expo',['P11','P13','P18','P19']],
 ['Application services','خدمات التطبيق','Rust · CLI · MCP · HTTP',['P06','P14','P15','P16','P17']],
 ['Storage & scheduling','التخزين والجدولة','SQLite · PostgreSQL',['P07','P08','P12']],
 ['Media & channels','الوسائط والقنوات','FFmpeg · TypeScript',['P09','P10']]];
 return heading(title('map'),t('Target design. Select any work order to inspect its evidence, prerequisites and rollback plan.','التصميم المستهدف. اختر أمر عمل للاطّلاع على أدلته ومتطلباته وخطة التراجع.'))+
 '<div class="flow">'+boundaries.map(([en,ar,tech,ids])=>'<article><h3>'+t(en,ar)+'</h3><p class="dim">'+b(tech)+'</p>'+ids.filter(id=>d.orders.some(x=>x.id===id)).map(id=>navButton('orders',id)).join('')+'</article>').join('')+'</div>'+
 '<h2>'+t('Migration and independence','الانتقال والاستقلالية')+'</h2><div class="gates">'+(gatesHtml(gates.filter(g=>['C','D','E'].includes(g.id)))||empty())+'</div>'+
 section(t('TypeScript dependency reduction','خفض الاعتماد على تايب سكربت'),measurements(list(q.measurements).filter(m=>/typescript|node\.js|\bts\b/i.test(m.name))))+
 '<h2 class="space">'+t('Dependency layers','مستويات الاعتماد')+'</h2><div class="track">'+d.layers.map((ids,i)=>'<h3>'+t('Layer ','المستوى ')+(i+1)+'</h3>'+ids.map(id=>{const r=d.orders.find(x=>x.id===id);return '<button data-go="orders" data-id="'+esc(id)+'"><span class="mono">'+esc(id)+'</span>'+b(r.owner)+' '+badge(r.status)+'</button>'}).join('')).join('')+'</div>'+docs(['Plan.md','engineering.md']);
}
function measurements(arr){return arr.map(m=>'<div class="item"><div class="metric-head">'+b(m.name)+'<strong dir="ltr">'+esc(m.value)+' '+esc(m.unit)+'</strong></div><span class="dim">'+b(m.context)+'</span></div>').join('')}
function qa(){
 const result=x=>'<div class="item"><div class="metric-head">'+b(x.name)+badge(x.status)+'</div><span class="dim">'+(x.evidence?file(x.evidence):b(x.reason))+'</span></div>';
 return heading(title('qa'),t('Recorded tests, benchmarks and platform checks. Missing results remain unverified.','الاختبارات والقياسات وفحوص المنصات المسجّلة. تظل النتائج الغائبة دون تحقّق.'))+
 '<div class="split">'+section(t('Tests','الاختبارات'),list(q.tests).map(result).join(''))+'<div class="stack">'+section(t('Performance & measurements','الأداء والقياسات'),measurements(list(q.measurements)))+section(t('Platform readiness','جاهزية المنصات'),list(q.platforms).map(result).join(''))+'</div></div>'+docs(['qualification.json']);
}
function issues(){
 const blocked=gates.concat(list(q.platforms),list(q.tests)).filter(x=>['BLOCKED','FAIL','FAILED'].includes(x.status));
 return heading(title('issues'),t('Blocked and failed results are listed separately from reported risks.','تُعرض النتائج المتعذّرة وغير المجتازة بشكل منفصل عن المخاطر المسجّلة.'))+
 '<div class="split">'+section(t('Open blockers','العوائق القائمة'),blocked.map(x=>'<div class="item">'+badge(x.status)+' '+b(x.id?gateName(x):x.name)+'<span class="dim">'+(x.evidence?file(x.evidence):b(arabic&&x.reasonAr?x.reasonAr:x.reason))+'</span></div>').join(''))+
 section(t('Risks','المخاطر'),items(t(q.risks,q.risksAr||q.risks)))+section(t('Next actions','الإجراءات التالية'),items(t(q.next,q.nextAr||q.next)))+section(t('Founder decisions','قرارات المؤسس'),items(t(q.decisions,q.decisionsAr||q.decisions)))+'</div>';
}
const field=(en,ar,body)=>body?'<dt>'+t(en,ar)+'</dt><dd>'+body+'</dd>':'';
const setOf=(array,f=b)=>list(array).map(f).join('<br>');
const refs=(array,target)=>list(array).map(id=>navButton(target,id)).join('');
const hint=obj=>obj?b(typeof obj.value==='object'?JSON.stringify(obj.value):obj.value)+'<br>'+code(obj.source):'';
const statusOf=r=>r.status||r.qualification||'UNVERIFIED';
const labelOf=r=>r.behavior||r.need||r.feature||r.repository||r.displayName?.value?.replaceAll('\\n',' ')||r.id;
function detail(r){
 if(page==='providers')return field('Registration','التسجيل',r.registered?t('Registered','مسجّل'):t('Disabled','معطّل'))+
 field('Adapter','المحوّل',file(r.file))+field('Authentication','المصادقة',hint(r.authentication.entry))+field('Character limit','حدّ الأحرف',hint(r.characterLimits))+
 field('Editor','المحرّر',hint(r.contentFormats.editor))+field('Media rules','شروط الوسائط',setOf(r.mediaLimits.adapterHints,hint)||badge('UNVERIFIED'))+
 field('Publishing','النشر',hint(r.publishing.post))+field('Analytics methods','دوال التحليلات',setOf([r.analytics.channel,r.analytics.post].filter(Boolean),hint)||t('No declaration found','لم يُعثر على تعريف'))+
 field('Approval','الموافقة',badge(r.approvalRequirements))+field('API costs','تكلفة الواجهة',badge(r.paidApiRequirements))+field('Provider rate limits','حدود الطلبات',badge(r.rateLimits.externalLimits))+field('Work order','أمر العمل',navButton('orders','P10'));
 if(page==='sources')return field('Revision','الإصدار',code(r.revision))+field('Origin','المصدر',code(r.url))+field('License','الترخيص',b(r.license))+field('Basis','الأساس',b(r.basis))+field('Components','المكوّنات',b(r.components))+field('Decision','القرار',b(r.decision))+field('Integration','الدمج',b(r.integration))+field('Dependencies','الاعتماديات',b(r.dependencies));
 const req=page==='parity'?d.requirements.find(x=>x.id===r.id):null;
 const order=d.orders.find(x=>x.id===(r.order||req?.order));
 const comparison=r.comparison||d.parity.find(x=>x.id===r.id)?.comparison;
 const subject=req||r, g=subject.gate||order?.gate;
 const gateRow=gates.find(x=>x.id===g);
 return field('Work order','أمر العمل',order&&page!=='orders'?navButton('orders',order.id,order.id+' · '+order.need):'')+
 field('Release gate','بوابة الإصدار',g?code(g)+' '+badge(gateRow?.status):'')+
 field('Owner','المسؤول',b(subject.owner||order?.owner))+field('Reference','المرجع',r.reference?b(r.reference):'')+
 field('Approach','النهج',r.approach?b(r.approach):'')+
 field('Architecture','البنية',subject.architecture?file(d.docs+'Plan.md'):'')+
 field('Implementation','التنفيذ',file(subject.implementation||order?.implementation))+
 field('Review files','ملفات المراجعة',(order?.files||[]).map(x=>file(x)).join(' · '))+
 field('Expected outcome','النتيجة المتوقعة',b(order?.positive||''))+
 field('Failure case','حالة الإخفاق',b(order?.negative||''))+
 field('Comparison','المقارنة',comparison?b(comparison.result)+' · '+file(comparison.evidence):'')+
 field('Paired examples','أمثلة المقارنة',comparison?b(Object.entries(comparison.fixtureGroups).map(([name,n])=>name+' × '+n).join(', ')):'')+
 field('Observation','الملاحظة',b(comparison?.observation||''))+
 field('Still to verify','بانتظار التحقق',b(comparison?.pendingRuntime||''))+
 field('Prerequisites','المتطلبات السابقة',refs(subject.dependencies,'orders'))+
 field('Requirements','المتطلبات',refs(r.requirements,'requirements'))+
 field('Trace','التتبّع',req?navButton('requirements',req.id):d.parity.some(x=>x.id===r.id)&&page==='requirements'?navButton('parity',r.id):'')+
 field('Acceptance','معيار القبول',b(subject.acceptance||order?.acceptance))+
 field('Failure scenario','سيناريو الإخفاق',r.failure?b(r.failure):'')+field('Rollback','التراجع',r.rollback?b(r.rollback):'')+
 field('Evidence path','مسار الأدلة',file(subject.evidence||order?.evidence))+
 field('Verified scope','نطاق التحقق',subject.scope?b(subject.scope):'')+
 field('Source matches','ملفات المصدر',setOf(r.source,file)||t('No source match','لا توجد مطابقة'));
}
const intros={
 orders:['Review delivery status, prerequisites and acceptance criteria.','راجع حالة التنفيذ والاعتماديات ومعايير القبول.'],
 requirements:['Search by requirement, order, source path or test. Expand a record to follow its evidence.','ابحث برقم المتطلب أو أمر العمل أو مسار المصدر أو الاختبار. افتح السجل لتتبّع أدلته.'],
 parity:['File matches show candidates for verification. A passing result requires separate evidence.','تحدّد الملفات المطابقة ما يحتاج إلى فحص. يتطلب الاجتياز أدلة مستقلة.'],
 providers:['Static adapter declarations. Registration alone does not establish live access.','تعريفات المحوّلات في الشفرة. يتطلب الوصول الفعلي تحقّقًا مستقلًا.'],
 sources:['Acquired code, source metadata and reuse decisions.','الشفرة المستحوذ عليها وبيانات المصادر وقرارات إعادة الاستخدام.']
};
function records(){
 const all=d[page],stateLabel=t('All statuses','كل الحالات'),gateLabel=t('All gates','كل البوابات');
 const opts=(values,initial,display)=>'<option value="">'+initial+'</option>'+[...new Set(values.filter(Boolean))].sort().map(x=>'<option value="'+esc(x)+'">'+esc(display(x))+'</option>').join('');
 const search=t('Search records','البحث في السجلات');
 return heading(title(page),t(...intros[page]))+
 '<div class="filters"><input aria-label="'+search+'" placeholder="'+search+'" id="query" type="search" dir="auto" value="'+esc(query)+'"><select aria-label="'+stateLabel+'" id="status">'+opts(all.map(statusOf),stateLabel,status)+'</select>'+
 (all.some(x=>x.gate)?'<select id="gate" aria-label="'+gateLabel+'">'+opts(all.map(x=>x.gate),gateLabel,x=>t('Gate ','البوابة ')+x)+'</select>':'')+
 '<button id="reset">'+t('Clear','مسح')+'</button></div>'+
 '<div id="count" role="status" class="dim"></div><div class="stack" id="records"></div>'+
 (page==='providers'?docs(['providers.md','providers.json'])+['evidence/providers/check.json','evidence/providers/contracts.json'].map(file).join(' · '):docs([page==='sources'?'sources.json':'register.json']));
}
function renderRows(){
 const filtered=d[page].filter(r=>(!focusId||r.id===focusId)&&(!picked||statusOf(r)===picked)&&(!gate||r.gate===gate)&&(!query||JSON.stringify(r).toLowerCase().includes(query.trim().toLowerCase())));
 $('#count').textContent=filtered.length+t(' of ',' من ')+d[page].length+t(' records',' سجلًا');
 $('#records').innerHTML=filtered.map((r,i)=>'<details data-row="'+i+'"><summary><span class="row"><span><span class="mono">'+esc(r.id)+'</span>'+b(labelOf(r))+'</span>'+badge(statusOf(r))+'</span></summary><dl></dl></details>').join('')||'<p class="empty">'+t('No matching records.','لا توجد سجلات مطابقة.')+'</p>';
 document.querySelectorAll('details').forEach((el,i)=>{
   const fill=()=>{if(!el.querySelector('dl').children.length)el.querySelector('dl').innerHTML=detail(filtered[i])};
   el.ontoggle=()=>{if(el.open)fill()};
   if(focusId){fill();el.open=true}
 });
}
function render(){
 const html=document.documentElement;html.lang=arabic?'ar':'en';html.dir=arabic?'rtl':'ltr';
 document.title='Postral · '+title(page);$('.crumb').textContent=t('Engineering  /  Master plan v1','الهندسة  /  الخطة الرئيسية ١');
 $('#lang').textContent=t('العربية','English');
 $('nav').innerHTML=Object.entries(tabs).map(([key,[en,ar,path]])=>'<button data-go="'+key+'" '+(key===page?'aria-current="page"':'')+'><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>'+t(en,ar)+'</button>').join('');
 $('footer').innerHTML=t('Source baseline','مرجع المصدر')+code(d.revision.slice(0,12));
 main.innerHTML=({home:overview,map:architecture,qa,issues}[page]||records)();
 if($('#query')){
  $('#status').value=picked;if($('#gate'))$('#gate').value=gate;
  $('#query').oninput=e=>{focusId='';query=e.target.value;renderRows()};
  $('#status').onchange=e=>{focusId='';picked=e.target.value;renderRows()};
  if($('#gate'))$('#gate').onchange=e=>{focusId='';gate=e.target.value;renderRows()};
  $('#reset').onclick=()=>{focusId=query=picked=gate='';render();$('#query').focus()};
  renderRows();
 }
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-go]');if(!button)return;
 page=button.dataset.go;focusId=button.dataset.id||'';query=focusId;picked=gate='';render();
 main.focus({preventScroll:true});$('nav [aria-current]').scrollIntoView({block:'nearest',inline:'nearest'});window.scrollTo(0,0);
});
$('#lang').onclick=()=>{arabic=!arabic;render()};
render();
</script></body></html>'''
output=docs/'dashboard.html'
output.write_text(page.replace('__PAYLOAD__',payload),encoding='utf-8',newline='\n')
print('Generated',output,output.stat().st_size,'bytes',len(reg['requirements']),'requirements',len(qual.get('gates',[])),'gates')
