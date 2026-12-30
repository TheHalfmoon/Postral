'use client';

import React, { useEffect, useId, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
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
type Snapshot = {
  orgId: string;
  contract: Contract | null;
  quota: Record<(typeof resources)[number], Allowance> | null;
  history: Entry[];
  reconciliation: { status: 'ok' | 'review' | 'none'; issues: string[] };
};
type Props = {
  orgId: string;
  ar: boolean;
  activity: number;
  children: React.ReactNode;
};
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const instant = (s: string) =>
  typeof s === 'string' && Number.isFinite(Date.parse(s));
function matches(data: Snapshot, orgId: string) {
  if (
    !orgId ||
    data?.orgId !== orgId ||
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

export function Subscription({ orgId, ar, activity, children }: Props) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  return (
    <section className={styles.panel}>
      <div className={styles.row}>
        <h2>{t('Subscription', 'الاشتراك')}</h2>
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
          <Details key={orgId} orgId={orgId} ar={ar} activity={activity} />
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Details({ orgId, ar, activity }: Omit<Props, 'children'>) {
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
      if (!read.signal.aborted) setData(result);
    })().catch(() => {
      if (!read.signal.aborted) setData(null);
    });
    return () => read.abort();
  }, [activity, orgId, request, version]);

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
    storageBytes: t('Storage (bytes)', 'التخزين بالبايت'),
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
            <bdi>{contract.plan}</bdi>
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
                  {number(row.used)} / {number(row.limit)}
                </bdi>
              </span>
              <span>
                {t('Remaining', 'المتبقي')} <bdi>{number(row.remaining)}</bdi>
              </span>
            </div>
          );
        })}
      </div>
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
            <bdi>{money(contract.annualCents)}</bdi>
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
          'These prices are estimates. This preview collects no payments and provides no invoices.',
          'هذه الأسعار تقديرية. لا تجمع المعاينة أي مدفوعات ولا تصدر فواتير.'
        )}
      </p>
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
