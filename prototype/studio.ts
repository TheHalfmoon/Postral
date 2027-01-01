import {Brand, Post, Snapshot, Request, cap, lengthOf, now, send, native} from './model'
const get = <E extends HTMLElement=HTMLElement>(selector:string) => document.querySelector<E>(selector)!
const app=get('#app'), modal=get<HTMLDialogElement>('dialog')
const input=(id:string)=>get<HTMLInputElement>('#'+id)
const pref=(key:string,value?:string)=>{
  try {
    if(value!==undefined) localStorage.setItem('postral.ui.'+key,value)
    return localStorage.getItem('postral.ui.'+key)
  } catch {return null}
}
let ar=pref('lang')==='ar', dark=pref('theme')==='dark', sa=pref('zone')!=='UTC'
let brand=pref('brand')||'', month=0, screen='queue', filter='all', pending=false, error=false
let db:Snapshot={brands:[],posts:[]}
const t=(en:string,arabic:string)=>ar?arabic:en
const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const isolate=(s:string)=>`<bdi>${esc(s)}</bdi>`
const stateLabel=(state:string):string=>({
  all:t('All posts','الكل'),draft:t('Draft','مسودة'),approved:t('Approved','معتمد'),scheduled:t('Scheduled','مجدول'),
  claimed:t('In progress','قيد التنفيذ'),uncertain:t('Review required','يتطلب المراجعة'),
  simulated:t('Simulated','تمت المحاكاة'),canceled:t('Canceled','ملغى'),missed:t('Missed','فات موعده')
} as Record<string,string>)[state]||t('Unknown','غير معروف')
const paths:Record<string,string>={
  queue:'M4 5h16v14H4z M4 10h16 M4 15h16',
  calendar:'M4 5h16v15H4z M4 10h16 M8 3v4 M16 3v4 M8 14h2 M14 14h2',
  portfolio:'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z',
  add:'M12 5v14 M5 12h14', close:'M6 6l12 12 M18 6L6 18',next:'M9 5l7 7-7 7',prev:'M15 5l-7 7 7 7',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l4 2',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v2 M12 21v2 M1 12h2 M21 12h2 M4 4l2 2 M18 18l2 2 M4 20l2-2 M18 6l2-2',
  moon:'M20 15A8 8 0 0 1 9 4 9 9 0 1 0 20 15z',
  local:'M4 4h16v12H4z M2 20h20 M9 10l2 2 4-4',
  refresh:'M19 8a8 8 0 1 0 1 6 M19 3v5h-5'
}
const icon=(id:string)=>`<svg aria-hidden="true" class="i ${id}" viewBox="0 0 24 24"><path d="${paths[id]}"/></svg>`
const btn=(action:string,label:string,symbol='',cls='')=>`<button type="button" class="${cls}" data-do="${action}" aria-label="${label}" title="${label}">${symbol?icon(symbol):''}${cls.includes('square')?'':label}</button>`
const word=()=>`<div class="word" dir="ltr">${get('#mark').innerHTML}</div>`
const options=()=>`<div class="row">${btn('lang',t('العربية','English'))}${btn('theme',dark?t('Light mode','الوضع الفاتح'):t('Dark mode','الوضع الداكن'),dark?'sun':'moon','square')}</div>`
const zone=()=>sa?t('Riyadh · UTC+3','الرياض · UTC+3'):'UTC'
const zoneButton=()=>`<label class="zone">${icon('time')}<select id="zone" aria-label="${t('Time zone','المنطقة الزمنية')}"><option value="Asia/Riyadh" ${sa?'selected':''}>${t('Riyadh · UTC+3','الرياض · UTC+3')}</option><option value="UTC" ${sa?'':'selected'}>UTC</option></select></label>`
const localDate=(at:number)=>new Date((at+(sa?10800:0))*1000)
const format=(at:number,opt:Intl.DateTimeFormatOptions={dateStyle:'medium',timeStyle:'short'})=>new Intl.DateTimeFormat(ar?'ar-SA-u-ca-gregory':'en-GB',{timeZone:sa?'Asia/Riyadh':'UTC',...opt}).format(at*1000)
const dayKey=(at:number)=>localDate(at).toISOString().slice(0,10)
const simulation=()=>native?t('Desktop rehearsal','محاكاة سطح المكتب'):t('Browser rehearsal','محاكاة المتصفح')
const notice=()=>`<aside class="notice">${icon('local')}<div><strong>${simulation()}</strong><p>${native?t('Local simulation only. No social posts are sent.','تجربة محلية فقط. لا تُنشر أي منشورات على المنصات.'):t('Saved in this browser only. Nothing is published.','تُحفظ البيانات في هذا المتصفح فقط. لن يُنشر أي محتوى.')}</p></div></aside>`
const addBrand=()=>t('Add brand','إضافة علامة')
const brandForm=(first=false)=>`<form id="brandForm"><label for="name">${t('Brand name','اسم العلامة التجارية')}</label><input required maxlength="60" id="name" name="name" dir="auto" placeholder="${t('e.g. Lagon','مثال، لاغون')}" autocomplete="off">
<p class="error" role="alert"></p><button class="primary wide">${first?t('Create workspace','إنشاء مساحة العمل'):addBrand()}${icon('next')}</button></form>`
function welcome(){
  return `<div class="welcome"><div class="poster">${word()}<div class="hero">
  <h1>${t('A home for<br>every brand.','مساحة لكل<br>علامة تجارية.')}</h1>
  <p>${t('Write, review and plan your posts<br> in one private workspace.','اكتب منشوراتك وراجعها وجدولها<br>في مساحة عمل خاصة.')}</p></div>
  <svg class="art" aria-hidden="true" viewBox="0 0 620 370" preserveAspectRatio="none">
  <g fill="none" stroke="#51817a" opacity=".6"><circle cx="400" cy="255" r="230"/><circle cx="400" cy="255" r="193"/><circle cx="400" cy="255" r="157"/></g>
  <circle cx="400" cy="255" r="122" fill="#cefb90"/><circle cx="236" cy="94" r="6" fill="#cefb90"/>
  <path fill="#479285" d="M0 160Q100 124 314 249T620 189V370H0Z"/>
  <path fill="#235e5b" d="M0 237Q125 332 299 269T620 122V370H0Z"/>
  <path fill="#143e41" d="M0 273Q108 218 346 319T620 220V370H0Z"/>
  <path fill="none" stroke="#d7fdaf" stroke-width="2" stroke-dasharray="6 6" d="M-10 311C300 405 535 324 625 213"/></svg>
  </div><div class="setup"><header>${options()}</header><section><h2>${t('Welcome to Postral','مرحبًا بك في بوسترال')}</h2>
  <p>${t('Start with one brand. You can add more anytime.','ابدأ بعلامة تجارية واحدة. يمكنك إضافة المزيد في أي وقت.')}</p>${brandForm(true)}${notice()}</section></div></div>`
}
const channel=(id:string)=>id==='x'?'X':id==='threads'?'Threads':esc(id)
const findBrand=(id:string)=>db.brands.find(b=>b.id===id)!
const current=()=>findBrand(brand)
const posts=()=>db.posts.filter(p=>p.brand===brand)
const avatar=(b:Brand)=>`<span aria-hidden="true" class="avatar a${db.brands.indexOf(b)%4}">${esc([...b.name][0].toUpperCase())}</span>`
const states=['draft','approved','scheduled','claimed','uncertain','simulated','missed','canceled']
const status=(p:Post)=>`<span class="status ${states.includes(p.state)?p.state:''}">${stateLabel(p.state)}</span>`
const title=(id:string)=>id==='queue'?t('Post queue','قائمة المنشورات'):id==='calendar'?t('Calendar','التقويم'):t('All brands','كل العلامات')
const empty=(label:string,desc:string,action:string)=>`<div class="empty"><div class="paper">${icon(screen)}</div><h2>${label}</h2><p>${desc}</p>${action}</div>`
const compose=()=>{
  const label=t('New post','منشور جديد')
  return `<button type="button" class="primary" data-do="compose" aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter" title="${label} · Ctrl/⌘ + Shift + Enter">${icon('add')}${label}</button>`
}
function queue(){
  const list=posts()
  if(!list.length) return empty(t('Your first post starts here','ابدأ بمنشورك الأول'),t('Save a draft, check the preview and approve it before scheduling.','احفظ مسودة وراجع المعاينة ثم اعتمد المنشور قبل جدولته.'),compose())
  const filtered=list.filter(p=>filter==='all'||p.state===filter)
  const tabs=['all',...states.filter(s=>list.some(p=>p.state===s))]
  if(!tabs.includes(filter)) {filter='all';return queue()}
  return `<div class="tabs">${tabs.map(s=>`<button data-do="filter" data-id="${s}" aria-pressed="${s===filter}">${stateLabel(s)} <span>${s==='all'?list.length:list.filter(p=>p.state===s).length}</span></button>`).join('')}</div>
  <div class="items">${filtered.map(p=>`<button class="item" data-do="post" data-id="${esc(p.id)}"><strong dir="ltr">${channel(p.account)}</strong><span class="excerpt" dir="auto">${esc(p.body)}</span>${status(p)}<span class="when">${p.at?format(p.at):t('No date','بلا موعد')}</span>${icon('next')}</button>`).join('')}</div>`
}
function portfolio(){
  return `<div class="grid">${db.brands.map(b=>{
    const list=db.posts.filter(p=>p.brand===b.id)
    return `<button class="card" data-do="brand" data-id="${esc(b.id)}"><span class="row">${avatar(b)}<strong>${isolate(b.name)}</strong>${icon('next')}</span><span class="stats">${states.slice(0,3).map(s=>`<span><b>${list.filter(p=>p.state===s).length}</b>${stateLabel(s)}</span>`).join('')}</span></button>`
  }).join('')}</div>`
}
function calendar(){
  const d=localDate(now())
  d.setUTCDate(1)
  d.setUTCHours(0,0,0,0)
  d.setUTCMonth(d.getUTCMonth()+month)
  const start=d.valueOf()/1000-(sa?10800:0), offset=d.getUTCDay()
  const list=posts().filter(p=>p.at && p.state!=='canceled').sort((a,b)=>a.at!-b.at!)
  let cells=''
  for(let i=0;i<42;i++){
    const ts=start+(i-offset)*86400
    const date=localDate(ts)
    const events=list.filter(p=>dayKey(p.at!)===dayKey(ts))
    const today=dayKey(ts)===dayKey(now())
    cells+=`<section class="day ${today?'today':''} ${date.getUTCMonth()!==d.getUTCMonth()?'other':''}"><span>${date.getUTCDate()}</span>${events.map(p=>`<button data-do="post" data-id="${esc(p.id)}" class="event ${p.state==='missed'?'missed':''}"><b>${format(p.at!,{hour:'2-digit',minute:'2-digit'})}</b> ${channel(p.account)} · ${stateLabel(p.state)}<br>${isolate(p.body)}</button>`).join('')}</section>`
  }
  return `<div class="toolbar"><h2>${format(start,{month:'long',year:'numeric'})}</h2><div class="row">${btn('prev',t('Previous month','الشهر السابق'),'prev','square')}${btn('today',t('Today','اليوم'))}${btn('next',t('Next month','الشهر التالي'),'next','square')}</div></div>
  <div class="scroll" tabindex="0" role="region" aria-label="${title('calendar')}"><div class="calendar">${Array.from({length:7},(_,i)=>`<strong>${format(start+(i-offset)*86400,{weekday:'short'})}</strong>`).join('')}${cells}</div></div>
  ${list.length?'':`<p>${t('Open an approved post in the queue to choose its date.','افتح منشورًا معتمدًا في القائمة لاختيار موعده.')}</p>`}`
}
function render(){
  document.documentElement.lang=ar?'ar':'en'
  document.documentElement.dir=ar?'rtl':'ltr'
  document.documentElement.dataset.theme=dark?'dark':'light'
  document.title=t('Postral · Studio','بوسترال · الاستوديو')
  if(error) {app.innerHTML=`<h1>${t('Cannot load workspace','تعذّر فتح مساحة العمل')}</h1>${btn('refresh',t('Retry','إعادة المحاولة'))}`;return}
  if(!db.brands.length){app.innerHTML=welcome();return}
  const b=current()
  app.innerHTML=`<div class="layout"><aside class="rail">${word()}
  <label class="switch">${avatar(b)}<select id="brand" aria-label="${t('Active brand','العلامة الحالية')}">${db.brands.map(o=>`<option dir="auto" value="${esc(o.id)}" ${o.id===brand?'selected':''}>${esc(o.name)}</option>`).join('')}</select></label>
  <nav>${['queue','calendar','portfolio'].map(s=>btn(s,title(s),s,screen===s?'active':'')).join('')}${btn('add',addBrand(),'add')}</nav>
  ${notice()}</aside><section class="content"><header>${zoneButton()}<div class="row">${btn('refresh',t('Reload','تحديث'),'refresh','square')}${options()}</div></header>
  <div class="workspace"><div class="toolbar"><div><span class="sub">${screen==='portfolio'?t('Portfolio','محفظتي'):isolate(b.name)} · ${simulation()}</span><h1>${title(screen)}</h1></div>
  ${screen==='portfolio'?btn('add',addBrand(),'add','primary'):screen==='queue'&&!posts().length?'':compose()}</div>
  ${screen==='queue'?queue():screen==='calendar'?calendar():portfolio()}</div></section></div>`
}

let active:Post|undefined, draftID=''
const alertBox='<p role="alert" class="error"></p>'
function openPanel(title:string,body:string){
  modal.innerHTML=`<div class="toolbar"><h2 id="dialogTitle">${title}</h2>${btn('close',t('Close','إغلاق'),'close','square')}</div>${body}`
  if(!modal.open) modal.showModal()
}
const recipient=(account:string)=>`<div class="recipient row">${avatar(current())}<strong>${isolate(current().name)} · <bdi>${channel(account)}</bdi></strong></div>`
function editor(p?:Post,duplicate=false){
  active=duplicate?undefined:p
  draftID=crypto.randomUUID()
  const account=p?.account||'x'
  openPanel(active?t('Edit draft','تعديل المسودة'):t('New post','منشور جديد'),`<form id="editor">
  <div id="target">${recipient(account)}</div>
  <label for="account">${t('Simulated destination','وجهة المحاكاة')}</label>
  <select id="account" ${active?'disabled':''}><option value="x">X</option><option value="threads" ${account==='threads'?'selected':''}>Threads</option></select>
  <label for="body">${t('Post text','نص المنشور')}</label><textarea required dir="auto" id="body" autofocus rows="5">${esc(p?.body||'')}</textarea>
  <div class="toolbar"><small>${t('Preview','معاينة')}</small><output id="count" dir="ltr" for="body"></output></div><div class="preview" dir="auto" id="preview"></div>
  ${alertBox}<button class="primary wide" id="save" aria-keyshortcuts="Control+Enter Meta+Enter" title="Ctrl/⌘ + Enter">${active?t('Save changes','حفظ التغييرات'):t('Save draft','حفظ المسودة')}</button></form>`)
  update()
}
function update(){
  const account=input('account').value, body=input('body').value
  const n=lengthOf(account,body), limit=cap(account)
  get('#target').innerHTML=recipient(account)
  get('#count').textContent=`${n} / ${limit}`
  get('#count').classList.toggle('over',n>limit)
  input('save').disabled=!body.trim()||n>limit||pending
  get('#preview').textContent=body||'…'
}
function review(p:Post){
  active=p
  const time=localDate(now()+3600).toISOString().slice(0,16)
  const target=`${recipient(p.account)}<div class="toolbar">${status(p)}<small>${t('Revision','الإصدار')} ${p.rev}</small></div><div class="preview" dir="auto">${esc(p.body)}</div>${p.at?`<p>${format(p.at)} · ${zone()}</p>`:''}${notice()}${alertBox}`
  let actions=btn('copy',t('Duplicate','نسخ إلى مسودة'))
  if(p.state==='claimed') actions=t('Close this panel to refresh the result.','أغلق هذه النافذة لتحديث النتيجة.')
  if(p.state==='uncertain') actions=t('The outcome is unconfirmed. Check the original queue and activity history before creating a new draft. This attempt will not run again automatically.','لم تتأكد نتيجة المحاولة. راجع قائمة الانتظار الأصلية وسجل النشاط قبل إنشاء مسودة جديدة. لن تتكرر المحاولة تلقائيًا.')
  if(p.state==='draft') actions+=btn('edit',t('Edit','تعديل'))+btn('approve',t('Approve draft','اعتماد المسودة'),'','primary')
  if(p.state==='scheduled') actions+=btn('cancel',t('Cancel schedule','إلغاء الجدولة'),'','danger')
  const schedule=p.state==='approved'?`<form id="schedule"><label for="time">${t('Rehearsal time','موعد المحاكاة')} · ${zone()}</label>
  <input type="datetime-local" id="time" dir="ltr" required value="${time}">
  <p>${native?t('A powered-off device cannot run scheduled work.','لا يمكن تنفيذ المهام المجدولة والجهاز مطفأ.'):t('Keep this page open. Runs over 15 minutes late are marked missed.','أبقِ الصفحة مفتوحة. إذا تجاوز التأخير ١٥ دقيقة تُسجَّل المحاولة كموعد فائت.')}</p>
  <button class="primary wide">${t('Schedule rehearsal','جدولة المحاكاة')}</button></form>`:''
  openPanel(t('Review post','مراجعة المنشور'),target+schedule+`<div class="actions row">${actions}</div>`)
}
function choose(id:string){
  brand=id
  pref('brand',id)
  screen='queue'
  filter='all'
  month=0
}
async function refresh(force=true){
  const next=await send({op:'snapshot'}) as Snapshot
  for(const items of [next.brands,next.posts]) {
    if(items.some(item=>!item.id)||new Set(items.map(item=>item.id)).size!==items.length) throw Error('Invalid identifier')
  }
  if(next.posts.some(p=>!next.brands.some(b=>b.id===p.brand))) throw Error('Unknown brand')
  if(!force && (modal.open||pending||JSON.stringify(next)===JSON.stringify(db)))return
  db=next
  if(!current() && db.brands.length)choose(db.brands[0].id)
  error=false
  render()
}
async function load(force=true){
  try{await refresh(force)}
  catch{if(!modal.open){error=true;render()}}
}
const ref=()=>({id:active!.id,brand:active!.brand,rev:active!.rev})
async function mutate(q:Request){
  if(pending)return
  const previous=db.brands.map(b=>b.id)
  pending=true
  modal.setAttribute('aria-busy','true')
  try{
    await send(q)
    await refresh()
    if(q.op==='brand'){
      const created=db.brands.find(b=>!previous.includes(b.id)&&b.name===q.name)
      if(created)choose(created.id)
    } else if(q.op==='draft'||q.op==='edit') {screen='queue';filter='all'}
    else if(q.op==='schedule'){
      screen='calendar'
      const a=localDate(q.at),b=localDate(now())
      month=(a.getUTCFullYear()-b.getUTCFullYear())*12+a.getUTCMonth()-b.getUTCMonth()
    } else filter='all'
    render()
    modal.close()
    if(q.op==='approve') {
      const approved=db.posts.find(p=>p.id===q.id)
      if(approved)review(approved)
    } else {
      const toast=get('#toast')
      toast.textContent=t('Workspace updated','تم تحديث مساحة العمل')
      setTimeout(()=>toast.textContent='',2000)
    }
  } catch{
    get('.error').textContent=q.op==='brand'?t('Check the name and try again. Each brand needs a unique name.','تحقق من الاسم وحاول مجددًا. اختر اسمًا فريدًا لكل علامة.'):t('Could not confirm the change. Copy your text, close this panel and reload the workspace.','تعذّر تأكيد التغيير. انسخ النص وأغلق هذه النافذة ثم حدّث مساحة العمل.')
  } finally{pending=false;modal.removeAttribute('aria-busy')}
}
// Never use keyboard shortcuts for approval, scheduling or cancellation.
document.addEventListener('keydown', e=>{
  if(e.defaultPrevented||e.isComposing||e.key!=='Enter')return
  if(e.target instanceof Element&&e.target.closest('[data-do="approve"],[data-do="cancel"],#schedule')){
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)e.preventDefault()
    return
  }
  if(e.altKey||e.ctrlKey===e.metaKey)return
  // Suppress native Enter activation on a focused review or schedule button.
  e.preventDefault()
  if(e.repeat||pending||error)return
  if(modal.open){
    if(e.shiftKey||!(e.target instanceof Element)||!e.target.closest('#editor'))return
    const save=get<HTMLButtonElement>('#save')
    if(!save.disabled)save.click()
  }else if(e.shiftKey&&app.querySelector('[data-do="compose"]')){
    editor()
  }
})
document.addEventListener('submit',e=>{
  e.preventDefault()
  const form=(e.target as HTMLElement).id
  if(form==='brandForm'){
    const name=input('name').value.trim()
    if(name)void mutate({op:'brand',name})
    else get('.error').textContent=t('Enter a brand name.','أدخل اسم العلامة.')
  } else if(form==='editor'){
    const body=input('body').value
    void mutate(active?{op:'edit',...ref(),body}:{op:'draft',id:draftID,account:input('account').value,body,brand})
  } else if(form==='schedule'){
    const at=Date.parse(input('time').value+'Z')/1000-(sa?10800:0)
    if(!Number.isFinite(at)||at<=now()) get('.error').textContent=t('Select a future time.','اختر موعدًا في المستقبل.')
    else void mutate({op:'schedule',...ref(),at})
  }
})
modal.addEventListener('cancel',e=>{if(pending)e.preventDefault()})
document.addEventListener('input',e=>{
  const field=e.target as HTMLElement
  if(field.closest('#editor'))update()
  if(field.id==='time')get('dialog .error').textContent=''
})
document.addEventListener('change',e=>{
  const field=e.target as HTMLInputElement
  if(field.id==='brand') choose(field.value)
  else if(field.id==='zone'){sa=field.value!=='UTC';pref('zone',field.value)}
  else return
  render()
})
document.addEventListener('click',e=>{
  const button=(e.target as HTMLElement).closest<HTMLButtonElement>('[data-do]')
  if(!button||pending)return
  const {do:action,id}=button.dataset
  switch(action){
    case 'refresh':void load();return
    case 'theme':dark=!dark;pref('theme',dark?'dark':'light');break
    case 'lang':ar=!ar;pref('lang',ar?'ar':'en');break
    case 'brand':choose(id!);break
    case 'add':openPanel(addBrand(),brandForm());return
    case 'compose':editor();return
    case 'filter':filter=id!;break
    case 'queue':case 'calendar':case 'portfolio':screen=action;filter='all';break
    case 'post':review(posts().find(p=>p.id===id)!);return
    case 'close':modal.close();return
    case 'edit':editor(active);return
    case 'copy':editor(active,true);return
    case 'approve':case 'cancel':void mutate({op:action,...ref()});return
    case 'next':month++;break
    case 'prev':month--;break
    case 'today':month=0;break
  }
  const name=document.getElementById('name') as HTMLInputElement|null
  render()
  if(name)input('name').value=name.value
  get(`[data-do="${action}"]${action==='filter'?'[data-id="'+id+'"]':''}`)?.focus()
})
void load()
setInterval(()=>{if(!pending&&!modal.open&&db.posts.some(p=>p.state==='claimed'||(p.state==='scheduled'&&p.at&&p.at<=now())))void load(false)},5000)
