'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import catalog from '@postral/helpers/commercial/catalog.json';
import styles from './console.module.css';
import { Planner } from './planner';
import { PublishingHistory } from './history';
import { WorkspaceMedia } from './media';
import { Subscription, type SubscriptionSnapshot } from './subscription';
import { ClientReports } from './clients';
import { Team } from './team';
import { WorkspaceTools } from './workspace-tools';

type Overview = {
  orgId: string;
  billingUnavailable?: boolean;
  role: string;
  name: string;
  contract: null | { plan: string; state: string; ends: string; trialEnd: string; channels: number; scheduled: number };
  spaces: { id: string; name: string; role: string; brands: number }[];
  history: { kind: string; at: string }[];
  channels: number;
  posts: Partial<Record<'QUEUE'|'DRAFT'|'PUBLISHED'|'ERROR',number>> | null;
};
type Operations = {
  organizations: number; trials: number; expiring: number; grace: number;
  failed: number; overdue: number;
  subscriptions: Record<'active'|'upcoming'|'ending'|'cancelled'|'expired',number>;
  queue: Record<'waiting'|'authorized'|'sending'|'uncertain'|'restored',number>;
  usage: {
    storage: { files:number; bytes:number };
    studio: { attempts:number; completed:number; failed:number };
    channels: { enabled:number; refresh:number };
  };
  recentFailures: { date: string; total: number }[];
};

export function AccountConsole({ operator = false }: { operator?: boolean }) {
  const request = useFetch();
  const [ar,setAr] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [signOut,setSignOut] = useState<'ready'|'busy'|'error'>('ready');
  const [reportsFor,setReportsFor] = useState<string>();
  const [activity,setActivity] = useState(0);
  const [data,setData] = useState<Overview | Operations>();
  const [failure,setFailure] = useState(false);
  const [saving,setSaving] = useState(false);
  const [name,setName] = useState('');
  const previousOrg = useRef<string | undefined>(undefined);
  const onStatement = React.useCallback((orgId:string, snapshot:SubscriptionSnapshot|null) => {
    // Refresh the header and collapsed history from the same authorized read.
    // Never carry a late statement across an organization or role change.
    setData(current=>{
      if (!current || !('orgId' in current) || current.orgId!==orgId ||
          current.role!=='SUPERADMIN') return current;
      if (!snapshot) return {...current,billingUnavailable:true,contract:null,history:[]};
      const {contract,quota,history}=snapshot;
      return {
        ...current, billingUnavailable:false,
        contract: contract && quota ? {
          plan:contract.plan,state:contract.state,ends:contract.ends,trialEnd:contract.trialEnd,
          channels:quota.channels.limit,scheduled:quota.scheduled.limit,
        } : null,
        channels:quota?.channels.used ?? current.channels,
        posts:quota ? {...current.posts,QUEUE:quota.scheduled.used} : current.posts,
        history:history.slice(0,12).map(({kind,at})=>({kind,at})),
      };
    });
  },[]);
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const date = (iso: string) => new Date(iso).toLocaleDateString(ar ? 'ar' : 'en',{dateStyle:'medium', timeZone:'UTC'});
  const num = (n: number) => n.toLocaleString(ar ? 'ar' : 'en');
  useEffect(() => {
    const html = document.documentElement;
    setAr(html.dir === 'rtl' || html.lang.startsWith('ar'));
    const sync = () => setAr(html.dir === 'rtl');
    const observer = new window.MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ['dir'] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    // Refresh counts after a write without clearing the open editor.
    if (!activity) setData(undefined);
    setFailure(false);
    (async () => {
      const res = await request(operator ? '/commercial/operations' : '/commercial/overview',{cache:'no-store'});
      if (!res.ok) throw Error();
      const result = await res.json();
      if (active) {
        if (previousOrg.current !== result.orgId) setName('');
        previousOrg.current = result.orgId;
        setData(result);
      }
    })().catch(() => { if (active) { setData(undefined); setFailure(true); } });
    return () => { active = false; };
  },[operator,refresh,request,activity]);

  async function enroll(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !name.trim() || !data || !('orgId' in data)) return;
    setSaving(true);
    try {
      const response = await request('/commercial/trial', {
        method:'POST', headers:{'x-postral-action':'trial','Content-Type':'application/json'},
        body:JSON.stringify({name:name.trim(),expectedOrg:data.orgId}),
      });
      if (!response.ok) throw Error();
      setName('');
      setRefresh(r=>r+1);
    } catch { setFailure(true); }
    finally { setSaving(false); }
  }
  const metric = (label: string, n: number, limit?: number) =>
    <div className={styles.metric}><span>{label}</span><strong dir="ltr">{num(n)}{limit !== undefined && <small> / {num(limit)}</small>}</strong>
      {limit !== undefined && limit>0 && <meter aria-label={label} min={0} max={limit} value={Math.min(n,limit)}/>}</div>;
  const labels: Record<string,string> = {
    trial:t('Trial','فترة تجريبية'), active:t('Active','نشط'), expired:t('Expired','منتهي'),
    ending:t('Ends this period','ينتهي بنهاية الفترة'),cancelled:t('Cancelled','ملغى'),
    grace:t('Grace period','فترة سماح'), failed:t('Payment failed','تعذّر الدفع'),
    refund:t('Refund recorded','سجّل الاسترداد'),renew:t('Renewal','تجديد'),
    change:t('Plan change','تغيير الخطة'),activate:t('Activated','فُعّلت الخطة'),
    cancel:t('Cancellation','إلغاء'),cancel_at_end:t('Cancellation scheduled','جُدول الإلغاء'),
  };
  const owner = !operator && data && 'orgId' in data && data.role==='SUPERADMIN' ? data : undefined;
  const owned = owner?.spaces.filter(s=>s.role==='owner') ?? [];
  const reports = owner && owned.length > 0 && reportsFor === owner.orgId;
  return <main className={styles.console} dir={ar?'rtl':'ltr'} lang={ar?'ar':'en'}>
    <header>
      <div><span>Postral / {t('Cloud preview','معاينة سحابية')}</span>
        <h1>{reports?t('Client reports','تقارير العملاء'):operator?t('Operations','العمليات'):t('Your organization','مؤسستك')}</h1></div>
      <div className={styles.row}>
        <button type="button" onClick={()=>setAr(a=>!a)}>{ar?'English':'العربية'}</button>
        <button type="button" data-testid="account-logout" disabled={signOut==='busy'} onClick={async()=>{
          if (!window.confirm(t('Sign out and discard unsaved changes?', 'تسجيل الخروج وتجاهل التغييرات غير المحفوظة؟'))) return;
          setSignOut('busy');
          try {
            const result=await request('/user/logout',{method:'POST',cache:'no-store'});
            if (!result.ok) throw Error();
            window.location.replace('/auth/logout');
          } catch {
            setSignOut('error');
          }
        }}>{signOut==='busy'?t('Signing out…','جارٍ الخروج…'):t('Sign out','تسجيل الخروج')}</button>
      </div>
      {signOut==='error' && <p role="alert">{t('Sign out failed. Try again.','تعذّر تسجيل الخروج. حاول مجددًا.')}</p>}
    </header>
    {failure && <div role="alert">{t('Unable to continue. Check your organization, access and enrollment.','تعذّر المتابعة. تحقق من المؤسسة والصلاحيات والاشتراك.')}{' '}
      <button type="button" onClick={()=>setRefresh(r=>r+1)}>{t('Reload','إعادة التحميل')}</button></div>}
    {!failure && !data && <p role="status">{t('Loading…','جارٍ التحميل…')}</p>}
    {reports && owner && <ClientReports key={owner.orgId} orgId={owner.orgId} spaces={owned}
      ar={ar} onBack={()=>setReportsFor(undefined)} />}
    {!reports && data && 'orgId' in data && <>
      {owner && owned.length > 0 && (
        <nav className={styles.shortcuts} aria-label={t('In this workspace','في مساحة العمل')}>
          {[
            ['compose-post', t('Compose','كتابة منشور')],
            ['draft-reviews', t('Draft reviews','مراجعة المسودات')],
            ['held-posts', t('Queue','قائمة الانتظار')],
            ['publishing-history', t('History','سجل النشر')],
            ['workspace-images', t('Images','الصور')],
            ['workspace-team', t('Team','الفريق')],
            ['workspace-plan', t('Subscription','الاشتراك')],
          ].map(([target,label]) => (
            <button key={target} type="button" data-testid={'jump-'+target}
              aria-controls={target} onClick={()=>{
                const el = document.getElementById(target);
                el?.focus({preventScroll:true});
                el?.scrollIntoView({block:'start'});
              }}>{label}</button>
          ))}
        </nav>
      )}
      <section className={styles.banner}>
        <h2><bdi>{data.name}</bdi></h2>
        {data.billingUnavailable ? <p>{t('Subscription unavailable','الاشتراك غير متاح')}</p> :
          data.contract ? <p data-testid="subscription-banner"><bdi>{data.contract.plan}</bdi> · {labels[data.contract.state]} · {date(data.contract.ends)} UTC</p> :
          data.role==='SUPERADMIN' ? <form onSubmit={enroll}>
            <label>{t('First workspace','مساحة العمل الأولى')}
              <input data-testid="trial-workspace" required maxLength={80} value={name} onChange={e=>setName(e.target.value)} />
            </label>
            <button data-testid="trial-start" disabled={saving || !name.trim()}>{t('Start trial','ابدأ التجربة')} · {num(catalog.trialDays)} {t('days','يومًا')}</button>
          </form> : <p>{t('Ask your organization owner to enroll.','اطلب من مالك المؤسسة تفعيل التجربة.')}</p>}
        <p>{t('No payment is collected. Publishing requires separate authorization.','لا تُحصّل مدفوعات. يتطلب النشر تفويضًا منفصلًا.')}</p>
      </section>
      <div className={styles.grid}>
        {metric(t('Channels','القنوات'),data.channels,data.contract?.channels)}
        {metric(t('Scheduled','المجدول'),data.posts?.QUEUE??0,data.contract?.scheduled)}
        {metric(t('Drafts','المسودات'),data.posts?.DRAFT??0)}
        {metric(t('Published','المنشور'),data.posts?.PUBLISHED??0)}
      </div>
      {data.role === 'SUPERADMIN' && (
        <Subscription key={data.orgId} orgId={data.orgId} ar={ar} activity={activity} onStatement={onStatement}>
          {data.history.length > 0 && <>
            <h3>{t('Subscription history','سجل الاشتراك')}</h3>
            {data.history.map((event,i)=><div className={styles.row} key={i}>
              {labels[event.kind] || t('Subscription update','تحديث الاشتراك')}
              <time dateTime={event.at}>{date(event.at)}</time>
            </div>)}
          </>}
        </Subscription>
      )}
      <nav aria-label={t('Other tools','أدوات أخرى')}><a href="/studio">{t('AI Studio','استوديو الذكاء الاصطناعي')}</a><a href="/launches">{t('Open calendar','فتح التقويم')}</a><a href="/media">{t('Media library','مكتبة الوسائط')}</a>
        <a href="/analytics">{t('Analytics','التحليلات')}</a><a href="/settings">{t('Team settings','إعدادات الفريق')}</a></nav>
      <section><h2>{t('Workspaces','مساحات العمل')}</h2>
        {owner && owned.length>0 && <button type="button" data-testid="client-open"
          onClick={event=>{
            const fields=event.currentTarget.closest('main')?.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>(
              'textarea,input[type=file],input[type=text],input:not([type])'
            );
            if (fields && Array.from(fields).some(field=>field.value.trim()) &&
              !window.confirm(t('Opening reports closes the editor. Discard unsaved changes?',
                'سيُغلق المحرر عند فتح التقارير. هل تريد تجاهل التغييرات غير المحفوظة؟'))) return;
            setReportsFor(owner.orgId);
          }}>{t('Client reports','تقارير العملاء')}</button>}
        {data.spaces.map(s=><div className={styles.row} key={s.id}><bdi>{s.name}</bdi><span>{t('Brands','العلامات')} · {num(s.brands)}</span></div>)}
        {!data.spaces.length && <p>{t('No workspace assigned yet.','لم تُعين مساحة عمل بعد.')}</p>}
      </section>
      <Team key={'team-' + data.orgId} orgId={data.orgId} ar={ar} />
      {data.role === 'SUPERADMIN' && data.spaces.some(s => s.role === 'owner') && <>
        <Planner key={data.orgId} orgId={data.orgId} ar={ar} onChange={() => setActivity(v => v + 1)} />
        <PublishingHistory key={'history-' + data.orgId} orgId={data.orgId} ar={ar} activity={activity} />
        <WorkspaceMedia key={'media-' + data.orgId} orgId={data.orgId} ar={ar} spaces={data.spaces.filter(s => s.role === 'owner')} />
        <WorkspaceTools key={'tools-' + data.orgId} orgId={data.orgId} ar={ar} spaces={data.spaces.filter(s => s.role === 'owner')} onCreated={() => setRefresh(r => r + 1)} />
      </>}
      <Preferences key={'preferences-' + data.orgId} org={data.orgId} ar={ar} />
      {owner && <CloseAccount key={'close-' + owner.orgId} orgId={owner.orgId} name={owner.name} ar={ar} />}
    </>}
    {data && 'recentFailures' in data && <>
      <div className={styles.grid} data-testid="operations-report">
        {metric(t('Organizations','المؤسسات'),data.organizations)}{metric(t('Active trials','التجارب النشطة'),data.trials)}
        {metric(t('Ending within 72 hours','تنتهي خلال ٧٢ ساعة'),data.expiring)}{metric(t('Grace periods','فترات السماح'),data.grace)}
        {metric(t('Active subscriptions','الاشتراكات النشطة'),data.subscriptions.active)}
        {metric(t('Upcoming','لم تبدأ بعد'),data.subscriptions.upcoming)}
        {metric(t('Ending at renewal','تنتهي عند التجديد'),data.subscriptions.ending)}
        {metric(t('Cancelled','ملغاة'),data.subscriptions.cancelled)}
        {metric(t('Expired','منتهية'),data.subscriptions.expired)}
      </div>
      <h2>{t('Platform usage','استخدام المنصة')}</h2>
      <p>{t('Stored workspace images include retained files. Studio counts reservations in the last 24 hours, including unfinished requests.',
            'تشمل صور مساحات العمل الملفات المحتفظ بها. يحسب الاستوديو الحجوزات خلال آخر ٢٤ ساعة، بما فيها الطلبات غير المكتملة.')}</p>
      <div className={styles.grid} data-testid="operations-usage">
        {metric(t('Workspace images','صور مساحات العمل'),data.usage.storage.files)}
        {metric(t('Stored image bytes','حجم الصور بالبايت'),data.usage.storage.bytes)}
        {metric(t('Studio requests','طلبات الاستوديو'),data.usage.studio.attempts)}
        {metric(t('Studio completed','الطلبات المكتملة'),data.usage.studio.completed)}
        {metric(t('Studio failed','الطلبات الفاشلة'),data.usage.studio.failed)}
        {metric(t('Enabled channels','القنوات المفعّلة'),data.usage.channels.enabled)}
        {metric(t('Require reconnection','تحتاج إلى إعادة ربط'),data.usage.channels.refresh)}
      </div>
      <h2>{t('Publication queue','قائمة انتظار النشر')}</h2>
      <div className={styles.grid} data-testid="operations-queue">
        {metric(t('No delivery authorization','دون إذن نشر'),data.queue.waiting)}
        {metric(t('Authorized','مصرّح بها'),data.queue.authorized)}
        {metric(t('Sending','جارٍ الإرسال'),data.queue.sending)}
        {metric(t('Missing receipt','إيصال مفقود'),data.queue.uncertain)}
        {metric(t('Review after restore','مراجعة بعد الاستعادة'),data.queue.restored)}
        {metric(t('Posts in error state','منشورات بحالة خطأ'),data.failed)}{metric(t('Overdue by 15 min','متأخر أكثر من ١٥ دقيقة'),data.overdue)}
      </div>
      <Diagnosis ar={ar} />
      <section><h2>{t('Posts in error state updated in the last seven days','منشورات بحالة خطأ حُدّثت خلال آخر سبعة أيام')}</h2>
        {data.recentFailures.map(row=><div key={row.date} className={styles.row}><time>{date(row.date)}</time><strong>{num(row.total)}</strong></div>)}
        {!data.recentFailures.length && <p>{t('No recent failures recorded.','لم تسجل إخفاقات مؤخرًا.')}</p>}
        <p>{t('Verify provider receipts before any retry. This view is read-only.','تحقق من إيصال المزوّد قبل أي إعادة للمحاولة. هذه الشاشة للقراءة فقط.')}</p>
      </section>
      <button type="button" onClick={()=>setRefresh(r=>r+1)}>{t('Refresh metrics','تحديث المؤشرات')}</button>
    </>}
    <footer><a href="https://github.com/TheHalfmoon/Postral" rel="noreferrer">{t('Postral source and license','شفرة بوسترال والترخيص')}</a></footer>
  </main>;
}


type PreferencesData = {
  name:string; bio:string; revision:string;
  success:boolean; failure:boolean; streak:boolean; info:boolean;
};

function Preferences({org,ar}:{org:string;ar:boolean}) {
  const request=useFetch();
  const [fields,setFields]=useState<PreferencesData>();
  const [state,setState]=useState<'closed'|'loading'|'editing'|'saving'|'saved'|'error'|'stale'>('closed');
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const labels={
    success:t('Successful posts','نجاح النشر'), failure:t('Failed posts','فشل النشر'),
    streak:t('Posting streaks','استمرارية النشر'), info:t('Product updates','تحديثات المنتج'),
  };
  const keys=['success','failure','streak','info'] as const;
  const busy=state==='loading'||state==='saving';
  async function exchange(save:boolean) {
    if(busy) return;
    setState(save?'saving':'loading');
    try {
      const response=await request('/commercial/preferences',save?{
        method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','x-postral-action':'preferences'},
        body:JSON.stringify({...fields,expectedOrg:org}),
      }:{method:'GET',cache:'no-store'});
      if(response.status===409){setState('stale');return;}
      if(response.status!==(save?201:200)) throw Error();
      const next=await response.json();
      if(typeof next?.name!=='string'||typeof next.bio!=='string'||typeof next.revision!=='string'||
         !/^[a-f0-9]{64}$/.test(next.revision)||keys.some(key=>typeof next[key]!=='boolean')) throw Error();
      setFields(next);
      setState(save?'saved':'editing');
    } catch {setState('error');}
  }
  function edit(patch:Partial<PreferencesData>){
    if(fields){setFields({...fields,...patch});setState('editing');}
  }
  return <section>
    <h2>{t('My profile and email','ملفي الشخصي والبريد الإلكتروني')}</h2>
    <p>{t('These settings apply to your account in every organization.','تنطبق هذه الإعدادات على حسابك في جميع المؤسسات.')}</p>
    {state==='closed' && <button type="button" data-testid="preferences-open" onClick={()=>exchange(false)}>
      {t('Edit preferences','تعديل التفضيلات')}</button>}
    {state==='loading' && <p role="status">{t('Loading…','جارٍ التحميل…')}</p>}
    {state==='saved' && <p role="status" data-testid="preferences-saved">{t('Preferences saved.','حُفظت التفضيلات.')}</p>}
    {(state==='error'||state==='stale') && <div role="alert">
      {state==='stale'?t('Your settings changed elsewhere. Reload before editing.','تغيّرت إعداداتك في مكان آخر. أعد تحميلها قبل التعديل.'):
        t('Check your access and reload to verify your settings.','تحقق من صلاحياتك وأعد التحميل لمراجعة الإعدادات.')}
      <button type="button" onClick={()=>exchange(false)}>{t('Reload settings','إعادة تحميل الإعدادات')}</button>
    </div>}
    {fields && <form className={styles.preferences} onSubmit={event=>{event.preventDefault();if(state==='editing') void exchange(true);}}>
      <fieldset disabled={busy||state==='stale'||state==='error'}>
        <label>{t('Display name','اسم العرض')}
          <input data-testid="profile-name" dir="auto" required minLength={3} maxLength={80}
            value={fields.name} onChange={e=>edit({name:e.target.value})} />
        </label>
        <label>{t('Short bio','نبذة قصيرة')}
          <input data-testid="profile-bio" dir="auto" maxLength={500}
            value={fields.bio} onChange={e=>edit({bio:e.target.value})} />
        </label>
        <p>{t('Email me about','أرسل إليّ بريدًا بشأن')}</p>
        {keys.map(key=><label key={key}>
          <input type="checkbox" data-testid={'mail-'+key} checked={fields[key]}
            onChange={e=>edit({[key]:e.target.checked})} /> {labels[key]}
        </label>)}
        <button data-testid="preferences-save" disabled={state!=='editing'||fields.name.trim().length<3}>
          {state==='saving'?t('Saving…','جارٍ الحفظ…'):t('Save preferences','حفظ التفضيلات')}
        </button>
        <button type="button" onClick={()=>{setFields(undefined);setState('closed');}}>
          {t('Close without further changes','إغلاق دون تغييرات إضافية')}
        </button>
      </fieldset>
    </form>}
  </section>;
}

function Diagnosis({ar}:{ar:boolean}) {
  const request=useFetch();
  const [reference,setReference]=useState('');
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [result,setResult]=useState<{status:keyof typeof guidance; date:string}>();
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const guidance={
    blocked:t('Stopped before sending. Check the delivery window, access and approval.',
      'توقّف قبل الإرسال. تحقّق من موعد النشر والصلاحيات والموافقة.'),
    rejected:t('Publication did not complete. Check account access and content requirements with the owner.',
      'لم يكتمل النشر. راجع صلاحيات الحساب ومتطلبات المحتوى مع المالك.'),
    uncertain:t('Receipt missing. Check the provider account for the original publication before any further action.',
      'الإيصال مفقود. تحقّق من المنشور الأصلي في حساب المزوّد قبل أي إجراء آخر.'),
    restore_review:t('Database restored. Reconcile the original provider receipt before proceeding.',
      'استُعيدت قاعدة البيانات. طابق إيصال النشر الأصلي لدى المزوّد قبل المتابعة.'),
  };
  const valid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(reference.trim());
  const [incident,setIncident]=useState<string>();
  const [agreed,setAgreed]=useState(false);
  const [phase,setPhase]=useState<'open'|'reviewing'|'closed'>('open');
  async function recordIncident(to?:'reviewing'|'closed'){
    if(!result||busy||!valid) return;
    setBusy(true);
    try {
      const response=await request('/commercial/incident',{
        method:'POST',cache:'no-store',headers:{'x-postral-action':'incident','Content-Type':'application/json'},
        body:JSON.stringify({reference:reference.trim().toLowerCase(),status:result.status,
          transition:to?{id:incident,to,requireAgreement:to==='closed' && agreed ? true : undefined}:undefined}),
      });
      if(response.status!==201) throw Error();
      const row=await response.json();
      if(typeof row?.id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(row.id)||
        typeof row.openedAt!=='string'||!Number.isFinite(Date.parse(row.openedAt))) throw Error();
      if(!['open','reviewing','closed'].includes(row.phase) ||
        (to && (row.phase!==to || row.id!==incident))) throw Error();
      setPhase(row.phase);
      setAgreed(row.phase==='reviewing' && row.agreed===true);
      setIncident(row.id);
    } catch {setIncident('error');}
    finally {setBusy(false);}
  }
  async function inspect(event: React.FormEvent) {
    event.preventDefault();
    if(!valid || busy) return;
    setBusy(true); setFailed(false); setResult(undefined); setIncident(undefined);
    const id=reference.trim().toLowerCase();
    try {
      const response=await request('/commercial/diagnosis',{
        method:'POST',headers:{'x-postral-action':'diagnosis','Content-Type':'application/json'},
        body:JSON.stringify({reference:id}),
      });
      if(!response.ok) throw Error();
      const row=await response.json();
      if(row.reference!==id || row.retryAllowed!==false || typeof row.status!=='string' ||
        !Object.prototype.hasOwnProperty.call(guidance,row.status) ||
        typeof row.recordedAt!=='string' || !Number.isFinite(Date.parse(row.recordedAt))) throw Error();
      setResult({status:row.status,date:new Date(row.recordedAt).toISOString()});
    } catch {setFailed(true);}
    finally {setBusy(false);}
  }
  return <section>
    <h2>{t('Investigate a publication','فحص عملية نشر')}</h2>
    <p>{t('Use the reference from publishing history. Each successful lookup is logged. This action cannot resend a post.',
      'استخدم المرجع من سجل النشر. يُسجّل كل فحص ناجح ولا يُعاد إرسال المنشور.')}</p>
    <form onSubmit={inspect} data-testid="diagnosis-form">
      <label>{t('Publication reference','مرجع النشر')}
        <input autoComplete="off" dir="ltr" required maxLength={36} value={reference}
          disabled={busy} data-testid="diagnosis-reference" onChange={e=>{
            setReference(e.target.value);setFailed(false);setResult(undefined);
          }} />
      </label>
      <button type="submit" data-testid="diagnosis-submit" disabled={!valid||busy}>
        {busy?t('Checking…','جارٍ الفحص…'):t('Check status','فحص الحالة')}
      </button>
    </form>
    {failed && <p role="alert">{t('Unable to find an accessible failure. Check the reference and your access.',
      'تعذّر العثور على عملية متعثرة متاحة. راجع المرجع وصلاحياتك.')}</p>}
    {result && <p role="status" data-testid="diagnosis-result" data-status={result.status}>
      {guidance[result.status]} <time dateTime={result.date} dir="ltr">{result.date.slice(0,16).replace('T',' ')} UTC</time>
    </p>}
    {result && <div>
      {incident && incident!=='error' ?
        <>
        <p role="status">{t('Incident reference','مرجع الحادثة')} <bdi data-testid="incident-id">{incident}</bdi></p>
        <p data-testid="incident-phase" data-phase={phase} role="status">
          {phase==='closed'?t('Support case closed. Delivery unchanged.','أُغلقت حالة الدعم دون تغيير حالة النشر.'):
            phase==='reviewing'?t('Under review','قيد المراجعة'):t('Open','مفتوحة')}
        </p>
        {phase==='open' && <button type="button" disabled={busy} data-testid="incident-review"
          onClick={()=>recordIncident('reviewing')}>{t('Start review','بدء المراجعة')}</button>}
        {phase==='reviewing' && ['blocked','rejected'].includes(result.status) &&
          <>
          <p role="status" data-testid="incident-agreement" data-agreed={agreed}>
            {agreed ? t('Owner agreed to hold and check the provider account. No retry authorized.',
              'وافق المالك على تعليق المحاولة والتحقق من حساب المزوّد. لا يُسمح بإعادة المحاولة.') :
              t('No owner agreement confirmed. Ask the owner to respond in publishing history, then check again.',
              'لم تتأكد موافقة المالك. اطلب منه الرد في سجل النشر ثم تحقّق مجددًا.')}
          </p>
          {!agreed && <button type="button" disabled={busy} data-testid="incident-refresh"
            onClick={()=>recordIncident()}>{t('Check for reply','التحقّق من الرد')}</button>}
          <button type="button" disabled={busy} data-testid="incident-close"
            onClick={()=>recordIncident('closed')}>{agreed ? t('Close support case','إغلاق حالة الدعم') :
              t('Close without confirmed agreement','إغلاق دون موافقة مؤكدة')}</button>
          </>}
        <p>{t('The workspace owner sees the case status in publishing history.',
          'تظهر حالة الدعم لمالك مساحة العمل في سجل النشر.')}</p>
        </> :
        <button type="button" disabled={busy} data-testid="incident-record" onClick={()=>recordIncident()}>
          {t('Record or retrieve incident','تسجيل الحادثة أو استرجاعها')}
        </button>}
      {incident==='error' && <p role="alert">{t('Unable to confirm the record. Check access and retry.',
        'تعذّر تأكيد السجل. تحقق من الصلاحية وحاول مجددًا.')}</p>}
      <p>{t('One record per attempt. This does not contact the provider or retry delivery.',
        'سجل واحد لكل محاولة. لا يجري اتصال بالمنصة أو إعادة محاولة النشر.')}</p>
    </div>}
  </section>;
}

function CloseAccount({ orgId, name, ar }: { orgId: string; name: string; ar: boolean }) {
  const request = useFetch();
  const [expanded, setExpanded] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<number>();
  const password = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const ready = hasPassword && confirmation === 'DELETE' && !busy;

  useEffect(() => () => pending.current?.abort(), []);

  function clearFields() {
    if (password.current) password.current.value = '';
    setHasPassword(false);
    setConfirmation('');
  }

  async function close(event: React.FormEvent) {
    event.preventDefault();
    if (!expanded || !ready || !password.current?.value || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(undefined);
    const body = JSON.stringify({ expectedOrg: orgId, password: password.current.value, confirmation });
    clearFields();
    try {
      const response = await request('/commercial/close-account', {
        method: 'POST',
        headers: { 'x-postral-action': 'close-account', 'Content-Type': 'application/json' },
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
        body,
      });
      if (controller.signal.aborted) return;
      if (response.status !== 201) {
        setError(response.status);
      } else {
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (result?.deleted !== true) throw Error();
        location.replace('/auth/login');
        return;
      }
    } catch {
      if (controller.signal.aborted) return;
      setError(0);
    }
    pending.current = null;
    setBusy(false);
  }

  return (
    <section className={styles.closure}>
      <div className={styles.row}>
        <h2>{t('Delete my account', 'حذف حسابي')}</h2>
        <button
          type="button"
          data-testid={expanded ? 'close-account-cancel' : 'close-account-open'}
          aria-expanded={expanded}
          disabled={busy}
          onClick={() => {
            clearFields();
            setError(undefined);
            setExpanded(!expanded);
          }}
        >
          {expanded ? t('Cancel', 'إلغاء') : t('Review account deletion', 'مراجعة حذف الحساب')}
        </button>
      </div>
      {expanded && <>
        <p>
          {t('This permanently deletes your personal trial account on this Postral server and all trial workspace data for',
            'سيُحذف حسابك التجريبي الشخصي نهائيًا من خادم بوسترال هذا مع جميع بيانات مساحات العمل التجريبية التابعة لـ')}{' '}
          <bdi>{name}</bdi>. <strong>{t('You cannot undo this.', 'لا يمكن التراجع عن الحذف.')}</strong>
        </p>
        <p>{t('Postral retains a minimal audit record and a record of the deleted identity. Your accounts and posts on social networks are unaffected.',
          'يحتفظ بوسترال بسجل تدقيق مختصر وسجل للهوية المحذوفة. تظل حساباتك ومنشوراتك على شبكات التواصل دون تغيير.')}</p>
        <p>{t('Deletion is unavailable for paid, shared, linked or unsupported accounts and accounts with scheduled or published posts.',
          'لا يتاح الحذف للحسابات المدفوعة أو المشتركة أو المرتبطة أو غير المدعومة، أو للحسابات التي لديها منشورات مجدولة أو منشورة.')}</p>
        <form onSubmit={close} aria-busy={busy} autoComplete="off">
          <label>
            {t('Current password', 'كلمة المرور الحالية')}
            <input type="password" data-testid="close-account-password" ref={password}
              autoComplete="current-password" required disabled={busy}
              onChange={event => setHasPassword(!!event.target.value)} />
          </label>
          <label>
            {t('Type', 'اكتب')} <bdi dir="ltr">DELETE</bdi> {t('to confirm', 'للتأكيد')}
            <input data-testid="close-account-confirmation" value={confirmation} required
              disabled={busy} autoComplete="off" spellCheck={false} dir="ltr"
              onChange={event => setConfirmation(event.target.value)} />
          </label>
          <button type="submit" data-testid="close-account-submit" disabled={!ready}>
            {busy ? t('Deleting…', 'جارٍ الحذف…') : t('Permanently delete my account', 'حذف حسابي نهائيًا')}
          </button>
        </form>
        {error !== undefined && <p role="alert" data-testid="close-account-error">
          {[400, 401, 403].includes(error)
            ? t('Check your current password and owner access.', 'تحقّق من كلمة المرور الحالية وصلاحيات المالك.')
            : error === 409
            ? t('Check the selected organization and the deletion restrictions above.', 'تحقّق من المؤسسة المختارة وقيود الحذف المذكورة أعلاه.')
            : error === 429
            ? t('Too many attempts. Try again later.', 'محاولات كثيرة. حاول لاحقًا.')
            : t('Deletion could not be confirmed. Check your account before trying again.', 'تعذّر تأكيد الحذف. تحقّق من حسابك قبل إعادة المحاولة.')}
        </p>}
      </>}
    </section>
  );
}
