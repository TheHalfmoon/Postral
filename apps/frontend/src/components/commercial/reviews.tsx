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
  group?: string;
  campaignId?: string | null;
  campaignIndex?: number | null;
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

const canonical = (value: string) =>
  typeof value === 'string' &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;
const plainText = (text: string) =>
  !!text.trim() &&
  text.length <= 2000 &&
  !/[<>]/.test(text) &&
  !text.includes('\0');
const editable = (item: Draft) =>
  typeof item.group === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(item.group) &&
  canonical(item.revision) &&
  plainText(item.content);

function isDraft(item: Partial<Draft> | null): item is Draft {
  if (!item || !(item.decision === null || typeof item.decision === 'boolean'))
    return false;
  if (item.campaignId != null || item.campaignIndex != null) {
    if (
      typeof item.campaignId !== 'string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(item.campaignId) ||
      ![1, 2, 3].includes(item.campaignIndex ?? 0)
    )
      return false;
  }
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

class AccessChanged extends Error {}

async function readDrafts(
  request: ReturnType<typeof useFetch>,
  orgId: string,
  signal: AbortSignal
) {
  if (!orgId.trim()) throw new AccessChanged();
  const response = await request('/commercial/reviews', {
    cache: 'no-store',
    signal,
  });
  if (response.status === 403) throw new AccessChanged();
  if (!response.ok) throw Error();
  const data = await response.json();
  if (data?.orgId !== orgId) throw new AccessChanged();
  const rows = data.items;
  if (
    !Array.isArray(rows) ||
    rows.length > 30 ||
    !rows.every(isDraft) ||
    new Set(rows.map((row) => row.id)).size !== rows.length
  )
    throw Error();
  return rows;
}

// Reset the whole review, including an unconfirmed action, before rendering a different tenant.
export function DraftReviews(props: Props) {
  return <ReviewPanel key={JSON.stringify([props.orgId, props.selectedDraftId])} {...props} />;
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
    'load' | 'scope' | 'stale' | 'unknown' | 'schedule' | 'edit' | 'full'
  >();
  const [intent, setIntent] = useState<{
    item: Draft;
    action: 'approve' | 'return' | 'schedule';
  }>();
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<{ item: Draft; text: string }>();
  // A rejected edit lives only in this panel, bound to a reauthorized revision.
  const [recovery, setRecovery] = useState<{ item: Draft; text: string }>();
  const [editResult, setEditResult] = useState<
    'saved' | 'changed' | 'denied'
  >();
  const pending = useRef<AbortController | null>(null);
  const item = items?.[index];
  const section = useRef<HTMLElement>(null);
  // The billing console loads this panel after the browser resolves the hash.
  useEffect(() => {
    if (window.location.hash === '#draft-reviews')
      section.current?.scrollIntoView?.();
  }, []);

  useEffect(() => {
    const read = new AbortController();
    setItems(undefined);
    setIndex(0);
    setIntent(undefined);
    setEditing(undefined);
    setRecovery(undefined);
    setEditResult(undefined);
    setProblem(undefined);
    (async () => {
      const rows = await readDrafts(request, orgId, read.signal);
      if (read.signal.aborted) return;
      const selected = rows.findIndex((row) => row.id === selectedDraftId);
      // Never substitute a different draft when opening a newly saved post.
      if (selectedDraftId && version === 0 && selected < 0) {
        setProblem('stale');
        return;
      }
      setIndex(Math.max(0, selected));
      setItems(rows);
    })().catch((error) => {
      if (!read.signal.aborted)
        setProblem(error instanceof AccessChanged ? 'scope' : 'load');
    });
    return () => read.abort();
  }, [orgId, request, version, selectedDraftId]);

  useEffect(() => () => pending.current?.abort(), []);

  async function saveEdit() {
    if (
      !item ||
      !editing ||
      editing.item !== item ||
      !editable(item) ||
      !plainText(editing.text) ||
      editing.text.trim() === item.content.trim() ||
      pending.current ||
      saving ||
      problem
    )
      return;
    const operation = new AbortController();
    const content = editing.text.trim();
    pending.current = operation;
    setRecovery(undefined);
    setSaving(true);
    try {
      const response = await request('/commercial/edits', {
        method: 'POST',
        cache: 'no-store',
        signal: operation.signal,
        headers: {
          'x-postral-action': 'edit',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          expectedOrg: orgId,
          postId: item.id,
          channelId: item.channelId,
          spaceId: item.spaceId,
          brandId: item.brandId,
          group: item.group,
          revision: item.revision,
          content,
        }),
      });
      if (operation.signal.aborted) return;
      const conflict = response.status === 409 || response.status === 403;
      if (!conflict && response.status !== 201) throw Error();
      const result = conflict ? null : await response.json();
      if (operation.signal.aborted) return;
      if (
        !conflict &&
        (result?.id !== item.id ||
          result.group !== item.group ||
          !canonical(result.revision) ||
          Date.parse(result.revision) <= Date.parse(item.revision))
      )
        throw Error();

      // An edit and a conflict both invalidate the displayed snapshot. Never
      // carry its approval across the write or substitute another draft.
      setItems(undefined);
      setEditing(undefined);
      const rows = await readDrafts(request, orgId, operation.signal);
      if (operation.signal.aborted) return;
      const position = rows.findIndex((row) => row.id === item.id);
      const fresh = rows[position];
      if (
        !fresh ||
        fresh.spaceId !== item.spaceId ||
        fresh.brandId !== item.brandId ||
        fresh.channelId !== item.channelId ||
        fresh.provider !== item.provider
      ) {
        setProblem(response.status === 403 ? 'scope' : 'stale');
        return;
      }
      if (
        !conflict &&
        (fresh.revision !== result.revision ||
          fresh.group !== result.group ||
          fresh.content !== content ||
          fresh.publishDate !== item.publishDate ||
          fresh.decision !== null)
      )
        throw Error();
      setItems(rows);
      setIndex(position);
      if (
        response.status === 409 &&
        editable(fresh) &&
        fresh.group === item.group &&
        fresh.publishDate === item.publishDate &&
        fresh.campaignId === item.campaignId &&
        fresh.campaignIndex === item.campaignIndex &&
        Date.parse(fresh.revision) > Date.parse(item.revision) &&
        fresh.content.trim() !== content
      ) {
        setRecovery({ item: fresh, text: editing.text });
      }
      setEditResult(
        response.status === 403 ? 'denied' : conflict ? 'changed' : 'saved'
      );
    } catch (error) {
      if (!operation.signal.aborted) {
        setEditing(undefined);
        setItems(undefined);
        setProblem(error instanceof AccessChanged ? 'scope' : 'edit');
      }
    } finally {
      pending.current = null;
      if (!operation.signal.aborted) setSaving(false);
    }
  }

  async function confirm() {
    // The decision belongs to the exact object shown when the user chose it.
    if (
      !item ||
      !intent ||
      editing ||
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
    setEditResult(undefined);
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
      if (schedule && response.status === 429) {
        setProblem('full');
        return;
      }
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
    edit: t(
      'Could not verify the saved revision. Refresh the drafts and check the text before editing again.',
      'تعذّر التحقق من النسخة المحفوظة. حدّث المسودات وراجع النص قبل تعديله من جديد.'
    ),
    schedule: t(
      'The schedule could not be confirmed. Refresh the held queue and drafts before trying again.',
      'تعذّر تأكيد الجدولة. حدّث قائمة الانتظار والمسودات قبل المحاولة مجددًا.'
    ),
    full: t(
      'The queue is full. Your approved draft is saved. Refresh and schedule it when a slot opens.',
      'قائمة الانتظار ممتلئة. حُفظت المسودة المعتمدة. حدّث القائمة وجدول المسودة عند توفر مكان.'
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
      id="draft-reviews"
      tabIndex={-1}
      ref={section}
      className={styles.reviews}
      dir={ar ? 'rtl' : 'ltr'}
      lang={ar ? 'ar' : 'en'}
    >
      <div className={styles.line}>
        <h2>{t('Draft reviews', 'مراجعة المسودات')}</h2>
        <button
          type="button"
          className={styles.secondary}
          disabled={loading || saving || !!editing || !!recovery}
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
      {problem && (
        <p role="alert" data-testid="review-edit-error">
          {messages[problem]}
        </p>
      )}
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
              disabled={saving || !!editing || !!recovery}
              onChange={(e) => {
                setIntent(undefined);
                setEditing(undefined);
                  setRecovery(undefined);
                setEditResult(undefined);
                setIndex(Number(e.target.value));
              }}
            >
              {items.map((draft, i) => (
                <option key={draft.id} value={i}>
                  {i + 1} · {draft.brand} · {draft.channel} ·{' '}
                  {draft.campaignId &&
                    t('Campaign', 'الحملة') +
                      ' ' +
                      draft.campaignId.slice(0, 8) +
                      ' · ' +
                      draft.campaignIndex +
                      '/3 · '}
                  {state(draft.decision)}
                </option>
              ))}
            </select>
          </label>
          {item.campaignId && (
            <p
              data-testid="review-campaign"
              data-campaign-id={item.campaignId}
              data-campaign-index={item.campaignIndex}
            >
              {t('Campaign', 'الحملة')} <bdi>{item.campaignId.slice(0, 8)}</bdi>{' '}
              · {t('Draft', 'المسودة')} <bdi>{item.campaignIndex}/3</bdi>
            </p>
          )}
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
          {editResult === 'saved' && (
            <p
              role="status"
              className={styles.saved}
              data-testid="review-edit-saved"
            >
              {t(
                'Changes saved. This version needs a new review.',
                'حُفظت التعديلات. تحتاج هذه النسخة إلى مراجعة جديدة.'
              )}
            </p>
          )}
          {(editResult === 'changed' || editResult === 'denied') && (
            <p role="alert" data-testid="review-edit-error">
              {editResult === 'changed'
                ? t(
                    'The draft changed. We reloaded the current version. Your changes were not saved.',
                    'تغيّرت المسودة. أعدنا تحميل النسخة الحالية ولم تُحفظ تعديلاتك.'
                  )
                : t(
                    'Editing was denied. We reloaded the draft. Check your workspace permissions.',
                    'لم يُسمح بالتعديل. أعدنا تحميل المسودة. تحقّق من صلاحياتك في مساحة العمل.'
                  )}
            </p>
          )}
          {recovery?.item === item && (
            <div className={styles.compare}>
              <strong>{t('Latest saved version', 'أحدث نسخة محفوظة')}</strong>
              <div data-testid="review-latest" className={styles.text} dir="auto">{item.content}</div>
              {!editing && (
                <>
                  <strong>{t('Your unsaved text', 'نصك غير المحفوظ')}</strong>
                  <div data-testid="review-unsaved" className={[styles.text, styles.unsaved].join(' ')} dir="auto">{recovery.text}</div>
                  <p>{t(
                    'Your text is kept only in this tab until you leave or reload. Compare the versions before saving.',
                    'نحتفظ بنصك في علامة التبويب هذه فقط حتى تغادرها أو تعيد تحميلها. قارن النسختين قبل الحفظ.'
                  )}</p>
                  <div className={styles.actions}>
                    <button type="button" data-testid="review-restore" className={styles.approve}
                      onClick={() => {
                        setEditResult(undefined);
                        setEditing(recovery);
                      }}>
                      {t('Continue editing my text', 'متابعة تعديل نصي')}
                    </button>
                    <button type="button" data-testid="review-discard" className={styles.secondary}
                      onClick={() => {
                        setRecovery(undefined);
                        setEditResult(undefined);
                      }}>
                      {t('Discard my text', 'تجاهل نصي')}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {editing?.item === item ? (
            <form
              className={styles.editor}
              onSubmit={(e) => {
                e.preventDefault();
                void saveEdit();
              }}
            >
              <label>
                <span className={styles.line}>
                  {t('Edit draft text', 'تعديل نص المسودة')}
                  <small dir="ltr" aria-hidden="true">
                    {editing.text.length} / 2000
                  </small>
                </span>
                <textarea
                  data-testid="review-edit-text"
                  dir="auto"
                  rows={5}
                  required
                  maxLength={2000}
                  disabled={saving}
                  value={editing.text}
                  aria-invalid={!plainText(editing.text)}
                  onChange={(e) => setEditing({ item, text: e.target.value })}
                />
              </label>
              {!plainText(editing.text) && (
                <p role="alert" data-testid="review-edit-error">
                  {t(
                    'Enter plain text without angle brackets.',
                    'أدخل نصًا عاديًا دون أقواس زاوية.'
                  )}
                </p>
              )}
              <p>
                {t(
                  'Saving keeps the channel and time and requires a new review.',
                  'يبقى الموعد والقناة كما هما عند الحفظ، وتلزم مراجعة جديدة.'
                )}
              </p>
              <div className={styles.actions}>
                <button
                  type="submit"
                  className={styles.approve}
                  data-testid="review-edit-save"
                  disabled={
                    saving ||
                    !plainText(editing.text) ||
                    editing.text.trim() === item.content.trim()
                  }
                >
                  {saving
                    ? t('Saving changes…', 'جارٍ حفظ التعديلات…')
                    : t('Save changes', 'حفظ التعديلات')}
                </button>
                <button
                  type="button"
                  className={styles.secondary}
                  data-testid="review-edit-cancel"
                  disabled={saving}
                  onClick={() => {
                    if (recovery?.item === item) setEditResult('changed');
                    setEditing(undefined);
                  }}
                >
                  {t('Cancel', 'إلغاء')}
                </button>
              </div>
            </form>
          ) : recovery?.item === item ? null : (
            <>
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
                {editable(item) && !saving && !intent && (
                  <button
                    type="button"
                    className={styles.secondary}
                    data-testid="review-edit"
                    onClick={() => {
                      setEditResult(undefined);
                      setEditing({ item, text: item.content });
                    }}
                  >
                    {t('Edit text', 'تعديل النص')}
                  </button>
                )}
                {item.decision === null &&
                  !saving &&
                  (intent?.item === item ? (
                    <div className={styles.actions}>
                      <button
                        type="button"
                        data-testid="review-confirm"
                        className={
                          intent.action === 'approve'
                            ? styles.approve
                            : styles.back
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
        </>
      )}
    </section>
  );
}
