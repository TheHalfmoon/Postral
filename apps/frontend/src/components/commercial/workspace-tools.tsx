'use client';

import React, { useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './console.module.css';

type Space = { id: string; name: string; brands: number };
type Props = { orgId: string; ar: boolean; spaces: Space[]; onCreated?: () => void };

export function WorkspaceTools({ orgId, ar, spaces, onCreated }: Props) {
  const request = useFetch();
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const [open, setOpen] = useState(false);
  const [spaceName, setSpaceName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [targetSpace, setTargetSpace] = useState(spaces[0]?.id ?? '');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<'billing' | 'publishing' | 'account' | 'privacy' | 'technical'>('technical');
  const [deviceLabel, setDeviceLabel] = useState('');
  const [platform, setPlatform] = useState<'desktop' | 'mobile_web' | 'self_hosted'>('desktop');
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function postAction(path: string, action: string, body: object, successText: string) {
    if (busy) return;
    setBusy(true);
    setError(false);
    setStatus(undefined);
    try {
      const res = await request('/commercial/' + path, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'x-postral-action': action },
        body: JSON.stringify({ ...body, expectedOrg: orgId }),
      });
      if (!res.ok) throw Error();
      setStatus(successText);
      onCreated?.();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className={styles.row}>
        <h2 id="workspace-tools" tabIndex={-1}>{t('Workspace & support tools', 'أدوات مساحات العمل والدعم')}</h2>
        <button
          type="button"
          data-testid="tools-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t('Hide tools', 'إخفاء الأدوات') : t('Manage brands, pairing & support', 'إدارة العلامات والاقتران والدعم')}
        </button>
      </div>
      {open && (
        <div data-testid="tools-panel">
          {error && <p role="alert" data-testid="tools-error">{t('Action refused. Check your plan limits and permissions.', 'رُفض الإجراء. تحقّق من حدود الخطة والصلاحيات.')}</p>}
          {status && <p role="status" data-testid="tools-status">{status}</p>}

          <form onSubmit={(e) => {
            e.preventDefault();
            if (spaceName.trim()) {
              void postAction('spaces', 'create-space', { name: spaceName.trim() }, t('Workspace created', 'أُنشئت مساحة العمل'));
              setSpaceName('');
            }
          }}>
            <label>
              {t('Additional workspace', 'مساحة عمل إضافية')}
              <input data-testid="new-space-name" maxLength={80} value={spaceName} onChange={(e) => setSpaceName(e.target.value)} />
            </label>
            <button type="submit" data-testid="new-space-submit" disabled={busy || !spaceName.trim()}>
              {t('Add workspace', 'إضافة مساحة عمل')}
            </button>
          </form>

          {spaces.length > 0 && (
            <form onSubmit={(e) => {
              e.preventDefault();
              const sid = targetSpace || spaces[0]?.id;
              if (sid && brandName.trim()) {
                void postAction('brands', 'create-brand', { spaceId: sid, name: brandName.trim() }, t('Brand added', 'أُضيفت العلامة التجارية'));
                setBrandName('');
              }
            }}>
              <label>
                {t('Workspace for brand', 'مساحة العمل للعلامة')}
                <select value={targetSpace || spaces[0]?.id} onChange={(e) => setTargetSpace(e.target.value)}>
                  {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label>
                {t('New brand name', 'اسم العلامة الجديدة')}
                <input data-testid="new-brand-name" maxLength={80} value={brandName} onChange={(e) => setBrandName(e.target.value)} />
              </label>
              <button type="submit" data-testid="new-brand-submit" disabled={busy || !brandName.trim()}>
                {t('Add brand', 'إضافة علامة')}
              </button>
            </form>
          )}

          <form onSubmit={(e) => {
            e.preventDefault();
            if (ticketSubject.trim().length >= 3) {
              void postAction('support/tickets', 'support-ticket', { category: ticketCategory, subject: ticketSubject.trim(), redactedRef: '' }, t('Support request recorded', 'سُجّل طلب الدعم'));
              setTicketSubject('');
            }
          }}>
            <label>
              {t('Support category', 'فئة الدعم')}
              <select value={ticketCategory} onChange={(e) => setTicketCategory(e.target.value as typeof ticketCategory)}>
                <option value="technical">{t('Technical', 'تقني')}</option>
                <option value="publishing">{t('Publishing', 'النشر')}</option>
                <option value="billing">{t('Billing', 'الفوترة')}</option>
                <option value="account">{t('Account', 'الحساب')}</option>
                <option value="privacy">{t('Privacy', 'الخصوصية')}</option>
              </select>
            </label>
            <label>
              {t('Support request subject', 'موضوع طلب الدعم')}
              <input data-testid="support-subject" maxLength={120} value={ticketSubject} onChange={(e) => setTicketSubject(e.target.value)} />
            </label>
            <button type="submit" data-testid="support-submit" disabled={busy || ticketSubject.trim().length < 3}>
              {t('Open support request', 'فتح طلب دعم')}
            </button>
          </form>

          <form onSubmit={(e) => {
            e.preventDefault();
            if (deviceLabel.trim()) {
              void postAction('pairings', 'client-pairing', { deviceLabel: deviceLabel.trim(), platform, schedulerAuthority: 'cloud' }, t('Client pairing created', 'أُنشئ اقتران العميل'));
              setDeviceLabel('');
            }
          }}>
            <label>
              {t('Client platform', 'منصة العميل')}
              <select value={platform} onChange={(e) => setPlatform(e.target.value as typeof platform)}>
                <option value="desktop">{t('Desktop', 'سطح المكتب')}</option>
                <option value="mobile_web">{t('Mobile browser', 'متصفح الهاتف')}</option>
                <option value="self_hosted">{t('Self-hosted', 'استضافة ذاتية')}</option>
              </select>
            </label>
            <label>
              {t('Device label', 'اسم الجهاز')}
              <input data-testid="pairing-label" maxLength={64} value={deviceLabel} onChange={(e) => setDeviceLabel(e.target.value)} />
            </label>
            <button type="submit" data-testid="pairing-submit" disabled={busy || !deviceLabel.trim()}>
              {t('Pair client', 'اقتران عميل')}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
