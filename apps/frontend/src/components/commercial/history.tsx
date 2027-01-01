'use client';

import React, { useEffect, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './history.module.css';

const states = [
  'held',
  'armed',
  'sending',
  'uncertain',
  'confirmed',
  'blocked',
  'rejected',
  'withdrawn',
  'restore_review',
] as const;
type Entry = {
  id: string;
  space: string;
  brand: string;
  channel: string;
  provider: string;
  status: (typeof states)[number];
  publishDate: string;
  attemptedAt: string | null;
  confirmedAt: string | null;
  support?: 'open' | 'reviewing' | 'closed';
};
type Review = {
  post: string;
  channel: string;
  brand: string;
  revision: string;
  decision: boolean;
  at: string;
};
type Props = { orgId: string; ar: boolean; activity?: number };

function isInstant(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
      value
    ) &&
    Number.isFinite(Date.parse(value)) &&
    // Date.parse normalizes impossible dates such as 30 February.
    new Date(value.slice(0, 10)).toISOString().startsWith(value.slice(0, 10))
  );
}

function validRow(row: Entry) {
  return (
    row &&
    [row.id, row.space, row.brand, row.channel, row.provider].every(
      (value) => typeof value === 'string' && value.trim()
    ) &&
    states.includes(row.status) &&
    (row.support === undefined || ['open','reviewing','closed'].includes(row.support)) &&
    isInstant(row.publishDate) &&
    (row.attemptedAt === null || isInstant(row.attemptedAt)) &&
    (row.status === 'confirmed'
      ? isInstant(row.confirmedAt)
      : row.confirmedAt === null)
  );
}

export function PublishingHistory({ orgId, ar, activity }: Props) {
  const request = useFetch();
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{
    orgId: string;
    items: Entry[] | null;
    reviews?: Review[];
  }>();
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const labels = {
    held: t('On hold', 'قيد الانتظار'),
    armed: t('Authorized for delivery', 'مصرّح بالنشر'),
    sending: t('Sending', 'جارٍ الإرسال'),
    uncertain: t('Delivery uncertain', 'حالة النشر غير مؤكدة'),
    confirmed: t('Confirmed by provider', 'أكّد المزوّد النشر'),
    blocked: t('Blocked', 'مُنِع النشر'),
    rejected: t('Rejected', 'رُفض النشر'),
    withdrawn: t('Authorization withdrawn', 'سُحب إذن النشر'),
    restore_review: t('Review after restore', 'مراجعة بعد الاستعادة'),
  };
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setResult(undefined);
    async function load() {
      const response = await request('/commercial/history', {
        method: 'GET',
        cache: 'no-store',
        signal,
      });
      if (!response.ok) throw Error();
      const body = await response.json();
      if (
        body?.orgId !== orgId ||
        !Array.isArray(body.items) ||
        !body.items.every(validRow) ||
        !Array.isArray(body.reviews) ||
        !body.reviews.every((item: Review) =>
          item && typeof item.decision === 'boolean' &&
          [item.post, item.channel, item.brand].every(s => typeof s === 'string' && s.trim()) &&
          isInstant(item.revision) && isInstant(item.at))
      )
        throw Error();
      if (!signal.aborted) setResult({ orgId, items: body.items, reviews: body.reviews });
    }
    load().catch(() => {
      if (!signal.aborted) setResult({ orgId, items: null });
    });
    return () => controller.abort();
  }, [request, orgId, activity, refresh]);

  const items = result?.orgId === orgId ? result.items : undefined;
  const stamp = (value: string, testId: string) => (
    <time data-testid={testId} dateTime={value} dir="ltr">
      {new Date(value)
        .toISOString()
        .replace('T', ' ')
        .replace(/(?:\.000)?Z$/, ' UTC')}
    </time>
  );

  return (
    <section
      className={styles.panel}
      lang={ar ? 'ar' : 'en'}
      dir={ar ? 'rtl' : 'ltr'}
      aria-labelledby="publishing-history"
    >
      <div className={styles.top}>
        <h2 id="publishing-history" tabIndex={-1}>{t('Publishing history', 'سجل النشر')}</h2>
        <button
          type="button"
          data-testid="history-refresh"
          disabled={items === undefined}
          onClick={() => setRefresh((n) => n + 1)}
        >
          {t('Refresh history', 'تحديث السجل')}
        </button>
      </div>
      <p>
        {t(
          'Up to 30 recent records. An attempt starts when Postral picks up a post for delivery. Only a provider receipt confirms delivery.',
          'يعرض السجل حتى ٣٠ من أحدث العمليات. تبدأ المحاولة عندما تتولّى بوسترال مهمة إرسال المنشور. وحده إيصال المزوّد يؤكد النشر.'
        )}
      </p>
      {items === undefined ? (
        <p role="status">
          {t('Loading publishing history…', 'جارٍ تحميل سجل النشر…')}
        </p>
      ) : items === null ? (
        <p role="alert" data-testid="history-error">
          {t(
            'Unable to load publishing history. Check your access and refresh.',
            'تعذّر تحميل سجل النشر. تحقّق من صلاحياتك وحدّث السجل.'
          )}
        </p>
      ) : items.length === 0 ? (
        <p role="status" data-testid="history-empty">
          {t('No publishing records yet.', 'لا توجد سجلات نشر بعد.')}
        </p>
      ) : (
        <ol
          className={styles.list}
          tabIndex={0}
          aria-labelledby="publishing-history"
          data-testid="history-list"
        >
          {items.map((row) => (
            <li
              key={row.id}
              data-testid="history-item"
              data-record-id={row.id}
              data-status={row.status}
            >
              <div className={styles.top}>
                <div>
                  <h3>
                    <bdi>{row.channel}</bdi> · <bdi>{row.provider}</bdi>
                  </h3>
                  <bdi>{row.space}</bdi> / <bdi>{row.brand}</bdi>
                </div>
                <strong data-testid="history-status" className={styles.badge}>
                  {labels[row.status]}
                </strong>
              </div>
              {['blocked','rejected','uncertain','restore_review'].includes(row.status) && (
                <details>
                  <summary data-testid="support-guide">{t('Get help with this attempt','طلب المساعدة بشأن هذه المحاولة')}</summary>
                  <p data-testid="support-instructions">
                    {row.support === 'closed'
                      ? t('Review the provider account before creating another post. If the issue persists, give support the same reference.',
                          'راجع حساب المزوّد قبل إنشاء منشور آخر. إذا استمرت المشكلة، أعطِ الدعم المرجع نفسه.')
                      : t('Use your approved private channel to send this report to support. Keep the post on hold. Do not retry or share credentials.',
                          'أرسل هذا التقرير إلى فريق الدعم عبر القناة الخاصة المعتمدة. أبقِ المنشور معلّقًا. لا تُعِد المحاولة ولا تشارك بيانات الدخول.')}
                  </p>
                  <a data-testid="support-report" download="postral-attempt.json"
                    href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({
                      reference:row.id, status:row.status, scheduled:row.publishDate,
                      attempted:row.attemptedAt, confirmed:row.confirmedAt, support:row.support ?? null,
                    }))}>
                    {t('Download support report','تنزيل تقرير الدعم')}
                  </a>
                  {row.support === 'reviewing' && ['blocked', 'rejected'].includes(row.status) && (
                    <OwnerReply key={orgId} row={row} ar={ar} />
                  )}
                </details>
              )}
              {row.support && (
                <p data-testid="history-support" data-phase={row.support}>
                  {row.support === 'open' ? t('Support case opened', 'فُتحت حالة دعم') :
                    row.support === 'reviewing' ? t('Support is reviewing this attempt', 'يراجع الدعم هذه المحاولة') :
                    t('Support case closed. Delivery unchanged.', 'أُغلقت حالة الدعم دون تغيير حالة النشر.')}
                </p>
              )}
              {row.status === 'restore_review' && (
                <p className={styles.caution}>
                  {t(
                    'Receipt unknown after restore. Reconcile with the provider. Do not retry.',
                    'حالة الإيصال غير معروفة بعد الاستعادة. طابق السجل مع المزوّد. لا تُعِد المحاولة.'
                  )}
                </p>
              )}
              {row.status === 'uncertain' && (
                <p className={styles.caution}>
                  {t(
                    'Check the provider for this post. Do not retry.',
                    'تحقّق من وجود المنشور لدى المزوّد. لا تُعِد المحاولة.'
                  )}
                </p>
              )}
              {(row.status === 'blocked' || row.status === 'rejected') && (
                <p>{t('This post was not sent.', 'لم يُرسَل هذا المنشور.')}</p>
              )}
              <dl className={styles.timeline}>
                <div>
                  <dt>{t('Scheduled for', 'موعد النشر')}</dt>
                  <dd>{stamp(row.publishDate, 'history-publish-date')}</dd>
                </div>
                <div>
                  <dt>{t('Attempt started', 'بدء المحاولة')}</dt>
                  <dd>
                    {row.attemptedAt
                      ? stamp(row.attemptedAt, 'history-attempted-at')
                      : t('No recorded attempt', 'لا توجد محاولة مسجّلة')}
                  </dd>
                </div>
                <div>
                  <dt>{t('Provider receipt', 'إيصال المزوّد')}</dt>
                  <dd>
                    {row.confirmedAt
                      ? stamp(row.confirmedAt, 'history-confirmed-at')
                      : t('No recorded receipt', 'لا يوجد إيصال مسجّل')}
                  </dd>
                </div>
              </dl>
              <div className={styles.reference}>
                {t('Reference', 'المرجع')}{' '}
                <code data-testid="history-id" dir="ltr">
                  {row.id}
                </code>
              </div>
            </li>
          ))}
        </ol>
      )}
      {items && result?.reviews && result.reviews.length > 0 && (
        <details>
          <summary data-testid="review-timeline">{t('Recent approval decisions', 'قرارات المراجعة الأخيرة')}</summary>
          <ol className={styles.list}>
            {result.reviews.map((review) => (
              <li key={review.post + ':' + review.revision}
                  data-testid="review-record" data-post-id={review.post}>
                <div className={styles.top}>
                  <strong><bdi>{review.brand}</bdi> · <bdi>{review.channel}</bdi></strong>
                  <span className={styles.badge}>
                    {review.decision ? t('Approved', 'معتمد') : t('Returned', 'معاد للتعديل')}
                  </span>
                </div>
                <dl className={styles.timeline}>
                  <div>
                    <dt>{t('Revision reviewed', 'النسخة المراجعة')}</dt>
                    <dd>{stamp(review.revision, 'review-revision')}</dd>
                  </div>
                  <div>
                    <dt>{t('Decision recorded', 'وقت القرار')}</dt>
                    <dd>{stamp(review.at, 'review-time')}</dd>
                  </div>
                </dl>
                <div className={styles.reference}>
                  {t('Post', 'المنشور')} <code dir="ltr">{review.post}</code>
                </div>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}


function OwnerReply({row, ar}: {row: Entry; ar: boolean}) {
  const request = useFetch();
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const agreement = {
    reference: row.id, status: row.status,
    agreement: 'hold-and-check-provider', retryAuthorized: false,
  };
  async function save() {
    setState('saving');
    try {
      const response = await request('/commercial/incident-agreement', {
        method: 'POST', cache: 'no-store',
        headers: {'x-postral-action':'incident-agreement', 'Content-Type':'application/json'},
        body: JSON.stringify(agreement),
      });
      if (response.status !== 201) throw Error();
      const result = await response.json();
      if (result?.reference !== row.id || result.status !== row.status ||
          result.agreement !== agreement.agreement || result.retryAuthorized !== false ||
          result.support !== 'reviewing') throw Error();
      setState('saved');
    } catch { setState('error'); }
  }
  return <div>
    <p>{t('I will keep this attempt on hold and check the provider account before posting again. Support can see my agreement. This does not authorize a retry.',
      'سأبقي المحاولة معلّقة وأتحقق من حساب المزوّد قبل النشر مجددًا. سيرى الدعم موافقتي. هذا لا يسمح بإعادة المحاولة.')}</p>
    {state === 'saved' ? <>
      <p role="status">{t('Agreement recorded. Delivery unchanged.', 'سُجّلت الموافقة دون تغيير حالة النشر.')}</p>
      <a data-testid="support-reply" download="postral-reply.json"
        href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({...agreement,support:'reviewing'}))}>
        {t('Download my reply', 'تنزيل ردّي')}
      </a>
    </> : <button type="button" data-testid="support-agreement" disabled={state === 'saving'} onClick={save}>
      {t('Record my agreement', 'تسجيل موافقتي')}
    </button>}
    {state === 'error' && <p role="alert">{t('Could not confirm your agreement. Refresh history to check the case.',
      'تعذّر تأكيد موافقتك. حدّث السجل للتحقق من الحالة.')}</p>}
  </div>;
}
