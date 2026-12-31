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
      <h2>{t('Workspace team','فريق مساحة العمل')}</h2>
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
      <p>{t('Contributors can see brands in the invited workspace. They cannot publish or manage billing.',
        'يستطيع المساهمون رؤية العلامات التجارية في مساحة العمل التي دُعوا إليها. لا يمكنهم النشر أو إدارة الفوترة.')}</p>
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
        </div>)}
      </div>
      {data.spaces.map(space => <TeamSpace key={space.id} space={space} ar={ar}
        address={data.address} busy={busy} change={refresh} />)}
    </>}
  </div>;
}

function TeamSpace({ space, ar, address, busy, change }: {
  space: Space; ar: boolean; address: string; busy: boolean;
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
    </div>)}
  </article>;
}
