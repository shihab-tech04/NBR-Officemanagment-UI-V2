import '../../../styles/office-taxpay-hero-preview.css';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, ReceiptText, WalletCards } from 'lucide-react';
import type { BannerPalette } from './bannerPalette';

export const BANNER_PREVIEW_CONTRACT_VERSION = 'rev03-compact-citizen-2026-12-16';

export type BannerPreviewDevice = 'desktop' | 'tablet' | 'mobile';
export type BannerPreviewLanguage = 'en' | 'bn';

export const BANNER_REFERENCE_DIMENSIONS: Record<BannerPreviewDevice, { width: number; minHeight: number }> = {
  desktop: { width: 772, minHeight: 331 },
  tablet: { width: 720, minHeight: 280 },
  mobile: { width: 358, minHeight: 292 },
};

export type BannerPreviewData = BannerPalette & {
  id?: string;
  service_code: string | null;
  published?: boolean;
  mobile_image_path?: string | null;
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
};

export type BannerPreviewSlide = {
  banner: BannerPreviewData;
  imageSrc: string | null;
  fallbackImageSrc?: string | null;
  hasMobileImage?: boolean;
};

export type BannerPreviewCopy = Pick<BannerPreviewData,
  'heading_en' | 'heading_bn' | 'description_en' | 'description_bn' |
  'mobile_heading_en' | 'mobile_heading_bn' | 'mobile_description_en' | 'mobile_description_bn' |
  'action_en' | 'action_bn'>;

/* Match TaxPay's published service tokens for records created before
 * custom palettes existed. Image-derived colors always take precedence. */
export const TAXPAY_BANNER_FALLBACK_THEMES: Record<string, readonly [string, string, string, string]> = {
  intro: ['#EAF2FF', '#172033', '#5F6B7A', '#2C5EAD'],
  TAX_WITH_RETURN: ['#EEF4FF', '#214887', '#4D6486', '#315DAA'],
  ADVANCE_TAX: ['#FFF6EC', '#80420D', '#765334', '#A65B19'],
  SOURCE_TAX_DEPOSIT: ['#F6F1FC', '#4E327B', '#5A4673', '#6D4BA8'],
  TRAVEL_TAX: ['#ECF8FC', '#07516B', '#316078', '#0C6D8D'],
};

const DEFAULT_FIXED_COPY: BannerPreviewCopy = {
  heading_en: 'Tax payments, without the confusion',
  heading_bn: 'কর পরিশোধে আর বিভ্রান্তি নয়।',
  mobile_heading_en: 'Pay tax with confidence',
  mobile_heading_bn: 'কর পরিশোধ সহজ করুন',
  description_en: 'Choose the payment you need, see what happens next, and keep the payment reference handy when you need it.',
  description_bn: 'যে কর পরিশোধ করতে চান, সেই সেবাটি বেছে নিন। ধাপে ধাপে এগিয়ে পেমেন্টের তথ্য সংরক্ষণ করুন।',
  mobile_description_en: 'Choose, pay and keep your record.',
  mobile_description_bn: 'কর দিন, পেমেন্টের তথ্য রাখুন।',
  action_en: 'Pay Tax',
  action_bn: 'কর পরিশোধ',
};

function resolveThemeVariables(banner: BannerPreviewData): { style: CSSProperties; paletteSource: 'image' | 'fallback' } {
  const fallback = TAXPAY_BANNER_FALLBACK_THEMES[banner.service_code || 'intro'] || TAXPAY_BANNER_FALLBACK_THEMES.intro;
  const isMain = !banner.service_code;
  const customPalette = [banner.background_color, banner.heading_color, banner.body_color, banner.outline_color]
    .every(value => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value));
  return {
    paletteSource: customPalette ? 'image' : 'fallback',
    style: {
      '--preview-bg': customPalette ? banner.background_color! : fallback[0],
      '--preview-heading': customPalette ? banner.heading_color! : fallback[1],
      '--preview-body': customPalette ? banner.body_color! : fallback[2],
      '--preview-outline': customPalette ? banner.outline_color! : fallback[3],
      '--preview-outline-text': customPalette ? banner.outline_color! : (isMain ? '#1E4484' : fallback[1]),
    } as CSSProperties,
  };
}

function resolveEffectiveCopy(fixedCopy: BannerPreviewCopy, device: BannerPreviewDevice, language: BannerPreviewLanguage) {
  const isMobile = device === 'mobile';
  const bn = language === 'bn';
  const rawTitle = isMobile
    ? (bn ? fixedCopy.mobile_heading_bn : fixedCopy.mobile_heading_en)
    : (bn ? fixedCopy.heading_bn : fixedCopy.heading_en);
  const title = !rawTitle?.trim() || (bn
    ? ['কর পরিশোধে আর বিভ্রান্তি নয়।', 'কর পরিশোধ সহজ করুন', 'কর পরিশোধ'].includes(rawTitle.trim())
    : ['Tax payments, without the confusion', 'Pay tax with confidence', 'Tax payments'].includes(rawTitle.trim()))
    ? (bn ? 'ডিজিটালভাবে কর পরিশোধ ও পরিচালনা করুন' : 'Pay and Manage Your Taxes Digitally')
    : rawTitle;
  const body = isMobile
    ? (bn ? fixedCopy.mobile_description_bn : fixedCopy.mobile_description_en)
    : (bn ? fixedCopy.description_bn : fixedCopy.description_en);
  const rawAction = bn ? fixedCopy.action_bn : fixedCopy.action_en;
  const value = rawAction?.trim();
  const action = !value || (bn ? value === 'কর পরিশোধ' || value === 'কর দিন' : value === 'Pay Tax')
    ? (bn ? 'আয়কর পরিশোধ করুন' : 'Pay Income Tax')
    : rawAction;
  const otherAction = bn ? 'অন্যান্য কর' : 'Other Tax';
  const announcedTitle = /[.!?।]$/u.test(title) ? title : title + (bn ? '।' : '.');
  return { title, body, action, otherAction, announcedTitle };
}

export function BannerFullPreview({
  banner,
  imageSrc,
  fallbackImageSrc = null,
  device,
  language,
  fixedCopy = DEFAULT_FIXED_COPY,
  slides,
  activeSlideIndex,
  onActiveSlideChange,
  showSurroundingContext = false,
  narrowDesktop = false,
  centered = false,
  hasMobileImage,
  onImageError,
}: {
  banner: BannerPreviewData;
  imageSrc: string | null;
  fallbackImageSrc?: string | null;
  device: BannerPreviewDevice;
  language: BannerPreviewLanguage;
  fixedCopy?: BannerPreviewCopy;
  slides?: BannerPreviewSlide[];
  activeSlideIndex?: number;
  onActiveSlideChange?: (index: number) => void;
  showSurroundingContext?: boolean;
  narrowDesktop?: boolean;
  centered?: boolean;
  hasMobileImage?: boolean;
  onImageError?: () => void;
}) {
  const [internalIndex, setInternalIndex] = useState(0);
  const slideList: BannerPreviewSlide[] = slides && slides.length > 0
    ? slides
    : [{ banner, imageSrc, fallbackImageSrc, hasMobileImage }];
  const currentIndex = Math.max(0, Math.min(activeSlideIndex ?? internalIndex, slideList.length - 1));
  const activeSlide = slideList[currentIndex] || slideList[0];
  const activeBanner = activeSlide.banner;
  const activeSrc = activeSlide.imageSrc;
  const activeFallback = activeSlide.fallbackImageSrc ?? fallbackImageSrc;
  const slideHasMobileArtwork = activeSlide.hasMobileImage ?? Boolean(activeBanner.mobile_image_path);

  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [fallbackFailedSrc, setFallbackFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
    setFallbackFailedSrc(null);
  }, [activeSrc, activeFallback]);

  const effectiveImageSrc = activeSrc && failedSrc !== activeSrc
    ? activeSrc
    : (activeFallback && fallbackFailedSrc !== activeFallback ? activeFallback : null);

  const setSlide = (next: number) => {
    const wrapped = (next + slideList.length) % slideList.length;
    if (onActiveSlideChange) onActiveSlideChange(wrapped);
    else setInternalIndex(wrapped);
  };

  // Controlled preview viewport scaling (independent of Office browser window)
  const stageRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState<number>(0);
  const [innerHeight, setInnerHeight] = useState<number>(0);
  const pointerStart = useRef<{ id: number; x: number; y: number } | null>(null);

  const refDim = BANNER_REFERENCE_DIMENSIONS[device];
  const fullContextDesktop = showSurroundingContext && device === 'desktop';
  const targetWidth = fullContextDesktop ? 1108 : refDim.width;

  useEffect(() => {
    const stageEl = stageRef.current;
    const innerEl = innerRef.current;
    if (!stageEl || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      if (stageEl.clientWidth > 0) setStageWidth(stageEl.clientWidth);
      if (innerEl && innerEl.offsetHeight > 0) setInnerHeight(Math.ceil(innerEl.offsetHeight));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stageEl);
    if (innerEl) observer.observe(innerEl);
    return () => observer.disconnect();
  }, [device, targetWidth, language, activeBanner.id, activeBanner.service_code, fixedCopy, showSurroundingContext]);

  const scale = stageWidth > 0 ? Math.min(1, stageWidth / targetWidth) : 1;
  const { style, paletteSource } = resolveThemeVariables(activeBanner);
  const { title, body, action, otherAction, announcedTitle } = resolveEffectiveCopy(fixedCopy, device, language);
  const bn = language === 'bn';
  const hasMultipleSlides = slideList.length > 1;
  const statusPrefix = 'Unpublished';

  const onSwipeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!hasMultipleSlides || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if ((event.target as HTMLElement).closest('button')) return;
    pointerStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onSwipeEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) setSlide(currentIndex + 1);
      else setSlide(currentIndex - 1);
    }
  };

  const bannerElement = (
    <div
      className={`cms-preview-carousel cms-preview-carousel--${device}${hasMultipleSlides ? ' cms-preview-carousel--multi' : ''}`}
      onPointerDown={onSwipeStart}
      onPointerUp={onSwipeEnd}
      onPointerCancel={() => { pointerStart.current = null; }}
    >
      <section
        className={`cms-theme-preview cms-theme-preview--${device}`}
        lang={language}
        data-preview-contract={BANNER_PREVIEW_CONTRACT_VERSION}
        data-preview-device={device}
        data-narrow-desktop={device === 'desktop' && narrowDesktop ? 'true' : undefined}
        data-payment-service={activeBanner.service_code || undefined}
        data-fixed-left="true"
        data-preview-action-count="2"
        data-preview-palette={paletteSource}
        style={style}
        role="img"
        aria-label={`${statusPrefix} ${device} banner preview. ${announcedTitle} ${body} Actions shown: ${action}; ${otherAction}.`}
      >
        <div className="cms-theme-preview__copy">
          <h3>{title}</h3>
          <p>{body}</p>
          <div className="cms-theme-preview__actions" aria-hidden="true">
            <span className="cms-theme-preview__primary">
              <WalletCards size={18} />
              {action}
            </span>
            <span className="cms-theme-preview__outline">
              <ReceiptText size={18} />
              {otherAction}
            </span>
          </div>
        </div>
        <div
          className="cms-theme-preview__media"
          aria-hidden="true"
          data-has-mobile-image={slideHasMobileArtwork ? 'true' : 'false'}
        >
          {effectiveImageSrc && (
            <img
              src={effectiveImageSrc}
              alt=""
              onError={() => {
                if (activeSrc && effectiveImageSrc === activeSrc) {
                  setFailedSrc(activeSrc);
                  onImageError?.();
                } else if (activeFallback && effectiveImageSrc === activeFallback) {
                  setFallbackFailedSrc(activeFallback);
                }
              }}
            />
          )}
        </div>
      </section>

      {hasMultipleSlides && device !== 'mobile' && (
        <>
          <button
            type="button"
            className="cms-preview-carousel__arrow cms-preview-carousel__arrow--prev"
            aria-label={bn ? 'আগের ব্যানার স্লাইড' : 'Previous banner slide'}
            onClick={() => setSlide(currentIndex - 1)}
          >
            <span className="cms-preview-carousel__control-surface" aria-hidden="true">
              <ChevronLeft size={16} />
            </span>
          </button>
          <button
            type="button"
            className="cms-preview-carousel__arrow cms-preview-carousel__arrow--next"
            aria-label={bn ? 'পরের ব্যানার স্লাইড' : 'Next banner slide'}
            onClick={() => setSlide(currentIndex + 1)}
          >
            <span className="cms-preview-carousel__control-surface" aria-hidden="true">
              <ChevronRight size={16} />
            </span>
          </button>
        </>
      )}
    </div>
  );

  const stageBody = fullContextDesktop ? (
    <div className="cms-preview-context-grid">
      {bannerElement}
      <div className="cms-preview-context-rail" aria-hidden="true">
        <div className="cms-preview-context-card">
          <div>
            <strong>{bn ? 'পেমেন্টের তথ্য খুঁজুন' : 'Find a payment record'}</strong>
            <p>{bn ? 'চালান বা রেফারেন্স দিয়ে যাচাই করুন।' : 'Search by challan, token or reference.'}</p>
          </div>
          <div className="cms-preview-context-pill">{bn ? 'রেফারেন্স নম্বর লিখুন' : 'Enter payment reference'}</div>
        </div>
        <div className="cms-preview-context-card cms-preview-context-card--help">
          <div>
            <strong>{bn ? 'অনলাইনে প্রথমবার?' : 'New to paying online?'}</strong>
            <p>{bn ? 'সহজ ধাপগুলো দেখে নিন।' : 'Our guide walks you through your first payment.'}</p>
          </div>
          <div className="cms-preview-context-btns">
            <span>{bn ? 'নির্দেশিকা' : 'Read the guide'}</span>
            <span>{bn ? 'সহায়তা' : 'Chat with us'}</span>
          </div>
        </div>
      </div>
    </div>
  ) : bannerElement;

  const scaleBoxStyle: CSSProperties = scale < 1 && innerHeight > 0
    ? { width: `${Math.round(targetWidth * scale)}px`, height: `${Math.round(innerHeight * scale)}px` }
    : { width: `${Math.round(targetWidth * scale)}px` };

  return (
    <div ref={stageRef} className={`cms-preview-stage${centered ? ' cms-preview-stage--centered' : ''}`}>
      <div className="cms-preview-scale-box" style={scaleBoxStyle}>
        <div
          ref={innerRef}
          className="cms-preview-scale-inner"
          style={{
            width: `${targetWidth}px`,
            transform: scale < 1 ? `scale(${scale})` : undefined,
          }}
        >
          {stageBody}
        </div>
      </div>

      {hasMultipleSlides && device === 'mobile' && (
        <div className="cms-preview-carousel__mobile-nav" role="group" aria-label={bn ? 'মোবাইল স্লাইডার নিয়ন্ত্রণ' : 'Mobile preview slide controls'}>
          <button type="button" onClick={() => setSlide(currentIndex - 1)}>
            <ChevronLeft size={16} aria-hidden="true" />
            {bn ? 'আগের' : 'Previous'}
          </button>
          <span className="cms-preview-carousel__mobile-hint">
            {bn ? 'সোয়াইপ বা বোতাম ব্যবহার করুন' : 'Swipe banner or use controls'}
          </span>
          <button type="button" onClick={() => setSlide(currentIndex + 1)}>
            {bn ? 'পরের' : 'Next'}
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
