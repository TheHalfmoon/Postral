'use client';

import React, { useEffect, useState } from 'react';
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
type Report = {
  orgId: string; spaceId: string; days: number; from: string; to: string;
  totalPosts: number;
  totals: Partial<Record<typeof metrics[number],{sum:string;observed:number}>>;
  draftsTruncated: boolean; postsTruncated: boolean;
  drafts: (Entry & { content: string })[];
  posts: (Entry & {
    publishedAt: string; observedAt: string | null;
    counts: Partial<Record<typeof metrics[number],number>> | null;
  })[];
};

const instant = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const entry = (v: Entry) => v && [v.id,v.brand,v.channel].every(s => typeof s === 'string' && s.trim());

function valid(data: Report, orgId: string, spaceId: string, days: number) {
  return data?.orgId === orgId && data.spaceId === spaceId && data.days === days &&
    instant(data.from) && instant(data.to) && Date.parse(data.from) < Date.parse(data.to) &&
    Number.isSafeInteger(data.totalPosts) && data.totalPosts >= 0 &&
    !!data.totals && typeof data.totals === 'object' && !Array.isArray(data.totals) &&
    Object.values(data.totals).every(row => row && typeof row.sum === 'string' &&
      /^(0|[1-9][0-9]{0,39})$/.test(row.sum) && Number.isSafeInteger(row.observed) &&
      row.observed > 0 && row.observed <= data.totalPosts) &&
    typeof data.postsTruncated === 'boolean' && typeof data.draftsTruncated === 'boolean' &&
    Array.isArray(data.drafts) && data.drafts.length <= 30 && data.drafts.every(d =>
      entry(d) && typeof d.content === 'string') &&
    Array.isArray(data.posts) && data.posts.length <= 100 && data.posts.every(p =>
      entry(p) && instant(p.publishedAt) &&
      Date.parse(p.publishedAt) >= Date.parse(data.from) && Date.parse(p.publishedAt) <= Date.parse(data.to) &&
      (p.observedAt === null ? p.counts === null :
        instant(p.observedAt) && (p.counts === null || typeof p.counts === 'object' && !Array.isArray(p.counts) &&
        Object.values(p.counts).every(n => Number.isSafeInteger(n) && n >= 0))));
}

export function ClientReports({ ar, orgId, spaces, onBack }: Props) {
  const [selected,setSelected] = useState('');
  const [days,setDays] = useState(7);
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
      <button type="button" disabled={!space} data-testid="client-refresh" onClick={()=>setRefresh(n=>n+1)}>
        {t('Refresh report','تحديث التقرير')}
      </button>
    </div>
    {/* A new key discards the previous client's data before the first render. */}
    {space && <Results key={JSON.stringify([orgId,space.id,days,refresh])}
      orgId={orgId} spaceId={space.id} days={days} ar={ar} name={space.name} />}
  </>;
}

function Results({orgId,spaceId,days,ar,name}: Pick<Props,'ar'|'orgId'> & {
  days: number; spaceId: string; name: string;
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
        body:JSON.stringify({expectedOrg:orgId,spaceId,days}),
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!valid(data,orgId,spaceId,days)) throw Error();
      if (!signal.aborted) setReport(data);
    })().catch(()=>{ if (!signal.aborted) setReport(null); });
    return ()=>controller.abort();
  },[request,orgId,spaceId,days]);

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
    <h3>{t('Confirmed posts','المنشورات المؤكدة')}</h3>
    <p>{time(report.from)} – {time(report.to)}</p>
    <p>{t('The window selects posts by confirmation time. Counts show the latest public reading, including activity outside the window.',
      'تُعرض المنشورات حسب وقت التأكيد. الأعداد هي آخر قراءة عامة وتشمل نشاطًا خارج الفترة.')}</p>
    <p>{t('Confirmed posts in this window','المنشورات المؤكدة في الفترة')} · <strong data-testid="client-total-posts"
      data-value={report.totalPosts}>{report.totalPosts.toLocaleString(ar?'ar-EG':'en')}</strong></p>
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
    {report.postsTruncated && <p>{t('Showing the latest 100 confirmed posts.','تُعرض آخر ١٠٠ منشور مؤكد.')}</p>}
    {!report.posts.length && <p>{t('No confirmed posts in this period.','لا توجد منشورات مؤكدة في هذه الفترة.')}</p>}
    {report.posts.map(p=><article key={p.id} data-testid="client-post" data-id={p.id}>
      {title(p)}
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
