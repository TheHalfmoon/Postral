'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './reviews.module.css';

type Props = {
  orgId: string;
  ar?: boolean;
  selectedDraftId?: string;
  onScheduled?: () => void;
};
type Draft = {
  id: string;
  revision: string;
  spaceId: string;
  space: string;
  brandId: string;
  brand: string;
  channelId: string;
  channel: string;
  provider: string;
  publishDate: string;
  content: string;
  decision: boolean | null;
};

function isDraft(item: Partial<Draft> | null): item is Draft {
  if (!item || !(item.decision === null || typeof item.decision === 'boolean'))
    return false;
  const required = [
    item.id,
    item.revision,
    item.spaceId,
    item.space,
    item.brandId,
    item.brand,
    item.channelId,
    item.channel,
    item.provider,
    item.content,
  ];
  return (
    required.every(
      (value) => typeof value === 'string' && value.trim() !== ''
    ) &&
    typeof item.publishDate === 'string' &&
    /(?:Z|\+00:00)$/.test(item.publishDate) &&
    Number.isFinite(Date.parse(item.publishDate))
  );
}

// Reset the whole review, including an unconfirmed action, before rendering a different tenant.
export function DraftReviews(props: Props) {
  return <ReviewPanel key={props.orgId} {...props} />;
}

function ReviewPanel({
  orgId,
  ar = false,
  selectedDraftId,
  onScheduled,
}: Props) {
  const request = useFetch();
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const [items, setItems] = useState<Draft[]>();
  const [index, setIndex] = useState(0);
  const [version, setVersion] = useState(0);
  const [problem, setProblem] = useState<
    'load' | 'scope' | 'stale' | 'unknown' | 'schedule'
  >();
  const [intent, setIntent] = useState<{
    item: Draft;
    action: 'approve' | 'return' | 'schedule';
  }>();
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const item = items?.[index];

  useEffect(() => {
    const read = new AbortController();
    setItems(undefined);
    setIndex(0);
    setIntent(undefined);
    setProblem(undefined);
    (async () => {
      if (!orgId.trim()) throw Error();
      const response = await request('/commercial/reviews', {
        cache: 'no-store',
        signal: read.signal,
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (read.signal.aborted) return;
      if (data?.orgId !== orgId) {
        setProblem('scope');
        return;
      }
      const rows = data.items;
      if (
        !Array.isArray(rows) ||
        rows.length > 30 ||
        !rows.every(isDraft) ||
        new Set(rows.map((row) => row.id)).size !== rows.length
      )
        throw Error();
      const selected = rows.findIndex((row) => row.id === selectedDraftId);
      // Never substitute a different draft when opening a newly saved post.
      if (selectedDraftId && version === 0 && selected < 0) {
        setProblem('stale');
        return;
      }
      setIndex(Math.max(0, selected));
      setItems(rows);
    })().catch(() => {
      if (!read.signal.aborted) setProblem('load');
    });
    return () => read.abort();
  }, [orgId, request, version, selectedDraftId]);

  useEffect(() => () => pending.current?.abort(), []);

  async function confirm() {
    // The decision belongs to the exact object shown when the user chose it.
    if (
      !item ||
      !intent ||
      intent.item !== item ||
      (intent.action === 'schedule'
        ? !onScheduled || item.decision !== true
        : item.decision !== null) ||
      pending.current ||
      saving ||
      problem
    )
      return;
    const operation = new AbortController();
    pending.current = operation;
    setSaving(true);
    setIntent(undefined);
    const schedule = intent.action === 'schedule';
    const approve = intent.action === 'approve';
    try {
      const response = await request(
        schedule ? '/commercial/schedule' : '/commercial/reviews',
        {
          method: 'POST',
          cache: 'no-store',
          signal: operation.signal,
          headers: {
            'x-postral-action': schedule ? 'schedule' : 'review',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            expectedOrg: orgId,
            postId: item.id,
            spaceId: item.spaceId,
            brandId: item.brandId,
            channelId: item.channelId,
            revision: item.revision,
            ...(schedule ? { publishDate: item.publishDate } : { approve }),
          }),
        }
      );
      if (operation.signal.aborted) return;
      if (response.status === 409 || response.status === 403) {
        setItems(undefined);
        setProblem(response.status === 409 ? 'stale' : 'scope');
        return;
      }
      if (response.status !== 201) throw Error();
      const result = await response.json();
      if (operation.signal.aborted) return;
      if (schedule) {
        if (
          result?.id !== item.id ||
          result.revision !== item.revision ||
          result.channelId !== item.channelId ||
          result.spaceId !== item.spaceId ||
          result.brandId !== item.brandId ||
          result.publishDate !== item.publishDate ||
          result.state !== 'QUEUE' ||
          result.dispatch !== 'held'
        )
          throw Error();
        setItems(undefined);
        setVersion((v) => v + 1);
        onScheduled?.();
        return;
      }
      if (result?.decision !== approve) throw Error();
      setItems((rows) =>
        rows?.map((row) => (row === item ? { ...row, decision: approve } : row))
      );
    } catch {
      if (!operation.signal.aborted) {
        setItems(undefined);
        setProblem(schedule ? 'schedule' : 'unknown');
      }
    } finally {
      pending.current = null;
      if (!operation.signal.aborted) setSaving(false);
    }
  }

  const state = (decision: Draft['decision']) =>
    decision === null
      ? t('Awaiting review', 'بانتظار المراجعة')
      : decision
      ? t('Approved', 'تمت الموافقة')
      : t('Returned for edits', 'أُعيدت للتعديل');
  const messages = {
    schedule: t(
      'The schedule could not be confirmed. Refresh the held queue and drafts before trying again.',
      'تعذّر تأكيد الجدولة. حدّث قائمة الانتظار والمسودات قبل المحاولة مجددًا.'
    ),
    stale: t(
      'This draft or its destination changed. Refresh and review the latest version before deciding.',
      'تغيّرت المسودة أو وجهتها. حدّث القائمة وراجع النسخة الأخيرة قبل اتخاذ القرار.'
    ),
    scope: t(
      'Check your organization and owner access, then refresh.',
      'تحقّق من المؤسسة وصلاحيات المالك ثم حدّث القائمة.'
    ),
    load: t(
      'Could not load the drafts. Refresh to try again.',
      'تعذّر تحميل المسودات. حدّث القائمة للمحاولة مجددًا.'
    ),
    unknown: t(
      'The decision could not be confirmed. Refresh to check its status before another attempt.',
      'تعذّر تأكيد القرار. حدّث القائمة للتحقق من حالته قبل أي محاولة أخرى.'
    ),
  };
  const loading = !items && !problem;
  return (
    <section
      className={styles.reviews}
      dir={ar ? 'rtl' : 'ltr'}
      lang={ar ? 'ar' : 'en'}
    >
      <div className={styles.line}>
        <h2>{t('Draft reviews', 'مراجعة المسودات')}</h2>
        <button
          type="button"
          className={styles.secondary}
          disabled={loading || saving}
          onClick={() => {
            setIntent(undefined);
            setItems(undefined);
            setVersion((v) => v + 1);
          }}
        >
          {t('Refresh drafts', 'تحديث المسودات')}
        </button>
      </div>
      <p>
        {t(
          'Up to 30 recent text drafts. A decision applies only to the version and channel shown. It does not schedule or publish a post.',
          'تظهر أحدث ٣٠ مسودة نصية كحد أقصى. يسري القرار على النسخة والقناة المعروضتين فقط، ولا يؤدي إلى جدولة المنشور أو نشره.'
        )}
      </p>
      {problem && <p role="alert">{messages[problem]}</p>}
      {loading && (
        <p role="status">{t('Loading drafts…', 'جارٍ تحميل المسودات…')}</p>
      )}
      {items?.length === 0 && (
        <p role="status">
          {t(
            'No text drafts available for review.',
            'لا توجد مسودات نصية متاحة للمراجعة.'
          )}
        </p>
      )}
      {items && item && !problem && (
        <>
          <label className={styles.select}>
            {t('Select a draft', 'اختر مسودة')}
            <select
              data-testid="review-draft"
              value={index}
              disabled={saving}
              onChange={(e) => {
                setIntent(undefined);
                setIndex(Number(e.target.value));
              }}
            >
              {items.map((draft, i) => (
                <option key={draft.id} value={i}>
                  {i + 1} · {draft.brand} · {draft.channel} ·{' '}
                  {state(draft.decision)}
                </option>
              ))}
            </select>
          </label>
          <dl className={styles.meta}>
            <div>
              <dt>{t('Workspace', 'مساحة العمل')}</dt>
              <dd>
                <bdi>{item.space}</bdi>
              </dd>
            </div>
            <div>
              <dt>{t('Brand', 'العلامة')}</dt>
              <dd>
                <bdi>{item.brand}</bdi>
              </dd>
            </div>
            <div>
              <dt>{t('Channel', 'القناة')}</dt>
              <dd>
                <bdi>{item.channel}</bdi> · <bdi>{item.provider}</bdi>
              </dd>
            </div>
            <div>
              <dt>{t('Proposed time', 'الموعد المقترح')}</dt>
              <dd>
                <time dateTime={item.publishDate} dir="ltr">
                  {item.publishDate
                    .replace('T', ' ')
                    .replace(/(?:Z|\+00:00)$/, ' UTC')}
                </time>
              </dd>
            </div>
          </dl>
          <div className={styles.text} dir="auto">
            {item.content}
          </div>
          <div className={styles.line}>
            <strong role="status">
              {saving
                ? item.decision === true
                  ? t('Saving schedule…', 'جارٍ حفظ الموعد…')
                  : t('Recording decision…', 'جارٍ تسجيل القرار…')
                : state(item.decision)}
            </strong>
            {item.decision === null &&
              !saving &&
              (intent?.item === item ? (
                <div className={styles.actions}>
                  <button
                    type="button"
                    data-testid="review-confirm"
                    className={
                      intent.action === 'approve' ? styles.approve : styles.back
                    }
                    onClick={confirm}
                  >
                    {intent.action === 'approve'
                      ? t('Confirm approval', 'تأكيد الموافقة')
                      : t('Confirm return', 'تأكيد الإعادة')}
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => setIntent(undefined)}
                  >
                    {t('Cancel', 'إلغاء')}
                  </button>
                </div>
              ) : (
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.approve}
                    data-testid="review-approve"
                    onClick={() => setIntent({ item, action: 'approve' })}
                  >
                    {t('Approve this version', 'الموافقة على هذه النسخة')}
                  </button>
                  <button
                    type="button"
                    className={styles.back}
                    onClick={() => setIntent({ item, action: 'return' })}
                  >
                    {t('Return for edits', 'إعادة للتعديل')}
                  </button>
                </div>
              ))}
            {onScheduled &&
              item.decision === true &&
              !saving &&
              (Date.parse(item.publishDate) <= Date.now() ? (
                <span>
                  {t(
                    'Choose a future time and request a new review.',
                    'حدّد موعدًا مستقبليًا واطلب مراجعة جديدة.'
                  )}
                </span>
              ) : intent?.action === 'schedule' && intent.item === item ? (
                <div className={styles.actions}>
                  <span>
                    {t(
                      'This time will be reserved. Publishing stays on hold.',
                      'سيُحجز هذا الموعد وسيبقى النشر معلّقًا.'
                    )}
                  </span>
                  <button
                    type="button"
                    data-testid="schedule-confirm"
                    className={styles.approve}
                    onClick={confirm}
                  >
                    {t('Confirm schedule', 'تأكيد الجدولة')}
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => setIntent(undefined)}
                  >
                    {t('Cancel', 'إلغاء')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="review-schedule"
                  onClick={() => setIntent({ item, action: 'schedule' })}
                >
                  {t('Schedule this version', 'جدولة هذه النسخة')}
                </button>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
