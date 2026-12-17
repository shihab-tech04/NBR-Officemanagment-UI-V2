import type { BannerPalette } from './bannerPalette';
import type { BannerPreviewCopy, BannerPreviewDevice, BannerPreviewSlide } from './BannerFullPreview';

export type PreviewSlideMode = 'selected' | 'published' | 'pending';

export type PreviewBannerRecord = BannerPalette & {
  id: string;
  service_code: string | null;
  sort_order: number;
  published: boolean;
  heading_en: string;
  heading_bn: string;
  description_en: string;
  description_bn: string;
  mobile_heading_en: string;
  mobile_heading_bn: string;
  mobile_description_en: string;
  mobile_description_bn: string;
  action_en: string;
  action_bn: string;
  desktop_image_path: string | null;
  mobile_image_path: string | null;
  version: number;
  updated_at: string;
  updated_by: string | null;
};

export type ImagePathVerificationState = 'uploaded' | 'verified';

export type ArtworkSlotStatusInput = {
  device: 'desktop' | 'mobile';
  hasPendingFile: boolean;
  savedPath: string | null;
  isCropping: boolean;
  isBusy: boolean;
  isPreviewLoadError: boolean;
  isUploadError: boolean;
  pathVerificationState?: ImagePathVerificationState;
  hasAnyDesktopArtwork: boolean;
};

export type ArtworkSlotStatusResult = {
  label: string;
  tone: 'ready' | 'pending' | 'error' | 'neutral';
};

/**
 * Derive honest slot status text without inferring runtime image availability or
 * public verification from a saved SQL path alone (UX06 / CMS-40).
 */
export function resolveArtworkSlotStatus(input: ArtworkSlotStatusInput): ArtworkSlotStatusResult {
  if (input.isUploadError) {
    return { label: 'Upload failed', tone: 'error' };
  }
  if (input.isPreviewLoadError) {
    return { label: 'Image unavailable', tone: 'error' };
  }
  if (input.isCropping) {
    return { label: 'Cropping…', tone: 'pending' };
  }
  if (input.isBusy && input.hasPendingFile) {
    return { label: 'Uploading…', tone: 'pending' };
  }
  if (input.hasPendingFile) {
    return { label: 'Local crop ready', tone: 'pending' };
  }
  if (input.savedPath) {
    if (input.pathVerificationState === 'verified') {
      return { label: 'Public image verified', tone: 'ready' };
    }
    if (input.pathVerificationState === 'uploaded') {
      return { label: 'Uploaded', tone: 'pending' };
    }
    return { label: 'Saved image', tone: 'neutral' };
  }
  if (input.device === 'mobile' && input.hasAnyDesktopArtwork) {
    return { label: 'Using desktop artwork', tone: 'neutral' };
  }
  return { label: 'Default artwork', tone: 'neutral' };
}

export type DerivePreviewModelInput<T extends PreviewBannerRecord> = {
  banners: readonly T[];
  draft: T | null;
  isNewBanner: boolean;
  editing: boolean;
  isDirty: boolean;
  desiredPosition: number;
  previewDevice: BannerPreviewDevice;
  desktopPreviewUrl: string | null;
  mobilePreviewUrl: string | null;
  hasPendingMobileFile: boolean;
  resolveImageUrl: (path: string | null) => string | null;
  resolveFallbackImageUrl: (serviceCode: string | null) => string | null;
};

export type DerivedPreviewModel<T extends PreviewBannerRecord> = {
  selectedSlide: BannerPreviewSlide | null;
  publishedSlides: BannerPreviewSlide[];
  pendingSlides: BannerPreviewSlide[];
  selectedFixedCopy: BannerPreviewCopy | undefined;
  publishedFixedCopy: BannerPreviewCopy | undefined;
  pendingFixedCopy: BannerPreviewCopy | undefined;
  hasPendingSequenceDiffersFromPublished: boolean;
};

function sortByOrderStable<T extends PreviewBannerRecord>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => (a.sort_order - b.sort_order) || a.id.localeCompare(b.id));
}

function buildReorderedRows<T extends PreviewBannerRecord>(
  canonicalRows: readonly T[],
  draft: T,
  desiredPosition: number,
): T[] {
  // Never mutate canonical rows; place the draft at desiredPosition (1-based)
  const sortedWithoutDraft = sortByOrderStable(canonicalRows).filter(row => row.id !== draft.id);
  const clampedIndex = Math.max(0, Math.min(desiredPosition - 1, sortedWithoutDraft.length));
  const nextRows = [...sortedWithoutDraft];
  nextRows.splice(clampedIndex, 0, draft);
  return nextRows.map((row, idx) => ({ ...row, sort_order: idx }));
}

function resolveSlideImageForRecord<T extends PreviewBannerRecord>(
  banner: T,
  device: BannerPreviewDevice,
  draftId: string | null,
  editing: boolean,
  desktopPreviewUrl: string | null,
  mobilePreviewUrl: string | null,
  resolveImageUrl: (path: string | null) => string | null,
  resolveFallbackImageUrl: (serviceCode: string | null) => string | null,
): string | null {
  const isDraftBanner = draftId !== null && banner.id === draftId;
  const dPrev = isDraftBanner && editing ? desktopPreviewUrl : null;
  const mPrev = isDraftBanner && editing ? mobilePreviewUrl : null;
  if (device === 'desktop' || device === 'tablet') {
    return dPrev || resolveImageUrl(banner.desktop_image_path) || resolveFallbackImageUrl(banner.service_code);
  }
  return (
    mPrev ||
    resolveImageUrl(banner.mobile_image_path) ||
    dPrev ||
    resolveImageUrl(banner.desktop_image_path) ||
    resolveFallbackImageUrl(banner.service_code)
  );
}

/**
 * Pure preview sequence derivation shared identically by the inline preview
 * and the Full Banner Preview modal (UX07-UX09 / CMS-36-CMS-39).
 */
export function deriveBannerPreviewModel<T extends PreviewBannerRecord>(
  input: DerivePreviewModelInput<T>,
): DerivedPreviewModel<T> {
  const {
    banners,
    draft,
    isNewBanner,
    editing,
    isDirty,
    desiredPosition,
    previewDevice,
    desktopPreviewUrl,
    mobilePreviewUrl,
    hasPendingMobileFile,
    resolveImageUrl,
    resolveFallbackImageUrl,
  } = input;

  const savedMainBanner = banners.find(row => row.service_code === null);

  const toSlide = (
    banner: T,
    useDraftMedia: boolean,
  ): BannerPreviewSlide => {
    const activeDraftId = useDraftMedia && draft ? draft.id : null;
    const hasMobileImage = useDraftMedia && editing && draft && banner.id === draft.id
      ? Boolean(hasPendingMobileFile || draft.mobile_image_path)
      : Boolean(banner.mobile_image_path);
    return {
      banner,
      imageSrc: resolveSlideImageForRecord(
        banner,
        previewDevice,
        activeDraftId,
        editing,
        desktopPreviewUrl,
        mobilePreviewUrl,
        resolveImageUrl,
        resolveFallbackImageUrl,
      ),
      fallbackImageSrc: resolveFallbackImageUrl(banner.service_code),
      hasMobileImage,
    };
  };

  // 1. Saved published carousel (never includes unpublished records or unsaved edits)
  const publishedRows = sortByOrderStable(banners.filter(row => row.published));
  const publishedSlides = publishedRows.map(row => toSlide(row, false));
  const publishedFixedCopy = savedMainBanner || publishedRows[0];

  if (!draft) {
    return {
      selectedSlide: null,
      publishedSlides,
      pendingSlides: [],
      selectedFixedCopy: undefined,
      publishedFixedCopy,
      pendingFixedCopy: undefined,
      hasPendingSequenceDiffersFromPublished: false,
    };
  }

  // 2. Selected banner preview (available even for unpublished records)
  const selectedSlide = toSlide(draft, true);
  const selectedFixedCopy = draft.service_code === null ? draft : (savedMainBanner || draft);

  // 3. Pending carousel after saving (reflects draft visibility, position & Main copy)
  const effectivePendingDraft = editing ? draft : (banners.find(row => row.id === draft.id) || draft);
  const pendingAllOrdered = editing || isNewBanner
    ? buildReorderedRows(banners, effectivePendingDraft, desiredPosition)
    : sortByOrderStable(banners);
  const pendingPublishedRows = pendingAllOrdered.filter(row => row.published);
  const pendingSlides = pendingPublishedRows.map(row => toSlide(row, row.id === draft.id));
  const pendingMainBanner = pendingAllOrdered.find(row => row.service_code === null) || savedMainBanner || draft;
  const pendingFixedCopy = draft.service_code === null ? draft : pendingMainBanner;

  const publishedIds = publishedRows.map(r => r.id).join(',');
  const pendingIds = pendingPublishedRows.map(r => r.id).join(',');
  const hasPendingSequenceDiffersFromPublished = editing && (
    isDirty || isNewBanner || publishedIds !== pendingIds
  );

  return {
    selectedSlide,
    publishedSlides,
    pendingSlides,
    selectedFixedCopy,
    publishedFixedCopy,
    pendingFixedCopy,
    hasPendingSequenceDiffersFromPublished,
  };
}
