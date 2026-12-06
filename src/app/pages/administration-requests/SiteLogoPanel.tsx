import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCmsRefreshGate, observeCmsForeground } from '../../services/cmsRefreshGate';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getTaxPayCmsPublicClient } from '../../services/taxpayCmsClient';
import { callOfficeCmsBridge, isVerifiedOfficeCmsPublisher } from '../../services/officeCmsBridge';
import { verifyPublicImage } from './verifyPublicImage';
import { SConfirmModal } from '../../components/modals/SConfirmModal';
import { Pencil, RefreshCcw, Save, UploadCloud } from 'lucide-react';
import { ImageCropDialog } from './ImageCropDialog';
import { IMAGE_FILE_ACCEPT, isSupportedImageType } from './imageCrop';
import fallbackLogo from '../../../assets/korbritto-brand-locked.svg';

type SiteLogoRecord = {
  id: 'primary'; image_path: string | null; image_width: number | null;
  image_height: number | null; version: number; updated_at: string;
};
type LogoFile = { file: File; width: number; height: number };
// Public logo metadata only; never cache Office identity or private banners.
const logoGates = new WeakMap<SupabaseClient, ReturnType<typeof createCmsRefreshGate<SiteLogoRecord>>>();
function logoGate(cms: SupabaseClient | null) {
  if (!cms) return createCmsRefreshGate<SiteLogoRecord>();
  let gate = logoGates.get(cms);
  if (!gate) { gate = createCmsRefreshGate<SiteLogoRecord>(); logoGates.set(cms, gate); }
  return gate;
}


function liveLogoUrl(cms: SupabaseClient, path: string | null) {
  return path ? cms.storage.from('taxpay-branding').getPublicUrl(path).data.publicUrl : fallbackLogo;
}

function LogoPreviewImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  return <img src={failed ? fallbackLogo : src} alt={alt} onError={() => setFailed(true)} />;
}

export function SiteLogoPanel({ cms, canPublish = false }: { cms: SupabaseClient | null; canPublish?: boolean }) {
  const publishInFlight = useRef(false);
  const [record, setRecord] = useState<SiteLogoRecord | null>(null);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<LogoFile | null>(null);
  const [cropSource, setCropSource] = useState<File | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(cms));
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [restoreRequested, setRestoreRequested] = useState(false);
  const readGate = useMemo(() => logoGate(cms), [cms]);

  const loadLogo = useCallback(async (mode: 'auto' | 'initial' | 'manual' | 'verify') => {
    if (!cms) { setLoading(false); return; }
    try {
      const data = await readGate.read(async () => {
        const { data, error } = await cms.from('taxpay_site_logo').select('*').eq('id', 'primary').single();
        if (error) throw error;
        return data as SiteLogoRecord;
      }, mode);
      if (data) { setLoadError(''); setRecord(previous => previous && previous.version > data.version ? previous : data); }
    } catch (error) {
      setLoadError((error as Error).message || 'Unable to load site logo.');
      throw error;
    } finally {
      setLoading(false);
    }
  }, [cms, readGate]);
  const refresh = useCallback(async () => { await loadLogo('manual'); }, [loadLogo]);

  useEffect(() => {
    void loadLogo('initial').catch(error => setMessage((error as Error).message));
  }, [readGate, loadLogo]);
  useEffect(() => {
    if (!cms) return;
    return observeCmsForeground(() => {
      if (editing || busy || publishInFlight.current) return;
      void loadLogo('auto').catch(() => {});
    });
  }, [cms, readGate, loadLogo, editing, busy]);

  useEffect(() => {
    if (!selected) { setPendingUrl(null); return; }
    const url = URL.createObjectURL(selected.file);
    setPendingUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selected]);

  function cancel() {
    setSelected(null);
    setCropSource(null);
    setEditing(false);
    setRestoreRequested(false);
    setMessage('');
  }

  function choose(file: File | null) {
    setMessage('');
    if (!file) return;
    setCropSource(file);
  }

  async function publish() {
    if (busy || !selected || publishInFlight.current) return;
    publishInFlight.current = true;
    try {
      if (!cms) { setMessage('Logo not published: content service is unavailable.'); return; }
      // Existing Office Auth is checked again on the server for EVERY write.
      if (!canPublish && !(await isVerifiedOfficeCmsPublisher())) {
        setMessage('Not published: this Office session has no active TaxPay publishing access. Your cropped logo is preserved.');
        return;
      }
      await save();
    } catch (error) {
      setMessage('Logo was not published. Your cropped image remains available: ' + (error as Error).message);
    } finally { publishInFlight.current = false; }
  }

  async function save() {
    if (busy || !selected || !cms || !record) return;
    if (!isSupportedImageType(selected.file)) {
      setMessage('Only PNG, JPG or JPEG files up to 5 MB are accepted.');
      return;
    }
    setBusy(true); setMessage('');
    let committed = false;
    try {
      const { logo: saved } = await callOfficeCmsBridge<{logo:SiteLogoRecord}>(
        'publish-logo', { expectedVersion: record.version }, { image: selected.file },
      );
      if (!saved || saved.version !== record.version + 1 || !saved.image_path ||
          saved.image_width !== selected.width || saved.image_height !== selected.height) {
        throw new Error('Server did not verify the exact uploaded logo and SQL version.');
      }
      committed = true;
      readGate.invalidate();
      const publicCms = getTaxPayCmsPublicClient();
      if (!publicCms) throw new Error('Public logo verification is not configured.');
      await verifyPublicImage(publicCms, 'taxpay-branding', saved.image_path);
      const { data: publicLogo, error: publicError } = await publicCms.from('taxpay_site_logo')
        .select('image_path,image_width,image_height,version').eq('id', 'primary').single();
      if (publicError || !publicLogo || publicLogo.image_path !== saved.image_path ||
          publicLogo.image_width !== selected.width || publicLogo.image_height !== selected.height ||
          publicLogo.version !== saved.version) {
        throw new Error('Public TaxPay logo does not match the committed SQL version.');
      }
      setRecord(saved);
      setSelected(null); setEditing(false);
      setMessage('Logo saved to SQL and verified in the public TaxPay logo feed.');
    } catch (error) {
      if (committed) void loadLogo('verify').catch(() => {});
      const detail = (error as Error).message;
      const conflictHint = !committed && /another session|version|PT409|409/i.test(detail)
        ? ' Your cropped logo is preserved. Use Refresh to load the latest saved version before publishing again.'
        : '';
      setMessage((committed ? 'Logo saved to SQL; public verification incomplete: ' : 'Logo not published: ') +
        detail + conflictHint);
    } finally { setBusy(false); }
  }

  async function restoreOriginal() {
    if (!cms || !record?.image_path || !canPublish || busy) return;
    setRestoreRequested(false); setBusy(true); setMessage('');
    let committed = false;
    try {
      const { logo: saved } = await callOfficeCmsBridge<{logo:SiteLogoRecord}>(
        'restore-logo', { expectedVersion: record.version },
      );
      if (!saved || saved.image_path !== null || saved.version !== record.version + 1) {
        throw new Error('Original logo was not restored to the expected version.');
      }
      committed = true;
      readGate.invalidate();
      const publicCms = getTaxPayCmsPublicClient();
      if (!publicCms) throw new Error('Public logo verification is not configured.');
      const { data: publicLogo, error: publicError } = await publicCms.from('taxpay_site_logo')
        .select('image_path,version').eq('id', 'primary').single();
      if (publicError || !publicLogo || publicLogo.image_path !== null ||
          publicLogo.version !== saved.version) throw new Error('Public restore read-back is incomplete.');
      setRecord(saved); setSelected(null); setEditing(false);
      setMessage('Original Korbritto logo restored and verified on public TaxPay.');
    } catch (error) {
      if (committed) void loadLogo('verify').catch(() => {});
      setMessage((committed ? 'Logo restored in SQL; public verification incomplete: ' : 'Logo not restored: ') +
        (error as Error).message);
    } finally { setBusy(false); }
  }

  const currentUrl = record && cms ? liveLogoUrl(cms, record.image_path) : fallbackLogo;
  const displayUrl = editing && pendingUrl ? pendingUrl : currentUrl;
  const dimensions = editing && selected
    ? `${selected.width} × ${selected.height} px (new)`
    : record?.image_path ? `${record.image_width ?? '—'} × ${record.image_height ?? '—'} px`
      : 'Current Korbritto brand (1469 × 496 px)';
  const messageTone = !message ? ''
    : /incomplete|no active TaxPay publishing access|another session|version|PT409|40001/i.test(message) ? ' cms-message--warning'
    : /^Logo saved to SQL and verified in the public TaxPay logo feed|^Original Korbritto logo restored and verified on public TaxPay/i.test(message) ? ' cms-message--success'
    : ' cms-message--error';

  return <section className="cms-panel cms-logo" aria-label="Site Logo">
    <div className="cms-panel__heading">
      <div><h2>Site Logo</h2><p>Preview the logo in the public header, footer, and taxpayer navigation.</p></div>
      <div className="cms-editor__header-actions">
        {record && <span className="cms-status">v{record.version}</span>}
        <button type="button" aria-label="Refresh site logo" title="Refresh" disabled={busy} onClick={() => {
          setMessage('');
          void refresh().catch(error => setMessage((error as Error).message));
        }}><RefreshCcw size={17} aria-hidden="true"/></button>
        {record && !editing && <button type="button" className="cms-edit-button" disabled={busy} onClick={() => { setEditing(true); setMessage(''); }}><Pencil size={16} aria-hidden="true"/> Edit logo</button>}
      </div>
    </div>
    {!cms ? <div className="cms-empty-state"><p>Content service configuration is unavailable.</p></div>
      : loading && !record ? <p role="status">Loading site logo…</p>
      : !record && loadError ? <div className="cms-empty-state">
          <p>Could not load the current TaxPay site logo.</p>
          <button type="button" className="cms-refresh-button" disabled={busy} onClick={() => {
            setLoading(true);
            setMessage('');
            void refresh().catch(error => setMessage((error as Error).message));
          }}><RefreshCcw size={15} aria-hidden="true"/> Retry</button>
        </div>
      : <>
      <div className="cms-logo__canvas">
        <h3>{editing && selected ? 'New logo preview (not yet published)' : 'Current TaxPay logo'}</h3>
        <div className="cms-logo__image"><LogoPreviewImage src={displayUrl} alt="Korbritto TaxPay logo preview" /></div>
        <p>Source image: {dimensions}</p>
        {record && !record.image_path && !(editing && selected) && <p>Showing the current Korbritto brand used by TaxPay when SQL has no uploaded logo.</p>}
      </div>
      <div className="cms-logo__placement-grid">
        <div className="cms-logo__placement"><h3>Desktop header</h3><div className="cms-logo__slot cms-logo__slot--desktop"><LogoPreviewImage src={displayUrl} alt="Desktop header logo preview" /></div><p>154 × 52 px slot</p></div>
        <div className="cms-logo__placement"><h3>Mobile header</h3><div className="cms-logo__slot cms-logo__slot--mobile"><LogoPreviewImage src={displayUrl} alt="Mobile header logo preview" /></div><p>122 × 42 px slot</p></div>
        <div className="cms-logo__placement"><h3>Public footer</h3><div className="cms-logo__slot cms-logo__slot--footer"><LogoPreviewImage src={displayUrl} alt="Public footer logo preview" /></div><p>120 × 40 px slot</p></div>
        <div className="cms-logo__placement"><h3>Taxpayer sidebar</h3><div className="cms-logo__slot cms-logo__slot--sidebar"><LogoPreviewImage src={displayUrl} alt="Taxpayer sidebar logo preview" /></div><p>164 × 58 px slot</p></div>
      </div>
      {editing && <>
        {!canPublish && <p role="status" className="cms-editor__note">
          Your logo is an unpublished preview until Publish to TaxPay confirms the saved image in SQL.
        </p>}
        <div className="cms-logo__upload-area">
          <label className="cms-upload-label"><UploadCloud size={16} aria-hidden="true"/> Upload / replace logo
            <input type="file" accept={IMAGE_FILE_ACCEPT} disabled={busy} onChange={event => {
              const file = event.target.files?.[0] || null;
              event.target.value = '';
              choose(file);
            }} />
          </label>
          <p>PNG, JPG or JPEG only · Crop to 1469 × 496 px · Max 5 MB. PNG preserves transparency. The current blue design remains until you save.</p>
        </div>
        <div className="cms-actions"><div className="cms-actions__main">
          <button type="button" className="cms-primary" disabled={busy || !selected} onClick={publish}><Save size={16} aria-hidden="true"/> {busy ? 'Publishing…' : 'Publish to TaxPay'}</button>
          {record?.image_path && <button type="button" disabled={busy || !canPublish} onClick={() => setRestoreRequested(true)}>Restore original logo</button>}
          <button type="button" disabled={busy} onClick={cancel}>Cancel</button>
        </div></div>
      </>}
    </>}
    {message && <p className={`cms-message${messageTone}`} role={messageTone === ' cms-message--error' ? 'alert' : 'status'}>{message}</p>}
    {restoreRequested && <SConfirmModal title="Restore original Korbritto logo"
      message="Restore the approved Korbritto logo across TaxPay? The current uploaded logo will be replaced."
      confirmLabel="Restore original logo" onClose={() => setRestoreRequested(false)}
      onConfirm={() => void restoreOriginal()} />}
    {cropSource && <ImageCropDialog file={cropSource} title="site logo" outputWidth={1469} outputHeight={496}
      onCancel={() => setCropSource(null)} onApply={file => {
        setSelected({ file, width: 1469, height: 496 });
        setCropSource(null);
      }} />}
  </section>;
}
