'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './clients.module.css';

type Props = {
  ar: boolean;
  orgId: string;
  spaces: { id: string; name: string }[];
  onBack: () => void;
};
const metrics = ['Favorites', 'Boosts', 'Replies', 'Quotes'] as const;
type Entry = { id: string; brand: string; channel: string };
type Metric = typeof metrics[number];
type Report = {
  sortBy?: Metric;
  orgId: string; spaceId: string; days: number; from: string; to: string;
  totalPosts: number;
  frequency: {from:string;to:string;posts:number}[];
  totals: Partial<Record<typeof metrics[number],{sum:string;observed:number}>>;
  draftsTruncated: boolean; postsTruncated: boolean;
  drafts: (Entry & { content: string })[];
  posts: (Entry & {
    publishedAt: string; observedAt: string | null; excerpt?: string | null;
    counts: Partial<Record<typeof metrics[number],number>> | null;
  })[];
};

const instant = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const entry = (v: Entry) => v && [v.id,v.brand,v.channel].every(s => typeof s === 'string' && s.trim());


// Preserve sub-millisecond precision from Postgres at both ends of each interval.
function utc(iso: string) {
  const fraction = iso.match(/\.(\d+)(?:Z|[+-]\d\d:\d\d)$/)?.[1]?.replace(/0+$/, '');
  return new Date(iso).toISOString().slice(0,19).replace('T',' ') + (fraction ? '.' + fraction : '');
}

function validFrequency({frequency,days,from,to,totalPosts}: Report) {
  const timestamp = (value: string) =>
    instant(value) && /T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value);
  if (!Array.isArray(frequency) || frequency.length !== days ||
      !timestamp(from) || !timestamp(to)) return false;
  let next = utc(from);
  let sum = 0;
  for (const row of frequency) {
    if (!row || !timestamp(row.from) || !timestamp(row.to) ||
        !Number.isSafeInteger(row.posts) || row.posts < 0 ||
        utc(row.from) !== next || Date.parse(row.to) - Date.parse(row.from) !== 86400000 ||
        utc(row.to).slice(11) !== next.slice(11)) return false;
    next = utc(row.to);
    sum += row.posts;
  }
  return next === utc(to) && sum === totalPosts;
}

function PublishingFrequency({frequency,ar}: Pick<Report,'frequency'> & {ar:boolean}) {
  const locale = ar ? 'ar-EG' : 'en';
  const t = (en:string,arabic:string) => ar ? arabic : en;
  const label = t('Confirmed posts per 24 hours','المنشورات المؤكدة كل ٢٤ ساعة');
  const date = new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',timeZone:'UTC'});
  const peak = Math.max(1,...frequency.map(row=>row.posts));
  return <figure className={styles.frequency} data-testid="client-frequency">
    <figcaption>{label}</figcaption>
    <p>{t('Each date marks the start of a 24-hour period at','يبدأ كل يوم معروض فترة مدتها ٢٤ ساعة عند الساعة')}{' '}
      <bdi dir="ltr">{utc(frequency[0].from).slice(11)} UTC</bdi>.
    </p>
    <ol role="list" aria-label={label}>
      {frequency.map(({from,posts})=><li key={from} data-testid="client-bucket" data-posts={posts}>
        <time dateTime={from}>{date.format(new Date(from))}</time>
        <strong>{posts.toLocaleString(locale)}</strong>
        <span aria-hidden="true"><i style={{width:(posts/peak*100)+'%'}} /></span>
      </li>)}
    </ol>
    <details>
      <summary>{t('Exact intervals in UTC','الفترات الدقيقة بالتوقيت العالمي')}</summary>
      <table aria-label={label}>
        <thead><tr>
          <th scope="col">{t('Start (included)','البداية (مشمولة)')}</th>
          <th scope="col">{t('End (excluded)','النهاية (غير مشمولة)')}</th>
          <th scope="col">{t('Posts','المنشورات')}</th>
        </tr></thead>
        <tbody>{frequency.map(({from,to,posts})=><tr key={from}>
          <th scope="row"><time dateTime={from} dir="ltr">{utc(from)}</time></th>
          <td><time dateTime={to} dir="ltr">{utc(to)}</time></td>
          <td>{posts.toLocaleString(locale)}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </figure>;
}

function valid(data: Report, orgId: string, spaceId: string, days: number) {
  return data?.orgId === orgId && data.spaceId === spaceId && data.days === days &&
    instant(data.from) && instant(data.to) && Date.parse(data.from) < Date.parse(data.to) &&
    Number.isSafeInteger(data.totalPosts) && data.totalPosts >= 0 && validFrequency(data) &&
    !!data.totals && typeof data.totals === 'object' && !Array.isArray(data.totals) &&
    Object.values(data.totals).every(row => row && typeof row.sum === 'string' &&
      /^(0|[1-9][0-9]{0,39})$/.test(row.sum) && Number.isSafeInteger(row.observed) &&
      row.observed > 0 && row.observed <= data.totalPosts) &&
    typeof data.postsTruncated === 'boolean' && typeof data.draftsTruncated === 'boolean' &&
    Array.isArray(data.drafts) && data.drafts.length <= 30 && data.drafts.every(d =>
      entry(d) && typeof d.content === 'string') &&
    Array.isArray(data.posts) && data.posts.length <= 100 && data.posts.every(p =>
      entry(p) && instant(p.publishedAt) &&
      utc(p.publishedAt) >= utc(data.from) && utc(p.publishedAt) < utc(data.to) &&
      (p.observedAt === null ? p.counts === null :
        instant(p.observedAt) && (p.counts === null || typeof p.counts === 'object' && !Array.isArray(p.counts) &&
        Object.values(p.counts).every(n => Number.isSafeInteger(n) && n >= 0))));
}

export function ClientReports({ ar, orgId, spaces, onBack }: Props) {
  const [selected,setSelected] = useState('');
  const [days,setDays] = useState(7);
  const [sort,setSort] = useState<Metric|''>('');
  const [refresh,setRefresh] = useState(0);
  const t = (en:string,arabic:string) => ar ? arabic : en;
  const space = spaces.find(s => s.id === selected);
  return <>
    <div className={styles.controls}>
      <button type="button" data-testid="client-back" onClick={onBack}>
        {t('Back to organization','العودة إلى المؤسسة')}
      </button>
      <label>{t('Client workspace','مساحة عمل العميل')}
        <select data-testid="client-space" value={space?.id ?? ''} onChange={e=>setSelected(e.target.value)}>
          <option value="">{t('Choose a workspace','اختر مساحة عمل')}</option>
          {spaces.map(s=><option key={s.id} value={s.id} dir="auto">{s.name}</option>)}
        </select>
      </label>
      <label>{t('Publication window','فترة النشر')}
        <select data-testid="client-days" value={days} onChange={e=>setDays(Number(e.target.value))}>
          <option value="7">{t('Last 7 days','آخر ٧ أيام')}</option>
          <option value="30">{t('Last 30 days','آخر ٣٠ يومًا')}</option>
        </select>
      </label>
      <label>{t('Order confirmed posts by','ترتيب المنشورات المؤكدة حسب')}
        <select data-testid="client-sort" value={sort} onChange={e=>setSort(e.target.value as Metric|'')}>
          <option value="">{t('Most recent','الأحدث')}</option>
          <option value="Favorites">{t('Most favorites','الأكثر إعجابًا')}</option>
          <option value="Boosts">{t('Most boosts','الأكثر إعادة نشر')}</option>
          <option value="Replies">{t('Most replies','الأكثر ردودًا')}</option>
          <option value="Quotes">{t('Most quotes','الأكثر اقتباسًا')}</option>
        </select>
      </label>
      <button type="button" disabled={!space} data-testid="client-refresh" onClick={()=>setRefresh(n=>n+1)}>
        {t('Refresh report','تحديث التقرير')}
      </button>
    </div>
    {/* A new key discards the previous client's data before the first render. */}
    {space && <Results key={JSON.stringify([orgId,space.id,days,refresh,sort])} sortBy={sort || undefined}
      orgId={orgId} spaceId={space.id} days={days} ar={ar} name={space.name} />}
  </>;
}

function Results({orgId,spaceId,days,ar,name,sortBy}: Pick<Props,'ar'|'orgId'> & {
  days: number; spaceId: string; name: string; sortBy?: Metric;
}) {
  const request = useFetch();
  const [report,setReport] = useState<Report|null>();
  useEffect(()=>{
    const controller = new AbortController();
    const {signal} = controller;
    (async()=>{
      const response = await request('/commercial/client-report',{
        method:'POST', cache:'no-store', signal,
        headers:{'Content-Type':'application/json','x-postral-action':'client-report'},
        body:JSON.stringify({expectedOrg:orgId,spaceId,days,sortBy}),
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!valid(data,orgId,spaceId,days) || data.sortBy!==sortBy) throw Error();
      if(sortBy) {
        let last=Number.POSITIVE_INFINITY;
        for(const post of data.posts) {
          const score=post.counts?.[sortBy]??-1;
          if(score>last || (post.excerpt!==null && (typeof post.excerpt!=='string'||
            Array.from(post.excerpt).length>160))) throw Error();
          last=score;
        }
      }
      if (!signal.aborted) setReport(data);
    })().catch(()=>{ if (!signal.aborted) setReport(null); });
    return ()=>controller.abort();
  },[request,orgId,spaceId,days,sortBy]);

  const t = (en:string,arabic:string) => ar ? arabic : en;
  if (report === undefined) return <p role="status">{t('Loading report…','جارٍ تحميل التقرير…')}</p>;
  if (!report) return <p role="alert" data-testid="client-error">
    {t('Report unavailable. Check your access and refresh.','التقرير غير متاح. تحقق من صلاحياتك وحدّث التقرير.')}
  </p>;
  const time = (iso:string) => <time dir="ltr" dateTime={iso}>
    {new Date(iso).toISOString().slice(0,16).replace('T',' ')} UTC
  </time>;
  const labels = {
    Favorites:t('Favorites','الإعجابات'), Boosts:t('Boosts','إعادات النشر'),
    Replies:t('Replies','الردود'), Quotes:t('Quotes','الاقتباسات'),
  };
  const title = (row:Entry) => <h3><bdi>{row.brand}</bdi> · <bdi>{row.channel}</bdi></h3>;
  return <section data-testid="client-report" data-space={spaceId} data-days={days} className={styles.report}>
    <h2><bdi>{name}</bdi></h2>
    <WorkspaceArchive ar={ar} orgId={orgId} spaceId={spaceId} />
    <h3>{t('Confirmed posts','المنشورات المؤكدة')}</h3>
    <p>{time(report.from)} – {time(report.to)}</p>
    <p>{t('Confirmed posts in this window','المنشورات المؤكدة في الفترة')} · <strong data-testid="client-total-posts"
      data-value={report.totalPosts}>{report.totalPosts.toLocaleString(ar?'ar-EG':'en')}</strong></p>
    <PublishingFrequency frequency={report.frequency} ar={ar} />
    <p>{t('Public counters show the latest reading for these posts and may include activity outside this window.',
      'تعرض عدادات التفاعل العامة أحدث قراءة لهذه المنشورات وقد تشمل نشاطًا خارج هذه الفترة.')}</p>
    <dl>{metrics.map(key=>{
      const total=report.totals[key];
      const locale=ar?'ar-EG':'en';
      return <div key={key}><dt>{labels[key]}</dt>
        <dd data-testid={'client-total-'+key} data-value={total?.sum ?? 'missing'} data-observed={total?.observed ?? 0}>
          {total ? BigInt(total.sum).toLocaleString(locale) : t('Unavailable','غير متاح')}
        </dd>
        <dd>{t('Posts measured','منشورات مقاسة')} · <bdi>{(total?.observed ?? 0).toLocaleString(locale)} / {report.totalPosts.toLocaleString(locale)}</bdi></dd>
      </div>;
    })}</dl>
    {sortBy && <p data-testid="client-sort-note">
      {t('Highest counts first. Ties use the latest confirmation. Unmeasured posts appear last.',
        'الأعلى أولًا. عند التساوي يظهر الأحدث تأكيدًا أولًا. تظهر المنشورات غير المقاسة أخيرًا.')}
      {report.postsTruncated && t(' Showing the first 100 results.',' تُعرض أول ١٠٠ نتيجة.')}
    </p>}
    {!sortBy && report.postsTruncated && <p>{t('Showing the latest 100 confirmed posts.','تُعرض آخر ١٠٠ منشور مؤكد.')}</p>}
    {!report.posts.length && <p>{t('No confirmed posts in this period.','لا توجد منشورات مؤكدة في هذه الفترة.')}</p>}
    {report.posts.map(p=><article key={p.id} data-testid="client-post" data-id={p.id}>
      {title(p)}
      {sortBy && <p dir="auto" data-testid="client-excerpt">{p.excerpt??t('Original text unavailable','النص الأصلي غير متاح')}</p>}
      <p>{t('Confirmed','وقت التأكيد')} · {time(p.publishedAt)}</p>
      {p.observedAt && <p>{t('Measured','وقت القياس')} · {time(p.observedAt)}</p>}
      <dl>{metrics.map(key=>{
        const n=p.counts?.[key];
        return <div key={key}><dt>{labels[key]}</dt>
          <dd data-testid={'client-metric-'+key} data-value={n ?? 'missing'}>
            {n === undefined ? t('Unavailable','غير متاح') : n.toLocaleString(ar?'ar-EG':'en')}
          </dd>
        </div>;
      })}</dl>
    </article>)}
    <h3>{t('Cloud text drafts · all dates','المسودات النصية السحابية · كل التواريخ')}</h3>
    {report.draftsTruncated && <p>{t('Showing the latest 30 drafts.','تُعرض آخر ٣٠ مسودة.')}</p>}
    {!report.drafts.length && <p>{t('No Cloud text drafts in this workspace.','لا توجد مسودات نصية سحابية في مساحة العمل هذه.')}</p>}
    {report.drafts.map(d=><article key={d.id} data-testid="client-draft" data-id={d.id}>
      {title(d)}<p dir="auto">{d.content}</p>
    </article>)}
  </section>;
}

type ArchiveImage = { id: string; name: string; size: number; digest: string; mime:string; width:number; height:number; createdAt:string };
type Manifest = {
  schema: number; orgId: string; spaceId: string; workspace: string;
  exportedAt: string; media: ArchiveImage[];
};

// Schema 1 is an explicit allowlist. Reject missing sections and unexpected
// fields rather than writing unknown (possibly private) properties to disk.
const columns = {
  brands:'id name', channels:'id brand name provider',
  posts:'id content state createdAt updatedAt publishDate publishedAt channel brand',
  media:'id name size digest width height mime createdAt',
  reviews:'post revision decision at brand channel',
  deliveries:'post revision brand channel scheduledAt createdAt status finishedAt remoteId observedAt counts',
  archivedAttempts:'post revision brand channel scheduledAt status finishedAt',
  invitations:'id label expires accepted revoked',
  contributions:'id invite media digest text decision assignedAt submittedAt decidedAt',
  studioUsage:'reservedAt completedAt failedAt',
};
function checkManifest(data: Manifest, orgId: string, spaceId: string) {
  if (data?.schema !== 1 || data.orgId !== orgId || data.spaceId !== spaceId ||
      typeof data.workspace !== 'string' || !data.workspace.trim() || !instant(data.exportedAt) ||
      !Array.isArray(data.media)) throw Error();
  const sections = Object.keys(columns) as (keyof typeof columns)[];
  if (Object.keys(data).length !== 5 + sections.length) throw Error();
  for (const section of sections) {
    const rows = (data as unknown as Record<string,unknown>)[section];
    const keys = columns[section].split(' ');
    if (!Array.isArray(rows) || rows.some(r=> !r || typeof r !== 'object' || Array.isArray(r) ||
        Object.keys(r).length !== keys.length || keys.some(k=>!Object.prototype.hasOwnProperty.call(r,k)))) throw Error();
  }
  const ids = new Set<string>();
  for (const file of data.media) {
    if (typeof file?.id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(file.id) ||
        ids.has(file.id.toLowerCase()) || typeof file.name !== 'string' ||
        file.mime !== 'image/webp' || !instant(file.createdAt) ||
        ![file.width,file.height].every(n=>Number.isInteger(n) && n>=1 && n<=3072) ||
        !Number.isSafeInteger(file.size) || file.size < 12 || file.size > 5*1024*1024 ||
        typeof file.digest !== 'string' || !/^[a-f0-9]{64}$/.test(file.digest)) throw Error();
    ids.add(file.id.toLowerCase());
  }
}

// USTAR regular files only. Paths are built from constants and validated IDs.
// Keep the WebP blobs intact instead of copying the entire archive into memory.
function addEntry(parts: BlobPart[], path: string, file: Blob, mtime: number) {
  const header = new Uint8Array(512);
  const put = (offset: number, value: string) => header.set(new TextEncoder().encode(value), offset);
  const octal = (n: number, width: number) => {
    const value = n.toString(8);
    if (!Number.isSafeInteger(n) || n < 0 || value.length > width) throw Error();
    return value.padStart(width,'0');
  };
  put(0,path);
  put(100,'0000600');
  put(108,'0000000');
  put(116,'0000000');
  put(124,octal(file.size,11));
  put(136,octal(mtime,11));
  header.fill(32,148,156);
  put(156,'0');
  put(257,'ustar\0'+'00');
  put(329,'0000000');
  put(337,'0000000');
  const sum = header.reduce((a,b)=>a+b,0);
  put(148,octal(sum,6)+'\0 ');
  parts.push(header,file,new Uint8Array((512-file.size%512)%512));
}

function WorkspaceArchive({ar,orgId,spaceId}: Pick<Props,'ar'|'orgId'> & {spaceId:string}) {
  const request = useFetch();
  const task = useRef<AbortController | null>(null);
  const [state,setState] = useState<'idle'|'busy'|'ready'|'error'>('idle');
  const t = (en:string,arabic:string)=>ar?arabic:en;
  useEffect(()=>()=>task.current?.abort(),[]);
  async function download() {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    const {signal} = controller;
    setState('busy');
    try {
      const response = await request('/commercial/workspace-export',{
        method:'POST',cache:'no-store',signal,
        headers:{'Content-Type':'application/json','x-postral-action':'workspace-export'},
        body:JSON.stringify({expectedOrg:orgId,spaceId}),
      });
      if (!response.ok) throw Error();
      const manifest: Manifest = await response.json();
      if (signal.aborted) return;
      checkManifest(manifest,orgId,spaceId);
      const timestamp = Math.floor(Date.parse(manifest.exportedAt)/1000);
      const parts: BlobPart[] = [];
      addEntry(parts,'workspace.json',new Blob([JSON.stringify(manifest)]),timestamp);
      for (const image of manifest.media) {
        const media = await request('/commercial/media/'+image.id,{method:'GET',cache:'no-store',signal});
        if (signal.aborted) return;
        if (!media.ok) throw Error();
        const file = await media.blob();
        if (file.type !== 'image/webp' || file.size !== image.size) throw Error();
        const bytes = await file.arrayBuffer();
        const view = new DataView(bytes);
        if (view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57454250) throw Error();
        const hash = await crypto.subtle.digest('SHA-256',bytes);
        if (signal.aborted) return;
        const digest = Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
        if (digest !== image.digest) throw Error();
        addEntry(parts,'media/'+image.id+'.webp',file,timestamp);
      }
      parts.push(new Uint8Array(1024));
      const anchor = document.createElement('a');
      anchor.download = 'postral-workspace.tar';
      const url = URL.createObjectURL(new Blob(parts,{type:'application/x-tar'}));
      try {
        anchor.href = url;
        anchor.click();
        setState('ready');
      } finally {
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
    } catch {
      if (!signal.aborted) setState('error');
      controller.abort();
    } finally {
      task.current = null;
    }
  }
  return <div className={styles.archive}>
    <p>{t('This private archive covers all dates for this Cloud workspace, including its images. It excludes organization billing, credentials and unassigned legacy content.',
      'يشمل الأرشيف الخاص بيانات مساحة العمل السحابية هذه وصورها لجميع التواريخ. ويستثني فوترة المؤسسة وبيانات الدخول والمحتوى السابق غير المعيّن.')}</p>
    <button type="button" data-testid="client-export" disabled={state==='busy'} onClick={download}>
      {state==='busy'?t('Verifying archive…','جارٍ التحقق من الأرشيف…'):t('Download workspace archive','تنزيل أرشيف مساحة العمل')}
    </button>
    {state==='ready' && <p role="status" data-testid="client-export-ready">
      {t('Archive verified. Download requested.','تم التحقق من الأرشيف وطلب تنزيله.')}
    </p>}
    {state==='error' && <p role="alert" data-testid="client-export-error">
      {t('Could not verify the entire archive. No download started. Check access and retry.',
        'تعذّر التحقق من الأرشيف بالكامل. لم يبدأ التنزيل. تحقّق من الصلاحيات وحاول مجددًا.')}
    </p>}
  </div>;
}
