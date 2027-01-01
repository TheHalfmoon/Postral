'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import { DraftReviews } from './reviews';
import styles from './planner.module.css';

type Target = {
  spaceId: string;
  space: string;
  brandId: string;
  brand: string;
  channelId: string;
  channel: string;
  provider: string;
};
type Held = Target & {
  id: string;
  revision: string;
  content: string;
  publishDate: string;
  state: 'QUEUE';
  dispatch: 'held';
  canPublish?: boolean;
  accountId?: string;
};
const phases = [
  'consented',
  'sending',
  'confirmed',
  'uncertain',
  'restore_review',
  'rejected',
  'blocked',
] as const;
const metricNames = ['Favorites', 'Boosts', 'Replies', 'Quotes'] as const;
type Delivery = {
  revision?: string;
  spaceId?: string;
  brandId?: string;
  channelId?: string;
  id: string;
  channel: string;
  content: string;
  publishDate: string;
  status: (typeof phases)[number];
  releaseURL: string | null;
  metrics: { observedAt: string; counts: Record<string, number> } | null;
};
type Props = { orgId: string; ar: boolean; onChange: () => void };

const present = (value: unknown) => typeof value === 'string' && !!value.trim();
function targetKey(item: Target) {
  if (
    !item ||
    ![
      item.spaceId,
      item.space,
      item.brandId,
      item.brand,
      item.channelId,
      item.channel,
      item.provider,
    ].every(present)
  )
    throw Error();
  return item.channelId;
}
function heldKey(item: Held) {
  targetKey(item);
  if (
    ![item.id, item.revision, item.content, item.publishDate].every(present) ||
    item.state !== 'QUEUE' ||
    item.dispatch !== 'held' ||
    !item.publishDate.endsWith('Z') ||
    !Number.isFinite(Date.parse(item.publishDate))
  )
    throw Error();
  return item.id;
}

function eligible(item: Held) {
  return (
    item.canPublish === true &&
    typeof item.accountId === 'string' &&
    /^[1-9][0-9]{0,19}$/.test(item.accountId) &&
    item.provider === 'mastodon' &&
    !/[<>]/.test(item.content) &&
    Array.from(item.content).length <= 500 &&
    Date.parse(item.publishDate) > Date.now()
  );
}

function deliveryKey(item: Delivery) {
  if (
    !item ||
    ![item.id, item.channel, item.content, item.publishDate].every(present) ||
    !Number.isFinite(Date.parse(item.publishDate)) ||
    !phases.includes(item.status)
  )
    throw Error();
  return item.id;
}

function useRows<Row>(orgId: string, url: string, key: (item: Row) => string) {
  const request = useFetch();
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    items: Row[];
    deliveries?: Delivery[];
  } | null>();
  useEffect(() => {
    const read = new AbortController();
    setSnapshot(undefined);
    (async () => {
      const response = await request(url, {
        cache: 'no-store',
        signal: read.signal,
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (read.signal.aborted) return;
      if (!orgId.trim() || data?.orgId !== orgId || !Array.isArray(data.items))
        throw Error();
      const keys = new Set(data.items.map(key));
      if (keys.size !== data.items.length) throw Error();
      const deliveries =
        url === '/commercial/calendar' ? data.deliveries : undefined;
      if (deliveries !== undefined) {
        if (!Array.isArray(deliveries)) throw Error();
        for (const row of deliveries) {
          const id = deliveryKey(row);
          if (keys.has(id)) throw Error();
          keys.add(id);
        }
      }
      setSnapshot({ items: data.items, deliveries });
    })().catch(() => {
      if (!read.signal.aborted) setSnapshot(null);
    });
    return () => read.abort();
  }, [orgId, url, key, request, version]);
  return {
    items: snapshot === null ? null : snapshot?.items,
    deliveries: snapshot?.deliveries,
    refresh: () => setVersion((n) => n + 1),
  };
}

function DeliveryHistory({ rows, ar, controls }: {
  rows: Delivery[]; ar: boolean; controls: (row: Delivery) => React.ReactNode
}) {
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const labels = {
    consented: t('Public delivery authorized', 'تم السماح بالنشر العام'),
    sending: t('Sending', 'جارٍ الإرسال'),
    confirmed: t('Confirmed by Mastodon', 'أكّد ماستودون النشر'),
    restore_review: t('Receipt unknown after restore', 'حالة النشر غير معروفة بعد الاستعادة'),
    uncertain: t('Delivery uncertain', 'النشر غير مؤكّد'),
    rejected: t('Rejected', 'مرفوض'),
    blocked: t('Blocked', 'محظور'),
    Favorites: t('Favorites', 'الإعجابات'),
    Boosts: t('Boosts', 'إعادات النشر'),
    Replies: t('Replies', 'الردود'),
    Quotes: t('Quotes', 'الاقتباسات'),
  };
  const date = (value: string) => (
    <time dateTime={value} dir="ltr">
      {new Date(value)
        .toISOString()
        .replace('T', ' ')
        .replace(/(?:\.000)?Z$/, ' UTC')}
    </time>
  );
  return (
    <section>
      <h2>{t('Recent deliveries', 'عمليات النشر الأخيرة')}</h2>
      {!rows.length && (
        <p>{t('No recent delivery activity.', 'لا توجد عمليات نشر حديثة.')}</p>
      )}
      <ol className={styles.queue} data-testid="delivery-list">
        {rows.map((row) => {
          const confirmed = row.status === 'confirmed';
          const link =
            confirmed &&
            typeof row.releaseURL === 'string' &&
            /^https:\/\/mastodon\.social\/statuses\/[1-9][0-9]{0,19}$/.test(
              row.releaseURL
            )
              ? row.releaseURL
              : null;
          const metrics = confirmed ? row.metrics : null;
          const counts =
            metrics &&
            typeof metrics.observedAt === 'string' &&
            Number.isFinite(Date.parse(metrics.observedAt))
              ? metrics.counts
              : null;
          const available =
            counts &&
            metricNames.filter(
              (name) => Number.isSafeInteger(counts[name]) && counts[name] >= 0
            );
          return (
            <li key={row.id} data-testid="delivery-item" data-post-id={row.id}>
              <div>
                <span>{t('Scheduled time', 'الموعد المحدد')}</span>
                {date(row.publishDate)}
                <span
                  className={confirmed ? styles.confirmed : styles.tag}
                  data-testid="delivery-status"
                  data-status={row.status}
                >
                  {labels[row.status]}
                </span>
              </div>
              <div>
                <strong>
                  <bdi>{row.channel}</bdi>
                </strong>
                <p dir="auto">{row.content}</p>
                {row.status === 'consented' && controls(row)}
                {(row.status === 'uncertain' || row.status === 'restore_review') && (
                  <p>
                    {t(
                      'Check the public account before taking any further action.',
                      'تحقّق من الحساب العام قبل اتخاذ أي إجراء آخر.'
                    )}
                  </p>
                )}
                {link && (
                  <a
                    href={link}
                    rel="noopener noreferrer"
                    target="_blank"
                    data-testid="delivery-link"
                  >
                    {t(
                      'View on mastodon.social',
                      'عرض المنشور على mastodon.social'
                    )}
                  </a>
                )}
                {confirmed &&
                  (metrics && counts && available?.length ? (
                    <div
                      className={styles.observations}
                      data-testid="delivery-metrics"
                    >
                      <span>
                        {t('Latest counts observed', 'آخر إحصاءات مرصودة')}
                      </span>
                      {date(metrics.observedAt)}
                      <dl>
                        {available.map((name) => (
                          <div key={name}>
                            <dt>{labels[name]}</dt>
                            <dd>
                              {counts[name].toLocaleString(ar ? 'ar' : 'en')}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ) : (
                    <p>
                      {t('No measurements available.', 'لا تتوفر إحصاءات.')}
                    </p>
                  ))}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Planner(props: Props) {
  return <WorkspacePlanner key={props.orgId} {...props} />;
}

function PopupDraft({target, ar, apply}: {target: Target; ar: boolean; apply: (body: string) => void}) {
  const [preview, setPreview] = useState('');
  const [invalid, setInvalid] = useState(false);
  const generation = useRef(0);
  const t = (en: string, arabic: string) => ar ? arabic : en;
  async function load(file?: File) {
    const seq = ++generation.current;
    setPreview('');
    setInvalid(false);
    if (!file) return;
    try {
      if (file.size > 16384) throw Error();
      const value = JSON.parse(await file.text());
      if (Object.keys(value).sort().join(',') !== 'account,body,brand,id,op' ||
          value.op !== 'draft' || value.brand !== target.brandId || value.account !== target.provider ||
          typeof value.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.id) ||
          typeof value.body !== 'string' || !value.body.trim() || value.body.length > 2000 ||
          /[<>\0\uD800-\uDFFF]/u.test(value.body) ||
          (target.provider === 'threads' && Array.from(value.body).length > 500)) throw Error();
      if (seq === generation.current) setPreview(value.body);
    } catch {
      if (seq === generation.current) setInvalid(true);
    }
  }
  return <details className={styles.wide}>
    <summary data-testid="popup-open">{t('Import from Postral Draft', 'استيراد من إضافة مسودات بوسترال')}</summary>
    <p>{t('Use this brand ID in the extension', 'استخدم معرّف العلامة هذا في الإضافة')}{' '}
      <bdi dir="ltr" data-testid="popup-brand" style={{overflowWrap:'anywhere'}}>{target.brandId}</bdi>
    </p>
    <label>
      {t('Choose your draft JSON file', 'اختر ملف المسودة بصيغة JSON')}
      <input data-testid="popup-file" type="file" accept=".json,application/json"
        style={{width:'100%', minWidth:0}} onChange={event=>{
          const file=event.target.files?.[0];
          event.target.value='';
          void load(file);
        }}/>
    </label>
    {invalid && <p role="alert" data-testid="popup-error">
      {t('Choose a plain text draft for this brand and platform.', 'اختر مسودة نصية لهذه العلامة والمنصة.')}
    </p>}
    {preview && <>
      <p dir="auto" data-testid="popup-preview" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preview}</p>
      <button type="button" data-testid="popup-apply" onClick={()=>apply(preview)}>
        {t('Use text in editor', 'استخدام النص في المحرر')}
      </button>
    </>}
  </details>;
}

function WorkspacePlanner({ orgId, ar, onChange }: Props) {
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const request = useFetch();
  const targets = useRows(orgId, '/commercial/targets', targetKey);
  const calendar = useRows(orgId, '/commercial/calendar', heldKey);
  const [channel, setChannel] = useState('');
  const [additional, setAdditional] = useState('');
  const [content, setContent] = useState('');
  const editor = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string>();
  const [notice, setNotice] = useState<'saved' | 'pair' | 'held' | 'withdrawn'>();
  const [withdrawal, setWithdrawal] = useState<Held | Delivery>();
  const [withdrawalIssue, setWithdrawalIssue] = useState(false);
  const [reviewVersion, setReviewVersion] = useState(0);
  const [problem, setProblem] = useState<'access' | 'unknown' | 'invalid'>();
  const pending = useRef<AbortController | null>(null);
  const [intent, setIntent] = useState<Held>();
  const [allowing, setAllowing] = useState(false);
  const [consentIssue, setConsentIssue] = useState(false);
  const consentPending = useRef<AbortController | null>(null);
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const target = targets.items?.find((item) => item.channelId === channel);
  const alternatives = targets.items?.filter((item) =>
    target && item.channelId !== target.channelId &&
    item.spaceId === target.spaceId && item.brandId === target.brandId
  ) ?? [];
  const second = alternatives.find((item) => item.channelId === additional);
  const plain =
    content.length <= 2000 && !/[<>]/.test(content) && !content.includes('\0');
  // datetime-local provides wall-clock text. The label specifies UTC in every locale.
  const instant = Date.parse(time + 'Z');
  const future = Number.isFinite(instant) && instant > Date.now();
  const ready = target && (!additional || second) && plain && content.trim() && future && !saving;
  useEffect(
    () => () => {
      pending.current?.abort();
      consentPending.current?.abort();
    },
    []
  );

  function refreshQueue() {
    setWithdrawal(undefined);
    setWithdrawalIssue(false);
    setIntent(undefined);
    setConsentIssue(false);
    calendar.refresh();
  }

  async function withdraw(item: Held | Delivery) {
    const held = !('status' in item);
    if (consentPending.current || withdrawal !== item ||
        !(held ? calendar.items?.includes(item) : calendar.deliveries?.includes(item))) return;
    const operation = new AbortController();
    consentPending.current = operation;
    setAllowing(true);
    setNotice(undefined);
    setWithdrawal(undefined);
    try {
      const response = await request('/commercial/unschedule', {
        method: 'POST', cache: 'no-store', signal: operation.signal,
        headers: { 'x-postral-action': 'unschedule', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedOrg: orgId, postId: item.id, revision: item.revision,
          spaceId: item.spaceId, brandId: item.brandId, channelId: item.channelId,
          publishDate: item.publishDate, expectedStatus: held ? 'held' : 'consented',
        }),
      });
      if (response.status !== 201 || (await response.json())?.withdrawn !== true) throw Error();
      if (operation.signal.aborted) return;
      setNotice('withdrawn');
      setSaved(item.id);
      setReviewVersion(n => n + 1);
      refreshQueue();
      onChange();
    } catch {
      if (!operation.signal.aborted) setWithdrawalIssue(true);
    } finally {
      consentPending.current = null;
      if (!operation.signal.aborted) setAllowing(false);
    }
  }

  function controls(item: Held | Delivery) {
    if (!item.revision || !item.spaceId || !item.brandId || !item.channelId) return null;
    return withdrawal === item ? (
      <div className={styles.warning}>
        <p>{t('Remove this schedule and require a new review before publishing?',
          'هل تريد إلغاء الجدولة وطلب مراجعة جديدة قبل النشر؟')}</p>
        <button type="button" disabled={allowing} data-testid="unschedule-cancel"
          onClick={() => setWithdrawal(undefined)}>{t('Keep schedule', 'الاحتفاظ بالموعد')}</button>
        <button type="button" disabled={allowing} data-testid="unschedule-confirm"
          onClick={() => withdraw(item)}>{t('Return to drafts', 'إعادة إلى المسودات')}</button>
      </div>
    ) : (
      <button type="button" disabled={allowing} data-testid="unschedule"
        onClick={() => { setIntent(undefined); setWithdrawal(item); setNotice(undefined); }}>
        {t('Cancel schedule', 'إلغاء الجدولة')}
      </button>
    );
  }

  async function allowDelivery(item: Held) {
    // Confirmation belongs to this exact server snapshot, even after a refresh.
    if (
      consentPending.current ||
      item !== intent ||
      !calendar.items?.includes(item)
    )
      return;
    setIntent(undefined);
    if (!eligible(item)) {
      setConsentIssue(true);
      return;
    }
    const operation = new AbortController();
    consentPending.current = operation;
    setAllowing(true);
    setNotice(undefined);
    try {
      const response = await request('/commercial/consent', {
        method: 'POST',
        cache: 'no-store',
        signal: operation.signal,
        headers: {
          'x-postral-action': 'consent',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          expectedOrg: orgId,
          postId: item.id,
          revision: item.revision,
          spaceId: item.spaceId,
          brandId: item.brandId,
          channelId: item.channelId,
          accountId: item.accountId,
          content: item.content,
          publishDate: item.publishDate,
        }),
      });
      if (operation.signal.aborted) return;
      if (response.status !== 201 || (await response.json())?.accepted !== true)
        throw Error();
      if (operation.signal.aborted) return;
      // Only the subsequent calendar read supplies a delivery status.
      refreshQueue();
    } catch {
      if (!operation.signal.aborted) setConsentIssue(true);
    } finally {
      consentPending.current = null;
      if (!operation.signal.aborted) setAllowing(false);
    }
  }

  function canCopy(item: Held) {
    return !saving && !allowing && !content && !time && !additional &&
      (!channel || channel === item.channelId) && calendar.items?.includes(item) &&
      targets.items?.some(destination =>
        destination.channelId === item.channelId && destination.provider === item.provider &&
        destination.spaceId === item.spaceId && destination.brandId === item.brandId
      );
  }

  function copyDraft(item: Held) {
    if (!canCopy(item) || !editor.current) return;
    setIntent(undefined);
    setWithdrawal(undefined);
    setChannel(item.channelId);
    setContent(item.content);
    setProblem(undefined);
    setNotice(undefined);
    setCopied(true);
    editor.current.focus();
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || !target || pending.current || instant <= Date.now()) {
      if (!pending.current) setProblem('invalid');
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    setNotice(undefined);
    setProblem(undefined);
    try {
      const draft = {
        expectedOrg: orgId,
        spaceId: target.spaceId,
        brandId: target.brandId,
        channelId: target.channelId,
        ...(second ? { alsoChannelId: second.channelId } : {}),
        content: content.trim(),
        publishDate: new Date(instant).toISOString(),
      };
      // A lost response may follow a successful write. Retry only the identical payload with its original ID.
      const payload = JSON.stringify(draft);
      if (retry.current?.payload !== payload) {
        retry.current = { payload, id: crypto.randomUUID() };
      }
      const response = await request('/commercial/drafts', {
        method: 'POST',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          'x-postral-action': 'draft',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...draft, requestId: retry.current.id }),
      });
      if (controller.signal.aborted) return;
      if (response.status === 403 || response.status === 409) {
        setProblem('access');
        setChannel('');
        setAdditional('');
        targets.refresh();
        return;
      }
      if (response.status === 400) {
        setProblem('invalid');
        return;
      }
      if (response.status !== 201) throw Error();
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (
        !present(result?.id) ||
        (second
          ? !present(result.alsoId) || result.id === result.alsoId
          : result.alsoId !== undefined)
      ) throw Error();
      retry.current = null;
      setAdditional('');
      setContent('');
      setTime('');
      setSaved(result.id);
      setNotice(second ? 'pair' : 'saved');
      onChange();
    } catch {
      if (!controller.signal.aborted) setProblem('unknown');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  const messages = {
    access: t(
      'Check the organization and channel, then select a destination again.',
      'تحقق من المؤسسة والقناة ثم اختر وجهة من جديد.'
    ),
    unknown: t(
      'Save unconfirmed. Refresh the draft list before retrying the same text and time.',
      'تعذّر تأكيد الحفظ. حدّث المسودات قبل إعادة المحاولة بالنص والموعد نفسيهما.'
    ),
    invalid: t(
      'Use plain text without angle brackets and choose a future time in UTC.',
      'استخدم نصًا عاديًا دون أقواس زاوية واختر موعدًا مستقبليًا بالتوقيت العالمي.'
    ),
  };
  return (
    <div className={styles.planner}>
      <section>
        <div className={styles.heading}>
          <h2 id="compose-post" tabIndex={-1}>{t('New text draft', 'مسودة نصية جديدة')}</h2>
          <a href="/launches">
            {t('Open the calendar composer', 'فتح محرر التقويم')}
          </a>
        </div>
        {targets.items === undefined ? (
          <p role="status">{t('Loading channels…', 'جارٍ تحميل القنوات…')}</p>
        ) : !targets.items?.length ? (
          <div className={styles.heading}>
            {targets.items === null ? (
              <p role="alert">
                {t('Could not load your channels.', 'تعذّر تحميل قنواتك.')}
              </p>
            ) : (
              <p>
                {t(
                  'To create a draft, check your plan and connect a channel to a brand in your workspace.',
                  'لإنشاء مسودة، تحقق من خطتك واربط قناة بعلامة في مساحة عملك.'
                )}
              </p>
            )}
            <button
              type="button"
              data-testid="planner-refresh"
              className={styles.secondary}
              onClick={targets.refresh}
            >
              {t('Refresh channels', 'تحديث القنوات')}
            </button>
          </div>
        ) : (
          <form
            onSubmit={save}
            className={styles.editor}
            onChange={() => {
              setCopied(false);
              setProblem(undefined);
              setNotice(undefined);
            }}
          >
            <label>
              {t(
                'Workspace / Brand / Channel',
                'مساحة العمل / العلامة / القناة'
              )}
              <select
                required
                data-testid="planner-target"
                value={channel}
                disabled={saving}
                onChange={(e) => {
                  setChannel(e.target.value);
                  setAdditional('');
                }}
              >
                <option value="">
                  {t('Choose a destination', 'اختر وجهة')}
                </option>
                {targets.items.map((item) => (
                  <option key={item.channelId} value={item.channelId}>
                    {item.space} / {item.brand} / {item.channel} ·{' '}
                    {item.provider}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('Proposed time (UTC)', 'الموعد المقترح (UTC)')}
              <input
                required
                type="datetime-local"
                data-testid="planner-time"
                dir="ltr"
                value={time}
                disabled={saving}
                onChange={(e) => setTime(e.target.value)}
                aria-invalid={!!time && !future}
              />
            </label>
            {alternatives.length > 0 && (
              <label className={styles.wide}>
                {t('Second channel (optional)', 'قناة ثانية (اختياري)')}
                <select
                  data-testid="planner-additional"
                  value={additional}
                  disabled={saving}
                  onChange={(e) => setAdditional(e.target.value)}
                >
                  <option value="">
                    {t('First channel only', 'القناة الأولى فقط')}
                  </option>
                  {alternatives.map((item) => (
                    <option key={item.channelId} value={item.channelId}>
                      {item.channel} · {item.provider}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {target && !content && !saving && !additional && ['x','threads'].includes(target.provider) &&
              <PopupDraft key={JSON.stringify([orgId,target.spaceId,target.brandId,target.channelId,target.provider])}
                ar={ar} target={target} apply={text=>{
                  setContent(text);
                  editor.current?.focus();
                }}/>}
            <label className={styles.wide}>
              <span className={styles.heading}>
                {t('Post text', 'نص المنشور')}
                <small dir="ltr" aria-hidden="true">
                  {content.length} / 2000
                </small>
              </span>
              <textarea
                required
                ref={editor}
                data-testid="planner-draft"
                rows={5}
                maxLength={2000}
                dir="auto"
                value={content}
                disabled={saving}
                onChange={(e) => setContent(e.target.value)}
                aria-invalid={!plain}
              />
            </label>
            {(!plain || (!!time && !future)) && (
              <span
                role="alert"
                data-testid="planner-error"
                className={styles.wide}
              >
                {messages.invalid}
              </span>
            )}
            <div className={styles.heading + ' ' + styles.wide}>
              <span>
                {second
                  ? t(
                      'Both drafts start with the same text and time. Review and schedule each separately.',
                      'تبدأ المسودتان بالنص والموعد نفسيهما. راجع كل مسودة وجدولها على حدة.'
                    )
                  : t(
                      'Save for review before reserving a time.',
                      'احفظ المسودة للمراجعة قبل حجز الموعد.'
                    )}
              </span>
              <button
                type="submit"
                data-testid="planner-save"
                disabled={!ready}
              >
                {saving
                  ? t('Saving…', 'جارٍ الحفظ…')
                  : second
                  ? t('Save two drafts', 'حفظ المسودتين')
                  : t('Save draft', 'حفظ المسودة')}
              </button>
            </div>
          </form>
        )}
        {problem && (
          <p role="alert" data-testid="planner-error">
            {messages[problem]}
          </p>
        )}
        {copied && (
          <p role="status" data-testid="planner-copied">
            {t('Text copied. Choose a new time and save a separate draft. Approval and delivery permissions stay with the original.',
              'نُسخ النص. اختر موعدًا جديدًا واحفظ مسودة منفصلة. تبقى الموافقة وإذن النشر للمنشور الأصلي.')}
          </p>
        )}
        {(notice === 'saved' || notice === 'pair') && (
          <p
            role="status"
            data-testid="planner-saved"
            data-count={notice === 'pair' ? 2 : 1}
            className={styles.success}
          >
            {notice === 'pair'
              ? t(
                  'Two drafts saved. Select each channel below to review and schedule its draft separately.',
                  'حُفظت المسودتان. اختر كل قناة أدناه لمراجعة مسودتها وجدولتها على حدة.'
                )
              : t(
                  'Draft saved. Check the destination, text and time below.',
                  'حُفظت المسودة. راجع الوجهة والنص والموعد أدناه.'
                )}
          </p>
        )}
      </section>
      <DraftReviews
        key={reviewVersion + ':' + (saved ?? '')}
        orgId={orgId}
        ar={ar}
        selectedDraftId={saved}
        onScheduled={() => {
          setSaved(undefined);
          setNotice('held');
          refreshQueue();
          onChange();
        }}
      />
      <section>
        <div className={styles.heading}>
          <h2 id="held-posts" tabIndex={-1}>{t('Held queue', 'قائمة الانتظار')}</h2>
          <button
            type="button"
            disabled={calendar.items === undefined || allowing}
            className={styles.secondary}
            onClick={refreshQueue}
          >
            {t('Refresh queue', 'تحديث القائمة')}
          </button>
        </div>
        <p>
          {calendar.deliveries?.length || calendar.items?.some(eligible)
            ? t(
                'These posts stay on hold until you authorize public delivery.',
                'تبقى هذه المنشورات معلّقة حتى تسمح بنشرها للعامة.'
              )
            : t(
                'These times are reserved. Automatic publishing is off.',
                'هذه المواعيد محجوزة. النشر التلقائي متوقف.'
              )}
        </p>
        {withdrawalIssue && (
          <p role="alert">{t('Cancellation unconfirmed. Refresh and check whether sending has started.',
            'تعذّر تأكيد الإلغاء. حدّث القائمة وتحقّق مما إذا كان الإرسال قد بدأ.')}</p>
        )}
        {notice === 'withdrawn' && (
          <p role="status" data-testid="unschedule-done">{t('Schedule removed. Review the draft again before scheduling.',
            'أُلغيت الجدولة. راجع المسودة مجددًا قبل تحديد موعد جديد.')}</p>
        )}
        {notice === 'held' && (
          <p role="status" className={styles.success}>
            {t(
              'Schedule saved. Publishing is on hold.',
              'حُفظ الموعد. النشر معلّق.'
            )}
          </p>
        )}
        {calendar.items === undefined && (
          <p role="status">{t('Loading queue…', 'جارٍ تحميل القائمة…')}</p>
        )}
        {allowing && (
          <p role="status">
            {t('Updating schedule…', 'جارٍ تحديث الجدولة…')}
          </p>
        )}
        {consentIssue && (
          <p role="alert" data-testid="delivery-error">
            {t(
              'Could not confirm authorization. Refresh the queue and check the delivery status before taking further action.',
              'تعذّر تأكيد الإذن. حدّث قائمة الانتظار وتحقّق من حالة النشر قبل اتخاذ أي إجراء آخر.'
            )}
          </p>
        )}
        {calendar.items === null && (
          <p role="alert">
            {t(
              'Could not load the queue. Refresh to check the saved times.',
              'تعذّر تحميل قائمة الانتظار. حدّثها للتحقق من المواعيد المحفوظة.'
            )}
          </p>
        )}
        {calendar.items?.length === 0 && (
          <p>{t('No held posts.', 'لا توجد منشورات معلّقة.')}</p>
        )}
        {calendar.items && !withdrawalIssue && !consentIssue && (
          <ol data-testid="planner-held" className={styles.queue}>
            {calendar.items.map((item) => (
              <li
                key={item.id}
                data-testid="planner-held-item"
                data-post-id={item.id}
              >
                <div>
                  <time dir="ltr" dateTime={item.publishDate}>
                    {item.publishDate
                      .replace('T', ' ')
                      .replace(/(?:\.000)?Z$/, ' UTC')}
                  </time>
                  <span className={styles.tag}>{t('On hold', 'معلّق')}</span>
                </div>
                <div>
                  <strong>
                    <bdi>{item.space}</bdi> / <bdi>{item.brand}</bdi> /{' '}
                    <bdi>{item.channel}</bdi> · <bdi>{item.provider}</bdi>
                  </strong>
                  <p dir="auto">{item.content}</p>
                  {intent !== item && withdrawal !== item && (
                    <button type="button" className={styles.secondary}
                      data-testid="planner-copy" disabled={!canCopy(item)}
                      onClick={() => copyDraft(item)}>
                      {t('Copy to empty composer', 'نسخ إلى محرر فارغ')}
                    </button>
                  )}
                  {intent !== item && controls(item)}
                  {withdrawal !== item && eligible(item) &&
                    (intent === item ? (
                      <div className={styles.warning}>
                        <p>{t('Mastodon account', 'حساب ماستودون')} · <bdi dir="ltr">{item.accountId}</bdi></p>
                        <strong>
                          {t(
                            'Authorize public delivery on mastodon.social?',
                            'هل تسمح بالنشر العام على mastodon.social؟'
                          )}
                        </strong>
                        <p>
                          {t(
                            'The worker may publish this exact text publicly on the channel above at the scheduled time. You can cancel until the worker claims the post.',
                            'قد ينشر خادم النشر هذا النص كما هو للعامة على القناة أعلاه في الموعد المحدد. يمكنك الإلغاء حتى يبدأ العامل بمعالجة المنشور.'
                          )}
                        </p>
                        <div className={styles.actions}>
                          <button
                            type="button"
                            className={styles.secondary}
                            data-testid="delivery-cancel"
                            onClick={() => setIntent(undefined)}
                          >
                            {t('Cancel', 'إلغاء')}
                          </button>
                          <button
                            type="button"
                            className={styles.confirm}
                            data-testid="delivery-confirm"
                            onClick={() => allowDelivery(item)}
                          >
                            {t('Confirm public delivery', 'تأكيد النشر العام')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid="delivery-allow"
                        className={styles.allow}
                        disabled={allowing}
                        onClick={() => { setWithdrawal(undefined); setIntent(item); }}
                      >
                        {t('Allow public delivery', 'السماح بالنشر العام')}
                      </button>
                    ))}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      {calendar.deliveries && !withdrawalIssue && !consentIssue && (
        <DeliveryHistory rows={calendar.deliveries} ar={ar} controls={controls} />
      )}
    </div>
  );
}
