import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCmsRefreshGate, observeCmsForeground } from '../../services/cmsRefreshGate';
import { getTaxPayCmsClient, getTaxPayCmsPublicClient } from '../../services/taxpayCmsClient';
import { callOfficeCmsBridge, getOfficeCmsAuthClient, isVerifiedOfficeCmsPublisher } from '../../services/officeCmsBridge';
import { Eye, ImagePlus, Pencil, Plus, RefreshCcw, Save, Trash2, UploadCloud } from 'lucide-react';
import '../../../styles/content-management.css';
import { AppModal } from '../../components/modals/AppModal';
import { BannerFullPreview } from './BannerFullPreview';
import { analyzeCroppedBanner, EMPTY_PALETTE, FALLBACK_PALETTE, PALETTE_KEYS, validateBannerPalette, type BannerPalette } from './bannerPalette';
import { SiteLogoPanel } from './SiteLogoPanel';
import { PublicIssueReportsPanel, usePublicReportCopy } from './PublicIssueReportsPanel';
import { ImageCropDialog } from './ImageCropDialog';
import { IMAGE_FILE_ACCEPT, MAX_IMAGE_BYTES } from './imageCrop';
import { verifyPublicImage } from './verifyPublicImage';
import { useImagePreview } from './useImagePreview';
import { SConfirmModal } from '../../components/modals/SConfirmModal';

type Banner = BannerPalette & {
  id: string; service_code: string | null; sort_order: number; published: boolean;
  heading_en: string; heading_bn: string; description_en: string; description_bn: string;
  mobile_heading_en: string; mobile_heading_bn: string;
  mobile_description_en: string; mobile_description_bn: string;
  action_en: string; action_bn: string;
  desktop_image_path: string | null; mobile_image_path: string | null;
  version: number; updated_at: string; updated_by: string | null;
};
type TextKey = 'heading_en' | 'heading_bn' | 'description_en' | 'description_bn' |
  'mobile_heading_en' | 'mobile_heading_bn' | 'mobile_description_en' | 'mobile_description_bn' |
  'action_en' | 'action_bn';

const cms = getTaxPayCmsClient();

const fields: { key: TextKey; label: string; max?: number }[] = [
  { key: 'heading_en', label: 'Desktop heading · English' },
  { key: 'heading_bn', label: 'Desktop heading · বাংলা' },
  { key: 'description_en', label: 'Desktop subheading · English' },
  { key: 'description_bn', label: 'Desktop subheading · বাংলা' },
  { key: 'mobile_heading_en', label: 'Mobile heading · English', max: 24 },
  { key: 'mobile_heading_bn', label: 'Mobile heading · বাংলা', max: 24 },
  { key: 'mobile_description_en', label: 'Mobile subheading · English', max: 34 },
  { key: 'mobile_description_bn', label: 'Mobile subheading · বাংলা', max: 34 },
  { key: 'action_en', label: 'Button · English' },
  { key: 'action_bn', label: 'Button · বাংলা' },
];
const bannerCategories = [
  { value: '', label: 'Main banner' },
  { value: 'TAX_WITH_RETURN', label: 'Tax with Return' },
  { value: 'ADVANCE_TAX', label: 'Advance Income Tax' },
  { value: 'SOURCE_TAX_DEPOSIT', label: 'Source Tax Deposit' },
  { value: 'TRAVEL_TAX', label: 'Travel Tax' },
];
const fieldGroups: { title: string; keys: TextKey[] }[] = [
  { title: 'Desktop content', keys: ['heading_en', 'heading_bn', 'description_en', 'description_bn'] },
  { title: 'Mobile content', keys: ['mobile_heading_en', 'mobile_heading_bn', 'mobile_description_en', 'mobile_description_bn'] },
  { title: 'Button label', keys: ['action_en', 'action_bn'] },
];

function imageUrl(path: string | null) {
  return path?.startsWith('blob:') ? path : path && cms ? cms.storage.from('taxpay-banners').getPublicUrl(path).data.publicUrl : null;
}

const originalImages: Record<string, string> = {
  intro: 'taxpay-hero-intro-v9.webp',
  return: 'taxpay-hero-return-v9.webp',
  advance: 'taxpay-hero-advance-v9.webp',
  withholding: 'taxpay-hero-withholding-v9.webp',
  travel: 'taxpay-hero-travel-v9.webp',
};
const bannerImageByService: Record<string, string> = {
  TAX_WITH_RETURN: 'return', ADVANCE_TAX: 'advance',
  SOURCE_TAX_DEPOSIT: 'withholding', TRAVEL_TAX: 'travel',
};
function defaultBannerImageId(serviceCode: string | null) {
  return serviceCode ? (bannerImageByService[serviceCode] || 'intro') : 'intro';
}
function originalImageUrl(id: string) {
  return originalImages[id] ? `https://raw.githubusercontent.com/shihab-tech04/nbr-taxpay/main/src/assets/${originalImages[id]}` : null;
}
function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error || 'Unknown error');
}
function isBannerVersionConflict(error: unknown) {
  return /BANNER_VERSION_CONFLICT|\bPT409\b|\bSQLSTATE\s*[:=]?\s*40001\b|\b409\b/i.test(errorMessage(error));
}

export function ContentManagementPage() {
  const {copy:publicReportCopy}=usePublicReportCopy();
  const [tab, setTab] = useState<'banners' | 'logo' | 'reports'>('banners');
  const [banners, setBanners] = useState<Banner[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Banner | null>(null);
  const [newDraft, setNewDraft] = useState<Banner | null>(null);
  const [desiredPosition, setDesiredPosition] = useState(1);
  const [editing, setEditing] = useState(false);
  const [desktopFile, setDesktopFile] = useState<File | null>(null);
  const [mobileFile, setMobileFile] = useState<File | null>(null);
  const [cropTask, setCropTask] = useState<{ device: 'desktop' | 'mobile'; file: File } | null>(null);
  const desktopPreview = useImagePreview(desktopFile);
  const mobilePreview = useImagePreview(mobileFile);
  const [busy, setBusy] = useState(false);
  const [initialLoading, setInitialLoading] = useState(Boolean(cms));
  const [loadError, setLoadError] = useState('');
  const [validationAttempted, setValidationAttempted] = useState(false);
  const mutationInFlight = useRef(false);
  const [versionConflict, setVersionConflict] = useState<{ bannerId: string; latestVersion: number | null } | null>(null);
  const [message, setMessage] = useState('');
  const [authState, setAuthState] = useState<'checking' | 'signed-out' | 'denied' | 'authorized'>('checking');
  const [authUid, setAuthUid] = useState<string | null>(null);
  const [deleteRequested, setDeleteRequested] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLanguage, setPreviewLanguage] = useState<'en' | 'bn'>('en');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [analyzingPalette, setAnalyzingPalette] = useState(false);
  const readScope = `${authState}:${authUid || ''}`;
  const currentReadScope = useRef(readScope);
  currentReadScope.current = readScope;
  const readGate = useMemo(() => createCmsRefreshGate<Banner[]>(), [readScope]);

  const refreshSession = useCallback(async () => {
    // No TaxPay administrator sign-in. Server checks Office Auth independently.
    const allowed = await isVerifiedOfficeCmsPublisher();
    const { data: { session }, error } = await getOfficeCmsAuthClient().auth.getSession();
    if (error) throw error;
    const id = allowed ? (session?.user.id || null) : null;
    setAuthUid(id);
    setAuthState(id ? 'authorized' : session ? 'denied' : 'signed-out');
    return id;
  }, []);

  useEffect(() => {
    let active = true;
    let checking = false;
    let again = false;
    let lastToken: string | undefined;
    const update = async () => {
      if (!active) return;
      if (checking) { again = true; return; }
      checking = true;
      try { await refreshSession(); }
      catch (error) {
        if (active) { setAuthUid(null); setAuthState('denied'); setMessage((error as Error).message); }
      } finally {
        checking = false;
        if (again) { again = false; void update(); }
      }
    };
    update();
    const { data: { subscription } } = getOfficeCmsAuthClient().auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') { lastToken = session?.access_token; return; }
      if (event === 'SIGNED_IN' && session?.access_token && session.access_token === lastToken) return;
      lastToken = session?.access_token;
      queueMicrotask(() => { void update(); });
    });
    return () => { active = false; subscription?.unsubscribe(); };
  }, [refreshSession]);

  const loadBanners = async (options: { preserveEditorSelection?: boolean } = {}): Promise<Banner[]> => {
    if (!cms) { setBanners([]); setSelectedId(null); setInitialLoading(false); return []; }
    setLoadError('');
    try {
      let next: Banner[];
      if (authState === 'authorized') {
        const result = await callOfficeCmsBridge<{banners:Banner[]}>('list-banners');
        next = result.banners;
      } else {
        const { data, error } = await cms.from('taxpay_site_banners').select('*').order('sort_order').order('id');
        if (error) throw error;
        next = (data || []) as Banner[];
      }
      if (currentReadScope.current !== readScope) return next;
      setBanners(next);
      if (!options.preserveEditorSelection) {
        setSelectedId(id => id && (next.some(row => row.id === id) || newDraft?.id === id) ? id : next[0]?.id || null);
      }
      return next;
    } catch (error) {
      if (currentReadScope.current === readScope) setLoadError(errorMessage(error));
      throw error;
    } finally {
      if (currentReadScope.current === readScope) setInitialLoading(false);
    }
  };
  const refresh = async (options: { preserveEditorSelection?: boolean } = {}): Promise<Banner[]> =>
    (await readGate.read(() => loadBanners(options), 'verify'))!;

  async function noteVersionConflict(bannerId: string) {
    setVersionConflict({ bannerId, latestVersion: null });
    try {
      const currentRows = await refresh({ preserveEditorSelection: true });
      const latest = currentRows.find(row => row.id === bannerId);
      const latestVersion = typeof latest?.version === 'number' ? latest.version : null;
      setVersionConflict({ bannerId, latestVersion });
      setMessage(latest
        ? `This banner changed in TaxPay while you were editing. The latest saved version is v${latestVersion}. Your unsaved text and cropped images are preserved. Use Refresh to load that version before publishing.`
        : 'This banner changed in TaxPay while you were editing and is no longer in the current list. Your unsaved text and cropped images are preserved. Use Refresh to review the latest list before continuing.');
    } catch (error) {
      setMessage(`This banner changed in TaxPay while you were editing. Your unsaved text and cropped images are preserved, but the latest saved version could not be loaded. Use Refresh to try again before publishing. ${errorMessage(error)}`);
    }
  }

  async function refreshEditor() {
    if (busy || mutationInFlight.current) return;
    if (editing && !window.confirm('Discard unsaved banner changes and refresh?')) return;
    setBusy(true);
    try {
      const currentRows = await refresh({ preserveEditorSelection: true });
      const targetId = currentRows.some(row => row.id === selectedId) ? selectedId : currentRows[0]?.id || null;
      const targetIndex = currentRows.findIndex(row => row.id === targetId);
      setNewDraft(null);
      setSelectedId(targetId);
      setDraft(targetIndex >= 0 ? currentRows[targetIndex] : null);
      setDesiredPosition(targetIndex >= 0 ? Math.max(1, targetIndex + 1) : 1);
      setDesktopFile(null);
      setMobileFile(null);
      setCropTask(null);
      setEditing(false);
      setValidationAttempted(false);
      setVersionConflict(null);
      setPreviewOpen(false);
      setMessage('');
    } catch (error) {
      setMessage(`Refresh not completed. Your unsaved edits and cropped images remain here: ${errorMessage(error)}`);
    } finally { setBusy(false); }
  }

  useEffect(() => {
    // The public SQL policy permits reading published banners without
    // administrator credentials. Never blank the entire CMS for Office users.
    // RLS still restricts unpublished records and all writes to verified admins.
    if (authState === 'checking' || tab !== 'banners') return;
    void readGate.read(() => loadBanners(), 'auto').catch(err => setMessage((err as Error).message));
  }, [readScope, tab]);

  useEffect(() => {
    if (!cms || authState === 'checking' || tab !== 'banners') return;
    const sync = () => {
      // Preserve in-progress edits. Versioned SQL saves reject stale drafts.
      if (editing || busy || mutationInFlight.current) return;
      void readGate.read(() => loadBanners(), 'auto').catch(error => setMessage((error as Error).message));
    };
    return observeCmsForeground(sync);
  }, [readScope, tab, editing, busy]);

  useEffect(() => {
    // A delayed SQL read, role refresh or reconnect can replace the rows
    // while the user is editing. Never silently close the editor or discard
    // an unsaved draft unless the selected record actually changes.
    if (editing && draft?.id === selectedId) return;
    const index = banners.findIndex(row => row.id === selectedId);
    if (newDraft && newDraft.id === selectedId) {
      setDraft(newDraft);
      setDesiredPosition(banners.length + 1);
      setEditing(true);
    } else {
      setDraft(index >= 0 ? banners[index] : null);
      setDesiredPosition(Math.max(1, index + 1));
      setEditing(false);
    }
    setDesktopFile(null);
    setMobileFile(null);
    setCropTask(null);
  }, [banners, selectedId, newDraft, editing, draft?.id]);

  function addBanner() {
    const id = `banner_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const blank: Banner = {
      id, service_code: null, sort_order: banners.length, published: false,
      heading_en: '', heading_bn: '', description_en: '', description_bn: '',
      mobile_heading_en: '', mobile_heading_bn: '',
      mobile_description_en: '', mobile_description_bn: '', action_en: '', action_bn: '',
      desktop_image_path: null, mobile_image_path: null, ...EMPTY_PALETTE, version: 1,
      updated_at: new Date().toISOString(), updated_by: null,
    };
    setNewDraft(blank);
    setSelectedId(id);
    setValidationAttempted(false);
    setVersionConflict(null);
    setMessage('');
  }

  function update(key: TextKey, value: string) {
    setDraft(current => current ? { ...current, [key]: value } : null);
  }

  async function publish() {
    if (!draft || busy || analyzingPalette || mutationInFlight.current || versionConflict?.bannerId === draft.id) return;
    const paletteError = validateBannerPalette(draft);
    if (paletteError) {
      setValidationAttempted(true);
      setMessage('Not published: ' + paletteError);
      const invalidHexKey = PALETTE_KEYS.find(k => typeof draft[k] !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(draft[k] || '')) ?? PALETTE_KEYS[0];
      document.getElementById(`cms-palette-${invalidHexKey}`)?.focus();
      return;
    }
    const invalidField = fields.find(field => !draft[field.key].trim() ||
        (field.max && Array.from(draft[field.key]).length > field.max));
    if (invalidField) {
      setValidationAttempted(true);
      setMessage('Complete English and Bangla fields within the mobile character limits.');
      document.getElementById(`cms-${invalidField.key}`)?.focus();
      return;
    }
    // One click attempts the existing verified Office CMS session directly.
    // Never open a second login or clear the Office workspace or cropped files.
    mutationInFlight.current = true;
    setBusy(true);
    try {
      let publisherUid: string | null = null;
      try { publisherUid = await refreshSession(); }
      catch (error) {
        setMessage('Publishing check failed; your draft remains here: ' + errorMessage(error));
        return;
      }
      if (!publisherUid) {
        setMessage('Not published: this Office session has no verified TaxPay publishing access. Your uploaded images and edits are preserved.');
        return;
      }
      await save(publisherUid);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  }

  function cancelEdit() {
    setVersionConflict(null);
    setValidationAttempted(false);
    if (newDraft && newDraft.id === selectedId) {
      setNewDraft(null);
      setSelectedId(banners[0]?.id || null);
      setMessage('');
      return;
    }
    setDraft(banners.find(row => row.id === selectedId) || null);
    setDesiredPosition(Math.max(1, banners.findIndex(row => row.id === selectedId) + 1));
    setDesktopFile(null);
    setMobileFile(null);
    setCropTask(null);
    setPreviewOpen(false);
    setEditing(false);
    setMessage('');
  }

  async function save(publisherUid: string) {
    if (!cms || !draft || !publisherUid || !mutationInFlight.current || analyzingPalette || versionConflict?.bannerId === draft.id) return;
    const paletteError = validateBannerPalette(draft);
    if (paletteError) {
      setValidationAttempted(true);
      setMessage('Save not completed: ' + paletteError);
      const invalidHexKey = PALETTE_KEYS.find(k => typeof draft[k] !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(draft[k] || '')) ?? PALETTE_KEYS[0];
      document.getElementById(`cms-palette-${invalidHexKey}`)?.focus();
      return;
    }
    const invalidField = fields.find(field => !draft[field.key].trim() || (field.max && Array.from(draft[field.key]).length > field.max));
    if (invalidField) {
      setValidationAttempted(true);
      setMessage('Complete English and Bangla fields within the mobile character limits.');
      document.getElementById(`cms-${invalidField.key}`)?.focus();
      return;
    }
    setBusy(true); setMessage('');
    let committed = false;
    let committedRow: Banner | null = null;
    try {
      const isNew = newDraft?.id === draft.id;
      const payload = {
        id:draft.id, service_code:draft.service_code,
        heading_en:draft.heading_en, heading_bn:draft.heading_bn,
        description_en:draft.description_en, description_bn:draft.description_bn,
        mobile_heading_en:draft.mobile_heading_en, mobile_heading_bn:draft.mobile_heading_bn,
        mobile_description_en:draft.mobile_description_en, mobile_description_bn:draft.mobile_description_bn,
        action_en:draft.action_en, action_bn:draft.action_bn,
        desktop_image_path:draft.desktop_image_path, mobile_image_path:draft.mobile_image_path,
        background_color:draft.background_color, heading_color:draft.heading_color,
        body_color:draft.body_color, outline_color:draft.outline_color,
        published:draft.published,
      };
      const { banner:saved } = await callOfficeCmsBridge<{banner:Banner}>(
        'publish-banner', {
          banner:JSON.stringify(payload), expectedVersion:isNew?undefined:draft.version,
          position:desiredPosition,
        }, { desktop:desktopFile, mobile:mobileFile },
      );
      committed = true;
      committedRow = saved;
      const matchesPayload = (value: Banner | null): value is Banner => !!value &&
        Object.entries(payload).every(([key, expected]) =>
          (key==='desktop_image_path' && desktopFile) || (key==='mobile_image_path' && mobileFile)
            ? true : value[key as keyof Banner]===expected);
      if (!matchesPayload(saved) || (!isNew && saved.version<=draft.version)) {
        throw new Error('SQL returned an unexpected banner. Refresh to verify before editing again.');
      }
      const persisted = (await refresh()).find(row=>row.id===draft.id) || null;
      if (!matchesPayload(persisted) || persisted.version!==saved.version ||
          persisted.sort_order!==desiredPosition-1 ||
          persisted.desktop_image_path!==saved.desktop_image_path ||
          persisted.mobile_image_path!==saved.mobile_image_path) {
        throw new Error('SQL read-back did not match the published banner. Refresh to verify.');
      }
      const publicCms=getTaxPayCmsPublicClient();
      if(!publicCms) throw new Error('Public TaxPay verification is not configured.');
      const { data: publicRows, error: publicError } = await publicCms.from('taxpay_site_banners')
        .select('*').eq('published',true).order('sort_order',{ascending:true});
      if(publicError) throw new Error('Public TaxPay read-back failed: '+publicError.message);
      const publicRow=(publicRows||[]).find(row=>row.id===draft.id)||null;
      if (draft.published
        ? !matchesPayload(publicRow as Banner | null) || publicRow?.version!==persisted.version ||
          publicRow?.sort_order!==persisted.sort_order ||
          publicRow?.desktop_image_path!==saved.desktop_image_path ||
          publicRow?.mobile_image_path!==saved.mobile_image_path
        : publicRow!==null) {
        throw new Error('Public TaxPay visibility does not match the committed SQL banner.');
      }
      if (draft.published) {
        for(const path of new Set([saved.desktop_image_path,saved.mobile_image_path].filter((p):p is string=>!!p)))
          await verifyPublicImage(publicCms,'taxpay-banners',path);
      }
      setNewDraft(null); setEditing(false); setValidationAttempted(false); setDesktopFile(null); setMobileFile(null); setPreviewOpen(false);
      const uploadedImageCount = [saved.desktop_image_path, saved.mobile_image_path]
        .filter((path): path is string => !!path).length;
      const colorsVerified = !!saved.background_color && !!saved.heading_color && !!saved.body_color && !!saved.outline_color;
      setMessage((!draft.published
        ? 'Saved to SQL; banner remains unpublished.'
        : uploadedImageCount === 2
          ? 'Saved to SQL; public TaxPay text and desktop/mobile images verified.'
          : uploadedImageCount === 1
            ? 'Saved to SQL; public TaxPay text and the uploaded image verified. The other slot still uses the approved artwork fallback.'
            : 'Saved to SQL; public TaxPay text verified. Both image slots still use the approved artwork fallback.') +
          (colorsVerified ? ' Published colors verified in SQL.' : ''));
    } catch(error) {
      if(committedRow?.id) {
        setDraft(committedRow); setSelectedId(committedRow.id);
        setDesiredPosition(committedRow.sort_order+1); setNewDraft(null);
      }
      if (!committed && isBannerVersionConflict(error)) {
        await noteVersionConflict(draft.id);
        return;
      }
      setMessage((committed?'Saved in SQL, public verification incomplete: ':'Save not completed: ')+errorMessage(error));
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!cms || !draft || !authUid || busy || mutationInFlight.current || versionConflict?.bannerId === draft.id || banners.length <= 1 || draft.id === 'intro') return;
    mutationInFlight.current = true;
    setBusy(true); setMessage('');
    let removed = false;
    try {
      const { removed: confirmed } = await callOfficeCmsBridge<{removed:string}>(
        'delete-banner', { bannerId:draft.id,expectedVersion:draft.version },
      );
      if (confirmed!==draft.id) throw new Error('Banner deletion was not confirmed.');
      removed = true;
      setNewDraft(null); setEditing(false);
      const remaining=await refresh();
      if(remaining.some(row=>row.id===draft.id)) throw new Error('Deleted banner remains in Office read-back.');
      const publicCms=getTaxPayCmsPublicClient();
      if(!publicCms) throw new Error('Public TaxPay read-back is not configured.');
      const { data:publicRow,error:publicError }=await publicCms.from('taxpay_site_banners')
        .select('id').eq('published',true).eq('id',draft.id).maybeSingle();
      if(publicError||publicRow) throw new Error('Public TaxPay still shows the removed banner.');
      setMessage('Banner deletion verified in Office SQL and public TaxPay.');
    } catch(error) {
      if (!removed && isBannerVersionConflict(error)) {
        await noteVersionConflict(draft.id);
        return;
      }
      setMessage((removed?'Banner deleted from SQL, but public verification failed: ':'Delete not completed: ')+errorMessage(error));
    } finally { mutationInFlight.current = false; setBusy(false); }
  }
  async function reAnalyzePublishedImage() {
    if (!draft || busy || analyzingPalette) return;
    const path = draft.desktop_image_path || draft.mobile_image_path;
    const src = imageUrl(path);
    if (!src) { setMessage('No published image is available to analyze. Upload an image first.'); return; }
    const bannerId = draft.id;
    setAnalyzingPalette(true);
    setMessage('');
    try {
      // Read the PUBLIC, already published image without credentials or writes.
      // This does not replace the image or publish colors until Save/Publish.
      const response = await fetch(src, { mode: 'cors' });
      if (!response.ok) throw new Error('Published artwork could not be loaded');
      const bytes = await response.blob();
      if (!bytes.type.startsWith('image/')) throw new Error('Published file is not an image');
      const file = new File([bytes], 'existing-banner-artwork', {type:bytes.type});
      const palette = await analyzeCroppedBanner(file);
      setDraft(current => current?.id===bannerId?{...current,...palette}:current);
      setPreviewDevice('desktop');
      setPreviewOpen(true);
      setMessage('Existing artwork re-analyzed. Review the colors and publish only when ready.');
    } catch(error) {
      setMessage('Cannot re-analyze this published image: '+(error as Error).message+'. Existing colors were not changed.');
    } finally { setAnalyzingPalette(false); }
  }
  const isNewBanner = !!draft && newDraft?.id === draft.id;
  const savedBanner = draft ? banners.find(row => row.id === draft.id) || null : null;
  const savedBannerIndex = savedBanner ? banners.findIndex(row => row.id === savedBanner.id) : -1;
  const isDirty = Boolean(editing && draft && (
    isNewBanner || desktopFile || mobileFile ||
    (savedBanner && (
      desiredPosition !== Math.max(1, savedBannerIndex + 1) ||
      draft.service_code !== savedBanner.service_code ||
      draft.published !== savedBanner.published ||
      (draft.desktop_image_path || null) !== (savedBanner.desktop_image_path || null) ||
      (draft.mobile_image_path || null) !== (savedBanner.mobile_image_path || null) ||
      PALETTE_KEYS.some(key => (draft[key] || null) !== (savedBanner[key] || null)) ||
      fields.some(field => draft[field.key] !== savedBanner[field.key])
    ))
  ));

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const hasImagePalette = !!draft && PALETTE_KEYS.every(key => typeof draft[key] === 'string');
  const previewImage = draft ? (previewDevice === 'desktop'
    ? (desktopPreview || imageUrl(draft.desktop_image_path) || originalImageUrl(defaultBannerImageId(draft.service_code)))
    : (mobilePreview || imageUrl(draft.mobile_image_path) || desktopPreview ||
      imageUrl(draft.desktop_image_path) || originalImageUrl(defaultBannerImageId(draft.service_code)))) : null;
  const publishedCount = banners.filter(row => row.published).length;
  const messageTone = !message ? ''
    : /public verification (incomplete|failed)|changed in TaxPay|no verified TaxPay publishing access|Refresh not completed|Color analysis was unavailable/i.test(message) ? ' cms-message--warning'
    : /Cropped image analyzed|Existing artwork re-analyzed/i.test(message) ? ''
    : /^Saved to SQL;|^Banner deletion verified in Office SQL/i.test(message) ? ' cms-message--success'
    : ' cms-message--error';

  const canReviewReports = authState === 'authorized' && !!authUid;
  const tabs = [
    { id: 'banners', label: 'Banner' },
    { id: 'logo', label: 'Site Logo' },
    ...(canReviewReports ? [{ id: 'reports' as const, label: publicReportCopy.title }] : []),
  ] as const;

  function handleTabKeyDown(currentTab: typeof tab, event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const index = tabs.findIndex(item => item.id === currentTab);
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const nextTab = tabs[(index + offset + tabs.length) % tabs.length].id;
    setTab(nextTab);
    document.getElementById(`cms-tab-${nextTab}`)?.focus();
  }

  return <main className="cms-page">
    <header className="cms-page__heading">
      <div><h1>Content Management</h1><p>Manage TaxPay banner images, order and bilingual content.</p></div>
      <div className="cms-editor__header-actions">
        <button type="button" className="cms-refresh-button" onClick={() => {
          void refreshEditor();
        }} disabled={busy}><RefreshCcw size={15} aria-hidden="true" /> Refresh</button>
      </div>
    </header>
    {(authState === 'checking' || initialLoading) && !banners.length && !loadError && <p role="status">Loading TaxPay content…</p>}
    {authState !== 'authorized' && authState !== 'checking' && <p className="cms-editor__note" role="status">You can edit and preview content here. Changes are published only when this Office session has existing publishing access.</p>}
    <div className="tab-bar" role="tablist" aria-label="Content type">
      {tabs.map(({ id, label }) => <button key={id} id={`cms-tab-${id}`} type="button" role="tab" aria-selected={tab === id}
        aria-controls={`cms-panel-${id}`} className={`tab-bar__tab${tab === id ? ' tab-bar__tab--active' : ''}`}
        onClick={() => setTab(id)} onKeyDown={event => handleTabKeyDown(id, event)}>{label}</button>)}
    </div>
    {tab === 'logo' ? <div id="cms-panel-logo" role="tabpanel" aria-labelledby="cms-tab-logo"><SiteLogoPanel cms={cms} canPublish={authState === 'authorized'} /></div>
      : tab === 'reports' ? (canReviewReports
        ? <div id="cms-panel-reports" role="tabpanel" aria-labelledby="cms-tab-reports"><PublicIssueReportsPanel key={authUid} /></div>
        : <p role="alert">{publicReportCopy.denied}</p>)
      : <div id="cms-panel-banners" role="tabpanel" aria-labelledby="cms-tab-banners" className="cms-layout">
        <section className="cms-panel cms-list" aria-label="Banner list">
          <div className="cms-panel__heading cms-list__heading"><h2>Banners <span className="cms-count">{banners.length}</span></h2><button type="button" className="cms-add-button" disabled={busy || !cms} onClick={() => { if (!editing || window.confirm('Discard unsaved banner changes?')) addBanner(); }}><Plus size={16} aria-hidden="true"/> Add banner</button></div>
          {!cms ? <div className="cms-empty-state"><p>Content service configuration is unavailable.</p></div>
            : initialLoading && !banners.length && !loadError ? <p className="cms-editor__note" role="status">Loading banners…</p>
            : !banners.length && !isNewBanner && loadError ? <div className="cms-empty-state"><p>Could not load TaxPay banners.</p><button type="button" className="cms-refresh-button" disabled={busy} onClick={() => { setInitialLoading(true); void refreshEditor(); }}><RefreshCcw size={15} aria-hidden="true"/> Retry</button></div>
            : !banners.length && !isNewBanner ? <div className="cms-empty-state"><p>No banners available yet.</p><button type="button" className="cms-add-button" disabled={busy} onClick={addBanner}><Plus size={15} aria-hidden="true"/> Add banner</button></div>
            : null}
          {banners.map((row, index) => <button key={row.id} type="button" aria-current={selectedId === row.id ? 'true' : undefined} className={`cms-banner-item${selectedId === row.id ? ' is-selected' : ''}`} disabled={busy} onClick={() => { if (editing && row.id !== selectedId && !window.confirm('Discard unsaved banner changes?')) return; setNewDraft(null); setSelectedId(row.id); setEditing(false); setValidationAttempted(false); setVersionConflict(null); }}>
            <span className="cms-banner-item__text"><strong>{row.heading_en || '(Untitled banner)'}</strong><small>{row.service_code ? 'Service Banner' : 'Main Banner'} · Serial {index + 1}</small></span>
            <span className={`cms-status${row.published ? ' is-published' : ''}`}>{row.published ? 'Published' : 'Unpublished'}</span>
          </button>)}
          {isNewBanner && <div className="cms-banner-item is-selected"><span className="cms-banner-item__text"><strong>New banner</strong><small>Unsaved · Serial {desiredPosition}</small></span><span className="cms-status">Draft</span></div>}
        </section>
        {!draft ? <section className="cms-panel cms-editor" aria-label="Banner details">
            <div className="cms-empty-state">
              <p>{!cms ? 'Content service configuration is unavailable.' : loadError ? 'Unable to load banner details right now.' : initialLoading ? 'Loading banner details…' : 'Select a banner or add a new banner to begin.'}</p>
              {cms && loadError && <button type="button" className="cms-refresh-button" disabled={busy} onClick={() => { setInitialLoading(true); void refreshEditor(); }}><RefreshCcw size={15} aria-hidden="true"/> Retry</button>}
            </div>
          </section>
          : <section className="cms-panel cms-editor" aria-label="Banner details">
          <div className="cms-panel__heading"><div><h2>{isNewBanner ? 'New Banner' : draft.service_code ? 'Service Banner' : 'Main Banner'}</h2><p>{draft.heading_en || 'Set banner images and bilingual content'}</p></div><div className="cms-editor__header-actions">{isDirty && <span className="cms-editor__dirty" role="status">Unsaved changes</span>}{!isNewBanner && <span className="cms-status">v{draft.version}</span>}<button type="button" className="cms-edit-button" onClick={() => setPreviewOpen(true)}><Eye size={16} aria-hidden="true"/> Full banner preview</button>{!editing && <button type="button" className="cms-edit-button" disabled={busy} onClick={() => { setEditing(true); setValidationAttempted(false); setMessage(''); }}><Pencil size={16} aria-hidden="true"/> Edit banner</button>}</div></div>
          <div className="cms-order-field"><div>{editing && draft.id !== 'intro' ? <label htmlFor="cms-banner-category">Banner category</label> : <span className="cms-order-field__label">Banner category</span>}<small>Choose a main banner or a linked tax service</small></div>{editing && draft.id !== 'intro' ? <select id="cms-banner-category" disabled={busy} value={draft.service_code || ''} onChange={event => setDraft(current => current ? { ...current, service_code: event.target.value || null } : null)}>{bannerCategories.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <strong>{draft.id === 'intro' ? 'Main banner (fixed)' : (bannerCategories.find(option => option.value === (draft.service_code || ''))?.label || draft.service_code || 'Main banner')}</strong>}</div>
          <div className="cms-order-field"><div>{editing ? <label htmlFor="cms-banner-order">Banner serial</label> : <span className="cms-order-field__label">Banner serial</span>}<small>Published order in TaxPay</small></div>{editing ? <select id="cms-banner-order" disabled={busy} value={desiredPosition} onChange={event => setDesiredPosition(Number(event.target.value))}>{Array.from({ length: banners.length + (isNewBanner ? 1 : 0) }, (_, index) => <option value={index + 1} key={index + 1}>#{index + 1}</option>)}</select> : <strong>#{desiredPosition}</strong>}</div>
          <div className="cms-image-grid">
            {(['desktop','mobile'] as const).map(device => {
              const path = device === 'desktop' ? draft.desktop_image_path : draft.mobile_image_path;
              const file = device === 'desktop' ? desktopFile : mobileFile;
              // Keep the unsaved preview and the published TaxPay carousel in
              // agreement: category controls the default, not the record ID.
              // Previously uploaded/cropped artwork remains authoritative.
              const preview = (editing && (device === 'desktop' ? desktopPreview : mobilePreview)) || imageUrl(path) || (device === 'mobile' ? imageUrl(draft.desktop_image_path) : null) || originalImageUrl(defaultBannerImageId(draft.service_code));
              return <div className={`cms-upload cms-upload--${device}`} key={device}>
                <h3>{device === 'desktop' ? 'Desktop image' : 'Mobile image'}</h3>
                {preview ? <img src={preview} alt={`${device} banner preview`} /> : <div className="cms-no-image"><ImagePlus size={26}/><p>No image selected</p></div>}
                {editing && file && <p>Cropped image ready: {file.name}</p>}
                {editing && <div className="cms-upload-actions">
                  <label className="cms-upload-label"><UploadCloud size={16} aria-hidden="true"/> Upload / replace
                    <input type="file" accept={IMAGE_FILE_ACCEPT} disabled={busy} onChange={event => {
                      const picked = event.target.files?.[0];
                      event.target.value = '';
                      if (picked) { setMessage(''); setCropTask({ device, file: picked }); }
                    }} />
                  </label>
                  {(path || file) && <button type="button" className="cms-text-button" disabled={busy} onClick={() => {
                    setDraft(current => current ? { ...current, [device === 'desktop' ? 'desktop_image_path' : 'mobile_image_path']: null, ...EMPTY_PALETTE } : null);
                    if (device === 'desktop') setDesktopFile(null);
                    else setMobileFile(null);
                  }}>Remove image</button>}
                </div>}
                {editing && <p>PNG or JPEG · Desktop 2172 × 724 · Mobile 768 × 520 · Max 5 MB</p>}
              </div>;
            })}
          </div>
          <p className="cms-editor__note">The public Home 2 carousel keeps the main banner’s heading, description and Pay Income Tax label, plus the Other Tax label, fixed. Each slide supplies its own artwork and palette. Preview combines this draft’s desktop/mobile artwork and palette with the active intro copy.</p>
          <div className="cms-palette-heading">
            <h3>Image-matched banner colors</h3>
            <div className="cms-palette-heading__actions">
              {editing && (draft.desktop_image_path || draft.mobile_image_path) && <button type="button" className="cms-text-button"
                disabled={busy || analyzingPalette} onClick={() => { void reAnalyzePublishedImage(); }}>
                Match colors to current image
              </button>}
              {editing && <button type="button" className="cms-text-button" disabled={busy || analyzingPalette} onClick={() => setDraft(current => current ? { ...current, ...FALLBACK_PALETTE } : null)}>Use safe blue colors</button>}
            </div>
          </div>
          <p className="cms-editor__note">{analyzingPalette
            ? 'Analyzing your cropped image and checking text contrast…'
            : hasImagePalette
              ? 'These four colors were selected from the uploaded artwork. Adjust any swatch before publishing; colors are stored with this banner.'
              : 'Using the existing TaxPay service colors. Upload and apply an image crop to generate matching colors automatically.'}</p>
          {hasImagePalette && <div className="cms-palette-samples">
            {PALETTE_KEYS.map(key => {
              const label = ({background_color:'Light background',heading_color:'Dark heading',body_color:'Dark body',outline_color:'Outlined button'} as const)[key];
              const rawHex = draft[key] || '';
              const colorInputValue = /^#[0-9A-Fa-f]{6}$/.test(rawHex) ? rawHex : '#FFFFFF';
              return <div className="cms-palette-sample" key={key}>
                {editing ? <input type="color" className="cms-palette-sample__color" aria-label={label+' color'}
                  value={colorInputValue} disabled={busy || analyzingPalette}
                  onChange={event => setDraft(current => current ? {...current,[key]:event.target.value.toUpperCase()}:null)} /> :
                  <span className="cms-palette-sample__color" style={{backgroundColor:colorInputValue}}/>}
                <span className="cms-palette-sample__details">
                  {editing ? <><label htmlFor={`cms-palette-${key}`}>{label}</label><input id={`cms-palette-${key}`} type="text" className="cms-palette-hex" aria-label={`${label} hex`} maxLength={7} disabled={busy || analyzingPalette} value={rawHex} placeholder="#FFFFFF" onChange={event => setDraft(current => current ? {...current, [key]: event.target.value.toUpperCase()} : null)} /></>
                    : <><span className="cms-palette-sample__label">{label}</span><code>{rawHex}</code></>}
                </span>
              </div>;
            })}
          </div>}
          {hasImagePalette && validateBannerPalette(draft) && <p className="cms-crop__error" role="alert">{validateBannerPalette(draft)}</p>}
          <div className="cms-field-groups">{fieldGroups.map(group => <div className="cms-field-group" key={group.title}>
            <h3 className="cms-field-group__title">{group.title}</h3>
            <div className="cms-fields">{group.keys.map(key => {
              const field = fields.find(item => item.key === key)!;
              const lang = field.key.endsWith('_bn') ? 'bn' : 'en';
              const charCount = Array.from(draft[field.key]).length;
              const overMax = Boolean(field.max && charCount > field.max);
              const missingRequired = validationAttempted && !draft[field.key].trim();
              const fieldInvalid = overMax || missingRequired;
              const errorId = `cms-${field.key}-error`;
              const countId = `cms-${field.key}-count`;
              const describedBy = editing
                ? [field.max ? countId : null, fieldInvalid ? errorId : null].filter(Boolean).join(' ') || undefined
                : undefined;
              return <div className="cms-field" key={field.key}>
                {editing ? <label htmlFor={`cms-${field.key}`}>{field.label}</label> : <span className="cms-field__label">{field.label}</span>}
                {editing ? (field.key.includes('description')
                  ? <textarea id={`cms-${field.key}`} rows={2} maxLength={field.max} lang={lang} disabled={busy} aria-invalid={fieldInvalid ? 'true' : undefined} aria-describedby={describedBy} value={draft[field.key]} onChange={event => update(field.key, event.target.value)} />
                  : <input id={`cms-${field.key}`} maxLength={field.max} lang={lang} disabled={busy} aria-invalid={fieldInvalid ? 'true' : undefined} aria-describedby={describedBy} value={draft[field.key]} onChange={event => update(field.key, event.target.value)} />)
                  : <p className="cms-readonly-value" lang={lang}>{draft[field.key] || '—'}</p>}
                {field.max && <small id={countId} className={overMax ? 'cms-field__counter--error' : undefined}>{charCount}/{field.max} characters · one line on mobile</small>}
                {editing && fieldInvalid && <small id={errorId} className="cms-field__error" role="alert">{overMax ? `Maximum ${field.max} characters allowed.` : 'This field is required.'}</small>}
              </div>;
            })}</div>
          </div>)}</div>
          {editing && authState !== 'authorized' && <p role="status" className="cms-editor__note">
             This is an unpublished preview. Publish to TaxPay uses your current Office
             session. Your edits and cropped images remain here if publishing fails.
           </p>}
          {editing && <div className="cms-actions">
            <div className="cms-actions__secondary"><div className="cms-publish-control"><span>Publish</span><button type="button" role="switch" aria-label="Publish banner" aria-checked={draft.published} className={`cms-switch${draft.published ? ' is-on' : ''}`} disabled={busy || draft.id === 'intro' || (Boolean(savedBanner?.published) && publishedCount <= 1)} onClick={() => setDraft(current => current ? { ...current, published: !current.published } : null)}><span/></button><strong>{draft.published ? 'Published' : 'Unpublished'}</strong>{draft.id === 'intro' ? <small>Main banner stays published.</small> : (Boolean(savedBanner?.published) && publishedCount <= 1) ? <small>At least one published banner is required.</small> : null}</div>
              {!isNewBanner && draft.id !== 'intro' && <button type="button" className="cms-danger" disabled={busy || versionConflict?.bannerId === draft.id || banners.length <= 1 || (Boolean(savedBanner?.published) && publishedCount <= 1)} onClick={() => setDeleteRequested(true)}><Trash2 size={16} aria-hidden="true"/> Remove banner</button>}</div>
            <div className="cms-actions__main"><button type="button" className="cms-primary" disabled={busy || analyzingPalette || versionConflict?.bannerId === draft.id} onClick={publish}><Save size={16} aria-hidden="true"/> {busy ? 'Publishing…' : versionConflict?.bannerId === draft.id ? 'Refresh before publishing' : 'Publish to TaxPay'}</button><button type="button" disabled={busy} onClick={cancelEdit}>Cancel</button></div>
          </div>}
        </section>}
      </div>}
    {message && <p className={`cms-message${messageTone}`} role={messageTone === ' cms-message--error' ? 'alert' : 'status'}>{message}</p>}
    {draft && <AppModal open={previewOpen} title="Full banner preview — not yet published"
      onClose={() => setPreviewOpen(false)} size="xxxl"
      footer={<button type="button" className="cms-primary" onClick={() => setPreviewOpen(false)}>Return to editor</button>}>
      <div className="cms-theme-preview-controls" role="group" aria-label="Banner preview settings">
        {(['desktop','mobile'] as const).map(device => <button type="button" key={device}
          aria-pressed={previewDevice===device} onClick={() => setPreviewDevice(device)}>
          {device==='desktop'?'Desktop':'Mobile'}
        </button>)}
        {(['en','bn'] as const).map(lang => <button type="button" key={lang}
          aria-pressed={previewLanguage===lang} onClick={() => setPreviewLanguage(lang)}>
          {lang==='en'?'English':'বাংলা'}
        </button>)}
      </div>
      <BannerFullPreview banner={draft} imageSrc={previewImage} device={previewDevice}
        language={previewLanguage}
        fixedCopy={draft.service_code ? banners.find(row => row.service_code===null) : draft} />
      <p className="cms-palette-note">Preview only. Image, text and colors become public only after Publish to TaxPay succeeds.</p>
    </AppModal>}
    {deleteRequested && draft && <SConfirmModal
      title="Remove banner"
      message={`Delete “${draft.heading_en}” from shared SQL and public TaxPay? This cannot be undone.`}
      confirmLabel="Delete banner"
      danger
      onClose={() => setDeleteRequested(false)}
      onConfirm={() => { setDeleteRequested(false); void remove(); }}
    />}
    {cropTask && <ImageCropDialog key={`${cropTask.device}-${cropTask.file.name}-${cropTask.file.lastModified}`} file={cropTask.file}
      title={`${cropTask.device} banner`} outputWidth={cropTask.device === 'desktop' ? 2172 : 768}
      outputHeight={cropTask.device === 'desktop' ? 724 : 520} onCancel={() => setCropTask(null)} onApply={cropped => {
        const bannerId = draft?.id;
        const device = cropTask.device;
        if (device === 'desktop') setDesktopFile(cropped);
        else setMobileFile(cropped);
        setCropTask(null);
        setAnalyzingPalette(true);
        void analyzeCroppedBanner(cropped).then(palette => {
          setDraft(current => current?.id === bannerId ? { ...current, ...palette } : current);
          setPreviewDevice(device);
          setPreviewOpen(true);
          setMessage('Cropped image analyzed. Review the complete banner and colors before publishing.');
        }).catch(() => {
          setDraft(current => current?.id === bannerId ? { ...current, ...FALLBACK_PALETTE } : current);
          setPreviewDevice(device);
          setPreviewOpen(true);
          setMessage('Color analysis was unavailable. Safe TaxPay blue colors are in the preview; you can adjust them before publishing.');
        }).finally(() => setAnalyzingPalette(false));
      }} />}
  </main>;
}
