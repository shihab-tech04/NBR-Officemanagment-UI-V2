import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCmsRefreshGate } from '../../services/cmsRefreshGate';
import { getTaxPayCmsClient, getTaxPayCmsPublicClient } from '../../services/taxpayCmsClient';
import { callOfficeCmsBridge, getOfficeCmsAuthClient, isVerifiedOfficeCmsPublisher } from '../../services/officeCmsBridge';
import { ChevronDown, ChevronUp, Crop, Eye, ImagePlus, Pencil, Plus, RefreshCcw, RotateCcw, Save, Trash2, UploadCloud } from 'lucide-react';
import '../../../styles/content-management.css';
import { AppModal } from '../../components/modals/AppModal';
import { BannerFullPreview, type BannerPreviewDevice } from './BannerFullPreview';
import {
  analyzeBannerArtworkSources,
  type ArtworkDeviceKind,
  EMPTY_PALETTE,
  FALLBACK_PALETTE,
  PALETTE_KEYS,
  validateBannerPalette,
  type BannerPalette,
} from './bannerPalette';
import {
  deriveBannerPreviewModel,
  resolveArtworkSlotStatus,
  type ImagePathVerificationState,
  type PreviewSlideMode,
} from './bannerPreviewState';
import { SiteLogoPanel } from './SiteLogoPanel';
import { ImageCropDialog } from './ImageCropDialog';
import { IMAGE_FILE_ACCEPT } from './imageCrop';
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
type SectionFilter = 'all' | 'artwork' | 'content' | 'colors' | 'settings';
type PaletteMode = 'auto' | 'manual' | 'saved' | 'fallback';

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
function hasCompleteValidHexPalette(palette: BannerPalette | null): boolean {
  return !!palette && PALETTE_KEYS.every(key => typeof palette[key] === 'string' && /^#[0-9A-Fa-f]{6}$/.test(palette[key] || ''))
    && !validateBannerPalette(palette);
}
function initialPaletteMode(banner: Banner | null): PaletteMode {
  if (!banner) return 'fallback';
  const hasAllHex = PALETTE_KEYS.every(key => typeof banner[key] === 'string' && /^#[0-9A-Fa-f]{6}$/.test(banner[key] || ''));
  return hasAllHex ? 'saved' : 'fallback';
}
function formatServiceLabel(serviceCode: string | null): string {
  return bannerCategories.find(c => c.value === (serviceCode || ''))?.label || serviceCode || 'Main banner';
}

export function ContentManagementPage() {
  const [tab, setTab] = useState<'banners' | 'logo'>('banners');
  const [banners, setBanners] = useState<Banner[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Banner | null>(null);
  const [newDraft, setNewDraft] = useState<Banner | null>(null);
  const [desiredPosition, setDesiredPosition] = useState(1);
  const [editing, setEditing] = useState(false);
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>('artwork');
  const [advancedColorsOpen, setAdvancedColorsOpen] = useState(false);
  const [serviceCopyOpen, setServiceCopyOpen] = useState(false);
  const [mobileCatalogOpen, setMobileCatalogOpen] = useState(false);
  const [validationFocus, setValidationFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!validationFocus) return;
    const target = document.getElementById(validationFocus);
    if (target) {
      target.focus();
      target.scrollIntoView?.({ block: 'center' });
    }
    setValidationFocus(null);
  }, [validationFocus, sectionFilter, advancedColorsOpen, serviceCopyOpen]);
  function revealInvalidField(section: 'colors' | 'content' | 'settings', id: string) {
    setSectionFilter(current => current === 'all' ? current : section);
    if (section === 'colors') setAdvancedColorsOpen(true);
    if (section === 'content' && draft?.service_code) setServiceCopyOpen(true);
    setValidationFocus(id);
  }

  const [desktopFile, setDesktopFile] = useState<File | null>(null);
  const [mobileFile, setMobileFile] = useState<File | null>(null);
  const [rawDesktopFile, setRawDesktopFile] = useState<File | null>(null);
  const [rawMobileFile, setRawMobileFile] = useState<File | null>(null);
  const [cropTask, setCropTask] = useState<{ device: 'desktop' | 'mobile'; file: File } | null>(null);
  const desktopPreview = useImagePreview(desktopFile);
  const mobilePreview = useImagePreview(mobileFile);

  const [paletteMode, setPaletteMode] = useState<PaletteMode>('saved');
  const [manualPaletteOverride, setManualPaletteOverride] = useState(false);
  const [slotImageError, setSlotImageError] = useState<{ desktop: boolean; mobile: boolean }>({ desktop: false, mobile: false });
  const [slotUploadError, setSlotUploadError] = useState<{ desktop: boolean; mobile: boolean }>({ desktop: false, mobile: false });
  const [slotRetryNonce, setSlotRetryNonce] = useState<{ desktop: number; mobile: number }>({ desktop: 0, mobile: 0 });
  const [verifiedImagePaths, setVerifiedImagePaths] = useState<Record<string, ImagePathVerificationState>>({});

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
  const [pendingNavigation, setPendingNavigation] = useState<{ type: 'select'; banner: Banner } | { type: 'add' } | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLanguage, setPreviewLanguage] = useState<'en' | 'bn'>('en');
  const [previewDevice, setPreviewDevice] = useState<BannerPreviewDevice>('desktop');
  const [previewSlideMode, setPreviewSlideMode] = useState<PreviewSlideMode>('selected');
  const [publishedSlideId, setPublishedSlideId] = useState<string | null>(null);
  const [pendingSlideId, setPendingSlideId] = useState<string | null>(null);
  const [previewShowContext, setPreviewShowContext] = useState(false);
  const [analyzingPalette, setAnalyzingPalette] = useState(false);

  // Refs that protect unsaved drafts across auth transitions, async reads & palette requests
  const pageRef = useRef<HTMLDivElement>(null);
  const editingDraftIdRef = useRef<string | null>(null);
  const newDraftIdRef = useRef<string | null>(null);
  const analysisReqIdRef = useRef(0);

  const scrollPageToTop = useCallback(() => {
    pageRef.current?.scrollTo?.({ top: 0 });
  }, []);

  useEffect(() => {
    scrollPageToTop();
  }, [tab, scrollPageToTop]);

  useEffect(() => {
    editingDraftIdRef.current = editing && draft ? draft.id : null;
  }, [editing, draft]);

  useEffect(() => {
    newDraftIdRef.current = newDraft?.id || null;
  }, [newDraft]);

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
        const activeEditingId = editingDraftIdRef.current;
        const activeNewId = newDraftIdRef.current;
        setSelectedId(id =>
          id && (next.some(row => row.id === id) || activeNewId === id || activeEditingId === id)
            ? id
            : next[0]?.id || null,
        );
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
      const nextRow = targetIndex >= 0 ? currentRows[targetIndex] : null;
      editingDraftIdRef.current = null;
      newDraftIdRef.current = null;
      analysisReqIdRef.current++;
      setAnalyzingPalette(false);
      setNewDraft(null);
      setSelectedId(targetId);
      setDraft(nextRow);
      setDesiredPosition(targetIndex >= 0 ? Math.max(1, targetIndex + 1) : 1);
      setDesktopFile(null);
      setMobileFile(null);
      setRawDesktopFile(null);
      setRawMobileFile(null);
      setCropTask(null);
      setEditing(false);
      setAdvancedColorsOpen(false);
      setServiceCopyOpen(false);
      setManualPaletteOverride(false);
      setPaletteMode(initialPaletteMode(nextRow));
      setSlotImageError({ desktop: false, mobile: false });
      setSlotUploadError({ desktop: false, mobile: false });
      setVerifiedImagePaths({});
      setValidationAttempted(false);
      setVersionConflict(null);
      setPreviewOpen(false);
      setPreviewSlideMode('selected');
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
    void readGate.read(() => loadBanners(), 'initial').catch(err => setMessage((err as Error).message));
  }, [readScope, tab]);

  useEffect(() => {
    // A delayed SQL read, role refresh or reconnect can replace the rows
    // while the user is editing. Never silently close the editor or discard
    // an unsaved draft unless the selected record actually changes.
    if (editing && draft?.id === selectedId) return;
    const index = banners.findIndex(row => row.id === selectedId);
    if (newDraft && newDraft.id === selectedId) {
      editingDraftIdRef.current = newDraft.id;
      setDraft(newDraft);
      setDesiredPosition(banners.length + 1);
      setEditing(true);
      setPaletteMode('fallback');
      setManualPaletteOverride(false);
    } else {
      const row = index >= 0 ? banners[index] : null;
      editingDraftIdRef.current = null;
      setDraft(row);
      setDesiredPosition(Math.max(1, index + 1));
      setEditing(false);
      setPaletteMode(initialPaletteMode(row));
      setManualPaletteOverride(false);
    }
    analysisReqIdRef.current++;
    setAnalyzingPalette(false);
    setDesktopFile(null);
    setMobileFile(null);
    setRawDesktopFile(null);
    setRawMobileFile(null);
    setCropTask(null);
    setSlotImageError({ desktop: false, mobile: false });
    setSlotUploadError({ desktop: false, mobile: false });
  }, [banners, selectedId, newDraft, editing, draft?.id]);

  function addBanner() {
    setSectionFilter('artwork');
    setAdvancedColorsOpen(false);
    setServiceCopyOpen(false);
    setMobileCatalogOpen(false);
    const id = `banner_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const blank: Banner = {
      id, service_code: null, sort_order: banners.length, published: false,
      heading_en: '', heading_bn: '', description_en: '', description_bn: '',
      mobile_heading_en: '', mobile_heading_bn: '',
      mobile_description_en: '', mobile_description_bn: '', action_en: '', action_bn: '',
      desktop_image_path: null, mobile_image_path: null, ...EMPTY_PALETTE, version: 1,
      updated_at: new Date().toISOString(), updated_by: null,
    };
    analysisReqIdRef.current++;
    newDraftIdRef.current = id;
    editingDraftIdRef.current = id;
    setNewDraft(blank);
    setSelectedId(id);
    setManualPaletteOverride(false);
    setPaletteMode('fallback');
    setSlotImageError({ desktop: false, mobile: false });
    setSlotUploadError({ desktop: false, mobile: false });
    setValidationAttempted(false);
    setVersionConflict(null);
    setMessage('');
    scrollPageToTop();
  }

  function update(key: TextKey, value: string) {
    setDraft(current => current ? { ...current, [key]: value } : null);
  }

  function updatePaletteColor(key: keyof BannerPalette, hexValue: string) {
    analysisReqIdRef.current++;
    setAnalyzingPalette(false);
    setManualPaletteOverride(true);
    setPaletteMode('manual');
    setDraft(current => current ? { ...current, [key]: hexValue.toUpperCase() } : null);
  }

  async function publish() {
    if (!draft || busy || analyzingPalette || mutationInFlight.current || versionConflict?.bannerId === draft.id) return;
    const paletteError = validateBannerPalette(draft);
    if (paletteError) {
      setValidationAttempted(true);
      setMessage('Not published: ' + paletteError);
      const invalidHexKey = PALETTE_KEYS.find(k => typeof draft[k] !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(draft[k] || '')) ?? PALETTE_KEYS[0];
      revealInvalidField('colors', `cms-palette-${invalidHexKey}`);
      return;
    }
    const invalidField = fields.find(field => !draft[field.key].trim() ||
        (field.max && Array.from(draft[field.key]).length > field.max));
    if (invalidField) {
      setValidationAttempted(true);
      setMessage('Complete English and Bangla fields within the mobile character limits.');
      revealInvalidField('content', `cms-${invalidField.key}`);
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
    analysisReqIdRef.current++;
    setAnalyzingPalette(false);
    setVersionConflict(null);
    setValidationAttempted(false);
    setManualPaletteOverride(false);
    editingDraftIdRef.current = null;
    if (newDraft && newDraft.id === selectedId) {
      newDraftIdRef.current = null;
      setNewDraft(null);
      setSelectedId(banners[0]?.id || null);
      setDesktopFile(null);
      setMobileFile(null);
      setRawDesktopFile(null);
      setRawMobileFile(null);
      setCropTask(null);
      setSlotImageError({ desktop: false, mobile: false });
      setSlotUploadError({ desktop: false, mobile: false });
      setPreviewOpen(false);
      setPreviewSlideMode(current => current === 'pending' ? 'selected' : current);
      setEditing(false);
      setAdvancedColorsOpen(false);
      setServiceCopyOpen(false);
      setMessage('');
      return;
    }
    const restored = banners.find(row => row.id === selectedId) || null;
    setDraft(restored);
    setPaletteMode(initialPaletteMode(restored));
    setDesiredPosition(Math.max(1, banners.findIndex(row => row.id === selectedId) + 1));
    setDesktopFile(null);
    setMobileFile(null);
    setRawDesktopFile(null);
    setRawMobileFile(null);
    setCropTask(null);
    setSlotImageError({ desktop: false, mobile: false });
    setSlotUploadError({ desktop: false, mobile: false });
    setPreviewOpen(false);
    setPreviewSlideMode(current => current === 'pending' ? 'selected' : current);
    setEditing(false);
    setAdvancedColorsOpen(false);
    setServiceCopyOpen(false);
    setMessage('');
  }

  async function save(publisherUid: string) {
    if (!cms || !draft || !publisherUid || !mutationInFlight.current || analyzingPalette || versionConflict?.bannerId === draft.id) return;
    const paletteError = validateBannerPalette(draft);
    if (paletteError) {
      setValidationAttempted(true);
      setMessage('Save not completed: ' + paletteError);
      const invalidHexKey = PALETTE_KEYS.find(k => typeof draft[k] !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(draft[k] || '')) ?? PALETTE_KEYS[0];
      revealInvalidField('colors', `cms-palette-${invalidHexKey}`);
      return;
    }
    const invalidField = fields.find(field => !draft[field.key].trim() || (field.max && Array.from(draft[field.key]).length > field.max));
    if (invalidField) {
      setValidationAttempted(true);
      setMessage('Complete English and Bangla fields within the mobile character limits.');
      revealInvalidField('content', `cms-${invalidField.key}`);
      return;
    }
    setBusy(true); setMessage('');
    setSlotUploadError({ desktop: false, mobile: false });
    let committed = false;
    let committedRow: Banner | null = null;
    try {
      const isNew = newDraft?.id === draft.id;
      const payload = {
        id: draft.id, service_code: draft.service_code,
        heading_en: draft.heading_en, heading_bn: draft.heading_bn,
        description_en: draft.description_en, description_bn: draft.description_bn,
        mobile_heading_en: draft.mobile_heading_en, mobile_heading_bn: draft.mobile_heading_bn,
        mobile_description_en: draft.mobile_description_en, mobile_description_bn: draft.mobile_description_bn,
        action_en: draft.action_en, action_bn: draft.action_bn,
        desktop_image_path: draft.desktop_image_path, mobile_image_path: draft.mobile_image_path,
        background_color: draft.background_color, heading_color: draft.heading_color,
        body_color: draft.body_color, outline_color: draft.outline_color,
        published: draft.published,
      };
      const { banner: saved } = await callOfficeCmsBridge<{banner: Banner}>(
        'publish-banner', {
          banner: JSON.stringify(payload), expectedVersion: isNew ? undefined : draft.version,
          position: desiredPosition,
        }, { desktop: desktopFile, mobile: mobileFile },
      );
      committed = true;
      committedRow = saved;
      if ((desktopFile && saved.desktop_image_path) || (mobileFile && saved.mobile_image_path)) {
        setVerifiedImagePaths(prev => ({
          ...prev,
          ...(desktopFile && saved.desktop_image_path ? { [saved.desktop_image_path]: 'uploaded' as const } : {}),
          ...(mobileFile && saved.mobile_image_path ? { [saved.mobile_image_path]: 'uploaded' as const } : {}),
        }));
      }
      const matchesPayload = (value: Banner | null): value is Banner => !!value &&
        Object.entries(payload).every(([key, expected]) =>
          (key === 'desktop_image_path' && desktopFile) || (key === 'mobile_image_path' && mobileFile)
            ? true : value[key as keyof Banner] === expected);
      if (!matchesPayload(saved) || (!isNew && saved.version <= draft.version)) {
        throw new Error('SQL returned an unexpected banner. Refresh to verify before editing again.');
      }
      const persisted = (await refresh({ preserveEditorSelection: true })).find(row => row.id === draft.id) || null;
      if (!matchesPayload(persisted) || persisted.version !== saved.version ||
          persisted.sort_order !== desiredPosition - 1 ||
          persisted.desktop_image_path !== saved.desktop_image_path ||
          persisted.mobile_image_path !== saved.mobile_image_path) {
        throw new Error('SQL read-back did not match the published banner. Refresh to verify.');
      }
      const publicCms = getTaxPayCmsPublicClient();
      if (!publicCms) throw new Error('Public TaxPay verification is not configured.');
      const { data: publicRows, error: publicError } = await publicCms.from('taxpay_site_banners')
        .select('*').eq('published', true).order('sort_order', { ascending: true });
      if (publicError) throw new Error('Public TaxPay read-back failed: ' + publicError.message);
      const publicRow = (publicRows || []).find(row => row.id === draft.id) || null;
      if (draft.published
        ? !matchesPayload(publicRow as Banner | null) || publicRow?.version !== persisted.version ||
          publicRow?.sort_order !== persisted.sort_order ||
          publicRow?.desktop_image_path !== saved.desktop_image_path ||
          publicRow?.mobile_image_path !== saved.mobile_image_path
        : publicRow !== null) {
        throw new Error('Public TaxPay visibility does not match the committed SQL banner.');
      }
      if (draft.published) {
        for (const path of new Set([saved.desktop_image_path, saved.mobile_image_path].filter((p): p is string => !!p))) {
          await verifyPublicImage(publicCms, 'taxpay-banners', path);
          setVerifiedImagePaths(prev => ({ ...prev, [path]: 'verified' }));
        }
      }
      newDraftIdRef.current = null;
      editingDraftIdRef.current = null;
      setNewDraft(null);
      setEditing(false);
      setServiceCopyOpen(false);
      setValidationAttempted(false);
      setDesktopFile(null);
      setMobileFile(null);
      setRawDesktopFile(null);
      setRawMobileFile(null);
      setManualPaletteOverride(false);
      setPaletteMode(initialPaletteMode(saved));
      setPreviewOpen(false);
      setPreviewSlideMode(current => current === 'pending' ? 'selected' : current);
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
    } catch (error) {
      if (committedRow?.id) {
        setDraft(committedRow); setSelectedId(committedRow.id);
        setDesiredPosition(committedRow.sort_order + 1);
        newDraftIdRef.current = null;
        setNewDraft(null);
        // Clear pending files that were already uploaded and committed on the server so
        // slot badges report "Uploaded" honestly and retries do not blindly re-upload them.
        setDesktopFile(null);
        setMobileFile(null);
        setRawDesktopFile(null);
        setRawMobileFile(null);
      }
      if (!committed && isBannerVersionConflict(error)) {
        await noteVersionConflict(draft.id);
        return;
      }
      const errDetail = errorMessage(error);
      if (!committed && /upload|storage|bucket|image|file/i.test(errDetail) && (desktopFile || mobileFile)) {
        setSlotUploadError({ desktop: Boolean(desktopFile), mobile: Boolean(mobileFile) });
      }
      setMessage((committed ? 'Saved in SQL, public verification incomplete: ' : 'Save not completed: ') + errDetail);
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!cms || !draft || !authUid || busy || mutationInFlight.current || versionConflict?.bannerId === draft.id || banners.length <= 1 || draft.id === 'intro') return;
    mutationInFlight.current = true;
    setBusy(true); setMessage('');
    let removed = false;
    try {
      const { removed: confirmed } = await callOfficeCmsBridge<{removed: string}>(
        'delete-banner', { bannerId: draft.id, expectedVersion: draft.version },
      );
      if (confirmed !== draft.id) throw new Error('Banner deletion was not confirmed.');
      removed = true;
      newDraftIdRef.current = null;
      editingDraftIdRef.current = null;
      setNewDraft(null); setEditing(false);
      const remaining = await refresh();
      if (remaining.some(row => row.id === draft.id)) throw new Error('Deleted banner remains in Office read-back.');
      const publicCms = getTaxPayCmsPublicClient();
      if (!publicCms) throw new Error('Public TaxPay read-back is not configured.');
      const { data: publicRow, error: publicError } = await publicCms.from('taxpay_site_banners')
        .select('id').eq('published', true).eq('id', draft.id).maybeSingle();
      if (publicError || publicRow) throw new Error('Public TaxPay still shows the removed banner.');
      setMessage('Banner deletion verified in Office SQL and public TaxPay.');
    } catch (error) {
      if (!removed && isBannerVersionConflict(error)) {
        await noteVersionConflict(draft.id);
        return;
      }
      setMessage((removed ? 'Banner deleted from SQL, but public verification failed: ' : 'Delete not completed: ') + errorMessage(error));
    } finally { mutationInFlight.current = false; setBusy(false); }
  }

  async function fetchArtworkBlob(path: string | null): Promise<Blob | null> {
    const src = imageUrl(path);
    if (!src) return null;
    const response = await fetch(src, { mode: 'cors' });
    if (!response.ok) return null;
    const bytes = await response.blob();
    return bytes.type.startsWith('image/') ? bytes : null;
  }

  async function runPaletteAnalysisForDraft(
    targetDraft: Banner,
    pendingFiles: { desktop: File | null; mobile: File | null },
    options: { reason: 'crop' | 'manual-match' },
  ) {
    const reqId = ++analysisReqIdRef.current;
    const bannerId = targetDraft.id;
    const hasExistingValid = hasCompleteValidHexPalette(targetDraft);
    setAnalyzingPalette(true);

    try {
      const sources: Array<{ file: File | Blob; device: ArtworkDeviceKind }> = [];
      // Always prioritize current pending cropped files over previously saved storage paths
      if (pendingFiles.desktop) {
        sources.push({ file: pendingFiles.desktop, device: 'desktop' });
      } else if (targetDraft.desktop_image_path) {
        try {
          const blob = await fetchArtworkBlob(targetDraft.desktop_image_path);
          if (blob) sources.push({ file: blob, device: 'desktop' });
        } catch {
          // If only a newly cropped mobile file exists and fetching the older desktop fails, continue
          if (options.reason === 'manual-match' && !pendingFiles.mobile && !targetDraft.mobile_image_path) {
            throw new Error('Published desktop artwork could not be loaded');
          }
        }
      }

      if (pendingFiles.mobile) {
        sources.push({ file: pendingFiles.mobile, device: 'mobile' });
      } else if (targetDraft.mobile_image_path) {
        try {
          const blob = await fetchArtworkBlob(targetDraft.mobile_image_path);
          if (blob) sources.push({ file: blob, device: 'mobile' });
        } catch {
          if (options.reason === 'manual-match' && !sources.length) {
            throw new Error('Published mobile artwork could not be loaded');
          }
        }
      }

      if (!sources.length) {
        throw new Error('No uploaded or saved artwork could be loaded for analysis.');
      }

      const palette = await analyzeBannerArtworkSources(sources);
      if (analysisReqIdRef.current !== reqId) return;

      setDraft(current => current?.id === bannerId ? { ...current, ...palette } : current);
      setManualPaletteOverride(false);
      setPaletteMode('auto');
      setMessage(
        options.reason === 'crop'
          ? 'Cropped image analyzed. Review the complete banner and colors before publishing.'
          : 'Artwork analyzed. Review the matched colors in the preview before publishing.',
      );
    } catch (error) {
      if (analysisReqIdRef.current !== reqId) return;
      if (options.reason === 'crop' && !hasExistingValid) {
        // Initialize a brand-new or pre-palette banner with accessible fallback colors when browser decoding is unavailable
        setDraft(current => current?.id === bannerId ? { ...current, ...FALLBACK_PALETTE } : current);
        setPaletteMode('fallback');
        setMessage('Color analysis was unavailable. Safe TaxPay blue colors are in the preview; you can adjust them before publishing.');
      } else {
        setMessage(
          options.reason === 'manual-match'
            ? `Cannot analyze artwork right now: ${errorMessage(error)}. Existing colors were not changed.`
            : 'Color analysis was unavailable for the cropped image. Existing colors were kept; you can adjust them or use Safe blue colors.',
        );
      }
    } finally {
      if (analysisReqIdRef.current === reqId) setAnalyzingPalette(false);
    }
  }

  async function matchColorsToArtwork() {
    if (!draft || busy || analyzingPalette) return;
    const hasAnyArtwork = Boolean(desktopFile || mobileFile || draft.desktop_image_path || draft.mobile_image_path);
    if (!hasAnyArtwork) {
      setMessage('No uploaded or saved artwork is available to analyze. Upload an image first.');
      return;
    }
    setMessage('');
    await runPaletteAnalysisForDraft(draft, { desktop: desktopFile, mobile: mobileFile }, { reason: 'manual-match' });
  }

  async function openRecropForSavedSlot(device: 'desktop' | 'mobile') {
    if (!draft || busy) return;
    const existingLocal = device === 'desktop' ? (rawDesktopFile || desktopFile) : (rawMobileFile || mobileFile);
    if (existingLocal) {
      setCropTask({ device, file: existingLocal });
      return;
    }
    const savedPath = device === 'desktop' ? draft.desktop_image_path : draft.mobile_image_path;
    if (!savedPath) return;
    setBusy(true);
    try {
      const blob = await fetchArtworkBlob(savedPath);
      if (!blob) throw new Error('Saved artwork could not be loaded for cropping.');
      const ext = blob.type === 'image/png' ? 'png' : 'jpg';
      const reFile = new File([blob], `${draft.id}-${device}.${ext}`, { type: blob.type || 'image/png' });
      setCropTask({ device, file: reFile });
    } catch (error) {
      setMessage(`Could not open cropper: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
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

  const previewModel = useMemo(
    () => deriveBannerPreviewModel({
      banners,
      draft,
      isNewBanner,
      editing,
      isDirty,
      desiredPosition,
      previewDevice,
      desktopPreviewUrl: desktopPreview,
      mobilePreviewUrl: mobilePreview,
      hasPendingMobileFile: Boolean(mobileFile),
      resolveImageUrl: imageUrl,
      resolveFallbackImageUrl: serviceCode => originalImageUrl(defaultBannerImageId(serviceCode)),
    }),
    [banners, draft, isNewBanner, editing, isDirty, desiredPosition, previewDevice, desktopPreview, mobilePreview, mobileFile],
  );

  // Preserve selection by stable banner ID across reordering, device toggles, or copy edits
  useEffect(() => {
    if (!draft) return;
    setPublishedSlideId(draft.id);
    setPendingSlideId(draft.id);
  }, [draft?.id]);

  useEffect(() => {
    if (!editing || !draft) return;
    setPendingSlideId(draft.id);
  }, [editing, draft?.id, draft?.published, desiredPosition]);

  useEffect(() => {
    if (!editing && previewSlideMode === 'pending') setPreviewSlideMode('selected');
  }, [editing, previewSlideMode]);

  const effectivePreviewMode: PreviewSlideMode = previewSlideMode === 'pending' && !editing
    ? 'selected'
    : previewSlideMode;

  const hasImagePalette = !!draft && PALETTE_KEYS.every(key => typeof draft[key] === 'string');
  const hasAnyBannerArtwork = !!draft && Boolean(desktopFile || mobileFile || draft.desktop_image_path || draft.mobile_image_path);
  const publishedCount = previewModel.publishedSlides.length;

  const activePreviewRender = useMemo(() => {
    if (!draft || !previewModel.selectedSlide) return null;
    if (effectivePreviewMode === 'published') {
      const list = previewModel.publishedSlides;
      if (!list.length) {
        return {
          mode: 'published' as const,
          emptyMessage: 'No saved published banners are live on TaxPay right now.',
        };
      }
      const foundIdx = publishedSlideId ? list.findIndex(s => s.banner.id === publishedSlideId) : -1;
      const idx = foundIdx >= 0 ? foundIdx : 0;
      const slide = list[idx];
      return {
        mode: 'published' as const,
        banner: slide.banner as Banner,
        imageSrc: slide.imageSrc,
        fallbackImageSrc: slide.fallbackImageSrc ?? null,
        hasMobileImage: slide.hasMobileImage,
        fixedCopy: previewModel.publishedFixedCopy,
        slides: list,
        activeSlideIndex: idx,
        onActiveSlideChange: (nextIdx: number) => setPublishedSlideId(list[nextIdx]?.banner.id ?? null),
      };
    }
    if (effectivePreviewMode === 'pending') {
      const list = previewModel.pendingSlides;
      if (!list.length) {
        return {
          mode: 'pending' as const,
          emptyMessage: 'Pending carousel has 0 published slides because visibility after saving is set to Unpublished. Switch back to Selected preview to inspect this unpublished banner.',
        };
      }
      const foundIdx = pendingSlideId ? list.findIndex(s => s.banner.id === pendingSlideId) : -1;
      const idx = foundIdx >= 0 ? foundIdx : 0;
      const slide = list[idx];
      return {
        mode: 'pending' as const,
        banner: slide.banner as Banner,
        imageSrc: slide.imageSrc,
        fallbackImageSrc: slide.fallbackImageSrc ?? null,
        hasMobileImage: slide.hasMobileImage,
        fixedCopy: previewModel.pendingFixedCopy,
        slides: list,
        activeSlideIndex: idx,
        onActiveSlideChange: (nextIdx: number) => setPendingSlideId(list[nextIdx]?.banner.id ?? null),
      };
    }
    return {
      mode: 'selected' as const,
      banner: draft,
      imageSrc: previewModel.selectedSlide.imageSrc,
      fallbackImageSrc: previewModel.selectedSlide.fallbackImageSrc ?? null,
      hasMobileImage: previewModel.selectedSlide.hasMobileImage,
      fixedCopy: previewModel.selectedFixedCopy,
      slides: undefined,
      activeSlideIndex: undefined,
      onActiveSlideChange: undefined,
    };
  }, [draft, previewModel, effectivePreviewMode, publishedSlideId, pendingSlideId]);

  const messageTone = !message ? ''
    : /public verification (incomplete|failed)|changed in TaxPay|no verified TaxPay publishing access|Refresh not completed|Color analysis was unavailable|manual colors were kept/i.test(message) ? ' cms-message--warning'
    : /Cropped image analyzed|Artwork analyzed|Cropped image updated/i.test(message) ? ''
    : /^Saved to SQL;|^Banner deletion verified in Office SQL/i.test(message) ? ' cms-message--success'
    : ' cms-message--error';

  const paletteModeLabel: Record<PaletteMode, string> = {
    auto: 'Automatically generated',
    manual: 'Manually adjusted',
    saved: 'Existing saved palette',
    fallback: 'Safe default palette',
  };

  function handleTabKeyDown(currentTab: 'banners' | 'logo', event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const nextTab = currentTab === 'banners' ? 'logo' : 'banners';
    setTab(nextTab);
    document.getElementById(nextTab === 'banners' ? 'cms-tab-banners' : 'cms-tab-logo')?.focus();
  }

  function executeSwitchBanner(row: Banner) {
    setSectionFilter('artwork');
    setAdvancedColorsOpen(false);
    setServiceCopyOpen(false);
    setMobileCatalogOpen(false);
    setPreviewSlideMode('selected');
    setMessage('');
    newDraftIdRef.current = null;
    editingDraftIdRef.current = null;
    setNewDraft(null);
    setSelectedId(row.id);
    setEditing(false);
    setValidationAttempted(false);
    setVersionConflict(null);
    scrollPageToTop();
  }

  function requestSelectBanner(row: Banner) {
    if (row.id === selectedId) {
      setMobileCatalogOpen(false);
      return;
    }
    if (isDirty) {
      setPendingNavigation({ type: 'select', banner: row });
      return;
    }
    executeSwitchBanner(row);
  }

  function requestAddBanner() {
    if (isDirty) {
      setPendingNavigation({ type: 'add' });
      return;
    }
    addBanner();
  }

  const hasOpenModal = previewOpen || Boolean(cropTask) || deleteRequested || Boolean(pendingNavigation);
  const selectedThumbSrc = draft
    ? ((editing ? desktopPreview : null)
      || imageUrl(draft.desktop_image_path)
      || (editing ? mobilePreview : null)
      || imageUrl(draft.mobile_image_path)
      || originalImageUrl(defaultBannerImageId(draft.service_code)))
    : null;
  const previewBadgeText = effectivePreviewMode === 'published'
    ? 'Current published carousel'
    : effectivePreviewMode === 'pending'
      ? 'Pending carousel (not public yet)'
      : isDirty
        ? 'Unsaved banner preview'
        : 'Saved banner preview';
  const previewBadgeClass = effectivePreviewMode === 'published'
    ? 'cms-slot-badge cms-slot-badge--ready'
    : (effectivePreviewMode === 'pending' || isDirty)
      ? 'cms-slot-badge cms-slot-badge--pending'
      : 'cms-slot-badge';
  const previewSummaryNote = effectivePreviewMode === 'published'
    ? 'Current published carousel of saved TaxPay slides in saved display order using saved Main banner text. Unpublished banners and unsaved edits are excluded.'
    : effectivePreviewMode === 'pending'
      ? 'Pending carousel — changes are not public yet. Reflects your pending visibility, display order, artwork and Main banner copy after saving.'
      : (isDirty
        ? 'Unsaved banner preview — changes are not public yet.'
        : draft?.published
          ? 'Saved banner preview of the published TaxPay banner.'
          : 'Saved banner preview — currently unpublished.')
        + ' The public Home 2 carousel keeps the main banner’s heading, description and Pay Income Tax label, plus the Other Tax label, fixed.';

  return <>
  <div ref={pageRef} className="cms-page" aria-hidden={hasOpenModal ? 'true' : undefined}>
    <header className="cms-page__heading">
      <div><h1>Content Management</h1><p>Manage TaxPay banners and published content.</p></div>
      <div className="cms-editor__header-actions">
        <button type="button" className="cms-refresh-button" onClick={() => {
          void refreshEditor();
        }} disabled={busy}><RefreshCcw size={15} aria-hidden="true" /> Refresh</button>
      </div>
    </header>
    {(authState === 'checking' || initialLoading) && !banners.length && !loadError && <p role="status">Loading TaxPay content…</p>}
    {authState !== 'authorized' && authState !== 'checking' && <p className="cms-editor__note" role="status">You can edit and preview content here. Changes are published only when this Office session has existing publishing access.</p>}
    <div className="tab-bar" role="tablist" aria-label="Content type">
      <button id="cms-tab-banners" type="button" role="tab" aria-selected={tab === 'banners'} aria-controls="cms-panel-banners" className={`tab-bar__tab${tab === 'banners' ? ' tab-bar__tab--active' : ''}`} onClick={() => setTab('banners')} onKeyDown={event => handleTabKeyDown('banners', event)}>Banner</button>
      <button id="cms-tab-logo" type="button" role="tab" aria-selected={tab === 'logo'} aria-controls="cms-panel-logo" className={`tab-bar__tab${tab === 'logo' ? ' tab-bar__tab--active' : ''}`} onClick={() => setTab('logo')} onKeyDown={event => handleTabKeyDown('logo', event)}>Site Logo</button>
    </div>
    {tab === 'logo' ? <div id="cms-panel-logo" role="tabpanel" aria-labelledby="cms-tab-logo"><SiteLogoPanel cms={cms} canPublish={authState === 'authorized'} /></div>
      : <div id="cms-panel-banners" role="tabpanel" aria-labelledby="cms-tab-banners" className="cms-layout">
        <section className="cms-panel cms-list" aria-label="Banner list">
          <div className="cms-panel__heading cms-list__heading">
            <h2>Banners <span className="cms-count">{banners.length}</span></h2>
            <button type="button" className="cms-add-button" disabled={busy || !cms} onClick={requestAddBanner}>
              <Plus size={16} aria-hidden="true"/> Add banner
            </button>
          </div>
          {draft && (
            <div className="cms-list__mobile-bar">
              <div className="cms-list__mobile-selected">
                <span className="cms-banner-item__thumb" style={draft.background_color ? { backgroundColor: draft.background_color } : undefined} aria-hidden="true">
                  {selectedThumbSrc ? <img src={selectedThumbSrc} alt="" /> : null}
                </span>
                <span className="cms-banner-item__text">
                  <strong>{isNewBanner ? 'New banner' : (draft.heading_en || savedBanner?.heading_en || '(Untitled banner)')}</strong>
                  <small>
                    {isNewBanner
                      ? `Draft · Position ${desiredPosition}`
                      : `${(savedBanner?.published ?? draft.published) ? 'Published' : 'Unpublished'} · Position ${desiredPosition}`}
                  </small>
                </span>
              </div>
              <button
                type="button"
                className="cms-list__mobile-toggle"
                aria-expanded={mobileCatalogOpen}
                aria-controls="cms-banner-catalog-items"
                onClick={() => setMobileCatalogOpen(open => !open)}
              >
                <span>{mobileCatalogOpen ? 'Hide list' : 'Switch banner'}</span>
                {mobileCatalogOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </button>
            </div>
          )}
          {!cms ? <div className="cms-empty-state"><p>Content service configuration is unavailable.</p></div>
            : initialLoading && !banners.length && !loadError ? <p className="cms-editor__note" role="status">Loading banners…</p>
            : !banners.length && !isNewBanner && loadError ? <div className="cms-empty-state"><p>Could not load TaxPay banners.</p><button type="button" className="cms-refresh-button" disabled={busy} onClick={() => { setInitialLoading(true); void refreshEditor(); }}><RefreshCcw size={15} aria-hidden="true"/> Retry</button></div>
            : !banners.length && !isNewBanner ? <div className="cms-empty-state"><p>No banners available yet.</p><button type="button" className="cms-add-button" disabled={busy} onClick={requestAddBanner}><Plus size={15} aria-hidden="true"/> Add banner</button></div>
            : null}
          <div id="cms-banner-catalog-items" className={`cms-list__items${mobileCatalogOpen ? ' is-open' : ''}`}>
          {banners.map((row, index) => {
            const thumbSrc = imageUrl(row.desktop_image_path)
              || imageUrl(row.mobile_image_path)
              || originalImageUrl(defaultBannerImageId(row.service_code));
            return <button key={row.id} type="button" aria-current={selectedId === row.id ? 'true' : undefined} className={`cms-banner-item${selectedId === row.id ? ' is-selected' : ''}`} disabled={busy} onClick={() => requestSelectBanner(row)}>
              <span className="cms-banner-item__thumb" style={row.background_color ? { backgroundColor: row.background_color } : undefined} aria-hidden="true">
                {thumbSrc ? <img src={thumbSrc} alt="" /> : null}
              </span>
              <span className="cms-banner-item__text">
                <strong>{row.heading_en || '(Untitled banner)'}</strong>
                <small>{row.published ? 'Published' : 'Unpublished'} · Position {index + 1}</small>
              </span>
            </button>;
          })}
          {isNewBanner && <div className="cms-banner-item is-selected">
            <span className="cms-banner-item__thumb" aria-hidden="true">
              {desktopPreview ? <img src={desktopPreview} alt="" /> : null}
            </span>
            <span className="cms-banner-item__text">
              <strong>New banner</strong>
              <small>Position {desiredPosition}</small>
            </span>
            <span className="cms-status">Draft</span>
          </div>}
          </div>
        </section>

        {!draft ? <section className="cms-panel cms-editor" aria-label="Banner details">
            <div className="cms-empty-state">
              <p>{!cms ? 'Content service configuration is unavailable.' : loadError ? 'Unable to load banner details right now.' : initialLoading ? 'Loading banner details…' : 'Select a banner or add a new banner to begin.'}</p>
              {cms && loadError && <button type="button" className="cms-refresh-button" disabled={busy} onClick={() => { setInitialLoading(true); void refreshEditor(); }}><RefreshCcw size={15} aria-hidden="true"/> Retry</button>}
            </div>
          </section>
          : <section className={`cms-panel cms-editor${editing ? ' cms-editor--editing' : ''}`} aria-label="Banner details">
          <div className="cms-panel__heading">
            <div className="cms-editor__identity">
              <h2>{isNewBanner ? 'New Banner' : draft.heading_en || savedBanner?.heading_en || formatServiceLabel(draft.service_code)}</h2>
              <p className="cms-editor__meta-line">
                {isNewBanner
                  ? `New draft · Position ${desiredPosition}`
                  : `${draft.service_code ? 'Service banner' : 'Main banner'} · Position ${desiredPosition}${editing && savedBanner && draft.published !== savedBanner.published ? ` · Pending visibility: ${draft.published ? 'Published' : 'Unpublished'}` : ''}`}
              </p>
            </div>
            <div className="cms-editor__header-actions">
              {isDirty
                ? <span className="cms-editor__dirty" role="status">Unsaved changes</span>
                : editing ? <span className="cms-editing-badge">Editing</span> : null}
              {!isNewBanner && (
                <>
                  <span className={`cms-status${(savedBanner?.published ?? draft.published) ? ' is-published' : ''}`}>{(savedBanner?.published ?? draft.published) ? 'Published' : 'Unpublished'}</span>
                  <span className="cms-version-tag">v{draft.version}</span>
                </>
              )}
              <button type="button" className="cms-edit-button" onClick={() => setPreviewOpen(true)}><Eye size={16} aria-hidden="true"/> Full banner preview</button>
              {!editing && <button type="button" className="cms-edit-button" disabled={busy} onClick={() => { setEditing(true); setSectionFilter('artwork'); setValidationAttempted(false); setMessage(''); }}><Pencil size={16} aria-hidden="true"/> Edit banner</button>}
            </div>
          </div>

          {message && <p className={`cms-message${messageTone} cms-banner-feedback`} role={messageTone === ' cms-message--error' ? 'alert' : 'status'}>{message}</p>}
          <div className="cms-editor-workspace">
          {/* The preview stays visible alongside the active editing section. */}
          <aside className="cms-integrated-preview cms-banner-preview" aria-label="Integrated banner preview">
            <div className="cms-integrated-preview__bar">
              <div className="cms-integrated-preview__title">
                <h3>Banner preview</h3>
                <span className={previewBadgeClass}>
                  {previewBadgeText}
                </span>
              </div>
              <div className="cms-integrated-preview__controls">
                <div className="cms-segmented" role="group" aria-label="Preview viewport">
                  {(['desktop', 'tablet', 'mobile'] as const).map(device => (
                    <button key={device} type="button" aria-pressed={previewDevice === device} onClick={() => setPreviewDevice(device)}>
                      {device === 'desktop' ? 'Desktop' : device === 'tablet' ? 'Tablet' : 'Mobile'}
                    </button>
                  ))}
                </div>
                <div className="cms-segmented" role="group" aria-label="Preview language">
                  {(['en', 'bn'] as const).map(lang => (
                    <button key={lang} type="button" aria-pressed={previewLanguage === lang} onClick={() => setPreviewLanguage(lang)}>
                      {lang === 'en' ? 'English' : 'বাংলা'}
                    </button>
                  ))}
                </div>
                <div className="cms-segmented" role="group" aria-label="Slide mode">
                  <button type="button" aria-pressed={effectivePreviewMode === 'selected'} onClick={() => setPreviewSlideMode('selected')}>Selected</button>
                  {previewModel.publishedSlides.length > 0 && (
                    <button type="button" aria-pressed={effectivePreviewMode === 'published'} onClick={() => setPreviewSlideMode('published')}>
                      Published carousel ({previewModel.publishedSlides.length})
                    </button>
                  )}
                  {editing && (
                    <button type="button" aria-pressed={effectivePreviewMode === 'pending'} onClick={() => setPreviewSlideMode('pending')}>
                      Pending carousel ({previewModel.pendingSlides.length})
                    </button>
                  )}
                </div>
              </div>
            </div>

            {activePreviewRender && ('emptyMessage' in activePreviewRender ? (
              <div className="cms-empty-state cms-preview-empty-pending" role="status">
                <p>{activePreviewRender.emptyMessage}</p>
              </div>
            ) : (
              <BannerFullPreview
                banner={activePreviewRender.banner}
                imageSrc={activePreviewRender.imageSrc}
                fallbackImageSrc={activePreviewRender.fallbackImageSrc}
                hasMobileImage={activePreviewRender.hasMobileImage}
                device={previewDevice}
                language={previewLanguage}
                fixedCopy={activePreviewRender.fixedCopy}
                slides={activePreviewRender.slides}
                activeSlideIndex={activePreviewRender.activeSlideIndex}
                onActiveSlideChange={activePreviewRender.onActiveSlideChange}
                centered
              />
            ))}
            <p className="cms-editor__note">{previewSummaryNote}</p>
          </aside>

          <div className="cms-banner-fields">
          {/* Section Switcher preserving all pending draft state across switches; Artwork is default and primary */}
          <div className="cms-section-tabs" role="group" aria-label="Banner editor sections">
            {([
              ['artwork', 'Artwork'],
              ['content', 'Content'],
              ['colors', 'Colors'],
              ['settings', 'Settings'],
              ['all', 'All sections'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="cms-section-tab"
                aria-pressed={sectionFilter === key}
                onClick={() => setSectionFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Artwork Section */}
          <section className="cms-workspace-section" hidden={sectionFilter !== 'all' && sectionFilter !== 'artwork'} aria-label="Artwork management">
            <div className="cms-section-header">
              <h3>Banner images</h3>
            </div>
            <p className="cms-editor__note cms-artwork-help">Choose desktop artwork first. Mobile falls back to desktop if omitted.</p>
            <div className="cms-image-grid">
              {(['desktop', 'mobile'] as const).map(device => {
                const path = device === 'desktop' ? draft.desktop_image_path : draft.mobile_image_path;
                const file = device === 'desktop' ? desktopFile : mobileFile;
                const rawFile = device === 'desktop' ? rawDesktopFile : rawMobileFile;
                const preview = (editing && (device === 'desktop' ? desktopPreview : mobilePreview))
                  || imageUrl(path)
                  || (device === 'mobile' ? ((editing && desktopPreview) || imageUrl(draft.desktop_image_path)) : null)
                  || originalImageUrl(defaultBannerImageId(draft.service_code));

                const hasPending = Boolean(file);
                const hasDedicatedSaved = Boolean(path);
                const isCropping = cropTask?.device === device;
                const isMobileFallbackToDesktop = device === 'mobile' && !hasPending && !hasDedicatedSaved && Boolean(desktopFile || draft.desktop_image_path);
                const isLoadFailed = slotImageError[device];
                const isUploadFailed = slotUploadError[device];
                const slotStatus = resolveArtworkSlotStatus({
                  device,
                  hasPendingFile: hasPending,
                  savedPath: path,
                  isCropping,
                  isBusy: busy,
                  isPreviewLoadError: isLoadFailed,
                  isUploadError: isUploadFailed,
                  pathVerificationState: path ? verifiedImagePaths[path] : undefined,
                  hasAnyDesktopArtwork: Boolean(desktopFile || draft.desktop_image_path),
                });
                const badgeClass = slotStatus.tone === 'error'
                  ? 'cms-slot-badge cms-slot-badge--error'
                  : slotStatus.tone === 'pending'
                    ? 'cms-slot-badge cms-slot-badge--pending'
                    : slotStatus.tone === 'ready'
                      ? 'cms-slot-badge cms-slot-badge--ready'
                      : 'cms-slot-badge';

                return <div className={`cms-upload cms-upload--${device}`} key={device}>
                  <div className="cms-upload__header">
                    <h4>{device === 'desktop' ? 'Desktop artwork' : 'Mobile artwork'}</h4>
                    <span className={badgeClass}>{slotStatus.label}</span>
                  </div>
                  <div className="cms-upload__frame">
                    {preview && !isLoadFailed ? (
                      <img
                        key={`${preview}-${slotRetryNonce[device]}`}
                        src={preview}
                        alt={`${device} banner preview`}
                        onError={() => setSlotImageError(curr => ({ ...curr, [device]: true }))}
                      />
                    ) : (
                      <div className="cms-no-image">
                        <ImagePlus size={26} aria-hidden="true" />
                        <p>{isLoadFailed ? 'Image unavailable in preview.' : 'No image selected'}</p>
                        {isLoadFailed && (
                          <button
                            type="button"
                            className="cms-text-button"
                            onClick={() => {
                              setSlotImageError(curr => ({ ...curr, [device]: false }));
                              setSlotRetryNonce(curr => ({ ...curr, [device]: curr[device] + 1 }));
                            }}
                          >
                            <RotateCcw size={13} aria-hidden="true" /> Retry preview
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {editing && file && <p className="cms-upload__status-note">Cropped image ready: {file.name} · Ready to publish</p>}
                  {!file && isMobileFallbackToDesktop && <p className="cms-upload__status-note">Using desktop artwork.</p>}
                  {editing && <div className="cms-upload-actions">
                    <label className="cms-upload-label"><UploadCloud size={16} aria-hidden="true"/> {hasDedicatedSaved || file ? 'Replace image' : 'Upload image'}
                      <input type="file" accept={IMAGE_FILE_ACCEPT} disabled={busy} onChange={event => {
                        const picked = event.target.files?.[0];
                        event.target.value = '';
                        if (picked) {
                          setMessage('');
                          setSlotUploadError(curr => ({ ...curr, [device]: false }));
                          setCropTask({ device, file: picked });
                        }
                      }} />
                    </label>
                    {(rawFile || file || path) && (
                      <button type="button" className="cms-text-button" disabled={busy} onClick={() => { void openRecropForSavedSlot(device); }}>
                        <Crop size={14} aria-hidden="true"/> Re-crop
                      </button>
                    )}
                    {(path || file) && <button type="button" className="cms-text-button" disabled={busy} onClick={() => {
                      setDraft(current => current ? { ...current, [device === 'desktop' ? 'desktop_image_path' : 'mobile_image_path']: null } : null);
                      if (device === 'desktop') { setDesktopFile(null); setRawDesktopFile(null); }
                      else { setMobileFile(null); setRawMobileFile(null); }
                      setSlotImageError(curr => ({ ...curr, [device]: false }));
                      setSlotUploadError(curr => ({ ...curr, [device]: false }));
                    }}>Remove image</button>}
                  </div>}
                  <p className="cms-upload__spec">
                    {device === 'desktop'
                      ? '2172 × 724 px (3:1) · PNG or JPEG · Max 5 MB'
                      : '768 × 520 px (~1.48:1) · PNG or JPEG · Max 5 MB'}
                  </p>
                </div>;
              })}
            </div>
          </section>

          {/* Colors & Contrast Section */}
          <section className="cms-workspace-section cms-palette-card" hidden={sectionFilter !== 'all' && sectionFilter !== 'colors'} aria-label="Colors and contrast">
            <div className="cms-palette-heading">
              <div className="cms-palette-heading__title">
                <h3>Image-matched banner colors</h3>
                <span className="cms-slot-badge">{paletteModeLabel[paletteMode]}</span>
              </div>
              <div className="cms-palette-heading__actions">
                {editing && hasAnyBannerArtwork && <button type="button" className="cms-text-button"
                  disabled={busy || analyzingPalette} onClick={() => { void matchColorsToArtwork(); }}>
                  Match colors to current image
                </button>}
                {editing && <button type="button" className="cms-text-button" disabled={busy || analyzingPalette} onClick={() => {
                  analysisReqIdRef.current++;
                  setAnalyzingPalette(false);
                  setManualPaletteOverride(false);
                  setPaletteMode('fallback');
                  setDraft(current => current ? { ...current, ...FALLBACK_PALETTE } : null);
                }}>Use safe blue colors</button>}
              </div>
            </div>
            <p className="cms-editor__note">{analyzingPalette
              ? 'Analyzing artwork and checking text contrast…'
              : manualPaletteOverride
                ? 'Manual color adjustments are active and stay protected during artwork crops unless you select Match colors to current image.'
                : hasImagePalette
                  ? 'Automatic image-matched colors adapt text contrast and borders to this banner artwork.'
                  : 'Using the existing TaxPay service colors. Upload and apply an image crop to generate matching colors automatically.'}</p>
            {hasImagePalette && (
              <div className="cms-palette-summary" role="group" aria-label="Active banner color summary">
                {PALETTE_KEYS.map(key => {
                  const label = ({background_color:'Light background',heading_color:'Dark heading',body_color:'Dark body',outline_color:'Outlined button'} as const)[key];
                  const rawHex = draft[key] || '';
                  const swatchColor = /^#[0-9A-Fa-f]{6}$/.test(rawHex) ? rawHex : '#FFFFFF';
                  return (
                    <div className="cms-palette-swatch" key={key}>
                      <span className="cms-palette-swatch__dot" style={{ backgroundColor: swatchColor }} aria-hidden="true" />
                      <span className="cms-palette-swatch__text">
                        <strong>{label}</strong>
                        <code>{rawHex || '—'}</code>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {editing && hasImagePalette && (
              <>
                <div className="cms-palette-advanced-bar">
                  <button
                    type="button"
                    className="cms-text-button cms-advanced-toggle"
                    aria-expanded={advancedColorsOpen}
                    aria-controls="cms-advanced-colors"
                    onClick={() => setAdvancedColorsOpen(open => !open)}
                  >
                    {advancedColorsOpen ? 'Hide advanced colors' : 'Advanced colors'}
                  </button>
                </div>
                <div id="cms-advanced-colors" className="cms-palette-samples cms-advanced-panel" hidden={!advancedColorsOpen}>
                  {PALETTE_KEYS.map(key => {
                    const label = ({background_color:'Light background',heading_color:'Dark heading',body_color:'Dark body',outline_color:'Outlined button'} as const)[key];
                    const rawHex = draft[key] || '';
                    const colorInputValue = /^#[0-9A-Fa-f]{6}$/.test(rawHex) ? rawHex : '#FFFFFF';
                    return <div className="cms-palette-sample" key={key}>
                      <input type="color" className="cms-palette-sample__color" aria-label={label+' color'}
                        value={colorInputValue} disabled={busy || analyzingPalette}
                        onChange={event => updatePaletteColor(key, event.target.value)} />
                      <span className="cms-palette-sample__details">
                        <label htmlFor={`cms-palette-${key}`}>{label}</label>
                        <input id={`cms-palette-${key}`} type="text" className="cms-palette-hex" aria-label={`${label} hex`} maxLength={7} disabled={busy || analyzingPalette} value={rawHex} placeholder="#FFFFFF" onChange={event => updatePaletteColor(key, event.target.value)} />
                      </span>
                    </div>;
                  })}
                </div>
              </>
            )}
            {hasImagePalette && validateBannerPalette(draft) && <p className="cms-crop__error" role="alert">{validateBannerPalette(draft)}</p>}
          </section>

          {/* Bilingual Content Section */}
          <section className="cms-workspace-section" hidden={sectionFilter !== 'all' && sectionFilter !== 'content'} aria-label="Bilingual content">
            <p className="cms-editor__note cms-content-context-note">
              {draft.service_code
                ? 'The public Home 2 carousel uses Main banner text alongside this service banner’s artwork and colors.'
                : 'Main banner copy controls the shared public Home 2 carousel heading, description, and primary button label across slides.'}
            </p>
            {draft.service_code && (
              <div className="cms-service-copy-bar">
                <button
                  type="button"
                  className="cms-text-button cms-advanced-toggle"
                  aria-expanded={serviceCopyOpen}
                  aria-controls="cms-service-stored-text"
                  onClick={() => setServiceCopyOpen(open => !open)}
                >
                  {serviceCopyOpen ? 'Hide service-specific stored text' : 'Service-specific stored text'}
                </button>
              </div>
            )}
            <div id="cms-service-stored-text" className="cms-field-groups" hidden={Boolean(draft.service_code) && !serviceCopyOpen}>
              {fieldGroups.map(group => <div className="cms-field-group" key={group.title}>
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
                    <div className="cms-field__header">
                      {editing ? <label htmlFor={`cms-${field.key}`}>{field.label}</label> : <span className="cms-field__label">{field.label}</span>}
                      {field.max && <small id={countId} className={overMax ? 'cms-field__counter--error' : undefined}>{charCount}/{field.max} characters</small>}
                    </div>
                    {editing ? (field.key.includes('description')
                      ? <textarea id={`cms-${field.key}`} rows={2} maxLength={field.max} lang={lang} disabled={busy} aria-invalid={fieldInvalid ? 'true' : undefined} aria-describedby={describedBy} value={draft[field.key]} onChange={event => update(field.key, event.target.value)} />
                      : <input id={`cms-${field.key}`} maxLength={field.max} lang={lang} disabled={busy} aria-invalid={fieldInvalid ? 'true' : undefined} aria-describedby={describedBy} value={draft[field.key]} onChange={event => update(field.key, event.target.value)} />)
                      : <p className="cms-readonly-value" lang={lang}>{draft[field.key] || '—'}</p>}
                    {editing && fieldInvalid && <small id={errorId} className="cms-field__error" role="alert">{overMax ? `Maximum ${field.max} characters allowed.` : 'This field is required.'}</small>}
                  </div>;
                })}</div>
              </div>)}
            </div>
          </section>

          {/* Settings Section (UX01: category & display order live in Settings, not before Artwork) */}
          <section className="cms-workspace-section" hidden={sectionFilter !== 'all' && sectionFilter !== 'settings'} aria-label="Banner settings">
            <div className="cms-section-header">
              <h3>Banner settings</h3>
            </div>
            <div className="cms-meta-grid">
              <div className="cms-order-field">
                <div>{editing && draft.id !== 'intro' ? <label htmlFor="cms-banner-category">Banner category</label> : <span className="cms-order-field__label">Banner category</span>}<small>Choose a main banner or a linked tax service</small></div>
                {editing && draft.id !== 'intro'
                  ? <select id="cms-banner-category" disabled={busy} value={draft.service_code || ''} onChange={event => setDraft(current => current ? { ...current, service_code: event.target.value || null } : null)}>{bannerCategories.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                  : <strong>{draft.id === 'intro' ? 'Main banner (fixed)' : formatServiceLabel(draft.service_code)}</strong>}
              </div>
              <div className="cms-order-field">
                <div>{editing ? <label htmlFor="cms-banner-order">Display order</label> : <span className="cms-order-field__label">Display order</span>}<small>Position in the TaxPay banner list</small></div>
                {editing
                  ? <select id="cms-banner-order" disabled={busy} value={desiredPosition} onChange={event => setDesiredPosition(Number(event.target.value))}>{Array.from({ length: banners.length + (isNewBanner ? 1 : 0) }, (_, index) => <option value={index + 1} key={index + 1}>#{index + 1}</option>)}</select>
                  : <strong>#{desiredPosition}</strong>}
              </div>
            </div>
          </section>

          </div>
          </div>
          {editing && authState !== 'authorized' && <p role="status" className="cms-editor__note">
             This is an unpublished preview. {draft.published ? 'Publish to TaxPay' : 'Save as unpublished'} uses your current Office
             session. Your edits and cropped images remain here if publishing fails.
           </p>}

          {editing && <div className="cms-actions cms-actions--sticky">
            <div className="cms-actions__secondary">
              <div className="cms-publish-control">
                <span>Visibility after saving</span>
                <button type="button" role="switch" aria-label="Publish banner" aria-checked={draft.published} className={`cms-switch${draft.published ? ' is-on' : ''}`} disabled={busy || draft.id === 'intro' || (Boolean(savedBanner?.published) && publishedCount <= 1)} onClick={() => setDraft(current => current ? { ...current, published: !current.published } : null)}><span/></button>
                <strong>{draft.published ? 'Published' : 'Unpublished'}</strong>
                {isDirty && <small className="cms-actions__save-state">Unsaved draft</small>}
                {draft.id === 'intro' ? <small>Main banner stays published.</small> : (Boolean(savedBanner?.published) && publishedCount <= 1) ? <small>At least one published banner is required.</small> : null}
              </div>
            </div>
            <div className="cms-actions__main">
              <button type="button" disabled={busy} onClick={cancelEdit}>Cancel</button>
              <button type="button" className="cms-primary" disabled={busy || analyzingPalette || versionConflict?.bannerId === draft.id} onClick={publish}><Save size={16} aria-hidden="true"/> {busy ? (draft.published ? 'Publishing…' : 'Saving…') : versionConflict?.bannerId === draft.id ? (draft.published ? 'Refresh before publishing' : 'Refresh before saving') : (draft.published ? 'Publish to TaxPay' : 'Save as unpublished')}</button>
            </div>
          </div>}
          {editing && !isNewBanner && draft.id !== 'intro' && (
            <div className="cms-actions__danger">
              <span>Permanently delete this banner from shared SQL and public TaxPay.</span>
              <button type="button" className="cms-danger" disabled={busy || versionConflict?.bannerId === draft.id || banners.length <= 1 || (Boolean(savedBanner?.published) && publishedCount <= 1)} onClick={() => setDeleteRequested(true)}><Trash2 size={16} aria-hidden="true"/> Remove banner</button>
            </div>
          )}
        </section>}
      </div>}
    {message && (!draft || tab === 'logo') && <p className={`cms-message${messageTone}`} role={messageTone === ' cms-message--error' ? 'alert' : 'status'}>{message}</p>}
  </div>
    {draft && <AppModal open={previewOpen} title={`Full banner preview — ${previewBadgeText}`}
      onClose={() => setPreviewOpen(false)} size="xxxl"
      footer={<button type="button" className="cms-primary" onClick={() => setPreviewOpen(false)}>Return to editor</button>}>
      <div className="cms-theme-preview-controls" role="group" aria-label="Banner preview settings">
        {(['desktop', 'tablet', 'mobile'] as const).map(device => <button type="button" key={device}
          aria-pressed={previewDevice === device} onClick={() => setPreviewDevice(device)}>
          {device === 'desktop' ? 'Desktop' : device === 'tablet' ? 'Tablet' : 'Mobile'}
        </button>)}
        {(['en', 'bn'] as const).map(lang => <button type="button" key={lang}
          aria-pressed={previewLanguage === lang} onClick={() => setPreviewLanguage(lang)}>
          {lang === 'en' ? 'English' : 'বাংলা'}
        </button>)}
        <button type="button" aria-pressed={effectivePreviewMode === 'selected'} onClick={() => setPreviewSlideMode('selected')}>
          Selected
        </button>
        {previewModel.publishedSlides.length > 0 && (
          <button type="button" aria-pressed={effectivePreviewMode === 'published'} onClick={() => setPreviewSlideMode('published')}>
            Published carousel ({previewModel.publishedSlides.length})
          </button>
        )}
        {editing && (
          <button type="button" aria-pressed={effectivePreviewMode === 'pending'} onClick={() => setPreviewSlideMode('pending')}>
            Pending carousel ({previewModel.pendingSlides.length})
          </button>
        )}
        {previewDevice === 'desktop' && (
          <button type="button" aria-pressed={previewShowContext} onClick={() => setPreviewShowContext(curr => !curr)}>
            Page context
          </button>
        )}
      </div>
      {activePreviewRender && ('emptyMessage' in activePreviewRender ? (
        <div className="cms-empty-state cms-preview-empty-pending" role="status">
          <p>{activePreviewRender.emptyMessage}</p>
        </div>
      ) : (
        <BannerFullPreview
          banner={activePreviewRender.banner}
          imageSrc={activePreviewRender.imageSrc}
          fallbackImageSrc={activePreviewRender.fallbackImageSrc}
          hasMobileImage={activePreviewRender.hasMobileImage}
          device={previewDevice}
          language={previewLanguage}
          fixedCopy={activePreviewRender.fixedCopy}
          slides={activePreviewRender.slides}
          activeSlideIndex={activePreviewRender.activeSlideIndex}
          onActiveSlideChange={activePreviewRender.onActiveSlideChange}
          showSurroundingContext={previewDevice === 'desktop' && previewShowContext}
          centered={previewDevice === 'mobile'}
        />
      ))}
      <p className="cms-palette-note">{previewSummaryNote} Image, text and colors become public only after Publish to TaxPay succeeds.</p>
    </AppModal>}
    {deleteRequested && draft && <SConfirmModal
      title="Remove banner"
      message={`Delete “${draft.heading_en}” from shared SQL and public TaxPay? This cannot be undone.`}
      confirmLabel="Delete banner"
      danger
      onClose={() => setDeleteRequested(false)}
      onConfirm={() => { setDeleteRequested(false); void remove(); }}
    />}
    {pendingNavigation && <SConfirmModal
      title="Discard unsaved changes?"
      message="You have unsaved banner changes. Discard your local draft and continue?"
      confirmLabel="Discard changes"
      danger
      onClose={() => setPendingNavigation(null)}
      onConfirm={() => {
        const next = pendingNavigation;
        setPendingNavigation(null);
        if (next.type === 'select') {
          executeSwitchBanner(next.banner);
        } else {
          addBanner();
        }
      }}
    />}
    {cropTask && <ImageCropDialog key={`${cropTask.device}-${cropTask.file.name}-${cropTask.file.lastModified}`} file={cropTask.file}
      variant="banner"
      title={`${cropTask.device} banner`} outputWidth={cropTask.device === 'desktop' ? 2172 : 768}
      outputHeight={cropTask.device === 'desktop' ? 724 : 520} onCancel={() => setCropTask(null)} onApply={cropped => {
        if (!draft) return;
        const device = cropTask.device;
        const original = cropTask.file;
        const nextFiles = {
          desktop: device === 'desktop' ? cropped : desktopFile,
          mobile: device === 'mobile' ? cropped : mobileFile,
        };
        if (device === 'desktop') {
          setDesktopFile(cropped);
          setRawDesktopFile(original);
        } else {
          setMobileFile(cropped);
          setRawMobileFile(original);
        }
        setSlotImageError(curr => ({ ...curr, [device]: false }));
        setSlotUploadError(curr => ({ ...curr, [device]: false }));
        setCropTask(null);
        setPreviewDevice(device);

        if (manualPaletteOverride) {
          setMessage('Cropped image updated in preview. Your manual colors were kept; choose Match colors to current image if you want new image-matched colors.');
          return;
        }
        void runPaletteAnalysisForDraft(draft, nextFiles, { reason: 'crop' });
      }} />}
  </>;
}
