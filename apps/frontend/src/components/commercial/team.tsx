'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './team.module.css';

type Props = { orgId: string; ar: boolean };
type Invitation = { id: string; state: 'pending' | 'accepted' };
type Space = {
  id: string;
  name: string;
  limit: number;
  used: number;
  invites: (Invitation & { label: string })[];
};
type Snapshot = {
  orgId: string;
  address: string;
  spaces: Space[];
  inbox: (Invitation & { space: string; brands?: string[] })[];
};
type Change =
  | { action: 'invite'; spaceId: string; address: string; label: string }
  | { action: 'accept' | 'revoke'; id: string };

const uuid = (id: string) =>
  typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
const invitation = (row: Invitation) =>
  uuid(row.id) && (row.state === 'pending' || row.state === 'accepted');
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;

function matches(data: Snapshot, orgId: string) {
  return data?.orgId === orgId && uuid(data.address) &&
    Array.isArray(data.inbox) && data.inbox.every(row =>
      invitation(row) && typeof row.space === 'string' &&
      (row.state === 'pending' || (Array.isArray(row.brands) &&
        row.brands.every(name => typeof name === 'string')))) &&
    Array.isArray(data.spaces) && data.spaces.every(space =>
      uuid(space.id) && typeof space.name === 'string' &&
      count(space.limit) && count(space.used) &&
      Array.isArray(space.invites) && space.invites.every(row =>
        invitation(row) && typeof row.label === 'string'));
}

export function Team({ orgId, ar }: Props) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const t = (en: string, arabic: string) => ar ? arabic : en;
  return <section>
    <div className={styles.row}>
      <h2 id="workspace-team" tabIndex={-1}>{t('Workspace team','فريق مساحة العمل')}</h2>
      <button type="button" data-testid="team-toggle" aria-expanded={open}
        aria-controls={panel} onClick={() => setOpen(v => !v)}>
        {open ? t('Hide team','إخفاء الفريق') : t('Manage invitations','إدارة الدعوات')}
      </button>
    </div>
    <div id={panel}>{open && <Details key={orgId} orgId={orgId} ar={ar} />}</div>
  </section>;
}

function Details({ orgId, ar }: Props) {
  const request = useFetch();
  const [data, setData] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<'read' | 'conflict' | 'write'>();
  const active = useRef<AbortController | null>(null);
  const t = (en: string, arabic: string) => ar ? arabic : en;

  // Only the server's refreshed snapshot grants access or releases a seat.
  // Never repeat a write after an uncertain acknowledgement.
  const refresh = useCallback(async (change?: Change) => {
    if (active.current) return false;
    const task = new AbortController();
    active.current = task;
    const { signal } = task;
    setBusy(true);
    setIssue(undefined);
    let saved = false;
    try {
      if (change) {
        try {
          const response = await request('/commercial/team', {
            method: 'POST', signal,
            headers: { 'Content-Type': 'application/json', 'x-postral-action': 'team' },
            body: JSON.stringify({ expectedOrg: orgId, ...change }),
          });
          if (signal.aborted) return false;
          if (response.ok) {
            const result = await response.json();
            if (!uuid(result?.id) || ('id' in change && result.id !== change.id)) throw Error();
            saved = true;
          } else {
            setIssue(response.status === 409 ? 'conflict' : 'write');
          }
        } catch {
          if (!signal.aborted) setIssue('write');
        }
      }
      if (signal.aborted) return false;
      const response = await request('/commercial/team', { signal, cache: 'no-store' });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (!matches(result, orgId)) throw Error();
      if (!signal.aborted) setData(result);
      return saved && !signal.aborted;
    } catch {
      if (!signal.aborted) {
        setData(undefined);
        setIssue('read');
      }
      return false;
    } finally {
      if (!signal.aborted) {
        active.current = null;
        setBusy(false);
      }
    }
  }, [request, orgId]);

  useEffect(() => {
    void refresh();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [refresh]);

  return <div aria-busy={busy}>
    <div className={styles.row}>
      <p>{t('Contributors can see workspace brands and submit text with one assigned image. They cannot publish or manage billing.',
        'يستطيع المساهمون رؤية العلامات التجارية وإرسال نص مع صورة واحدة مسندة إليهم. لا يمكنهم النشر أو إدارة الفوترة.')}</p>
      <button type="button" data-testid="team-refresh" disabled={busy} onClick={() => refresh()}>
        {busy ? t('Updating…','جارٍ التحديث…') : t('Refresh invitations','تحديث الدعوات')}
      </button>
    </div>
    {issue && <p role="alert" data-testid="team-error">{{
      read: t('Could not load your team. Check your account and refresh.',
        'تعذّر تحميل الفريق. تحقّق من حسابك ثم حدّث الدعوات.'),
      conflict: t('This invitation or the seat allowance has changed. Check the updated list.',
        'تغيّرت الدعوة أو عدد المقاعد المتاحة. راجع القائمة المحدّثة.'),
      write: t('Could not confirm the change. Check the invitation address and the list before trying again.',
        'تعذّر تأكيد التغيير. تحقّق من عنوان الدعوة والقائمة قبل إعادة المحاولة.'),
    }[issue]}</p>}
    {data && <>
      <h3 className={styles.title}>{t('Your invitation address','عنوان دعوتك')}</h3>
      <p>{t('Share this address privately with the workspace owner to receive an invitation here.',
        'شارك هذا العنوان بشكل خاص مع مالك مساحة العمل لتتلقّى دعوة هنا.')}</p>
      <code className={styles.address} data-testid="team-address" dir="ltr">{data.address}</code>
      <div data-testid="team-inbox">
        <h3 className={styles.title}>{t('Invitations and shared workspaces','الدعوات ومساحات العمل المشتركة')}</h3>
        {!data.inbox.length && <p data-testid="team-inbox-empty">{t('No invitations yet.','لا توجد دعوات بعد.')}</p>}
        {data.inbox.map(row => <div key={row.id} className={styles.row} data-testid="team-incoming"
          data-id={row.id} data-state={row.state}>
          <strong><bdi>{row.space}</bdi></strong>
          {row.state === 'pending'
            ? <button type="button" data-testid="team-accept" disabled={busy}
                onClick={() => refresh({ action: 'accept', id: row.id })}>
                {t('Accept invitation','قبول الدعوة')}
              </button>
            : <div>{t('Contributor','مساهم')}
                <ul>{row.brands?.map((brand, index) =>
                  <li key={index} data-testid="team-brand"><bdi>{brand}</bdi></li>)}</ul>
              </div>}
          {row.state === 'accepted' && <Contribution inviteId={row.id} orgId={orgId} ar={ar} owner={false} />}
        </div>)}
      </div>
      {data.spaces.map(space => <TeamSpace key={space.id} orgId={orgId} space={space} ar={ar}
        address={data.address} busy={busy} change={refresh} />)}
    </>}
  </div>;
}

function TeamSpace({ orgId, space, ar, address, busy, change }: Props & {
  space: Space; address: string; busy: boolean;
  change: (command: Change) => Promise<boolean>;
}) {
  const [recipient, setRecipient] = useState('');
  const [label, setLabel] = useState('');
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const seatsFull = space.used >= space.limit;
  const target = recipient.trim().toLowerCase();
  const valid = uuid(target) && target !== address.toLowerCase() &&
    label.trim().length > 0 && !/[<>\u0000-\u001f\u007f]/.test(label);
  async function invite(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || busy || seatsFull) return;
    if (await change({ action: 'invite', spaceId: space.id, address: target, label: label.trim() })) {
      setRecipient('');
      setLabel('');
    }
  }
  return <article className={styles.workspace} data-testid="team-space" data-id={space.id}>
    <div className={styles.row}>
      <h3 className={styles.title}><bdi>{space.name}</bdi></h3>
      <span data-testid="team-seats" data-used={space.used} data-limit={space.limit}>
        {t('Organization seats','مقاعد المؤسسة')} <bdi dir="ltr">{space.used} / {space.limit}</bdi>
      </span>
    </div>
    <p>{t('Pending invitations reserve a seat for seven days.',
      'تحجز كل دعوة معلّقة مقعدًا لمدة سبعة أيام.')}</p>
    {seatsFull && <p data-testid="team-capacity">{t('No seats available.','لا توجد مقاعد متاحة.')}</p>}
    <form onSubmit={invite} className={styles.form}>
      <label>{t('Teammate’s invitation address','عنوان دعوة الزميل')}
        <input dir="ltr" data-testid="team-recipient" required autoComplete="off"
          disabled={busy || seatsFull} value={recipient} onChange={e => setRecipient(e.target.value)} />
      </label>
      <label>{t('Private label for owners','تسمية خاصة بالمالكين')}
        <input dir="auto" data-testid="team-label" required maxLength={64} autoComplete="off"
          disabled={busy || seatsFull} value={label} onChange={e => setLabel(e.target.value)} />
      </label>
      <button type="submit" data-testid="team-invite" disabled={busy || seatsFull || !valid}>
        {t('Send invitation','إرسال الدعوة')}
      </button>
    </form>
    {!space.invites.length && <p data-testid="team-outbox-empty">
      {t('No invitations sent for this workspace.','لا توجد دعوات مرسلة لهذه المساحة.')}
    </p>}
    {space.invites.map(row => <div key={row.id} className={styles.row} data-testid="team-outgoing"
      data-id={row.id} data-state={row.state}>
      <strong><bdi>{row.label}</bdi></strong>
      <span>{row.state === 'pending' ? t('Pending','معلّقة') : t('Accepted','مقبولة')}</span>
      <button type="button" className={styles.revoke} data-testid="team-revoke" disabled={busy}
        onClick={() => change({ action: 'revoke', id: row.id })}>
        {row.state === 'pending' ? t('Revoke invitation','إلغاء الدعوة') : t('Revoke access','سحب صلاحية الوصول')}
      </button>
      {row.state === 'accepted' && <Contribution inviteId={row.id} orgId={orgId} ar={ar} owner />}
    </div>)}
  </article>;
}

type Brief = {
  id: string;
  imageName: string;
  digest: string;
  state: 'assigned' | 'submitted' | 'approved' | 'returned';
  text: string | null;
};
type ContributionView = {
  inviteId: string;
  owner: boolean;
  images: { id: string; name: string }[];
  brief: Brief | null;
};
type Revision = { briefId: string; digest: string };
type Edit =
  | { action: 'assign'; mediaId: string }
  | ({ action: 'submit'; text: string } & Revision)
  | ({ action: 'approve' | 'return'; expectedText: string } & Revision);
type BriefProps = Props & { inviteId: string; owner: boolean };

const plainText = (value: string | null) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= 2000 &&
  !/[<>\u0000]/.test(value);

function checkView(data: ContributionView, inviteId: string, owner: boolean) {
  if (data?.inviteId !== inviteId || data.owner !== owner || !Array.isArray(data.images)) return false;
  if ((!owner || data.brief) && data.images.length) return false;
  if (!data.images.every(item => uuid(item.id) && typeof item.name === 'string')) return false;
  const b = data.brief;
  return b === null || (uuid(b.id) && typeof b.imageName === 'string' &&
    typeof b.digest === 'string' && /^[0-9a-f]{64}$/.test(b.digest) &&
    (b.state === 'assigned' ? b.text === null :
      ['submitted', 'approved', 'returned'].includes(b.state) && plainText(b.text)));
}

function Contribution(props: BriefProps) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const t = (en: string, arabic: string) => props.ar ? arabic : en;
  return <div className={styles.brief}>
    <button type="button" aria-controls={panel} aria-expanded={open}
      data-testid="contribution-toggle" onClick={() => setOpen(v => !v)}>
      {open ? t('Close assignment','إغلاق المهمة') : t('Open assignment','فتح المهمة')}
    </button>
    <div id={panel}>{open && <Assignment {...props} />}</div>
  </div>;
}

function Assignment({ orgId, inviteId, owner, ar }: BriefProps) {
  const request = useFetch();
  const active = useRef<AbortController | null>(null);
  const [data, setData] = useState<ContributionView>();
  const [preview, setPreview] = useState<Blob>();
  const [loaded, setLoaded] = useState(false);
  const [issue, setIssue] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mediaId, setMediaId] = useState('');
  const [text, setText] = useState('');
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const brief = data?.brief;
  const stages = {
    assigned: t('Awaiting text','بانتظار النص'),
    submitted: t('Awaiting review','بانتظار المراجعة'),
    approved: t('Approved for editorial use','تمت الموافقة التحريرية'),
    returned: t('Returned without approval','أُعيدت دون موافقة'),
  };

  const refresh = useCallback(async (change?: Edit) => {
    if (active.current) return;
    const task = new AbortController();
    active.current = task;
    const { signal } = task;
    const send = (command: Edit | { action: 'view' } | ({ action: 'preview' } & Revision)) =>
      request('/commercial/contribution', {
        method: 'POST', cache: 'no-store', signal,
        headers: { 'Content-Type': 'application/json', 'x-postral-action': 'contribution' },
        body: JSON.stringify({ expectedOrg: orgId, inviteId, ...command }),
      });
    setBusy(true);
    setIssue(false);
    setData(undefined);
    setPreview(undefined);
    setLoaded(false);
    setMediaId('');
    try {
      let saved: string | undefined;
      if (change) {
        const response = await send(change);
        if (!response.ok) throw Error();
        const receipt = await response.json();
        if (!uuid(receipt?.id) || ('briefId' in change && receipt.id !== change.briefId)) throw Error();
        saved = receipt.id;
      }
      if (signal.aborted) return;
      const view = await send({ action: 'view' });
      if (!view.ok) throw Error();
      const result: ContributionView = await view.json();
      if (signal.aborted) return;
      if (!checkView(result, inviteId, owner) || (saved && saved !== result.brief?.id)) throw Error();
      const b = result.brief;
      if (b) {
        // An approval applies only to the exact attachment reviewed on this screen.
        const response = await send({ action: 'preview', briefId: b.id, digest: b.digest });
        if (!response.ok) throw Error();
        const blob = await response.blob();
        if (blob.type !== 'image/webp' || !blob.size || blob.size > 5 * 1024 * 1024) throw Error();
        const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
        const digest = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
        if (signal.aborted) return;
        if (digest !== b.digest) throw Error();
        setPreview(blob);
        if (b.state !== 'assigned') setText('');
      }
      setData(result);
    } catch {
      // A lost response can follow a committed decision. Offer a fresh read only.
      if (!signal.aborted) setIssue(true);
    } finally {
      if (!signal.aborted) {
        active.current = null;
        setBusy(false);
      }
    }
  }, [orgId, inviteId, owner, request]);

  useEffect(() => {
    void refresh();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [refresh]);

  function decide(action: 'submit' | 'approve' | 'return') {
    if (busy || !brief || !loaded || issue) return;
    const revision = { briefId: brief.id, digest: brief.digest };
    if (action === 'submit') {
      if (!owner && brief.state === 'assigned' && plainText(text)) {
        void refresh({ action, ...revision, text: text.trim() });
      }
    } else if (owner && brief.state === 'submitted' && brief.text) {
      void refresh({ action, ...revision, expectedText: brief.text });
    }
  }

  return <div aria-busy={busy}>
    <div className={styles.row}>
      <p>{t('Each invitation allows one submission and one final decision. Approval does not schedule or publish a post.',
        'تتيح كل دعوة إرسالًا واحدًا وقرارًا نهائيًا واحدًا. لا تؤدي الموافقة إلى جدولة المنشور أو نشره.')}</p>
      <button type="button" data-testid="contribution-refresh" disabled={busy} onClick={() => refresh()}>
        {busy ? t('Loading…','جارٍ التحميل…') : t('Refresh assignment','تحديث المهمة')}
      </button>
    </div>
    {issue && <p role="alert" data-testid="contribution-error">
      {t('Could not verify this assignment. Check your access and refresh before continuing.',
        'تعذّر التحقّق من المهمة. تحقّق من صلاحياتك ثم حدّث المهمة قبل المتابعة.')}
    </p>}
    {data && !brief && (!owner
      ? <p>{t('The workspace owner has not assigned an image yet.','لم يحدّد مالك مساحة العمل صورة للمهمة بعد.')}</p>
      : !data.images.length
        ? <p>{t('Upload an image in this workspace to start an assignment.',
            'ارفع صورة في مساحة العمل هذه لبدء مهمة.')}</p>
        : <>
          <p>{t('The contributor will be able to see the selected private image. You cannot change it once shared.',
            'سيتمكّن المساهم من رؤية الصورة الخاصة المحدّدة. لا يمكن تغييرها بعد مشاركتها.')}</p>
          <label>{t('Workspace image','صورة من مساحة العمل')}
            <select data-testid="contribution-image-select" value={mediaId} onChange={e => setMediaId(e.target.value)}>
              <option value="">{t('Choose an image','اختر صورة')}</option>
              {data.images.map(image => <option key={image.id} value={image.id} dir="auto">
                {image.name} · {image.id.slice(-8)}
              </option>)}
            </select>
          </label>
          <button type="button" data-testid="contribution-assign"
            disabled={busy || !data.images.some(image => image.id === mediaId)}
            onClick={() => refresh({ action: 'assign', mediaId })}>
            {t('Share image and assign','مشاركة الصورة وإسناد المهمة')}
          </button>
        </>)}
    {brief && preview && <div data-testid="contribution-brief"
      data-id={brief.id} data-digest={brief.digest} data-state={brief.state}>
      <h4 className={styles.title}>{stages[brief.state]}</h4>
      <Attachment blob={preview} name={brief.imageName} onLoad={() => setLoaded(true)}
        onError={() => { setIssue(true); setLoaded(false); setPreview(undefined); setData(undefined); }} />
      {brief.text && <p dir="auto" className={styles.copy} data-testid="contribution-copy">{brief.text}</p>}
      {!owner && brief.state === 'assigned' && <>
        <label>{t('Plain text, up to 2,000 characters','نص عادي حتى ٢٠٠٠ حرف')}
          <textarea data-testid="contribution-text" dir="auto" rows={5} maxLength={2000}
            value={text} onChange={e => setText(e.target.value)} />
        </label>
        <p>{t('Review the image and text. Both are locked after submission.',
          'راجع الصورة والنص. لا يمكن تعديلهما بعد الإرسال.')}</p>
        <button type="button" data-testid="contribution-submit"
          disabled={!loaded || busy || !plainText(text)} onClick={() => decide('submit')}>
          {t('Submit for approval','إرسال للموافقة')}
        </button>
      </>}
      {owner && brief.state === 'submitted' && <div className={styles.row}>
        <button type="button" data-testid="contribution-approve" disabled={!loaded || busy}
          onClick={() => decide('approve')}>{t('Approve submission','الموافقة على المحتوى')}</button>
        <button type="button" data-testid="contribution-return" disabled={!loaded || busy}
          className={styles.revoke} onClick={() => decide('return')}>
          {t('Return without approval','إعادة دون موافقة')}
        </button>
      </div>}
    </div>}
  </div>;
}

function Attachment({ blob, name, onLoad, onError }: {
  blob: Blob; name: string; onLoad: () => void; onError: () => void;
}) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <figure>
    {src && <img data-testid="contribution-image" src={src} alt={name} onLoad={onLoad} onError={onError} />}
    <figcaption><bdi>{name}</bdi></figcaption>
  </figure>;
}
