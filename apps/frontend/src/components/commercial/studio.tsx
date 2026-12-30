'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './studio.module.css';

type Workspace = { id: string; name: string; role: string };
type Overview = {
  orgId: string;
  name?: string;
  role: string;
  spaces: Workspace[];
};
type Studio = { account: Overview; model: string | null };

const tasks = [
  ['post', 'Write a post', 'كتابة منشور'],
  ['rewrite', 'Rewrite', 'إعادة الصياغة'],
  ['translate', 'Translate', 'ترجمة'],
  ['adapt', 'Adapt for a platform', 'تكييف النص للمنصة'],
  ['hashtags', 'Suggest hashtags', 'اقتراح وسوم'],
  ['thread', 'Write a thread', 'كتابة سلسلة'],
  ['campaign', 'Plan a campaign', 'تخطيط حملة'],
] as const;

export function WritingStudio() {
  const request = useFetch();
  const [ar, setAr] = useState(false);
  const [settings, setSettings] = useState<Studio>();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const t = (en: string, arabic: string) => (ar ? arabic : en);

  useEffect(() => {
    const html = document.documentElement;
    setAr(html.dir === 'rtl' || html.lang.startsWith('ar'));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: 'no-store', signal: controller.signal } as const;
    setFailed(false);
    (async () => {
      const overview = await request('/commercial/overview', options);
      if (!overview.ok) throw Error();
      const account: Overview = await overview.json();
      if (!account?.orgId || !Array.isArray(account.spaces)) throw Error();
      const spaces =
        account.role === 'SUPERADMIN'
          ? account.spaces.filter((space) => space.role === 'owner' && space.id)
          : [];
      let model: string | null = null;
      if (spaces.length && !controller.signal.aborted) {
        const config = await request('/commercial/studio', options);
        if (!config.ok) throw Error();
        const status = await config.json();
        if (status.available === true && typeof status.model === 'string') {
          model = status.model.trim() || null;
        }
      }
      if (!controller.signal.aborted)
        setSettings({ account: { ...account, spaces }, model });
    })().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [request, refresh]);

  return (
    <main
      className={styles.studio}
      lang={ar ? 'ar' : 'en'}
      dir={ar ? 'rtl' : 'ltr'}
    >
      <header className={styles.bar}>
        <div>
          <span>Postral / {t('Cloud preview', 'معاينة سحابية')}</span>
          <h1>{t('AI writing studio', 'استوديو الكتابة بالذكاء الاصطناعي')}</h1>
        </div>
        <button type="button" onClick={() => setAr((value) => !value)}>
          {ar ? 'English' : 'العربية'}
        </button>
      </header>
      {failed ? (
        <div role="alert" className={styles.notice}>
          <p>
            {t(
              'Could not load your workspace or model settings.',
              'تعذّر تحميل مساحة العمل أو إعدادات النموذج.'
            )}
          </p>
          <button type="button" onClick={() => setRefresh((n) => n + 1)}>
            {t('Try again', 'أعد المحاولة')}
          </button>
        </div>
      ) : !settings ? (
        <p role="status">
          {t('Checking access…', 'جارٍ التحقق من الصلاحيات…')}
        </p>
      ) : !settings.account.spaces.length ? (
        <section className={styles.notice}>
          <h2>{t('Owner access required', 'يتطلب الدخول صلاحية المالك')}</h2>
          <p>
            {t(
              'Use an organization and workspace you own. Check your enrollment and workspace assignments.',
              'اختر مؤسسة ومساحة عمل تملكهما. تحقّق من تسجيلك ومساحات العمل المخصصة لك.'
            )}
          </p>
          <a href="/billing">{t('View organization', 'عرض المؤسسة')}</a>
        </section>
      ) : (
        <DraftDesk key={settings.account.orgId} {...settings} ar={ar} />
      )}
    </main>
  );
}

function DraftDesk({ account, model, ar }: Studio & { ar: boolean }) {
  const request = useFetch();
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const [spaceId, setSpaceId] = useState(
    account.spaces.length === 1 ? account.spaces[0].id : ''
  );
  const [task, setTask] = useState('post');
  const [language, setLanguage] = useState(ar ? 'ar' : 'en');
  const [text, setText] = useState('');
  const [voice, setVoice] = useState('');
  const [platform, setPlatform] = useState('');
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState('');
  const [remaining, setRemaining] = useState<number>();
  const [issue, setIssue] = useState<number>();
  const [copy, setCopy] = useState<'done' | 'manual'>();
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const output = useRef<HTMLTextAreaElement>(null);
  const space = account.spaces.find((s) => s.id === spaceId);
  const canSend = Boolean(
    space &&
      model &&
      consent &&
      !busy &&
      text.trim() &&
      text.length <= 4000 &&
      voice.length <= 160 &&
      platform.length <= 60 &&
      remaining !== 0
  );
  const hasWork = !!(text || draft || voice || platform);

  useEffect(() => () => pending.current?.abort(), []);

  async function generate(event: React.FormEvent) {
    event.preventDefault();
    if (!canSend || pending.current || !space) return;
    const controller = new AbortController();
    pending.current = controller;
    setConsent(false);
    setBusy(true);
    setIssue(undefined);
    setCopy(undefined);
    setRemaining(undefined);
    try {
      const response = await request('/commercial/studio', {
        method: 'POST',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          'x-postral-action': 'draft',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          expectedOrg: account.orgId,
          spaceId: space.id,
          requestId: crypto.randomUUID(),
          task,
          language,
          text: text.trim(),
          voice: voice.trim(),
          platform: platform.trim(),
          consent: true,
        }),
      });
      if (!response.ok) {
        if (!controller.signal.aborted) setIssue(response.status);
        return;
      }
      const result = await response.json();
      if (
        typeof result.draft !== 'string' ||
        !result.draft.trim() ||
        !Number.isSafeInteger(result.remaining) ||
        result.remaining < 0
      )
        throw Error();
      if (!controller.signal.aborted) {
        setDraft(result.draft);
        setRemaining(result.remaining);
      }
    } catch {
      if (!controller.signal.aborted) setIssue(0);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function copyDraft() {
    const current = draft;
    try {
      await navigator.clipboard.writeText(current);
      if (output.current?.value === current) setCopy('done');
    } catch {
      if (output.current?.value !== current) return;
      output.current.focus();
      output.current.select();
      setCopy('manual');
    }
  }

  function clear() {
    if (
      busy ||
      !window.confirm(
        t(
          'Clear the brief and draft from this tab?',
          'هل تريد مسح التعليمات والمسودة من علامة التبويب هذه؟'
        )
      )
    )
      return;
    setText('');
    setVoice('');
    setPlatform('');
    setDraft('');
    setConsent(false);
    setIssue(undefined);
    setCopy(undefined);
  }

  return (
    <>
      <section className={styles.banner}>
        <div>
          <h2>
            <bdi>
              {account.name || t('Current organization', 'المؤسسة الحالية')}
            </bdi>
          </h2>
          {model ? (
            <p>
              {t('Model on the Postral server', 'النموذج على خادم Postral')} ·{' '}
              <bdi>{model}</bdi>
            </p>
          ) : (
            <p>
              {t(
                'AI is off. An administrator must install and enable a local model on the Postral server. You can still write by hand.',
                'الذكاء الاصطناعي معطّل. على المسؤول تثبيت نموذج محلي على خادم Postral وتفعيله. يمكنك الكتابة يدويًا.'
              )}
            </p>
          )}
        </div>
        <label>
          {t('Workspace', 'مساحة العمل')}
          <select
            value={spaceId}
            disabled={busy || hasWork}
            onChange={(e) => {
              setSpaceId(e.target.value);
              setConsent(false);
              setIssue(undefined);
              setRemaining(undefined);
            }}
          >
            <option value="" disabled>
              {t('Choose a workspace', 'اختر مساحة العمل')}
            </option>
            {account.spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </section>
      {space && (
        <div className={styles.columns}>
          <form onSubmit={generate} autoComplete="off" className={styles.panel}>
            <h2>{t('Writing brief', 'تعليمات الكتابة')}</h2>
            <fieldset
              disabled={busy || !model}
              onChange={() => setConsent(false)}
            >
              <div className={styles.pair}>
                <label>
                  {t('Task', 'المهمة')}
                  <select
                    value={task}
                    onChange={(e) => setTask(e.target.value)}
                  >
                    {tasks.map(([value, en, arabic]) => (
                      <option key={value} value={value}>
                        {t(en, arabic)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('Output language', 'لغة المسودة')}
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    <option value="en">English</option>
                    <option value="ar">العربية</option>
                  </select>
                </label>
              </div>
              <label>
                {t('Source text or idea', 'النص الأصلي أو الفكرة')}
                <textarea
                  dir="auto"
                  required
                  rows={6}
                  maxLength={4000}
                  spellCheck={false}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t(
                    'Describe the audience, message and details to keep.',
                    'حدّد الجمهور والرسالة والتفاصيل التي يجب الحفاظ عليها.'
                  )}
                />
                <small dir="ltr">{text.length} / 4000</small>
              </label>
              <label>
                {t('Brand voice (optional)', 'أسلوب العلامة (اختياري)')}
                <input
                  dir="auto"
                  maxLength={160}
                  spellCheck={false}
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  placeholder={t('Friendly and concise', 'ودّي وموجز')}
                />
              </label>
              <label>
                {t('Platform (optional)', 'المنصة (اختياري)')}
                <input
                  dir="auto"
                  maxLength={60}
                  spellCheck={false}
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                />
              </label>
            </fieldset>
            <p>
              {t(
                'Each model attempt counts against your allowance, even if it fails. Leave out secrets and private customer data.',
                'تُحتسب كل محاولة ضمن حصتك حتى عند فشلها. تجنّب إدخال الأسرار وبيانات العملاء الخاصة.'
              )}
            </p>
            <label className={styles.consent}>
              <input
                type="checkbox"
                required
                checked={consent}
                disabled={busy || !model || !text.trim() || remaining === 0}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                {t(
                  'I agree to send this brief and its settings once to the model running locally on the Postral server.',
                  'أوافق على إرسال هذه التعليمات وإعداداتها مرة واحدة إلى النموذج الذي يعمل محليًا على خادم Postral.'
                )}
              </span>
            </label>
            {draft && model && (
              <p>
                {t(
                  'A new result will replace your edited draft. Copy it first if you want to keep it.',
                  'ستحل النتيجة الجديدة محل المسودة المعدّلة. انسخها أولًا إذا أردت الاحتفاظ بها.'
                )}
              </p>
            )}
            <button type="submit" disabled={!canSend}>
              {busy
                ? t('Writing…', 'جارٍ الكتابة…')
                : t('Generate draft', 'إنشاء مسودة')}
            </button>
            {issue !== undefined && (
              <p role="alert" className={styles.warning}>
                {issue === 403 || issue === 409
                  ? t(
                      'Check workspace access and the selected organization before trying again.',
                      'تحقّق من صلاحية مساحة العمل والمؤسسة المختارة قبل إعادة المحاولة.'
                    )
                  : issue === 429
                  ? t(
                      'Usage limit reached. Check your allowance before trying again.',
                      'بلغت حد الاستخدام. تحقّق من حصتك قبل إعادة المحاولة.'
                    )
                  : t(
                      'No new draft was received. The attempt may have counted. Check the model and your allowance before trying again.',
                      'لم تصل مسودة جديدة. ربما احتُسبت المحاولة. تحقّق من النموذج والحصة قبل إعادة المحاولة.'
                    )}
              </p>
            )}
          </form>
          <section className={styles.panel} aria-busy={busy}>
            <div className={styles.bar}>
              <h2>{t('Review your draft', 'راجع المسودة')}</h2>
              <button
                type="button"
                className={styles.clear}
                disabled={busy || !hasWork}
                onClick={clear}
              >
                {t('Clear all', 'مسح الكل')}
              </button>
            </div>
            <p role="status">
              {remaining !== undefined && (
                <>
                  {t('Attempts remaining', 'المحاولات المتبقية')} ·{' '}
                  <bdi>{remaining.toLocaleString(ar ? 'ar' : 'en')}</bdi>
                </>
              )}
            </p>
            <textarea
              ref={output}
              dir="auto"
              rows={12}
              autoComplete="off"
              spellCheck={false}
              aria-label={t('Editable draft', 'مسودة قابلة للتحرير')}
              value={draft}
              readOnly={busy}
              onChange={(e) => {
                setDraft(e.target.value);
                setConsent(false);
                setCopy(undefined);
              }}
              placeholder={t(
                'Write here or review a generated draft.',
                'اكتب هنا أو راجع مسودة مولّدة.'
              )}
            />
            <p>
              {t(
                'Review facts and tone. Copy the draft, open the calendar in a new tab, then paste into a new post. Confirm the workspace and channels there.',
                'راجع المعلومات والأسلوب. انسخ المسودة وافتح التقويم في علامة تبويب جديدة ثم الصق النص في منشور جديد. تأكد هناك من مساحة العمل والقنوات.'
              )}
            </p>
            <div className={styles.bar}>
              <button
                type="button"
                disabled={!draft.trim() || busy}
                onClick={copyDraft}
              >
                {t('Copy draft', 'نسخ المسودة')}
              </button>
              <a href="/launches" target="_blank" rel="noopener noreferrer">
                {t('Open calendar ↗', 'فتح التقويم ↖')}
              </a>
            </div>
            <p role="status">
              {copy === 'done'
                ? t('Draft copied.', 'نُسخت المسودة.')
                : copy === 'manual'
                ? t(
                    'Copy the selected text using your device’s Copy command.',
                    'انسخ النص المحدّد باستخدام أمر النسخ في جهازك.'
                  )
                : null}
            </p>
            <p>
              {t(
                'This tab does not save, schedule or publish drafts. Copy any work you want to keep before leaving or switching workspaces.',
                'لا تحفظ علامة التبويب هذه المسودات ولا تجدولها أو تنشرها. انسخ ما تريد الاحتفاظ به قبل المغادرة أو تبديل مساحة العمل.'
              )}
            </p>
          </section>
        </div>
      )}
    </>
  );
}
