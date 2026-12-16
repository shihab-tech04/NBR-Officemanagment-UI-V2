import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  BANNER_PREVIEW_CONTRACT_VERSION,
  BANNER_REFERENCE_DIMENSIONS,
  BannerFullPreview,
  TAXPAY_BANNER_FALLBACK_THEMES,
} from './BannerFullPreview';

const slide = {
  id: 'return',
  service_code: 'TAX_WITH_RETURN',
  heading_en: 'Tax with Return', heading_bn: 'রিটার্নের সঙ্গে কর',
  mobile_heading_en: 'Tax with Return', mobile_heading_bn: 'রিটার্নের কর',
  description_en: 'Pay return tax', description_bn: 'রিটার্নের কর দিন',
  mobile_description_en: 'Pay return tax', mobile_description_bn: 'রিটার্নের কর দিন',
  action_en: 'Pay Tax with Return', action_bn: 'রিটার্নের কর দিন',
  background_color: '#F1F6FA', heading_color: '#234868',
  body_color: '#375977', outline_color: '#265D79',
};

const fixedCopy = {
  heading_en: 'Tax payments, without the confusion', heading_bn: 'কর পরিশোধে আর বিভ্রান্তি নয়।',
  mobile_heading_en: 'Pay tax with confidence', mobile_heading_bn: 'কর পরিশোধ সহজ করুন',
  description_en: 'Choose the payment you need.', description_bn: 'আপনার প্রয়োজনীয় পেমেন্ট বেছে নিন।',
  mobile_description_en: 'Choose, pay and keep your record.', mobile_description_bn: 'কর দিন, পেমেন্টের তথ্য রাখুন।',
  action_en: 'Pay Tax', action_bn: 'কর পরিশোধ',
};

describe('CMS preview matches the Rev03 compact responsive banner contract', () => {
  it('enforces Rev03 compact geometry across desktop, tablet, and mobile viewports and removes legacy conflicts', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/office-taxpay-hero-preview.css'), 'utf8');
    const cmsCss = readFileSync(resolve(process.cwd(), 'src/styles/content-management.css'), 'utf8');

    expect(BANNER_PREVIEW_CONTRACT_VERSION).toContain('rev03-compact');
    expect(BANNER_REFERENCE_DIMENSIONS).toEqual({
      desktop: { width: 772, minHeight: 331 },
      tablet: { width: 720, minHeight: 280 },
      mobile: { width: 358, minHeight: 292 },
    });

    expect(css).toContain('.cms-theme-preview--desktop');
    expect(css).toContain('width: 772px;');
    expect(css).toContain('min-height: 331px;');
    expect(css).toContain('min-height: 322px;');
    expect(css).toContain('height: auto;');
    expect(css).toContain('overflow: visible;');
    expect(css).toContain('border-radius: 20px;');
    expect(css).toContain('object-fit: cover;');
    expect(css).toContain('object-position: right center;');
    expect(css).toContain("font-family: 'Noto Sans Bengali', 'Poppins', sans-serif;");

    expect(css).toContain('.cms-theme-preview--tablet');
    expect(css).toContain('width: 720px;');
    expect(css).toContain('min-height: 280px;');
    expect(css).toContain('width: var(--preview-copy-width);');
    expect(css).toContain('font-size: 28px;');

    expect(css).toContain('.cms-theme-preview--mobile');
    expect(css).toContain('width: 358px;');
    expect(css).toContain('min-height: 292px;');
    expect(css).toContain('font-size: 22.6px;');
    expect(css).toContain('height: 78%;');
    expect(css).toContain('object-position: center bottom;');
    expect(css).toContain('object-position: 84% bottom;');
    expect(css).toContain('transparent 52%');
    expect(css).not.toContain('height: 74%');
    expect(css).not.toContain('height:74%');
    expect(css).not.toContain('object-fit: contain');
    expect(css).not.toContain('object-fit:contain');
    expect(css).not.toContain('cms-theme-preview__gift');

    expect(cmsCss).not.toMatch(/\.cms-theme-preview\s*\{/);
  });

  it('uses all four saved colors on desktop and supports tablet layout explicitly', () => {
    const { container, rerender } = render(
      <BannerFullPreview banner={slide} imageSrc="/cropped-art.png" device="desktop" language="en" fixedCopy={fixedCopy} />,
    );
    const preview = screen.getByRole('img', { name: /Unpublished desktop banner preview/ });
    expect(preview).toHaveAccessibleName(
      'Unpublished desktop banner preview. Pay and Manage Your Taxes Digitally. Choose the payment you need. Actions shown: Pay Income Tax; Other Tax.',
    );
    expect(preview).toHaveAttribute('data-preview-contract', BANNER_PREVIEW_CONTRACT_VERSION);
    expect(preview).toHaveAttribute('data-preview-device', 'desktop');
    expect(preview.getAttribute('data-preview-palette')).toBe('image');
    expect(preview.getAttribute('data-payment-service')).toBe('TAX_WITH_RETURN');
    expect(preview.getAttribute('style')).toContain('--preview-bg: #F1F6FA');
    expect(preview.getAttribute('style')).toContain('--preview-heading: #234868');
    expect(preview.getAttribute('style')).toContain('--preview-body: #375977');
    expect(preview.getAttribute('style')).toContain('--preview-outline: #265D79');
    expect(preview.getAttribute('style')).toContain('--preview-outline-text: #265D79');
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/cropped-art.png');
    expect(screen.getByText('Pay and Manage Your Taxes Digitally')).toBeInTheDocument();
    expect(screen.getByText('Choose the payment you need.')).toBeInTheDocument();
    expect(screen.getByText('Pay Income Tax')).toBeInTheDocument();
    expect(screen.getByText('Other Tax')).toBeInTheDocument();
    expect(container.querySelectorAll('.cms-theme-preview__actions span')).toHaveLength(2);

    rerender(<BannerFullPreview banner={slide} imageSrc="/cropped-art.png" device="tablet" language="en" fixedCopy={fixedCopy} />);
    const tabletPreview = screen.getByRole('img', { name: /Unpublished tablet banner preview/ });
    expect(tabletPreview).toHaveClass('cms-theme-preview--tablet');
    expect(tabletPreview).toHaveAttribute('data-preview-device', 'tablet');

    rerender(<BannerFullPreview banner={slide} imageSrc="/cropped-art.png" device="desktop" language="bn" fixedCopy={fixedCopy} />);
    const bnDesktopPreview = screen.getByRole('img', { name: /Unpublished desktop banner preview/ });
    expect(bnDesktopPreview).toHaveAttribute('lang', 'bn');
    expect(bnDesktopPreview).toHaveClass('cms-theme-preview--desktop');
  });

  it('switches to mobile and Bangla text without changing colors or image', () => {
    const { container } = render(
      <BannerFullPreview banner={slide} imageSrc="/cropped-art.png" device="mobile" language="bn" fixedCopy={fixedCopy} />,
    );
    const preview = screen.getByRole('img', { name: /Unpublished mobile banner preview/ });
    expect(preview).toHaveAccessibleName(
      'Unpublished mobile banner preview. ডিজিটালভাবে কর পরিশোধ ও পরিচালনা করুন। কর দিন, পেমেন্টের তথ্য রাখুন। Actions shown: আয়কর পরিশোধ করুন; অন্যান্য কর.',
    );
    expect(preview.getAttribute('style')).toContain('--preview-bg: #F1F6FA');
    expect(container.querySelector('.cms-theme-preview--mobile')).toBeInTheDocument();
    expect(container.querySelector('.cms-theme-preview__media')).toHaveAttribute('data-has-mobile-image', 'false');
    expect(container.querySelector('.cms-theme-preview__media img')?.getAttribute('src')).toBe('/cropped-art.png');
    expect(screen.getByText('ডিজিটালভাবে কর পরিশোধ ও পরিচালনা করুন')).toBeInTheDocument();
    expect(screen.getByText('কর দিন, পেমেন্টের তথ্য রাখুন।')).toBeInTheDocument();
    expect(screen.getByText('আয়কর পরিশোধ করুন')).toBeInTheDocument();
    expect(screen.getByText('অন্যান্য কর')).toBeInTheDocument();
  });

  it('keeps main banner actions paired and omits navigation controls on a single slide', () => {
    const intro = { ...slide, service_code: null, action_en: 'Pay Tax', action_bn: 'কর দিন' };
    for (const device of ['desktop', 'tablet', 'mobile'] as const) {
      const { container, unmount } = render(
        <BannerFullPreview banner={intro} imageSrc="/intro.png" device={device} language="en" fixedCopy={intro} />,
      );
      const preview = container.querySelector('.cms-theme-preview')!;
      expect(preview).not.toHaveAttribute('data-payment-service');
      expect(preview.querySelectorAll('.cms-theme-preview__actions span')).toHaveLength(2);
      expect(preview.querySelector('.cms-theme-preview__primary')).toHaveTextContent('Pay Income Tax');
      expect(preview.querySelector('.cms-theme-preview__outline')).toHaveTextContent('Other Tax');
      expect(preview).toHaveAttribute('data-preview-action-count', '2');
      expect(screen.queryByRole('button', { name: /Previous/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Next/ })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('supports multi-slide carousel navigation outside role="img" on desktop, tablet, and mobile', async () => {
    const user = userEvent.setup();
    const second = { ...slide, id: 'advance', service_code: 'ADVANCE_TAX', background_color: '#FFF6EC', heading_color: '#80420D', body_color: '#765334', outline_color: '#A65B19' };
    const slides = [
      { banner: slide, imageSrc: '/slide-1.png' },
      { banner: second, imageSrc: '/slide-2.png' },
    ];

    const { container, rerender } = render(
      <BannerFullPreview banner={slide} imageSrc="/slide-1.png" device="desktop" language="en" fixedCopy={fixedCopy} slides={slides} />,
    );
    const preview = screen.getByRole('img');
    expect(preview.querySelector('button, a, input, select, textarea, [tabindex]')).toBeNull();
    expect(container.querySelector('.cms-theme-preview__media img')).toHaveAttribute('src', '/slide-1.png');

    await user.click(screen.getByRole('button', { name: 'Next banner slide' }));
    expect(container.querySelector('.cms-theme-preview__media img')).toHaveAttribute('src', '/slide-2.png');
    expect(screen.getByRole('img').getAttribute('style')).toContain('--preview-bg: #FFF6EC');

    rerender(<BannerFullPreview banner={slide} imageSrc="/slide-1.png" device="mobile" language="en" fixedCopy={fixedCopy} slides={slides} />);
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(container.querySelector('.cms-theme-preview__media img')).toHaveAttribute('src', '/slide-1.png');
  });

  it('matches TaxPay service tokens when no custom palette was published', () => {
    const withoutPalette = { ...slide, background_color: null, heading_color: null, body_color: null, outline_color: null };
    const { container } = render(
      <BannerFullPreview banner={withoutPalette} imageSrc={null} device="desktop" language="en" />,
    );
    const preview = container.querySelector('.cms-theme-preview')!;
    expect(preview.getAttribute('data-preview-palette')).toBe('fallback');
    const fallback = TAXPAY_BANNER_FALLBACK_THEMES.TAX_WITH_RETURN;
    expect(preview.getAttribute('style')).toContain('--preview-bg: ' + fallback[0]);
    expect(preview.getAttribute('style')).toContain('--preview-heading: ' + fallback[1]);
    expect(preview.getAttribute('style')).toContain('--preview-outline: ' + fallback[3]);
    expect(preview.getAttribute('style')).toContain('--preview-outline-text: ' + fallback[1]);
  });

  it('preserves intentionally published custom headings and income-tax labels', () => {
    const custom = { ...fixedCopy, heading_en: 'Custom published heading', action_en: 'Custom income tax' };
    render(<BannerFullPreview banner={slide} imageSrc={null} device="desktop" language="en" fixedCopy={custom} />);
    expect(screen.getByText('Custom published heading')).toBeInTheDocument();
    expect(screen.getByText('Custom income tax')).toBeInTheDocument();
    expect(screen.getByText('Other Tax')).toBeInTheDocument();
  });

  it('falls back cleanly on invalid saved palette or broken image URL', () => {
    const onError = vi.fn();
    const partial = { ...slide, body_color: 'invalid' };
    const { container } = render(
      <BannerFullPreview
        banner={partial}
        imageSrc="https://broken.invalid/banner.png"
        fallbackImageSrc="/approved-fallback.webp"
        device="desktop"
        language="en"
        fixedCopy={fixedCopy}
        onImageError={onError}
      />,
    );
    const preview = container.querySelector('.cms-theme-preview')!;
    const fallback = TAXPAY_BANNER_FALLBACK_THEMES.TAX_WITH_RETURN;
    expect(preview).toHaveAttribute('data-preview-palette', 'fallback');
    expect(preview.getAttribute('style')).toContain('--preview-bg: ' + fallback[0]);

    const img = container.querySelector('.cms-theme-preview__media img')!;
    expect(img).toHaveAttribute('src', 'https://broken.invalid/banner.png');
    img.dispatchEvent(new Event('error'));
    expect(onError).toHaveBeenCalledOnce();
  });

  it('renders Home 2 surrounding context rail when enabled on desktop', () => {
    const { container } = render(
      <BannerFullPreview banner={slide} imageSrc="/intro.png" device="desktop" language="en" showSurroundingContext />,
    );
    expect(container.querySelector('.cms-preview-context-grid')).toBeInTheDocument();
    expect(screen.getByText('Find a payment record')).toBeInTheDocument();
    expect(screen.getByText('New to paying online?')).toBeInTheDocument();
  });
});
