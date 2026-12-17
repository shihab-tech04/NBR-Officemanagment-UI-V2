import { describe, expect, it } from 'vitest';
import {
  deriveBannerPreviewModel,
  resolveArtworkSlotStatus,
  type PreviewBannerRecord,
} from './bannerPreviewState';

function makeBanner(overrides: Partial<PreviewBannerRecord> = {}): PreviewBannerRecord {
  return {
    id: 'intro',
    service_code: null,
    sort_order: 0,
    published: true,
    heading_en: 'Pay and Manage Your Taxes Digitally',
    heading_bn: 'ডিজিটালভাবে কর পরিশোধ ও পরিচালনা করুন',
    description_en: 'Choose a tax payment.',
    description_bn: 'কর পরিশোধ করুন।',
    mobile_heading_en: 'Pay tax',
    mobile_heading_bn: 'কর দিন',
    mobile_description_en: 'Choose and pay.',
    mobile_description_bn: 'কর পরিশোধ করুন।',
    action_en: 'Pay Tax',
    action_bn: 'কর পরিশোধ',
    desktop_image_path: null,
    mobile_image_path: null,
    background_color: '#EAF2FF',
    heading_color: '#172033',
    body_color: '#5F6B7A',
    outline_color: '#2C5EAD',
    version: 1,
    updated_at: '2026-12-01T00:00:00Z',
    updated_by: null,
    ...overrides,
  };
}

const resolveImageUrl = (path: string | null) => (path ? `https://cdn.test/${path}` : null);
const resolveFallbackImageUrl = (serviceCode: string | null) => `https://fallback.test/${serviceCode || 'intro'}.webp`;

describe('banner preview sequence & slot status logic', () => {
  it('CMS-36: published carousel excludes unpublished banners and unsaved edits without mutating canonical banners', () => {
    const intro = makeBanner({ id: 'intro', sort_order: 0, published: true, heading_en: 'Saved Main Heading' });
    const hiddenService = makeBanner({
      id: 'svc-hidden',
      service_code: 'SOURCE_TAX_DEPOSIT',
      sort_order: 1,
      published: false,
      heading_en: 'Hidden Draft Service',
    });
    const liveService = makeBanner({
      id: 'svc-live',
      service_code: 'TAX_WITH_RETURN',
      sort_order: 2,
      published: true,
      heading_en: 'Live Return Service',
    });
    const canonical = [intro, hiddenService, liveService];
    const snapshotBefore = JSON.stringify(canonical);

    const editedIntro = { ...intro, heading_en: 'Unsaved Pending Heading' };

    const model = deriveBannerPreviewModel({
      banners: canonical,
      draft: editedIntro,
      isNewBanner: false,
      editing: true,
      isDirty: true,
      desiredPosition: 1,
      previewDevice: 'desktop',
      desktopPreviewUrl: 'blob:pending-desktop',
      mobilePreviewUrl: null,
      hasPendingMobileFile: false,
      resolveImageUrl,
      resolveFallbackImageUrl,
    });

    expect(JSON.stringify(canonical)).toBe(snapshotBefore);
    expect(model.publishedSlides.map(s => s.banner.id)).toEqual(['intro', 'svc-live']);
    expect(model.publishedFixedCopy?.heading_en).toBe('Saved Main Heading');
    expect(model.publishedSlides[0].imageSrc).toBe('https://fallback.test/intro.webp');
    expect(model.selectedFixedCopy?.heading_en).toBe('Unsaved Pending Heading');
    expect(model.selectedSlide?.imageSrc).toBe('blob:pending-desktop');
  });

  it('CMS-37 & CMS-38: pending carousel reflects visibility toggles, existing banner reordering, and new drafts', () => {
    const intro = makeBanner({ id: 'intro', sort_order: 0, published: true });
    const svcUnpublished = makeBanner({
      id: 'svc-unpub',
      service_code: 'ADVANCE_TAX',
      sort_order: 1,
      published: false,
      desktop_image_path: 'banners/advance/desk.png',
    });
    const svcPublished = makeBanner({
      id: 'svc-pub',
      service_code: 'TRAVEL_TAX',
      sort_order: 2,
      published: true,
      desktop_image_path: 'banners/travel/desk.png',
    });
    const banners = [intro, svcUnpublished, svcPublished];

    const publishPendingModel = deriveBannerPreviewModel({
      banners,
      draft: { ...svcUnpublished, published: true },
      isNewBanner: false,
      editing: true,
      isDirty: true,
      desiredPosition: 1,
      previewDevice: 'desktop',
      desktopPreviewUrl: null,
      mobilePreviewUrl: null,
      hasPendingMobileFile: false,
      resolveImageUrl,
      resolveFallbackImageUrl,
    });

    expect(publishPendingModel.publishedSlides.map(s => s.banner.id)).toEqual(['intro', 'svc-pub']);
    expect(publishPendingModel.pendingSlides.map(s => s.banner.id)).toEqual(['svc-unpub', 'intro', 'svc-pub']);

    const reorderedExistingModel = deriveBannerPreviewModel({
      banners,
      draft: svcPublished,
      isNewBanner: false,
      editing: true,
      isDirty: true,
      desiredPosition: 1,
      previewDevice: 'desktop',
      desktopPreviewUrl: null,
      mobilePreviewUrl: null,
      hasPendingMobileFile: false,
      resolveImageUrl,
      resolveFallbackImageUrl,
    });
    expect(reorderedExistingModel.pendingSlides.map(s => s.banner.id)).toEqual(['svc-pub', 'intro']);

    const unpublishPendingModel = deriveBannerPreviewModel({
      banners,
      draft: { ...svcPublished, published: false },
      isNewBanner: false,
      editing: true,
      isDirty: true,
      desiredPosition: 3,
      previewDevice: 'desktop',
      desktopPreviewUrl: null,
      mobilePreviewUrl: null,
      hasPendingMobileFile: false,
      resolveImageUrl,
      resolveFallbackImageUrl,
    });
    expect(unpublishPendingModel.selectedSlide?.banner.id).toBe('svc-pub');
    expect(unpublishPendingModel.pendingSlides.map(s => s.banner.id)).toEqual(['intro']);
  });

  it('CMS-40: image slot status separates saved paths, local crops, verified public images, and image load errors', () => {
    expect(
      resolveArtworkSlotStatus({
        device: 'desktop',
        hasPendingFile: false,
        savedPath: 'banners/intro/d.png',
        isCropping: false,
        isBusy: false,
        isPreviewLoadError: false,
        isUploadError: false,
        pathVerificationState: undefined,
        hasAnyDesktopArtwork: true,
      }),
    ).toEqual({ label: 'Saved image', tone: 'neutral' });

    expect(
      resolveArtworkSlotStatus({
        device: 'desktop',
        hasPendingFile: false,
        savedPath: 'banners/intro/d.png',
        isCropping: false,
        isBusy: false,
        isPreviewLoadError: false,
        isUploadError: false,
        pathVerificationState: 'verified',
        hasAnyDesktopArtwork: true,
      }),
    ).toEqual({ label: 'Public image verified', tone: 'ready' });

    expect(
      resolveArtworkSlotStatus({
        device: 'desktop',
        hasPendingFile: true,
        savedPath: null,
        isCropping: false,
        isBusy: false,
        isPreviewLoadError: false,
        isUploadError: false,
        hasAnyDesktopArtwork: true,
      }),
    ).toEqual({ label: 'Local crop ready', tone: 'pending' });

    expect(
      resolveArtworkSlotStatus({
        device: 'desktop',
        hasPendingFile: false,
        savedPath: 'banners/intro/d.png',
        isCropping: false,
        isBusy: false,
        isPreviewLoadError: true,
        isUploadError: false,
        hasAnyDesktopArtwork: true,
      }),
    ).toEqual({ label: 'Image unavailable', tone: 'error' });

    expect(
      resolveArtworkSlotStatus({
        device: 'desktop',
        hasPendingFile: true,
        savedPath: null,
        isCropping: false,
        isBusy: false,
        isPreviewLoadError: false,
        isUploadError: true,
        hasAnyDesktopArtwork: true,
      }),
    ).toEqual({ label: 'Upload failed', tone: 'error' });

    expect(
      resolveArtworkSlotStatus({
        device: 'mobile',
        hasPendingFile: false,
        savedPath: null,
        isCropping: false,
        isBusy: false,
        isPreviewLoadError: false,
        isUploadError: false,
        hasAnyDesktopArtwork: true,
      }),
    ).toEqual({ label: 'Using desktop artwork', tone: 'neutral' });
  });
});
