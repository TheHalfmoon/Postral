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

function useRows<Row>(orgId: string, url: string, key: (item: Row) => string) {
  const request = useFetch();
  const [version, setVersion] = useState(0);
  const [items, setItems] = useState<Row[] | null>();
  useEffect(() => {
    const read = new AbortController();
    setItems(undefined);
    (async () => {
      const response = await request(url, {
        cache: 'no-store',
        signal: read.signal,
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (read.signal.aborted) return;
      if (
        !orgId.trim() ||
        data?.orgId !== orgId ||
        !Array.isArray(data.items) ||
        new Set(data.items.map(key)).size !== data.items.length
      )
        throw Error();
      setItems(data.items);
    })().catch(() => {
      if (!read.signal.aborted) setItems(null);
    });
    return () => read.abort();
  }, [orgId, url, key, request, version]);
  return { items, refresh: () => setVersion((n) => n + 1) };
}

export function Planner(props: Props) {
  return <WorkspacePlanner key={props.orgId} {...props} />;
}

function WorkspacePlanner({ orgId, ar, onChange }: Props) {
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const request = useFetch();
  const targets = useRows(orgId, '/commercial/targets', targetKey);
  const calendar = useRows(orgId, '/commercial/calendar', heldKey);
  const [channel, setChannel] = useState('');
  const [content, setContent] = useState('');
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string>();
  const [notice, setNotice] = useState<'saved' | 'held'>();
  const [problem, setProblem] = useState<'access' | 'unknown' | 'invalid'>();
  const pending = useRef<AbortController | null>(null);
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const target = targets.items?.find((item) => item.channelId === channel);
  const plain =
    content.length <= 2000 && !/[<>]/.test(content) && !content.includes('\0');
  // datetime-local provides wall-clock text. The label specifies UTC in every locale.
  const instant = Date.parse(time + 'Z');
  const future = Number.isFinite(instant) && instant > Date.now();
  const ready = target && plain && content.trim() && future && !saving;
  useEffect(() => () => pending.current?.abort(), []);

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
      if (!present(result?.id)) throw Error();
      retry.current = null;
      setContent('');
      setTime('');
      setSaved(result.id);
      setNotice('saved');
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
          <h2>{t('New text draft', 'مسودة نصية جديدة')}</h2>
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
                onChange={(e) => setChannel(e.target.value)}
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
            <label className={styles.wide}>
              <span className={styles.heading}>
                {t('Post text', 'نص المنشور')}
                <small dir="ltr" aria-hidden="true">
                  {content.length} / 2000
                </small>
              </span>
              <textarea
                required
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
                {t(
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
        {notice === 'saved' && (
          <p
            role="status"
            data-testid="planner-saved"
            className={styles.success}
          >
            {t(
              'Draft saved. Check the destination, text and time below.',
              'حُفظت المسودة. راجع الوجهة والنص والموعد أدناه.'
            )}
          </p>
        )}
      </section>
      <DraftReviews
        key={saved ?? ''}
        orgId={orgId}
        ar={ar}
        selectedDraftId={saved}
        onScheduled={() => {
          setSaved(undefined);
          setNotice('held');
          calendar.refresh();
          onChange();
        }}
      />
      <section>
        <div className={styles.heading}>
          <h2>{t('Held queue', 'قائمة الانتظار')}</h2>
          <button
            type="button"
            disabled={calendar.items === undefined}
            className={styles.secondary}
            onClick={calendar.refresh}
          >
            {t('Refresh queue', 'تحديث القائمة')}
          </button>
        </div>
        <p>
          {t(
            'These times are reserved. Automatic publishing is off.',
            'هذه المواعيد محجوزة. النشر التلقائي متوقف.'
          )}
        </p>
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
        {calendar.items && (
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
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
