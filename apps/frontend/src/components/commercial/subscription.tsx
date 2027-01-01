'use client';

import React, { useEffect, useId, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import catalog from '@postral/helpers/commercial/catalog.json';
import styles from './subscription.module.css';

const resources = [
  'channels',
  'scheduled',
  'storageBytes',
  'localDrafts',
] as const;
const states = [
  'trial',
  'active',
  'grace',
  'ending',
  'cancelled',
  'expired',
] as const;
const cycles = ['trial', 'monthly', 'annual'] as const;
const events = [
  'trial',
  'activate',
  'change',
  'renew',
  'failed',
  'cancel_at_end',
  'resume',
  'cancel',
  'refund',
  'unknown',
] as const;
type Contract = {
  plan: string;
  state: (typeof states)[number];
  cycle: (typeof cycles)[number];
  starts: string;
  ends: string;
  trialEnd: string;
  version: string;
  currency: 'USD';
  monthlyCents: number | null;
  annualCents: number | null;
};
type Entry = {
  kind: (typeof events)[number];
  at: string;
  amountCents: number | null;
};
type Allowance = { used: number; limit: number; remaining: number };
export type SubscriptionSnapshot = {
  documents?: IssuerFile[];
  orgId: string;
  contract: Contract | null;
  quota: Record<(typeof resources)[number], Allowance> | null;
  history: Entry[];
  reconciliation: { status: 'ok' | 'review' | 'none'; issues: string[] };
};
type Snapshot = SubscriptionSnapshot;
type Props = {
  orgId: string;
  ar: boolean;
  activity: number;
  onStatement: (orgId: string, snapshot: Snapshot | null) => void;
  children: React.ReactNode;
};
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const instant = (s: string) =>
  typeof s === 'string' && Number.isFinite(Date.parse(s));
function matches(data: Snapshot, orgId: string) {
  if (
    !orgId ||
    data?.orgId !== orgId ||
    (data.documents !== undefined && (!Array.isArray(data.documents) || data.documents.length>50 ||
      new Set(data.documents.map(doc=>doc?.id)).size !== data.documents.length ||
      !data.documents.every(doc=>doc && typeof doc.id==='string' &&
        /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(doc.id) &&
        (doc.kind==='invoice'||doc.kind==='receipt') && instant(doc.issuedAt) &&
        doc.currency==='USD' && count(doc.amountCents) && doc.amountCents<=9999999999 &&
        typeof doc.digest==='string' && /^[a-f0-9]{64}$/.test(doc.digest)))) ||
    !Array.isArray(data.history) ||
    !Array.isArray(data.reconciliation?.issues)
  )
    return false;
  const { contract, quota, history, reconciliation } = data;
  if (contract === null)
    return (
      quota === null && !history.length && reconciliation.status === 'none'
    );
  return (
    !!contract &&
    !!quota &&
    typeof contract.plan === 'string' &&
    !!contract.plan.trim() &&
    typeof contract.version === 'string' &&
    !!contract.version.trim() &&
    states.includes(contract.state) &&
    cycles.includes(contract.cycle) &&
    [contract.starts, contract.ends, contract.trialEnd].every(instant) &&
    contract.currency === 'USD' &&
    [contract.monthlyCents, contract.annualCents].every(
      (n) => n === null || count(n)
    ) &&
    resources.every((key) => {
      const row = quota[key];
      return row && [row.used, row.limit, row.remaining].every(count);
    }) &&
    history.length <= 50 &&
    history.every(
      (item) =>
        events.includes(item?.kind) &&
        instant(item.at) &&
        (item.amountCents === null ||
          (item.kind === 'refund' && count(item.amountCents)))
    ) &&
    ['ok', 'review'].includes(reconciliation.status) &&
    reconciliation.issues.every((issue) => typeof issue === 'string')
  );
}

export function Subscription({ orgId, ar, activity, onStatement, children }: Props) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  return (
    <section className={styles.panel}>
      <div className={styles.row}>
        <h2 id="workspace-plan" tabIndex={-1}>{t('Subscription', 'الاشتراك')}</h2>
        <button
          type="button"
          data-testid="subscription-toggle"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen((v) => !v)}
        >
          {open
            ? t('Hide details', 'إخفاء التفاصيل')
            : t('View details', 'عرض التفاصيل')}
        </button>
      </div>
      <div id={panel}>
        {open ? (
          <Details key={orgId} orgId={orgId} ar={ar} activity={activity} onStatement={onStatement} />
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Details({ orgId, ar, activity, onStatement }: Omit<Props, 'children'>) {
  const request = useFetch();
  const [data, setData] = useState<Snapshot | null>();
  const [version, setVersion] = useState(0);
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  useEffect(() => {
    const read = new AbortController();
    setData(undefined);
    (async () => {
      const res = await request('/commercial/subscription', {
        cache: 'no-store',
        signal: read.signal,
      });
      if (!res.ok) throw Error();
      const result = await res.json();
      if (!matches(result, orgId)) throw Error();
      if (!read.signal.aborted) {
        setData(result);
        onStatement(orgId, result);
      }
    })().catch(() => {
      if (!read.signal.aborted) {
        setData(null);
        onStatement(orgId, null);
      }
    });
    return () => read.abort();
  }, [activity, orgId, request, version, onStatement]);

  return (
    <>
      <div className={styles.row}>
        <p>
          {t(
            'Only organization owners can view these details.',
            'هذه التفاصيل متاحة لمالكي المؤسسة فقط.'
          )}
        </p>
        <button
          type="button"
          className={styles.refresh}
          data-testid="subscription-refresh"
          disabled={data === undefined}
          onClick={() => setVersion((v) => v + 1)}
        >
          {t('Refresh details', 'تحديث التفاصيل')}
        </button>
      </div>
      {data === undefined ? (
        <p role="status">
          {t('Loading subscription…', 'جارٍ تحميل الاشتراك…')}
        </p>
      ) : data === null ? (
        <p role="alert" data-testid="subscription-error">
          {t(
            'Could not load this subscription. Check your organization and owner access, then refresh.',
            'تعذّر تحميل الاشتراك. تحقّق من المؤسسة وصلاحيات المالك ثم حدّث التفاصيل.'
          )}
        </p>
      ) : (
        <div data-testid="subscription-detail">
          {data.contract && data.quota ? (
            <Statement data={data} ar={ar} />
          ) : (
            <p role="status" data-testid="subscription-state">
              {t(
                'No subscription yet. Plan dates, usage limits and activity will appear after enrollment.',
                'لا يوجد اشتراك بعد. ستظهر تواريخ الخطة وحدود الاستخدام والسجل بعد التسجيل.'
              )}
            </p>
          )}
        </div>
      )}
    </>
  );
}

type IssuerFile = {
  id: string;
  kind: 'invoice' | 'receipt';
  issuedAt: string;
  currency: 'USD';
  amountCents: number;
  digest: string;
};

function Documents({ data, ar }: { data: Snapshot; ar: boolean }) {
  const request = useFetch();
  const pending = React.useRef<AbortController | null>(null);
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => () => pending.current?.abort(), []);
  const t = (en:string, arabic:string) => ar ? arabic : en;
  async function download(file: IssuerFile) {
    if (pending.current) return;
    const operation = new AbortController();
    pending.current = operation;
    setBusy(file.id);
    setFailed(false);
    try {
      const response = await request('/commercial/billing-document', {
        method:'POST', cache:'no-store', signal:operation.signal,
        headers:{'Content-Type':'application/json','x-postral-action':'billing-document'},
        body:JSON.stringify({expectedOrg:data.orgId,documentId:file.id}),
      });
      if (response.status !== 201 || response.headers.get('content-type')?.split(';')[0] !== 'application/pdf')
        throw Error();
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > 2097152 || new TextDecoder().decode(bytes.slice(0,5)) !== '%PDF-') throw Error();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      const digest = Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('');
      if (operation.signal.aborted) return;
      if (file.digest !== digest) throw Error();
      const a = document.createElement('a');
      const url = URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
      try {
        a.download = `postral-${file.kind}-${file.id}.pdf`;
        a.href = url;
        document.body.appendChild(a);
        a.click();
      } finally {
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      }
    } catch {
      if (!operation.signal.aborted) setFailed(true);
    } finally {
      pending.current = null;
      if (!operation.signal.aborted) setBusy('');
    }
  }
  if (!data.documents?.length) return null;
  const locale = ar ? 'ar' : 'en';
  return (
    <section>
      <h3>{t('Invoices and receipts', 'الفواتير والإيصالات')}</h3>
      <p>{t('Up to 50 recent files from the issuer.', 'آخر ٥٠ مستندًا متاحًا من الجهة المصدرة.')}</p>
      {data.documents.map((file, index) => (
        <div key={file.id} className={styles.row}>
          <div>
            <time dateTime={file.issuedAt}>{new Date(file.issuedAt).toLocaleDateString(locale,{timeZone:'UTC'})} UTC</time>
            {' · '}<bdi>{new Intl.NumberFormat(locale,{style:'currency',currency:'USD',currencyDisplay:'code'}).format(file.amountCents/100)}</bdi>
          </div>
          <button type="button" disabled={!!busy} data-testid={'billing-document-'+file.kind}
            aria-label={[
              file.kind === 'invoice' ? t('Download invoice (PDF)', 'تنزيل الفاتورة (PDF)') : t('Download receipt (PDF)', 'تنزيل الإيصال (PDF)'),
              new Date(file.issuedAt).toLocaleDateString(locale,{timeZone:'UTC'}),
              new Intl.NumberFormat(locale,{style:'currency',currency:'USD',currencyDisplay:'code'}).format(file.amountCents/100),
              (index + 1).toLocaleString(locale),
            ].join(' · ')}
            onClick={()=>download(file)}>
            {busy===file.id ? t('Checking…','جارٍ التحقق…') : file.kind==='invoice'
              ? t('Download invoice (PDF)','تنزيل الفاتورة (PDF)')
              : t('Download receipt (PDF)','تنزيل الإيصال (PDF)')}
          </button>
        </div>
      ))}
      {failed && <p role="alert" data-testid="billing-document-error">
        {t('Could not verify this file. Refresh and try again.','تعذر التحقق من المستند. حدّث البيانات وحاول مجددًا.')}
      </p>}
    </section>
  );
}

const quoted = ['members', ...resources] as const;
const plans = ['creator','professional','business','agency'] as const;
type Quote = {
  discountCents: number; firstPeriodCents: number;
  orgId: string; version: string; plan: string; cycle: string;
  amountCents: number; currency: string; checkoutEnabled: boolean;
  resources: Record<(typeof quoted)[number], {used:number; limit:number}>;
};

function planName(id: string, ar: boolean) {
  const names: Record<string, string> = {
    community: 'المجتمع', creator: 'صانع المحتوى', professional: 'المحترف',
    business: 'الأعمال', agency: 'الوكالة', enterprise: 'المؤسسات',
  };
  if (!Object.prototype.hasOwnProperty.call(names, id)) return id;
  return ar ? names[id] : id.charAt(0).toUpperCase() + id.slice(1);
}

function quantity(key: string, amount: number, locale: string) {
  if (key !== 'storageBytes') return amount.toLocaleString(locale);
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = amount;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const prefix = Number.isInteger(value * 100) ? '' : '≈';
  return prefix + value.toLocaleString(locale, { maximumFractionDigits: 2 }) + ' ' + units[unit];
}

function PlanQuote({ orgId, ar, labels }: {
  orgId:string; ar:boolean; labels:Record<(typeof resources)[number],string>;
}) {
  const request = useFetch();
  const t = (en:string, arabic:string) => ar ? arabic : en;
  const locale = ar ? 'ar' : 'en';
  const [choice, setChoice] = useState<(typeof plans)[number]>('professional');
  const [offer, setOffer] = useState('');
  const [quote, setQuote] = useState<Quote | null>();
  const [busy, setBusy] = useState(false);
  const active = React.useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function preview() {
    if (active.current) return;
    const operation = new AbortController();
    active.current = operation;
    setQuote(undefined);
    setBusy(true);
    try {
      const res = await request('/commercial/plan-quote', {
        method:'POST', cache:'no-store', signal:operation.signal,
        headers:{'Content-Type':'application/json','x-postral-action':'plan-quote'},
        body: JSON.stringify({expectedOrg:orgId, version:catalog.version, plan:choice, cycle:'monthly',
          offerCode:offer.trim().toUpperCase() || undefined}),
      });
      if (res.status !== 201) throw Error();
      const result: Quote = await res.json();
      if (result?.orgId !== orgId || result.version !== catalog.version ||
          result.checkoutEnabled !== false || result.plan !== choice || result.cycle !== 'monthly' ||
          result.currency !== 'USD' || result.amountCents !== catalog.plans[choice].monthlyCents ||
          !count(result.discountCents) || !count(result.firstPeriodCents) ||
          result.firstPeriodCents < 1 || result.firstPeriodCents + result.discountCents !== result.amountCents ||
          Boolean(offer.trim()) !== (result.discountCents > 0) ||
          !quoted.every(key => count(result.resources[key].used) && count(result.resources[key].limit)))
        throw Error();
      if (!operation.signal.aborted) setQuote(result);
    } catch {
      if (!operation.signal.aborted) setQuote(null);
    } finally {
      active.current = null;
      if (!operation.signal.aborted) setBusy(false);
    }
  }
  return (
    <section>
      <h3>{t('Compare monthly plans','مقارنة الخطط الشهرية')}</h3>
      <div className={styles.compare}>
        <label>
          {t('Plan to compare','الخطة للمقارنة')}{' '}
          <select disabled={busy} data-testid="quote-plan" value={choice} onChange={event=>{
            setQuote(undefined);
            setChoice(event.target.value as typeof choice);
          }}>
            {plans.map(plan=><option key={plan} value={plan}>{planName(plan, ar)}</option>)}
          </select>
        </label>
        <label>
          {t('Offer code (optional)','رمز العرض (اختياري)')}{' '}
          <input dir="ltr" maxLength={32} disabled={busy} data-testid="quote-code" value={offer}
            onChange={event=>{setOffer(event.target.value);setQuote(undefined);}} />
        </label>
        <button type="button" disabled={busy} data-testid="quote-preview" onClick={preview}>
          {busy ? t('Checking…','جارٍ التحقق…') : t('Compare with my usage','مقارنة باستهلاكي')}
        </button>
      </div>
      {quote === null && <p role="alert" data-testid="quote-failed">
        {offer.trim() && t('Check the code, dates and plan. ','تحقق من الرمز والفترة والخطة. ')}
        {t('Could not compare plans. Refresh your subscription and try again.',
          'تعذّرت مقارنة الخطط. حدّث بيانات الاشتراك وحاول مجددًا.')}
      </p>}
      <div aria-live="polite">
        {quote && <div data-testid="quote-result">
          <p className={styles.note}>
            {quote.discountCents > 0 && <>
              {t('First month estimate','تقدير الشهر الأول')}{' '}
              <bdi data-testid="quote-first">
                {new Intl.NumberFormat(locale,{style:'currency',currency:'USD',currencyDisplay:'code'}).format(quote.firstPeriodCents/100)}
              </bdi>{' '}{t('then','ثم')}{' '}
            </>}
            <bdi>{planName(quote.plan, ar)}</bdi> · <bdi data-testid="quote-price">
              {new Intl.NumberFormat(locale,{style:'currency',currency:'USD',currencyDisplay:'code'}).format(quote.amountCents/100)}
            </bdi>{' '}{t('per month. Your subscription stays unchanged.','شهريًا. لن يتغير اشتراكك.')}
          </p>
          <div className={styles.allowances}>
            {quoted.map(key=>{
              const {used,limit}=quote.resources[key];
              return <div key={key} data-testid={'quote-'+key}>
                <strong>{key==='members' ? t('Reserved seats','المقاعد المحجوزة') : labels[key]}</strong>
                <bdi dir="ltr">{quantity(key, used, locale)} / {quantity(key, limit, locale)}</bdi>
                <span>{used > limit ? t('Above limit','يتجاوز الحد') : t('Within limit','ضمن الحد')}</span>
              </div>;
            })}
          </div>
        </div>}
      </div>
    </section>
  );
}

function Statement({ data, ar }: { data: Snapshot; ar: boolean }) {
  const { contract, quota, reconciliation, history } = data;
  if (!contract || !quota) return null;
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const locale = ar ? 'ar' : 'en';
  const number = (n: number) => n.toLocaleString(locale);
  const money = (cents: number | null) =>
    cents === null
      ? t('No price listed', 'لا يوجد سعر مدرج')
      : new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: contract.currency,
          currencyDisplay: 'code',
        }).format(cents / 100);
  const date = (value: string) => (
    <time dateTime={value}>
      {new Date(value).toLocaleString(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      })}{' '}
      UTC
    </time>
  );
  const labels = {
    trial: t('Trial', 'فترة تجريبية'),
    active: t('Active', 'نشط'),
    grace: t('Grace period', 'فترة سماح'),
    ending: t('Ends this period', 'ينتهي بنهاية الفترة'),
    cancelled: t('Cancelled', 'ملغى'),
    expired: t('Expired', 'منتهي'),
    monthly: t('Monthly', 'شهري'),
    annual: t('Annual', 'سنوي'),
    channels: t('Channels', 'القنوات'),
    scheduled: t('Scheduled posts', 'المنشورات المجدولة'),
    storageBytes: t('Storage', 'مساحة التخزين'),
    localDrafts: t(
      'Local draft attempts today (UTC)',
      'محاولات إنشاء المسودات المحلية اليوم (UTC)'
    ),
    activate: t('Activated', 'تفعيل'),
    change: t('Plan change', 'تغيير الخطة'),
    renew: t('Renewal', 'تجديد'),
    failed: t('Payment failed', 'تعذّر الدفع'),
    cancel_at_end: t('Cancellation scheduled', 'إلغاء مجدول'),
    resume: t('Resumed', 'استئناف'),
    cancel: t('Cancelled', 'إلغاء'),
    refund: t('Refund recorded', 'استرداد مسجّل'),
    unknown: t('Subscription update', 'تحديث الاشتراك'),
  };
  const checks = new Map([
    ['sequence', t('Event order', 'ترتيب الأحداث')],
    ['provider', t('Billing provider', 'مزوّد الفوترة')],
    ['event', t('Billing event', 'حدث الفوترة')],
    ['contract', t('Subscription terms', 'شروط الاشتراك')],
    ['catalog', t('Plan catalog', 'دليل الخطط')],
  ]);
  return (
    <>
      <dl className={styles.grid}>
        <div>
          <dt>{t('Plan', 'الخطة')}</dt>
          <dd>
            <bdi>{planName(contract.plan, ar)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t('Status', 'الحالة')}</dt>
          <dd data-testid="subscription-state">{labels[contract.state]}</dd>
        </div>
        <div>
          <dt>{t('Billing cycle', 'دورة الفوترة')}</dt>
          <dd>{labels[contract.cycle]}</dd>
        </div>
        <div>
          <dt>{t('Enrolled', 'تاريخ التسجيل')}</dt>
          <dd>{date(contract.starts)}</dd>
        </div>
        <div>
          <dt>{t('Trial end', 'نهاية التجربة')}</dt>
          <dd>{date(contract.trialEnd)}</dd>
        </div>
        <div>
          <dt>{t('Access deadline', 'نهاية صلاحية الوصول')}</dt>
          <dd>{date(contract.ends)}</dd>
        </div>
      </dl>
      {reconciliation.status === 'review' && (
        <p role="alert">
          {t(
            'Subscription records need review.',
            'تتطلب سجلات الاشتراك مراجعة.'
          )}{' '}
          {reconciliation.issues
            .map(
              (code) => checks.get(code) ?? t('Account record', 'سجل الحساب')
            )
            .join(ar ? '، ' : ', ')}
        </p>
      )}
      <h3>{t('Current allowances', 'الحدود الحالية')}</h3>
      <div className={styles.allowances}>
        {resources.map((key) => {
          const row = quota[key];
          return (
            <div key={key}>
              <strong>{labels[key]}</strong>
              <span>
                {t('Used', 'المستخدم')}{' '}
                <bdi dir="ltr">
                  {quantity(key, row.used, locale)} / {quantity(key, row.limit, locale)}
                </bdi>
              </span>
              <span>
                {t('Remaining', 'المتبقي')} <bdi dir="ltr">{quantity(key, row.remaining, locale)}</bdi>
              </span>
            </div>
          );
        })}
      </div>
      <details data-testid="storage-exact">
        <summary>{t('Exact storage in bytes', 'مساحة التخزين الدقيقة بالبايت')}</summary>
        <p>{t('Used', 'المستخدم')} <bdi dir="ltr">{number(quota.storageBytes.used)} / {number(quota.storageBytes.limit)}</bdi>
          {' · '}{t('Remaining', 'المتبقي')} <bdi>{number(quota.storageBytes.remaining)}</bdi></p>
      </details>
      <h3>{t('Proposed plan prices', 'أسعار الخطة المقترحة')}</h3>
      <dl className={styles.grid} data-testid="subscription-price">
        <div>
          <dt>{labels.monthly}</dt>
          <dd>
            <bdi>{money(contract.monthlyCents)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{labels.annual}</dt>
          <dd>
            <bdi>{contract.annualCents === null
              ? t('Annual billing unavailable', 'الفوترة السنوية غير متاحة')
              : money(contract.annualCents)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t('Catalog version', 'إصدار الدليل')}</dt>
          <dd>
            <bdi>{contract.version}</bdi>
          </dd>
        </div>
      </dl>
      <p data-testid="subscription-payments" className={styles.note}>
        {t(
          'These are estimates. This preview takes no payments. Any sample documents are for testing only.',
          'هذه الأسعار تقديرية. لا تُحصّل أي مدفوعات في المعاينة. نماذج المستندات للاختبار فقط.'
        )}
      </p>
      {reconciliation.status === 'ok' && contract.version === catalog.version &&
        <PlanQuote orgId={data.orgId} ar={ar} labels={labels} />}
      <Documents data={data} ar={ar} />
      <h3>{t('Subscription history', 'سجل الاشتراك')}</h3>
      <div data-testid="subscription-history">
        {history.length === 50 && (
          <p>{t('Showing the latest 50 events.', 'تظهر أحدث ٥٠ عملية.')}</p>
        )}
        {!history.length && (
          <p>
            {t(
              'No subscription activity recorded.',
              'لا توجد أحداث اشتراك مسجّلة.'
            )}
          </p>
        )}
        {history.map((event, i) => (
          <div key={i} className={styles.event}>
            <span>
              {labels[event.kind]}
              {event.kind === 'refund' && event.amountCents !== null && (
                <>
                  {' '}
                  · <bdi>{money(event.amountCents)}</bdi>
                </>
              )}
            </span>
            {date(event.at)}
          </div>
        ))}
      </div>
    </>
  );
}
