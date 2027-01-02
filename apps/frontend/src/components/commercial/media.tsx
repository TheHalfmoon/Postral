'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './media.module.css';

const allowed = ['image/png', 'image/jpeg', 'image/webp'];
const maxBytes = 5 * 1024 * 1024;
const mediaUrl = '/commercial/media';
type Space = { id: string; name: string };
type Asset = {
  id: string;
  name: string;
  spaceId: string;
  mime: 'image/webp';
  size: number;
  width: number;
  height: number;
  createdAt: string;
};
type Props = { orgId: string; ar: boolean; spaces: Space[] };
type Action = 'upload' | 'preview' | 'download' | 'delete' | 'crop';
type Issue = 'file' | 'limit' | 'scope' | 'list' | 'upload' | 'read';

function validAsset(item: Asset, spaceId: string) {
  return (
    item?.spaceId === spaceId &&
    typeof item.id === 'string' &&
    !!item.id.trim() &&
    typeof item.name === 'string' &&
    !!item.name.trim() &&
    item.mime === 'image/webp' &&
    item.size <= maxBytes &&
    item.width <= 3072 &&
    item.height <= 3072 &&
    [item.size, item.width, item.height].every(
      (n) => Number.isSafeInteger(n) && n > 0
    ) &&
    typeof item.createdAt === 'string' &&
    Number.isFinite(Date.parse(item.createdAt))
  );
}

export function WorkspaceMedia({ orgId, spaces, ar }: Props) {
  const [selected, setSelected] = useState('');
  const spaceId = spaces.find((s) => s.id === selected)?.id;
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  return (
    <section className={styles.media}>
      <div className={styles.row}>
        <h2 id="workspace-images" tabIndex={-1}>{t('Workspace images', 'صور مساحة العمل')}</h2>
        <a href="/media">{t('Open media library', 'فتح مكتبة الوسائط')}</a>
      </div>
      <p>
        {t(
          'Choose a still PNG, JPEG or WebP up to 5 MiB and 16 megapixels. Keep your original. This workspace saves a WebP copy up to 3,072 pixels per side.',
          'اختر صورة ثابتة بصيغة PNG أو JPEG أو WebP بحد أقصى ٥ ميبيبايت و١٦ ميغابكسل. احتفظ بالأصل. تحفظ مساحة العمل نسخة WebP لا يتجاوز عرضها أو ارتفاعها ٣٠٧٢ بكسل.'
        )}
      </p>
      <label className={styles.workspace}>
        {t('Workspace for images', 'مساحة عمل الصور')}
        <select
          data-testid="media-workspace"
          value={spaceId ?? ''}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">{t('Choose a workspace', 'اختر مساحة عمل')}</option>
          {spaces.map((space) => (
            <option key={space.id} value={space.id}>
              {space.name}
            </option>
          ))}
        </select>
      </label>
      {spaceId && (
        <Files key={spaceId} orgId={orgId} spaceId={spaceId} ar={ar} />
      )}
    </section>
  );
}

function Files({
  orgId,
  spaceId,
  ar,
}: {
  orgId: string;
  spaceId: string;
  ar: boolean;
}) {
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const request = useFetch();
  const [files, setFiles] = useState<Asset[]>();
  const [version, setVersion] = useState(0);
  const [file, setFile] = useState<File>();
  const [saved, setSaved] = useState<{ name: string; duplicate: boolean }>();
  const [issue, setIssue] = useState<Issue>();
  const [busy, setBusy] = useState<Action>();
  const [preview, setPreview] = useState<{ id: string; url: string }>();
  const pending = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const errors: Record<Issue, string> = {
    file: t(
      'Choose a valid PNG, JPEG or WebP within the size and resolution limits.',
      'اختر صورة صالحة بصيغة PNG أو JPEG أو WebP ضمن حدود الحجم والدقة.'
    ),
    limit: t(
      'Your organization has reached its upload limit.',
      'بلغت مؤسستك حدّ الرفع المسموح به.'
    ),
    scope: t(
      'Check your organization and workspace access, then refresh.',
      'تحقّق من المؤسسة وصلاحيات مساحة العمل ثم حدّث القائمة.'
    ),
    list: t(
      'Could not load the images. Refresh the list to try again.',
      'تعذّر تحميل الصور. حدّث القائمة للمحاولة مجددًا.'
    ),
    upload: t(
      'Upload unconfirmed. Refresh the list before trying again.',
      'تعذّر تأكيد الرفع. حدّث القائمة قبل المحاولة مجددًا.'
    ),
    read: t(
      'Could not retrieve the saved image. Refresh the list and try again.',
      'تعذّر جلب الصورة المحفوظة. حدّث القائمة وحاول مجددًا.'
    ),
  };

  useEffect(() => {
    const read = new AbortController();
    setFiles(undefined);
    setIssue(undefined);
    setPreview(undefined);
    (async () => {
      const response = await request(
        mediaUrl + '?spaceId=' + encodeURIComponent(spaceId),
        {
          cache: 'no-store',
          signal: read.signal,
        }
      );
      if (!response.ok) throw Error();
      const data = await response.json();
      if (read.signal.aborted) return;
      const rows = data?.items;
      if (
        data?.orgId !== orgId ||
        !Array.isArray(rows) ||
        rows.length > 50 ||
        !rows.every((item) => validAsset(item, spaceId)) ||
        new Set(rows.map((item) => item.id)).size !== rows.length
      )
        throw Error();
      setFiles(rows);
    })().catch(() => {
      if (!read.signal.aborted) setIssue('list');
    });
    return () => read.abort();
  }, [orgId, spaceId, request, version]);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview]
  );

  function select(chosen?: File) {
    setSaved(undefined);
    if (
      chosen &&
      (!allowed.includes(chosen.type) || !chosen.size || chosen.size > maxBytes)
    ) {
      setIssue('file');
      setFile(undefined);
      if (input.current) input.current.value = '';
      return;
    }
    setIssue(undefined);
    setFile(chosen);
  }

  function clearScope() {
    setFiles(undefined);
    setFile(undefined);
    if (input.current) input.current.value = '';
    setPreview(undefined);
    setIssue('scope');
  }

  async function perform(action: Action, asset?: Asset) {
    if (pending.current || !files) return;
    const operation = new AbortController();
    pending.current = operation;
    setBusy(action);
    setIssue(undefined);
    setSaved(undefined);
    const options = { cache: 'no-store' as const, signal: operation.signal };
    try {
      if (action === 'upload' && file) {
        const body = new FormData();
        body.append('expectedOrg', orgId);
        body.append('spaceId', spaceId);
        body.append('file', file);
        const response = await request(mediaUrl, {
          ...options,
          method: 'POST',
          headers: { 'x-postral-action': 'media' },
          body,
        });
        if (operation.signal.aborted) return;
        if (response.status === 403 || response.status === 409) {
          clearScope();
          return;
        }
        if (
          response.status === 400 ||
          response.status === 413 ||
          response.status === 429
        ) {
          setIssue(response.status === 429 ? 'limit' : 'file');
          return;
        }
        if (response.status !== 201) throw Error();
        const result = await response.json();
        if (operation.signal.aborted) return;
        if (
          !validAsset(result, spaceId) ||
          typeof result.duplicate !== 'boolean'
        )
          throw Error();
        setSaved({ name: result.name, duplicate: result.duplicate });
        setFile(undefined);
        if (input.current) input.current.value = '';
        setVersion((v) => v + 1);
      } else if (action === 'delete' && asset) {
        const response = await request(
          mediaUrl + '/' + encodeURIComponent(asset.id) + '?spaceId=' + encodeURIComponent(spaceId),
          { ...options, method: 'DELETE', headers: { 'x-postral-action': 'media-delete' } }
        );
        if (operation.signal.aborted) return;
        if (response.status === 403 || response.status === 404 || response.status === 409) {
          clearScope();
          return;
        }
        if (response.status !== 200) throw Error();
        if (preview?.id === asset.id) setPreview(undefined);
        setVersion((v) => v + 1);
      } else if (action === 'crop' && asset) {
        const response = await request(
          mediaUrl + '/' + encodeURIComponent(asset.id) + '/crop',
          {
            ...options, method: 'POST',
            headers: { 'x-postral-action': 'media-crop', 'Content-Type': 'application/json' },
            body: JSON.stringify({ expectedOrg: orgId, spaceId, preset: 'square_1x1' }),
          }
        );
        if (operation.signal.aborted) return;
        if (response.status !== 201 && response.status !== 200) throw Error();
        setSaved({ name: asset.name + ' (1:1)', duplicate: false });
      } else if (asset) {
        const response = await request(
          mediaUrl + '/' + encodeURIComponent(asset.id),
          options
        );
        if (operation.signal.aborted) return;
        if (response.status === 403 || response.status === 404) {
          clearScope();
          return;
        }
        if (response.status !== 200) throw Error();
        const blob = await response.blob();
        if (operation.signal.aborted) return;
        if (blob.type !== asset.mime || blob.size !== asset.size) throw Error();
        const url = URL.createObjectURL(blob);
        if (action === 'preview') {
          setPreview({ id: asset.id, url });
        } else {
          const link = document.createElement('a');
          link.href = url;
          link.download = asset.name;
          try {
            link.click();
          } finally {
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }
        }
      }
    } catch {
      if (!operation.signal.aborted)
        setIssue(action === 'upload' ? 'upload' : 'read');
    } finally {
      pending.current = null;
      if (!operation.signal.aborted) setBusy(undefined);
    }
  }

  const loading = !files && !issue;
  return (
    <>
      <form
        className={styles.upload}
        onSubmit={(e) => {
          e.preventDefault();
          if (file) void perform('upload');
        }}
      >
        <label className={styles.picker}>
          <span>{t('Choose image', 'اختر صورة')}</span>
          <bdi>{file?.name || t('No image selected', 'لم تُحدّد صورة')}</bdi>
          <input
            ref={input}
            data-testid="media-file"
            type="file"
            accept={allowed.join(',')}
            disabled={!!busy || !files}
            aria-label={t('Choose image', 'اختر صورة')}
            onChange={(e) => select(e.target.files?.[0])}
          />
        </label>
        <button
          type="submit"
          data-testid="media-upload"
          disabled={!file || !!busy || !files}
        >
          {busy === 'upload'
            ? t('Uploading…', 'جارٍ الرفع…')
            : t('Upload image', 'رفع الصورة')}
        </button>
      </form>
      {issue && (
        <p role="alert" data-testid="media-error">
          {errors[issue]}
        </p>
      )}
      {saved && (
        <p role="status" className={styles.saved} data-testid="media-saved">
          {saved.duplicate
            ? t('Already saved', 'محفوظة مسبقًا')
            : t('Image saved', 'حُفظت الصورة')}{' '}
          · <bdi>{saved.name}</bdi>
        </p>
      )}
      <div className={styles.row}>
        <h3>{t('Recent images', 'أحدث الصور')}</h3>
        <button
          type="button"
          data-testid="media-refresh"
          disabled={!!busy || loading}
          className={styles.secondary}
          onClick={() => {
            setSaved(undefined);
            setVersion((v) => v + 1);
          }}
        >
          {t('Refresh images', 'تحديث الصور')}
        </button>
      </div>
      {loading && (
        <p role="status">{t('Loading images…', 'جارٍ تحميل الصور…')}</p>
      )}
      {files?.length === 0 && (
        <p>
          {t(
            'No images saved in this workspace.',
            'لا توجد صور محفوظة في مساحة العمل هذه.'
          )}
        </p>
      )}
      {files && (
        <ul className={styles.list} data-testid="media-list">
          {files.map((asset) => (
            <li
              key={asset.id}
              data-testid="media-item"
              data-media-id={asset.id}
            >
              <div className={styles.row}>
                <div>
                  <strong>
                    <bdi>{asset.name}</bdi>
                  </strong>
                  <div className={styles.details}>
                    <bdi dir="ltr">
                      {asset.width} × {asset.height}
                    </bdi>{' '}
                    · {asset.size.toLocaleString(ar ? 'ar' : 'en')}{' '}
                    {t('bytes', 'بايت')} ·{' '}
                    <time dateTime={asset.createdAt}>
                      {new Date(asset.createdAt).toLocaleDateString(
                        ar ? 'ar' : 'en',
                        { timeZone: 'UTC' }
                      )}
                    </time>
                  </div>
                </div>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    data-testid="media-preview"
                    disabled={!!busy}
                    aria-expanded={preview?.id === asset.id}
                    onClick={() =>
                      preview?.id === asset.id
                        ? setPreview(undefined)
                        : perform('preview', asset)
                    }
                  >
                    {preview?.id === asset.id
                      ? t('Hide preview', 'إخفاء المعاينة')
                      : t('Preview', 'معاينة')}
                  </button>
                  <button
                    type="button"
                    data-testid="media-download"
                    disabled={!!busy}
                    onClick={() => perform('download', asset)}
                  >
                    {t('Download WebP', 'تنزيل WebP')}
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    data-testid="media-crop"
                    disabled={!!busy}
                    onClick={() => perform('crop', asset)}
                  >
                    {t('Crop 1:1', 'قص ١:١')}
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    data-testid="media-delete"
                    disabled={!!busy}
                    onClick={() => perform('delete', asset)}
                  >
                    {t('Delete', 'حذف')}
                  </button>
                </div>
              </div>
              {preview?.id === asset.id && (
                <img
                  data-testid="media-image"
                  src={preview.url}
                  alt={asset.name}
                  width={asset.width}
                  height={asset.height}
                  onError={() => {
                    setPreview(undefined);
                    setIssue('read');
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
