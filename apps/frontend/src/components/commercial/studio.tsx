'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './studio.module.css';

type Proposal = { content: string; date: string };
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
  ['summary', 'Summarize', 'تلخيص النص'],
  ['repurpose', 'Repurpose as a post', 'تحويل النص إلى منشور'],
  ['tone', 'Change the tone', 'تغيير نبرة النص'],
  ['caption', 'Write a caption from a brief', 'كتابة تعليق من وصف'],
  ['accessibility', 'Review accessibility', 'مراجعة سهولة الوصول'],
  ['quality', 'Review writing quality', 'مراجعة جودة الكتابة'],
  ['altText', 'Suggest alternative text', 'اقتراح نص بديل'],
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
    const sync = () => setAr(html.dir === 'rtl');
    const observer = new window.MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ['dir'] });
    return () => observer.disconnect();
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
        <button
          type="button"
          data-testid="studio-locale"
          onClick={() => setAr((value) => !value)}
        >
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
  const advisory = ['accessibility', 'quality', 'altText'].includes(task);
  const [advice, setAdvice] = useState<{ task: string; body: string }>();
  const adviceLabel = tasks.find(([id]) => id === advice?.task);
  const [language, setLanguage] = useState(ar ? 'ar' : 'en');
  const [text, setText] = useState('');
  const [voice, setVoice] = useState('');
  const [platform, setPlatform] = useState('');
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState('');
  const [campaignResult, setCampaignResult] = useState(false);
  const [campaign, setCampaign] = useState(false);
  const [proposals, setProposals] = useState<Proposal[]>();
  const [attempt, setAttempt] = useState<string>();
  const [transfer, setTransfer] = useState<Transfer>('idle');
  const [reviewed, setReviewed] = useState(false);
  const saving = transfer === 'saving';
  const frozen = saving || transfer === 'retry';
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
      !frozen &&
      text.trim() &&
      text.length <= 4000 &&
      (task !== 'tone' || voice.trim()) &&
      voice.length <= 160 &&
      platform.length <= 60 &&
      remaining !== 0
  );
  // Compare in memory only. Keep intentional casing, links and line breaks intact.
  const fingerprints = proposals?.map(({ content }) =>
    content.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
  );
  const hasWork = !!(attempt || advice || text || draft || voice || platform);

  useEffect(() => () => pending.current?.abort(), []);

  function updateProposal(index: number, change: Partial<Proposal>) {
    if (busy || transfer !== 'idle') return;
    setProposals((items) =>
      items?.map((item, i) => (i === index ? { ...item, ...change } : item))
    );
    setReviewed(false);
    setConsent(false);
  }

  async function generate(event: React.FormEvent) {
    event.preventDefault();
    if (!canSend || pending.current || !space) return;
    const controller = new AbortController();
    pending.current = controller;
    setConsent(false);
    setReviewed(false);
    setBusy(true);
    setIssue(undefined);
    setCopy(undefined);
    setRemaining(undefined);
    try {
      const requestId = crypto.randomUUID();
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
          requestId,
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
        if (advisory) {
          // A review is not a replacement draft or an approval. Retain the
          // previous draft's request ID and campaign choices for manual review.
          setAdvice({ task, body: result.draft });
          setRemaining(result.remaining);
          return;
        }
        setAdvice(undefined);
        setDraft(result.draft);
        // Bind the choice to the completed generation, not the next task selector.
        const parts = result.proposals;
        setCampaignResult(task === 'campaign');
        setCampaign(false);
        setProposals(
          task === 'campaign' &&
            Array.isArray(parts) &&
            parts.length === 3 &&
            parts.every(
              (part) =>
                typeof part === 'string' &&
                part.trim() &&
                part.length <= 2000 &&
                !/[<>\u0000]/.test(part)
            ) &&
            new Set(parts.map((part) => part.trim())).size === 3
            ? parts.map((content) => ({ content, date: '' }))
            : undefined
        );
        setAttempt(requestId);
        setTransfer('idle');
        setReviewed(false);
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
      saving ||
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
    setAdvice(undefined);
    setAttempt(undefined);
    setCampaign(false);
    setCampaignResult(false);
    setProposals(undefined);
    setTransfer('idle');
    setReviewed(false);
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
            data-testid="studio-space"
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
              disabled={busy || frozen || !model}
              onChange={() => {
                setConsent(false);
                setReviewed(false);
              }}
            >
              <div className={styles.pair}>
                <label>
                  {t('Task', 'المهمة')}
                  <select
                    data-testid="studio-task"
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
                    data-testid="studio-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    <option value="en">English</option>
                    <option value="ar">العربية</option>
                  </select>
                </label>
              </div>
              <label>
                {task === 'altText' || task === 'caption'
                  ? t('Describe the media in words. Only the text brief is used.',
                      'صِف الوسائط بالكلمات. يُستخدم النص فقط.')
                  : t('Source text or idea', 'النص الأصلي أو الفكرة')}
                <textarea
                  dir="auto"
                  required
                  rows={6}
                  data-testid="studio-brief"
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
                {task === 'tone'
                  ? t('Target tone (required)', 'النبرة المطلوبة (إلزامي)')
                  : t('Brand voice (optional)', 'أسلوب العلامة (اختياري)')}
                <input
                  dir="auto"
                  required={task === 'tone'}
                  data-testid="studio-voice"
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
                  data-testid="studio-platform"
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
                data-testid="studio-consent"
                checked={consent}
                disabled={
                  busy || frozen || !model || !text.trim() || remaining === 0
                }
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                {t(
                  'I agree to send this brief and its settings once to the model running locally on the Postral server.',
                  'أوافق على إرسال هذه التعليمات وإعداداتها مرة واحدة إلى النموذج الذي يعمل محليًا على خادم Postral.'
                )}
              </span>
            </label>
            {draft && model && !advisory && (
              <p>
                {t(
                  'A new result will replace your edited draft. Copy it first if you want to keep it.',
                  'ستحل النتيجة الجديدة محل المسودة المعدّلة. انسخها أولًا إذا أردت الاحتفاظ بها.'
                )}
              </p>
            )}
            <button
              data-testid="studio-generate"
              type="submit"
              disabled={!canSend}
            >
              {busy
                ? t('Writing…', 'جارٍ الكتابة…')
                : advisory
                ? t('Get suggestions', 'عرض الاقتراحات')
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
                disabled={busy || saving || !hasWork}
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
            {advice && adviceLabel && (
              <section aria-live="polite">
                <h3>{ar ? adviceLabel[2] : adviceLabel[1]}</h3>
                <p>{t('Suggestion for your last brief. Your draft is unchanged.',
                  'اقتراح للتعليمات الأخيرة. لم تتغيّر مسودتك.')}</p>
                <textarea data-testid="studio-advice" readOnly dir="auto" rows={5}
                  aria-label={ar ? adviceLabel[2] : adviceLabel[1]} value={advice.body} />
              </section>
            )}
            {campaignResult && !proposals && transfer !== 'saved' && (
              <p data-testid="studio-campaign-fallback">
                {t(
                  'This result is available as one draft. A campaign needs three distinct plain text drafts, each up to 2,000 characters, separated by blank lines.',
                  'يمكن حفظ هذه النتيجة كمسودة واحدة. تتطلب الحملة ثلاث مسودات نصية مختلفة لا تزيد كل منها على ٢٠٠٠ حرف، تفصل بينها أسطر فارغة.'
                )}
              </p>
            )}
            {proposals && transfer !== 'saved' && (
              <div className={styles.campaignChoice}>
                <p>
                  {t(
                    'Save either one draft or three campaign drafts. Each option keeps its own edits until you clear this result or generate a new one.',
                    'احفظ مسودة واحدة أو ثلاث مسودات للحملة. يحتفظ كل خيار بتعديلاته حتى تمسح النتيجة أو تولّد نتيجة جديدة.'
                  )}
                </p>
                <button
                  type="button"
                  data-testid="studio-campaign"
                  disabled={busy || frozen}
                  onClick={() => {
                    setCampaign(!campaign);
                    setReviewed(false);
                    setConsent(false);
                    setCopy(undefined);
                  }}
                >
                  {campaign
                    ? t('Switch to one draft', 'التبديل إلى مسودة واحدة')
                    : t(
                        'Review three campaign drafts',
                        'مراجعة ثلاث مسودات للحملة'
                      )}
                </button>
              </div>
            )}
            {campaign && proposals ? (
              <div className={styles.campaign}>
                <p>
                  {t(
                    'Choose three future times in order, in UTC. An owner must approve each draft separately before scheduling.',
                    'اختر ثلاثة مواعيد مستقبلية مرتبة بالتوقيت العالمي. يجب أن يوافق المالك على كل مسودة على حدة قبل الجدولة.'
                  )}
                </p>
                {proposals.map(({ content, date }, i) => (
                  <fieldset key={i} disabled={busy || transfer !== 'idle'}>
                    <legend>
                      {t('Draft', 'المسودة')}{' '}
                      {(i + 1).toLocaleString(ar ? 'ar' : 'en')}
                    </legend>
                    {fingerprints?.[i] && fingerprints.indexOf(fingerprints[i]) < i && (
                      <p role="status" data-testid={'studio-similar-' + (i + 1)}>
                        {t(
                          'Check for repeated text. This reads like draft',
                          'تحقق من تكرار النص. هذه المسودة تشبه المسودة رقم'
                        )}{' '}
                        {(fingerprints.indexOf(fingerprints[i]) + 1).toLocaleString(ar ? 'ar' : 'en')}
                      </p>
                    )}
                    <label>
                      {t('Post text', 'نص المنشور')}
                      <textarea
                        dir="auto"
                        rows={4}
                        spellCheck={false}
                        autoComplete="off"
                        data-testid={'studio-campaign-text-' + (i + 1)}
                        value={content}
                        onChange={(e) =>
                          updateProposal(i, { content: e.target.value })
                        }
                      />
                      <small dir="ltr">{content.trim().length} / 2000</small>
                    </label>
                    <label>
                      {t(
                        'Proposed time (UTC)',
                        'الوقت المقترح بالتوقيت العالمي (UTC)'
                      )}
                      <input
                        type="datetime-local"
                        dir="ltr"
                        data-testid={'studio-campaign-date-' + (i + 1)}
                        value={date}
                        onChange={(e) =>
                          updateProposal(i, { date: e.target.value })
                        }
                      />
                    </label>
                  </fieldset>
                ))}
              </div>
            ) : (
              <textarea
                data-testid="studio-output"
                ref={output}
                dir="auto"
                rows={12}
                autoComplete="off"
                spellCheck={false}
                aria-label={t('Editable draft', 'مسودة قابلة للتحرير')}
                value={draft}
                readOnly={busy || frozen}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setReviewed(false);
                  setConsent(false);
                  setCopy(undefined);
                }}
                placeholder={t(
                  'Write here or review a generated draft.',
                  'اكتب هنا أو راجع مسودة مولّدة.'
                )}
              />
            )}
            {attempt && (
              <WorkspaceDraft
                key={attempt}
                orgId={account.orgId}
                space={space}
                draft={draft}
                t={t}
                attempt={attempt}
                proposals={campaign ? proposals : undefined}
                transfer={transfer}
                setTransfer={setTransfer}
                reviewed={reviewed}
                setReviewed={setReviewed}
                busy={busy}
              />
            )}
            {!campaign && (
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
            )}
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
                'Review facts and tone before saving. Copy any unsaved work before leaving this tab.',
                'راجع المعلومات والأسلوب قبل الحفظ. انسخ أي عمل لم تحفظه قبل مغادرة علامة التبويب هذه.'
              )}
            </p>
          </section>
        </div>
      )}
    </>
  );
}

type Transfer = 'idle' | 'saving' | 'retry' | 'saved';
type Channel = {
  spaceId: string;
  brandId: string;
  brand: string;
  channelId: string;
  channel: string;
  provider: string;
};

function WorkspaceDraft({
  orgId,
  space,
  attempt,
  proposals,
  draft,
  t,
  transfer,
  setTransfer,
  reviewed,
  setReviewed,
  busy,
}: {
  orgId: string;
  space: Workspace;
  attempt: string;
  proposals?: Proposal[];
  draft: string;
  t: (en: string, arabic: string) => string;
  transfer: Transfer;
  setTransfer: (value: Transfer) => void;
  reviewed: boolean;
  setReviewed: (value: boolean) => void;
  busy: boolean;
}) {
  const request = useFetch();
  const [channels, setChannels] = useState<Channel[]>();
  const [channelId, setChannelId] = useState('');
  const [date, setDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<'load' | 'access' | 'invalid'>();
  const pending = useRef<AbortController | null>(null);
  const retryBody = useRef<string | null>(null);
  const locked = busy || transfer !== 'idle';
  const selected = channels?.find((item) => item.channelId === channelId);
  const items = (proposals ?? [{ content: draft, date }]).map((item) => ({
    content: item.content.trim(),
    time: Date.parse(item.date + 'Z'),
  }));
  const plain = items.every(
    ({ content }) =>
      !!content && content.length <= 2000 && !/[<>\u0000]/.test(content)
  );
  const distinct =
    new Set(items.map((item) => item.content)).size === items.length;
  const validTimes = () =>
    items.every(
      ({ time }, index) =>
        Number.isFinite(time) &&
        time > (index ? items[index - 1].time : Date.now())
    );
  const future = validTimes();
  useEffect(() => () => pending.current?.abort(), []);

  async function loadChannels() {
    if (pending.current || locked) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError(undefined);
    try {
      const response = await request('/commercial/targets', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (result?.orgId !== orgId || !Array.isArray(result.items))
        throw Error();
      const items = result.items.filter(
        (item: Channel) => item.spaceId === space.id
      );
      const seen = new Set<string>();
      for (const item of items) {
        if (
          ![
            item.channelId,
            item.brandId,
            item.brand,
            item.channel,
            item.provider,
          ].every((field) => typeof field === 'string' && field.trim()) ||
          seen.has(item.channelId)
        )
          throw Error();
        seen.add(item.channelId);
      }
      if (!controller.signal.aborted) setChannels(items);
    } catch {
      if (!controller.signal.aborted) setError('load');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function save() {
    if (
      busy ||
      pending.current ||
      !selected ||
      !reviewed ||
      !plain ||
      !distinct
    )
      return;
    if (transfer === 'idle') {
      if (!validTimes()) {
        setReviewed(false);
        setError('invalid');
        return;
      }
      const entries = items.map(({ content, time }) => ({
        content,
        publishDate: new Date(time).toISOString(),
      }));
      retryBody.current = JSON.stringify({
        expectedOrg: orgId,
        spaceId: space.id,
        brandId: selected.brandId,
        channelId,
        ...(proposals
          ? { items: entries }
          : { ...entries[0], requestId: attempt }),
        studioAttempt: attempt,
      });
    } else if (transfer !== 'retry' || !retryBody.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setError(undefined);
    setTransfer('saving');
    try {
      const response = await request(
        proposals ? '/commercial/campaigns' : '/commercial/drafts',
        {
          method: 'POST',
          cache: 'no-store',
          signal: controller.signal,
          headers: {
            'x-postral-action': proposals ? 'campaign' : 'draft',
            'Content-Type': 'application/json',
          },
          body: retryBody.current,
        }
      );
      if (controller.signal.aborted) return;
      if ([400, 403, 409].includes(response.status)) {
        retryBody.current = null;
        setTransfer('idle');
        setReviewed(false);
        if (response.status === 400) setError('invalid');
        else {
          setChannels(undefined);
          setChannelId('');
          setError('access');
        }
        return;
      }
      if (response.status !== 201) throw Error();
      const result = await response.json();
      if (proposals) {
        if (
          result?.campaignId !== attempt ||
          !Array.isArray(result.ids) ||
          result.ids.length !== 3 ||
          new Set(result.ids).size !== 3 ||
          !result.ids.every(
            (id: unknown) => typeof id === 'string' && id.trim() === id && !!id
          )
        )
          throw Error();
      } else if (
        typeof result?.id !== 'string' ||
        !result.id.trim() ||
        result.alsoId !== undefined
      )
        throw Error();
      if (!controller.signal.aborted) {
        retryBody.current = null;
        setTransfer('saved');
      }
    } catch {
      // An interrupted response can follow a committed write. Replay exactly, even after the proposed time.
      if (!controller.signal.aborted) setTransfer('retry');
    } finally {
      pending.current = null;
    }
  }

  if (transfer === 'saved' && proposals) {
    return (
      <div className={styles.campaignChoice}>
        <p role="status" data-testid="studio-campaign-saved">
          {t(
            'Three drafts saved for review in',
            'حُفظت ثلاث مسودات للمراجعة في'
          )}{' '}
          <bdi>
            {space.name} / {selected?.brand} / {selected?.channel}
          </bdi>{' '}
          · {t('Campaign', 'الحملة')} <bdi>{attempt.slice(0, 8)}</bdi>.{' '}
          {t(
            'Nothing was approved, scheduled or published. Review each draft separately.',
            'لم تتم الموافقة أو الجدولة أو النشر. راجع كل مسودة على حدة.'
          )}
        </p>
        <a
          href="/billing#draft-reviews"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="studio-campaign-reviews"
        >
          {t('Open draft reviews ↗', 'فتح مراجعة المسودات ↖')}
        </a>
      </div>
    );
  }
  if (transfer === 'saved')
    return (
      <p role="status" data-testid="studio-saved">
        {t('Draft saved for review in', 'حُفظت المسودة للمراجعة في')}{' '}
        <bdi>
          {space.name} / {selected?.brand} / {selected?.channel}
        </bdi>
        .{' '}
        {t(
          'Nothing was scheduled or published. Further edits stay in this tab.',
          'لم تتم الجدولة أو النشر. تبقى التعديلات اللاحقة في علامة التبويب هذه.'
        )}
      </p>
    );

  return (
    <div className={styles.transfer}>
      {error && (
        <p role="alert" className={styles.warning}>
          {error === 'load'
            ? t(
                'Could not load channels. Check your organization and retry.',
                'تعذّر تحميل القنوات. تحقّق من المؤسسة وأعد المحاولة.'
              )
            : error === 'access'
            ? t(
                'Check your access and existing drafts before retrying.',
                'تحقّق من صلاحياتك والمسودات الحالية قبل إعادة المحاولة.'
              )
            : t(
                'Check the text and select a future UTC time.',
                'راجع النص واختر وقتًا مستقبليًا بالتوقيت العالمي.'
              )}
        </p>
      )}
      {!channels?.length ? (
        <>
          {channels && (
            <p role="status">
              {t(
                'No available channels in this workspace.',
                'لا توجد قنوات متاحة في مساحة العمل هذه.'
              )}
            </p>
          )}
          <button
            type="button"
            data-testid="studio-prepare"
            disabled={locked || loading}
            onClick={loadChannels}
          >
            {loading
              ? t('Loading channels…', 'جارٍ تحميل القنوات…')
              : t('Review for workspace', 'مراجعة للحفظ في مساحة العمل')}
          </button>
        </>
      ) : (
        <>
          {proposals ? (
            <>
              {!distinct && (
                <p role="alert" className={styles.warning}>
                  {t(
                    'Each draft needs different text.',
                    'يجب أن يختلف نص كل مسودة عن الأخرى.'
                  )}
                </p>
              )}
              {!future && !locked && (
                <p role="status">
                  {t(
                    'Enter three future times, earliest first.',
                    'أدخل ثلاثة مواعيد مستقبلية بدءًا بالأقرب.'
                  )}
                </p>
              )}
            </>
          ) : (
            <p>
              {t(
                'Save one text draft per generation. The proposed time does not reserve a slot or approve publication.',
                'يمكن حفظ مسودة نصية واحدة لكل عملية توليد. لا يحجز الوقت المقترح موعدًا ولا يمنح موافقة على النشر.'
              )}
            </p>
          )}
          {!plain && (
            <p className={styles.warning} role="alert">
              {t(
                'Use 1–2,000 plain text characters without angle brackets.',
                'استخدم نصًا عاديًا من حرف واحد إلى ٢٠٠٠ حرف دون أقواس زاوية.'
              )}
            </p>
          )}
          <label>
            {t('Brand and channel', 'العلامة التجارية والقناة')}
            <select
              data-testid="studio-channel"
              disabled={locked}
              value={channelId}
              onChange={(event) => {
                setChannelId(event.target.value);
                setReviewed(false);
              }}
            >
              <option value="" disabled>
                {t('Choose a destination', 'اختر وجهة')}
              </option>
              {channels.map((item) => (
                <option key={item.channelId} value={item.channelId}>
                  {item.brand} / {item.channel} · {item.provider}
                </option>
              ))}
            </select>
          </label>
          {!proposals && (
            <>
              {' '}
              <label>
                {t(
                  'Proposed time (UTC)',
                  'الوقت المقترح بالتوقيت العالمي (UTC)'
                )}
                <input
                  type="datetime-local"
                  dir="ltr"
                  data-testid="studio-date"
                  disabled={locked}
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setError(undefined);
                    setReviewed(false);
                  }}
                />
              </label>
              {date && !future && !locked && (
                <p role="status">
                  {t('Choose a future time.', 'اختر وقتًا مستقبليًا.')}
                </p>
              )}
            </>
          )}
          <label className={styles.consent}>
            <input
              type="checkbox"
              data-testid="studio-review"
              checked={reviewed}
              disabled={locked || !selected || !plain || !distinct || !future}
              onChange={(event) => setReviewed(event.target.checked)}
            />
            <span>
              {proposals
                ? t(
                    'I reviewed all three texts, times and the channel for',
                    'راجعت النصوص الثلاثة والمواعيد والقناة لمساحة العمل'
                  )
                : t(
                    'I reviewed the text, channel and proposed time for',
                    'راجعت النص والقناة والوقت المقترح لمساحة العمل'
                  )}{' '}
              <bdi>{space.name}</bdi>.
            </span>
          </label>
          {transfer === 'retry' && (
            <p role="alert" className={styles.warning}>
              {proposals
                ? t(
                    'Campaign save unconfirmed. Retry the same three drafts or check the workspace before clearing.',
                    'تعذّر تأكيد حفظ الحملة. أعد محاولة حفظ المسودات الثلاث نفسها أو تحقق من مساحة العمل قبل المسح.'
                  )
                : t(
                    'Save unconfirmed. Retry the same draft or check the workspace before clearing.',
                    'تعذّر تأكيد الحفظ. أعد محاولة حفظ المسودة نفسها أو تحقّق من مساحة العمل قبل المسح.'
                  )}
            </p>
          )}
          <button
            type="button"
            data-testid="studio-save"
            disabled={
              busy ||
              transfer === 'saving' ||
              !reviewed ||
              (transfer !== 'retry' &&
                (!selected || !plain || !distinct || !future))
            }
            onClick={save}
          >
            {transfer === 'saving'
              ? t('Saving…', 'جارٍ الحفظ…')
              : transfer === 'retry'
              ? t('Retry save', 'إعادة محاولة الحفظ')
              : proposals
              ? t('Save three drafts for approval', 'حفظ ثلاث مسودات للموافقة')
              : t('Save workspace draft', 'حفظ مسودة في مساحة العمل')}
          </button>
        </>
      )}
    </div>
  );
}
