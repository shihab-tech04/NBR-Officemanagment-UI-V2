import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BannerFullPreview, TAXPAY_BANNER_FALLBACK_THEMES } from './BannerFullPreview';

const slide = {
  service_code: 'TAX_WITH_RETURN',
  heading_en: 'Tax with Return', heading_bn: 'রিটার্নের সঙ্গে কর',
  mobile_heading_en: 'Tax with Return', mobile_heading_bn: 'রিটার্নের কর',
  description_en: 'Pay return tax', description_bn: 'রিটার্নের কর দিন',
  mobile_description_en: 'Pay return tax', mobile_description_bn: 'রিটার্নের কর দিন',
  action_en: 'Pay Tax with Return', action_bn: 'রিটার্নের কর দিন',
  background_color:'#F1F6FA', heading_color:'#234868',
  body_color:'#375977', outline_color:'#265D79',
};
const fixedCopy = {
  heading_en:'Tax payments, without the confusion', heading_bn:'কর পরিশোধে আর বিভ্রান্তি নয়।',
  mobile_heading_en:'Pay tax with confidence', mobile_heading_bn:'কর পরিশোধ সহজ করুন',
  description_en:'Choose the payment you need.', description_bn:'আপনার প্রয়োজনীয় পেমেন্ট বেছে নিন।',
  mobile_description_en:'Choose, pay and keep your record.', mobile_description_bn:'কর দিন, পেমেন্টের তথ্য রাখুন।',
  action_en:'Pay Tax', action_bn:'কর পরিশোধ',
};

describe('CMS preview is faithful to the TaxPay persisted palette', () => {
  it('keeps the uploaded panorama full-bleed across the desktop preview, like TaxPay', () => {
    // Protect the geometry itself: DOM-only tests cannot catch image scaling
    // when the preview shows a 50%-width media frame.
    const css=readFileSync(resolve(process.cwd(),'src/styles/office-taxpay-hero-preview.css'),'utf8');
    expect(css).toContain('object-fit:cover;object-position:right center');
    expect(css).toContain('object-fit:contain;object-position:center bottom');
    expect(css).toContain('height:74%');
    expect(css).toContain('--preview-text-edge');
  });

  it('uses all four saved colors on the full desktop banner, rather than fixed service colors', () => {
    const { container } = render(<BannerFullPreview banner={slide} imageSrc="/cropped-art.png" device="desktop"
      language="en" fixedCopy={fixedCopy} />);
    const preview = screen.getByRole('img', {name:/Unpublished desktop banner preview/});
    expect(preview).toHaveAccessibleName(
      'Unpublished desktop banner preview. Pay and Manage Your Taxes Digitally. Choose the payment you need. Actions shown: Pay Income Tax; Other Tax.',
    );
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
    expect(screen.queryByText('Gift Tax')).not.toBeInTheDocument();
    expect(screen.queryByText('আমার করের টাকায় গড়বো স্বদেশ')).not.toBeInTheDocument();
    expect(container.querySelectorAll('.cms-theme-preview__actions span')).toHaveLength(2);
  });
  it('switches to exact mobile and Bangla text without changing colors or image', () => {
    const { container } = render(<BannerFullPreview banner={slide} imageSrc="/cropped-art.png" device="mobile"
      language="bn" fixedCopy={fixedCopy} />);
    const preview=screen.getByRole('img',{name:/Unpublished mobile banner preview/});
    expect(preview).toHaveAccessibleName(
      'Unpublished mobile banner preview. ডিজিটালভাবে কর পরিশোধ ও পরিচালনা করুন। কর দিন, পেমেন্টের তথ্য রাখুন। Actions shown: আয়কর পরিশোধ করুন; অন্যান্য কর.',
    );
    expect(preview.getAttribute('style')).toContain('--preview-bg: #F1F6FA');
    expect(container.querySelector('.cms-theme-preview--mobile')).toBeInTheDocument();
    expect(container.querySelector('.cms-theme-preview__media img')?.getAttribute('src')).toBe('/cropped-art.png');
    expect(screen.getByText('ডিজিটালভাবে কর পরিশোধ ও পরিচালনা করুন')).toBeInTheDocument();
    expect(screen.getByText('কর দিন, পেমেন্টের তথ্য রাখুন।')).toBeInTheDocument();
    expect(screen.getByText('আয়কর পরিশোধ করুন')).toBeInTheDocument();
    expect(screen.getByText('অন্যান্য কর')).toBeInTheDocument();
    expect(screen.queryByText('দান কর')).not.toBeInTheDocument();
    expect(screen.queryByText('আমার করের টাকায় গড়বো স্বদেশ')).not.toBeInTheDocument();
  });
  it('keeps the main banner primary and outlined actions paired in desktop and mobile previews', () => {
    const intro={...slide,service_code:null,action_en:'Pay Tax',action_bn:'কর দিন'};
    for(const device of ['desktop','mobile'] as const) {
      const {container,unmount}=render(<BannerFullPreview banner={intro} imageSrc="/intro.png"
        device={device} language="en" fixedCopy={intro} />);
      const preview=container.querySelector('.cms-theme-preview')!;
      expect(preview).not.toHaveAttribute('data-payment-service');
      expect(preview.querySelectorAll('.cms-theme-preview__actions span')).toHaveLength(2);
      expect(preview.querySelector('.cms-theme-preview__primary')).toHaveTextContent('Pay Income Tax');
      expect(preview.querySelector('.cms-theme-preview__outline')).toHaveTextContent('Other Tax');
    expect(preview.querySelector('.cms-theme-preview__gift')).toBeNull();
      expect(preview).toHaveAttribute('data-preview-action-count','2');
      expect(preview.querySelector('.cms-theme-preview__media img')?.getAttribute('src')).toBe('/intro.png');
      unmount();
    }
  });
  it('matches TaxPay service tokens when no custom palette was published', () => {
    const withoutPalette={...slide,background_color:null,heading_color:null,body_color:null,outline_color:null};
    const { container }=render(<BannerFullPreview banner={withoutPalette} imageSrc={null} device="desktop"
      language="en" />);
    const preview=container.querySelector('.cms-theme-preview')!;
    expect(preview.getAttribute('data-preview-palette')).toBe('fallback');
    const fallback=TAXPAY_BANNER_FALLBACK_THEMES.TAX_WITH_RETURN;
    expect(preview.getAttribute('style')).toContain('--preview-bg: '+fallback[0]);
    expect(preview.getAttribute('style')).toContain('--preview-heading: '+fallback[1]);
    expect(preview.getAttribute('style')).toContain('--preview-outline: '+fallback[3]);
    expect(preview.getAttribute('style')).toContain('--preview-outline-text: '+fallback[1]);
    expect(TAXPAY_BANNER_FALLBACK_THEMES.ADVANCE_TAX[3]).toBe('#A65B19');
    expect(TAXPAY_BANNER_FALLBACK_THEMES.SOURCE_TAX_DEPOSIT[3]).toBe('#6D4BA8');
    expect(TAXPAY_BANNER_FALLBACK_THEMES.TRAVEL_TAX[3]).toBe('#0C6D8D');
  });

  it('matches Home 2 two-action geometry without retired gift CTA', () => {
    const css=readFileSync(resolve(process.cwd(),'src/styles/office-taxpay-hero-preview.css'),'utf8');
    expect(css).toContain('display:flex;flex-wrap:wrap;gap:10px');
    expect(css).toContain('grid-template-columns:minmax(0,1fr) minmax(0,1fr)');
    expect(css).not.toContain('cms-theme-preview__gift');
  });
  it('preserves intentionally published custom headings and income-tax labels', () => {
    const custom={...fixedCopy,heading_en:'Custom published heading',action_en:'Custom income tax'};
    render(<BannerFullPreview banner={slide} imageSrc={null} device="desktop" language="en" fixedCopy={custom}/>);
    expect(screen.getByText('Custom published heading')).toBeInTheDocument();
    expect(screen.getByText('Custom income tax')).toBeInTheDocument();
    expect(screen.getByText('Other Tax')).toBeInTheDocument();
  });
  it('falls back as a complete theme if any saved palette color is invalid', () => {
    const partial={...slide,body_color:'invalid'};
    const {container}=render(<BannerFullPreview banner={partial} imageSrc={null} device="desktop"
      language="en" fixedCopy={fixedCopy} />);
    const preview=container.querySelector('.cms-theme-preview')!;
    const fallback=TAXPAY_BANNER_FALLBACK_THEMES.TAX_WITH_RETURN;
    expect(preview).toHaveAttribute('data-preview-palette','fallback');
    expect(preview.getAttribute('style')).toContain('--preview-bg: '+fallback[0]);
    expect(preview.getAttribute('style')).toContain('--preview-heading: '+fallback[1]);
    expect(preview.getAttribute('style')).toContain('--preview-body: '+fallback[2]);
    expect(preview.getAttribute('style')).toContain('--preview-outline: '+fallback[3]);
  });

  it('keeps mobile media background-layered and isolates Home 2 styles from legacy fixed-left overrides', () => {
    const previewCss = readFileSync(resolve(process.cwd(), 'src/styles/office-taxpay-hero-preview.css'), 'utf8');
    const cmsCss = readFileSync(resolve(process.cwd(), 'src/styles/content-management.css'), 'utf8');
    expect(previewCss).toContain('.cms-theme-preview--mobile[data-preview-action-count="2"] .cms-theme-preview__media {position:absolute;inset:0;width:100%;height:100%;}');
    expect(previewCss).toContain('.cms-theme-preview[data-fixed-left="true"][data-preview-action-count="2"] .cms-theme-preview__actions');
    expect(cmsCss).toContain(':not([data-preview-action-count="2"])');
  });
});
