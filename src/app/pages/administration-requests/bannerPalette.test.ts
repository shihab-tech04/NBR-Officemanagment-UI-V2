import { describe, expect, it } from 'vitest';
import {
  FALLBACK_PALETTE,
  backgroundFromArtworkLeft,
  backgroundFromArtworkTop,
  harmonizedBannerBackground,
  contrastRatio,
  paletteHueDistance,
  paletteFromArtworkSet,
  paletteFromPixels,
  validateBannerPalette,
} from './bannerPalette';

function pixels(colors: [number, number, number][]): Uint8ClampedArray {
  return new Uint8ClampedArray(colors.flatMap(c => [...c, 255]));
}

function makeGrid(width: number, height: number, fill: (x: number, y: number) => [number, number, number, number?]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = fill(x, y);
      const i = (y * width + x) * 4;
      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = a;
    }
  }
  return out;
}

describe('cropped banner palette extraction', () => {
  it('does not mix a cool paper backdrop with an unrelated warm illustrated theme', () => {
    const colors:[number,number,number][]=[];
    for(let y=0;y<30;y++) for(let x=0;x<70;x++) {
      colors.push(x<15 ? [225,238,247] : [180,105,44]);
    }
    const bytes=pixels(colors),palette=paletteFromPixels(bytes,70,30);
    expect(backgroundFromArtworkLeft(bytes,70,30)).toBe('#E1EEF7');
    expect(palette.background_color).not.toBe('#E1EEF7');
    const channels=[1,3,5].map(i=>parseInt(palette.background_color!.slice(i,i+2),16));
    expect(Math.max(...channels)-Math.min(...channels)).toBeLessThanOrEqual(6);
    expect(parseInt(palette.heading_color!.slice(1,3),16)).toBeGreaterThan(
      parseInt(palette.heading_color!.slice(5,7),16));
    expect(validateBannerPalette(palette)).toBeNull();
  });

  it('neutralizes the measured cream edge behind a blue image motif without changing ink', () => {
    const neutral=harmonizedBannerBackground('#F9F0E4',199.5,'#F0F6F9');
    expect(neutral).toBe('#F1EFED');
    const palette={background_color:neutral,heading_color:'#1B4D65',body_color:'#315A6D',outline_color:'#1F5D7A'};
    expect(validateBannerPalette(palette)).toBeNull();
    for(const ink of [palette.heading_color,palette.body_color,palette.outline_color]) {
      expect(contrastRatio(neutral,ink)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the exact pale image edge when its hue agrees with the motif', () => {
    expect(harmonizedBannerBackground('#E0F1F6',190,'#EFF9FA')).toBe('#E0F1F6');
    const neutral=harmonizedBannerBackground('#F2DFB8',190,'#EFF9FA');
    const rgb=[1,3,5].map(i=>parseInt(neutral.slice(i,i+2),16));
    expect(Math.max(...rgb)-Math.min(...rgb)).toBeLessThanOrEqual(6);
    expect(neutral).not.toBe('#EFF9FA');
    expect(harmonizedBannerBackground(null,190,'#EFF9FA')).toBe('#EFF9FA');
  });

  it('ignores left-side dark ink and transparent pixels rather than tinting from them', () => {
    const colors:[number,number,number][]=[];
    for(let y=0;y<20;y++) for(let x=0;x<50;x++) colors.push(x<10?[33,33,33]:[65,141,183]);
    expect(backgroundFromArtworkLeft(pixels(colors),50,20)).toBeNull();
  });

  it('takes a broad pale purple watercolor wash instead of small strong olive props', () => {
    const colors: [number,number,number][] = [];
    for(let y=0;y<40;y++) for(let x=0;x<120;x++) {
      const purpleSky=x>22 && x<103 && y<28;
      colors.push(purpleSky ? [222,192,232] : [147,125,48]);
    }
    const theme=paletteFromPixels(pixels(colors),120,40);
    expect(validateBannerPalette(theme)).toBeNull();
    const text=theme.heading_color!;
    expect(parseInt(text.slice(5,7),16)).toBeGreaterThan(parseInt(text.slice(3,5),16));
    expect(parseInt(text.slice(1,3),16)).toBeGreaterThan(parseInt(text.slice(3,5),16));
  });

  it('picks a broad warm travel watercolor even when it has small teal details', () => {
    const colors:[number,number,number][]=[];
    for(let y=0;y<40;y++)for(let x=0;x<120;x++) {
      const warmSky=x>22 && x<103 && y<28;
      colors.push(warmSky?[243,227,195]:[31,137,166]);
    }
    const theme=paletteFromPixels(pixels(colors),120,40);
    expect(validateBannerPalette(theme)).toBeNull();
    expect(parseInt(theme.heading_color!.slice(1,3),16))
      .toBeGreaterThan(parseInt(theme.heading_color!.slice(5,7),16));
  });

  it('uses a dominant purple hue but produces a light surface and AA-dark text', () => {
    const colors: [number,number,number][] = [];
    for(let i=0;i<400;i++) colors.push(i<340?[168,116,206]:[32,187,99]);
    const palette=paletteFromPixels(pixels(colors),20,20);
    expect(validateBannerPalette(palette)).toBeNull();
    expect(palette.background_color).not.toEqual(FALLBACK_PALETTE.background_color);
    for(const key of ['heading_color','body_color','outline_color'] as const) {
      expect(contrastRatio(palette.background_color!,palette[key]!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('chooses the painted blue/teal scene over the warm paper text area', () => {
    const colors: [number,number,number][] = [];
    for(let y=0;y<20;y++) for(let x=0;x<50;x++) {
      colors.push(x < 23 ? [219,189,146] : [93,165,185]);
    }
    const palette=paletteFromPixels(pixels(colors),50,20);
    expect(validateBannerPalette(palette)).toBeNull();
    const background=palette.background_color!;
    const dark=palette.heading_color!;
    const rgb=[1,3,5].map(i=>parseInt(background.slice(i,i+2),16));
    expect(Math.max(...rgb)-Math.min(...rgb)).toBeLessThanOrEqual(6);
    expect(parseInt(dark.slice(5,7),16)).toBeGreaterThan(parseInt(dark.slice(1,3),16));
  });

  it('selects a distributed blue-teal illustration instead of a concentrated small brown accent', () => {
    const colors: [number, number, number][] = [];
    for(let y=0;y<24;y++)for(let x=0;x<60;x++) {
      if(x<27) colors.push([239,236,230]);
      else if(x<38) colors.push([174,124,70]);
      else if(x<48) colors.push([75,153,184]);
      else colors.push([78,165,153]);
    }
    const p=paletteFromPixels(pixels(colors),60,24);
    expect(validateBannerPalette(p)).toBeNull();
    const heading=p.heading_color!;
    expect(parseInt(heading.slice(5,7),16)).toBeGreaterThan(parseInt(heading.slice(1,3),16));
  });

  it('darkens outlined ink on real pale paper rather than abandoning the image hue', () => {
    const colors:[number,number,number][]=[];
    for(let y=0;y<20;y++) for(let x=0;x<50;x++)
      colors.push(x<23?[229,226,212]:[182,113,40]);
    const palette=paletteFromPixels(pixels(colors),50,20);
    expect(palette).not.toEqual(FALLBACK_PALETTE);
    expect(validateBannerPalette(palette)).toBeNull();
    expect(contrastRatio(palette.background_color!,palette.outline_color!)).toBeGreaterThanOrEqual(4.5);
  });

  it('selects a broad blue watercolor scene instead of warm paper when both are significant', () => {
    const colors:[number,number,number][]=[];
    for(let y=0;y<40;y++)for(let x=0;x<120;x++){
      if(x<24)colors.push([239,232,213]);
      else if(y<29 && x<82)colors.push([230,207,172]);
      else if(y<29 && x<116)colors.push([134,185,206]);
      else colors.push([237,236,224]);
    }
    const result=paletteFromPixels(pixels(colors),120,40);
    expect(validateBannerPalette(result)).toBeNull();
    const dark=result.heading_color!;
    expect(parseInt(dark.slice(5,7),16)).toBeGreaterThan(parseInt(dark.slice(1,3),16));
  });

  it('keeps the intended warm hue when the painted motif really is amber', () => {
    const colors: [number,number,number][]=[];
    for(let y=0;y<20;y++)for(let x=0;x<50;x++) colors.push(x<23?[229,226,212]:[182,113,40]);
    const palette=paletteFromPixels(pixels(colors),50,20);
    expect(validateBannerPalette(palette)).toBeNull();
    expect(parseInt(palette.heading_color!.slice(1,3),16)).toBeGreaterThan(
      parseInt(palette.heading_color!.slice(5,7),16));
  });

  it('falls back to approved colors for a colorless or unreadable image', () => {
    expect(paletteFromPixels(pixels(Array.from({length:400},()=>[241,241,241])),20,20))
      .toEqual(FALLBACK_PALETTE);
  });

  it('rejects unrelated manually selected hues even when their contrast is accessible', () => {
    const mismatched={background_color:'#F2EAD7', heading_color:'#164D7A',
      body_color:'#285B82',outline_color:'#164D7A'};
    expect(validateBannerPalette(mismatched)).toMatch(/one color family/);
    expect(paletteHueDistance('#F2EAD7','#164D7A')).toBeGreaterThan(35);
    const coordinated={...mismatched,background_color:'#E8F3FB'};
    expect(validateBannerPalette(coordinated)).toBeNull();
  });

  it('rejects dark backgrounds, incomplete palettes, and invisible manual overrides', () => {
    expect(validateBannerPalette({...FALLBACK_PALETTE,background_color:'#111111'})).toMatch(/light/);
    expect(validateBannerPalette({...FALLBACK_PALETTE,heading_color:null})).toMatch(/four/);
    expect(validateBannerPalette({...FALLBACK_PALETTE,heading_color:'#EAF2FF'})).toMatch(/contrast/);
  });

  it('extracts neutral slate tones for a tonal grayscale illustration instead of safe blue', () => {
    const grayscale = makeGrid(90, 40, (x, y) => {
      if (x < 35) return [242, 243, 245];
      if ((x + y) % 5 === 0) return [42, 46, 54];
      return [175, 179, 186];
    });
    const palette = paletteFromPixels(grayscale, 90, 40, 'desktop');
    expect(validateBannerPalette(palette)).toBeNull();
    expect(palette.background_color).toBe('#F2F3F5');
    expect(palette.heading_color).toBe('#1A2332');
  });

  it('excludes transparent pixels and extracts mobile upper-edge composition accurately', () => {
    const mobile = makeGrid(76, 52, (_x, y) => {
      if (y < 10) return [220, 246, 232, 255]; // pale mint upper blend
      if (y < 20) return [255, 0, 0, 0]; // transparent band must be ignored
      return [44, 134, 108, 255]; // deep emerald artwork
    });
    expect(backgroundFromArtworkTop(mobile, 76, 52)).toBe('#DCF6E8');
    const palette = paletteFromPixels(mobile, 76, 52, 'mobile');
    expect(validateBannerPalette(palette)).toBeNull();
    expect(palette.background_color).toBe('#DCF6E8');
    expect(parseInt(palette.heading_color!.slice(3, 5), 16)).toBeGreaterThan(
      parseInt(palette.heading_color!.slice(1, 3), 16),
    );
  });

  it('is 100% upload-order independent across paired desktop and mobile artworks', () => {
    const desktop = makeGrid(120, 40, (x) => (x < 40 ? [232, 243, 250] : [54, 126, 176]));
    const mobile = makeGrid(76, 52, (_x, y) => (y < 12 ? [232, 243, 250] : [64, 140, 182]));

    const firstDesktop = paletteFromArtworkSet([
      { pixels: desktop, width: 120, height: 40, device: 'desktop' },
      { pixels: mobile, width: 76, height: 52, device: 'mobile' },
    ]);
    const firstMobile = paletteFromArtworkSet([
      { pixels: mobile, width: 76, height: 52, device: 'mobile' },
      { pixels: desktop, width: 120, height: 40, device: 'desktop' },
    ]);

    expect(firstDesktop).toEqual(firstMobile);
    expect(validateBannerPalette(firstDesktop)).toBeNull();
  });

  it('resists a tiny saturated accent inside a broad calm scene', () => {
    const scene = makeGrid(120, 40, (x, y) => {
      if (x >= 90 && x < 98 && y >= 22 && y < 30) return [225, 42, 42]; // tiny bright crimson accent (<3%)
      if (x < 35) return [233, 244, 248];
      return [62, 132, 166]; // broad ocean blue
    });
    const palette = paletteFromPixels(scene, 120, 40, 'desktop');
    expect(validateBannerPalette(palette)).toBeNull();
    expect(parseInt(palette.heading_color!.slice(5, 7), 16)).toBeGreaterThan(
      parseInt(palette.heading_color!.slice(1, 3), 16),
    );
  });
});
