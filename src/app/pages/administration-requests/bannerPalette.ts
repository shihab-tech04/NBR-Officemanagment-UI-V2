/**
 * Deterministic, perceptual OKLab/OKLCH image-aware banner palette extraction.
 * Analyzes actual cropped pixels across visible desktop/mobile artwork regions
 * without external APIs, network uploads, or modification of cropped pixels.
 */
export type BannerPalette = {
  background_color: string | null;
  heading_color: string | null;
  body_color: string | null;
  outline_color: string | null;
};
export type PaletteKey = keyof BannerPalette;
export type ArtworkDeviceKind = 'desktop' | 'mobile';

export const PALETTE_KEYS: PaletteKey[] = [
  'background_color', 'heading_color', 'body_color', 'outline_color',
];
export const EMPTY_PALETTE: BannerPalette = {
  background_color: null, heading_color: null, body_color: null, outline_color: null,
};
export const FALLBACK_PALETTE: BannerPalette = {
  background_color: '#EAF2FF', heading_color: '#1E4484',
  body_color: '#354F75', outline_color: '#1E4484',
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
function toHex(n: number): string {
  return Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0').toUpperCase();
}
function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

// --- Perceptual OKLab / OKLCH conversions (Ottosson) ---
function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function linearToSrgb(x: number): number {
  const clamped = clamp(x, 0, 1);
  const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * (clamped ** (1 / 2.4)) - 0.055;
  return s * 255;
}

export type OklabColor = { L: number; a: number; b: number };
export type OklchColor = { L: number; C: number; H: number };

export function rgbToOklab(r: number, g: number, b: number): OklabColor {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  };
}

export function oklabToOklch(lab: OklabColor): OklchColor {
  const C = Math.hypot(lab.a, lab.b);
  const H = C < 1e-6 ? 0 : ((Math.atan2(lab.b, lab.a) * 180 / Math.PI) + 360) % 360;
  return { L: lab.L, C, H };
}

function oklabToLinearRgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

function inGamut(lr: number, lg: number, lb: number): boolean {
  return lr >= -0.0005 && lr <= 1.0005 && lg >= -0.0005 && lg <= 1.0005 && lb >= -0.0005 && lb <= 1.0005;
}

export function oklchToRgb(L: number, C: number, H: number): [number, number, number] {
  const rad = (H * Math.PI) / 180;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);
  let lo = 0;
  let hi = Math.max(0, C);
  const [r0, g0, b0] = oklabToLinearRgb(L, hi * cosH, hi * sinH);
  if (!inGamut(r0, g0, b0)) {
    for (let step = 0; step < 14; step++) {
      const mid = (lo + hi) * 0.5;
      const [mr, mg, mb] = oklabToLinearRgb(L, mid * cosH, mid * sinH);
      if (inGamut(mr, mg, mb)) lo = mid;
      else hi = mid;
    }
    hi = lo;
  }
  const [lr, lg, lb] = oklabToLinearRgb(L, hi * cosH, hi * sinH);
  return [
    Math.round(linearToSrgb(lr)),
    Math.round(linearToSrgb(lg)),
    Math.round(linearToSrgb(lb)),
  ];
}

export function oklchToHex(L: number, C: number, H: number): string {
  const [r, g, b] = oklchToRgb(L, C, H);
  return rgbToHex(r, g, b);
}

// --- WCAG luminance, contrast & server-compatible hue validation ---
function luminance(hex: string): number {
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
}
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
/** Match the tint and the readable ink to one color family, not just AA. */
export function paletteHue(hex: string): number | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  if (delta < .025) return null; // near-neutral paper has no reliable hue
  let h = 0;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  return ((h * 60) % 360 + 360) % 360;
}
export function paletteHueDistance(a: string, b: string): number | null {
  const x = paletteHue(a), y = paletteHue(b);
  return x === null || y === null ? null : Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
}

export function validateBannerPalette(palette: BannerPalette): string | null {
  const values = PALETTE_KEYS.map(key => palette[key]);
  if (values.every(value => value == null)) return null; // historical banners
  if (values.some(value => typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)))
    return 'All four banner colors must be valid six-digit hex values.';
  const background = palette.background_color!;
  if (luminance(background) < .72) return 'The banner background must be a light shade.';
  if (PALETTE_KEYS.slice(1).some(key => contrastRatio(background, palette[key]!) < 4.5))
    return 'The heading, body, and outlined button need at least 4.5:1 contrast.';
  const heading = palette.heading_color!;
  // The light backdrop may be virtually neutral paper, which has no reliable
  // hue. Chromatic backdrops and all colored ink must be one visual family.
  const visualColors = [heading, palette.body_color!, palette.outline_color!];
  if (visualColors.some(color => {
    const distance = paletteHueDistance(heading, color);
    return distance !== null && distance > 32;
  }) || visualColors.some(color => {
    const distance = paletteHueDistance(background, color);
    return distance !== null && distance > 35;
  })) return 'The background, heading, body, and button must share one color family.';
  return null;
}

// --- Blending edge extraction (desktop left edge & mobile upper edge) ---
function sampleBlendRegion(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  region: 'left' | 'top',
): string | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return null;
  const maxX = region === 'left' ? Math.max(1, Math.round(width * 0.14)) : width;
  const maxY = region === 'top' ? Math.max(1, Math.round(height * 0.20)) : height;
  const stepX = region === 'left' ? 1 : 2;
  const stepY = region === 'top' ? 1 : 2;
  let red = 0, green = 0, blue = 0, samples = 0, expectedCount = 0;

  for (let y = 0; y < maxY; y += stepY) {
    for (let x = 0; x < maxX; x += stepX) {
      expectedCount++;
      const i = (y * width + x) * 4;
      if (pixels[i + 3] < 210) continue;
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      if ((max + min) / 2 < 170) continue;
      red += r; green += g; blue += b; samples++;
    }
  }
  if (samples < Math.max(4, expectedCount * 0.16)) return null;
  let r = red / samples, g = green / samples, b = blue / samples;
  let hex = rgbToHex(r, g, b);
  for (let step = 0; step < 16 && luminance(hex) < 0.72; step++) {
    r = r * 0.90 + 255 * 0.10;
    g = g * 0.90 + 255 * 0.10;
    b = b * 0.90 + 255 * 0.10;
    hex = rgbToHex(r, g, b);
  }
  return luminance(hex) >= 0.72 ? hex : null;
}

/** Measures the light left blending edge on panoramic desktop banners. */
export function backgroundFromArtworkLeft(pixels: Uint8ClampedArray, width: number, height: number): string | null {
  return sampleBlendRegion(pixels, width, height, 'left');
}

/** Measures the light upper blending edge on vertical/compact mobile banners. */
export function backgroundFromArtworkTop(pixels: Uint8ClampedArray, width: number, height: number): string | null {
  return sampleBlendRegion(pixels, width, height, 'top');
}

/**
 * Keeps the exact pale artwork edge when its hue family agrees with the motif,
 * or creates a neutral paper bridge when warm/cool paper meets a contrasting motif.
 */
export function harmonizedBannerBackground(
  sampledEdge: string | null, motifHue: number, generatedBackground: string,
): string {
  if (!sampledEdge) return generatedBackground;
  const c = [1, 3, 5].map(i => parseInt(sampledEdge.slice(i, i + 2), 16) / 255);
  const high = Math.max(...c), low = Math.min(...c), delta = high - low;
  if (delta < 0.055) return generatedBackground;
  let edgeHue = 0;
  if (high === c[0]) edgeHue = ((c[1] - c[2]) / delta) % 6;
  else if (high === c[1]) edgeHue = (c[2] - c[0]) / delta + 2;
  else edgeHue = (c[0] - c[1]) / delta + 4;
  edgeHue = (edgeHue * 60 + 360) % 360;
  const diff = Math.abs(edgeHue - motifHue);
  if (Math.min(diff, 360 - diff) <= 24) return sampledEdge;

  const mean = c.reduce((sum, value) => sum + value, 0) / 3;
  const keep = Math.min(0.2, 0.018 / delta);
  let rgb = c.map(value => (mean * (1 - keep) + value * keep) * 255);
  let neutral = '#' + rgb.map(toHex).join('');
  for (let i = 0; i < 16 && luminance(neutral) < 0.72; i++) {
    rgb = rgb.map(value => value * 0.85 + 255 * 0.15);
    neutral = '#' + rgb.map(toHex).join('');
  }
  return luminance(neutral) >= 0.72 ? neutral : generatedBackground;
}

// --- Perceptual histogram & spatial composition analysis ---
const OKLCH_BUCKETS = 24;
const GRID_COLS = 6;
const GRID_ROWS = 4;

type BucketAccum = {
  weight: number;
  sumCos: number;
  sumSin: number;
  sumC: number;
  sumL: number;
  darkWeight: number;
  darkSumCos: number;
  darkSumSin: number;
  darkSumC: number;
  cells: Uint16Array;
  washWeight: number;
  washSumCos: number;
  washSumSin: number;
  washSumC: number;
  washPixels: number;
};

type AnalyzedSource = {
  device: ArtworkDeviceKind;
  buckets: BucketAccum[];
  sampled: number;
  colored: number;
  washTotal: number;
  lSum: number;
  lSqSum: number;
  darkNeutralCount: number;
  lightNeutralCount: number;
  blendEdge: string | null;
};

function createEmptyBuckets(): BucketAccum[] {
  return Array.from({ length: OKLCH_BUCKETS }, () => ({
    weight: 0,
    sumCos: 0,
    sumSin: 0,
    sumC: 0,
    sumL: 0,
    darkWeight: 0,
    darkSumCos: 0,
    darkSumSin: 0,
    darkSumC: 0,
    cells: new Uint16Array(GRID_COLS * GRID_ROWS),
    washWeight: 0,
    washSumCos: 0,
    washSumSin: 0,
    washSumC: 0,
    washPixels: 0,
  }));
}

function analyzePixelBuffer(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  device?: ArtworkDeviceKind,
): AnalyzedSource {
  const inferredDevice: ArtworkDeviceKind = device ?? (width / Math.max(1, height) >= 1.9 ? 'desktop' : 'mobile');
  const buckets = createEmptyBuckets();
  let sampled = 0;
  let colored = 0;
  let washTotal = 0;
  let lSum = 0;
  let lSqSum = 0;
  let darkNeutralCount = 0;
  let lightNeutralCount = 0;

  const strideX = width > 200 ? 2 : width > 90 ? 2 : 1;
  const strideY = height > 200 ? 2 : height > 90 ? 2 : 1;

  for (let y = 0; y < height; y += strideY) {
    const ny = y / Math.max(1, height - 1);
    const row = Math.min(GRID_ROWS - 1, Math.floor((y / Math.max(1, height)) * GRID_ROWS));
    for (let x = 0; x < width; x += strideX) {
      const i = (y * width + x) * 4;
      const alpha = pixels[i + 3];
      if (alpha < 180) continue; // exclude transparent pixels
      sampled++;
      const nx = x / Math.max(1, width - 1);
      const col = Math.min(GRID_COLS - 1, Math.floor((x / Math.max(1, width)) * GRID_COLS));
      const cellIdx = row * GRID_COLS + col;

      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      const lab = rgbToOklab(r, g, b);
      const lch = oklabToOklch(lab);
      lSum += lch.L;
      lSqSum += lch.L * lch.L;
      if (lch.L < 0.45) darkNeutralCount++;
      else if (lch.L > 0.78) lightNeutralCount++;

      // Ignore extreme near-white/black noise or nearly achromatic pixels
      const high = Math.max(r, g, b) / 255, low = Math.min(r, g, b) / 255, delta = high - low;
      const hslLight = (high + low) / 2;
      const hslSat = delta === 0 ? 0 : delta / (1 - Math.abs(2 * hslLight - 1));
      if (lch.C < 0.022 || lch.L < 0.16 || lch.L > 0.988 || delta < 0.018 || hslSat < 0.065) continue;

      const bucketIdx = Math.floor(lch.H / (360 / OKLCH_BUCKETS)) % OKLCH_BUCKETS;
      const rad = (lch.H * Math.PI) / 180;
      const bucket = buckets[bucketIdx];

      // Device-aware spatial composition weighting:
      // - Desktop 3:1 panorama: text sits on the left (~38%), primary scene fills right ~62%
      // - Mobile ~1.48:1 banner: upper ~22% is blend surface, lower ~78% holds artwork composition
      const isDesktop = inferredDevice === 'desktop';
      const spatialWeight = isDesktop
        ? (nx < 0.36 ? 0.22 : nx < 0.55 ? 0.95 : 1.45)
        : (ny < 0.18 ? 0.28 : ny < 0.88 ? 1.35 : 0.95);

      const inWashZone = isDesktop
        ? (nx > 0.18 && nx < 0.86 && ny < 0.72 && hslLight > 0.45 && hslLight < 0.985 && hslSat > 0.08 && delta > 0.045)
        : (ny >= 0.14 && ny <= 0.88 && nx > 0.06 && nx < 0.94 && hslLight > 0.42 && hslLight < 0.985 && hslSat > 0.08 && delta > 0.045);

      if (inWashZone) {
        washTotal++;
        const washW = Math.sqrt(Math.min(0.28, lch.C) / 0.28) * spatialWeight;
        bucket.washPixels++;
        bucket.washWeight += washW;
        bucket.washSumCos += Math.cos(rad) * washW;
        bucket.washSumSin += Math.sin(rad) * washW;
        bucket.washSumC += lch.C * washW;
      }

      // Skip pale low-chroma glare in foreground motif tally so genuine painted color shines
      if (hslSat < 0.12 || hslLight > 0.92 || (hslLight > 0.80 && delta < 0.16)) continue;

      colored++;
      // Cap chroma contribution so a tiny hyper-saturated flower/accent cannot overpower broad composition
      const chromaCap = clamp(lch.C, 0.025, 0.115);
      const weight = spatialWeight * Math.pow(chromaCap / 0.115, 0.85) * (0.6 + Math.min(0.4, delta));
      bucket.weight += weight;
      bucket.sumCos += Math.cos(rad) * weight;
      bucket.sumSin += Math.sin(rad) * weight;
      bucket.sumC += lch.C * weight;
      bucket.sumL += lch.L * weight;
      bucket.cells[cellIdx]++;

      if (lch.L <= 0.48 && lch.C >= 0.025) {
        bucket.darkWeight += weight;
        bucket.darkSumCos += Math.cos(rad) * weight;
        bucket.darkSumSin += Math.sin(rad) * weight;
        bucket.darkSumC += lch.C * weight;
      }
    }
  }

  const blendEdge = inferredDevice === 'desktop'
    ? backgroundFromArtworkLeft(pixels, width, height)
    : backgroundFromArtworkTop(pixels, width, height);

  return {
    device: inferredDevice,
    buckets,
    sampled,
    colored,
    washTotal,
    lSum,
    lSqSum,
    darkNeutralCount,
    lightNeutralCount,
    blendEdge,
  };
}

function rgbHexToHslHue(hex: string): number | null {
  return paletteHue(hex);
}

function synthesizeThemeFromHue(
  oklchHue: number,
  representativeChroma: number,
  darkAnchor: { H: number; C: number } | null,
  blendEdge: string | null,
): BannerPalette {
  // Effective perceptual hue blended gently toward dark anchor if present
  const anchorH = darkAnchor
    ? (Math.atan2(
        0.78 * Math.sin((oklchHue * Math.PI) / 180) + 0.22 * Math.sin((darkAnchor.H * Math.PI) / 180),
        0.78 * Math.cos((oklchHue * Math.PI) / 180) + 0.22 * Math.cos((darkAnchor.H * Math.PI) / 180),
      ) * 180 / Math.PI + 360) % 360
    : oklchHue;

  // Light perceptual surface in the extracted OKLCH family
  const bgChroma = clamp(representativeChroma * 0.26, 0.014, 0.028);
  let generatedBg = oklchToHex(0.968, bgChroma, oklchHue);
  if (luminance(generatedBg) < 0.72) generatedBg = oklchToHex(0.978, 0.016, oklchHue);

  // Use RGB/HSL hue bridge for seamless left/top blending & server-validator compatibility
  const motifHslHue = rgbHexToHslHue(oklchToHex(0.62, Math.max(0.08, representativeChroma), anchorH)) ?? anchorH;
  const background_color = harmonizedBannerBackground(blendEdge, motifHslHue, generatedBg);
  const bgHue = paletteHue(background_color);

  const inkC = clamp((darkAnchor ? (representativeChroma * 0.65 + darkAnchor.C * 0.35) : representativeChroma) * 0.65, 0.055, 0.115);

  const pickInk = (startL: number, chroma: number, minContrast: number, referenceHex?: string): string => {
    // Try perceptual OKLCH sweep first, checking contrast AND server hue-family constraint
    for (let L = startL; L >= 0.14; L -= 0.02) {
      const hex = oklchToHex(L, chroma, anchorH);
      if (contrastRatio(background_color, hex) < minContrast) continue;
      if (bgHue !== null) {
        const bgDist = paletteHueDistance(background_color, hex);
        if (bgDist !== null && bgDist > 30) continue;
      }
      if (referenceHex) {
        const inkDist = paletteHueDistance(referenceHex, hex);
        if (inkDist !== null && inkDist > 26) continue;
      }
      return hex;
    }
    // If edge hue differs slightly in HSL, nudge chroma down cleanly toward dark slate in the family
    for (let c = chroma * 0.7; c >= 0.02; c -= 0.015) {
      for (let L = startL; L >= 0.14; L -= 0.025) {
        const hex = oklchToHex(L, c, anchorH);
        if (contrastRatio(background_color, hex) >= minContrast) {
          const bgDist = bgHue !== null ? paletteHueDistance(background_color, hex) : null;
          const inkDist = referenceHex ? paletteHueDistance(referenceHex, hex) : null;
          if ((bgDist === null || bgDist <= 30) && (inkDist === null || inkDist <= 26)) return hex;
        }
      }
    }
    return '#172033';
  };

  const heading_color = pickInk(0.32, inkC, 6.2);
  const body_color = pickInk(0.42, clamp(inkC * 0.65, 0.035, 0.075), 4.8, heading_color);
  const outline_color = pickInk(0.38, clamp(inkC * 1.05, 0.06, 0.125), 4.8, heading_color);

  const candidate: BannerPalette = { background_color, heading_color, body_color, outline_color };
  return validateBannerPalette(candidate) ? FALLBACK_PALETTE : candidate;
}

function synthesizeNeutralIllustrationPalette(blendEdge: string | null): BannerPalette {
  const bg = blendEdge && paletteHue(blendEdge) === null && luminance(blendEdge) >= 0.72
    ? blendEdge
    : '#F3F5F8';
  const palette: BannerPalette = {
    background_color: bg,
    heading_color: '#1A2332',
    body_color: '#3A4659',
    outline_color: '#25354D',
  };
  return validateBannerPalette(palette) ? FALLBACK_PALETTE : palette;
}

export type BannerArtworkPixels = {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  device?: ArtworkDeviceKind;
};

/**
 * Deterministic, upload-order-independent extraction across paired desktop and/or
 * mobile artworks. Canonical device ordering ('desktop' then 'mobile') guarantees
 * identical output regardless of input array order.
 */
export function paletteFromArtworkSet(artworks: BannerArtworkPixels[]): BannerPalette {
  const valid = artworks.filter(a => a.width > 0 && a.height > 0 && a.pixels.length >= a.width * a.height * 4);
  if (!valid.length) return FALLBACK_PALETTE;

  // Sort deterministically by canonical device ('desktop' < 'mobile') then dimensions
  const sorted = [...valid].sort((a, b) => {
    const da = a.device ?? (a.width / Math.max(1, a.height) >= 1.9 ? 'desktop' : 'mobile');
    const db = b.device ?? (b.width / Math.max(1, b.height) >= 1.9 ? 'desktop' : 'mobile');
    if (da !== db) return da === 'desktop' ? -1 : 1;
    return a.width - b.width || a.height - b.height;
  });

  const analyzed = sorted.map(item => analyzePixelBuffer(item.pixels, item.width, item.height, item.device));
  const hasDesktop = analyzed.some(a => a.device === 'desktop');
  const hasMobile = analyzed.some(a => a.device === 'mobile');

  const combined = createEmptyBuckets();
  let totalSampled = 0;
  let totalColored = 0;
  let totalWash = 0;
  let totalLSum = 0;
  let totalLSqSum = 0;
  let darkNeutrals = 0;
  let lightNeutrals = 0;

  for (const src of analyzed) {
    if (src.sampled === 0) continue;
    // Normalize each image by its own opaque pixel count so neither 2172x724 nor
    // 768x520 dominates purely by resolution, while keeping deterministic paired weighting.
    const roleWeight = hasDesktop && hasMobile
      ? (src.device === 'desktop' ? 0.58 : 0.42)
      : 1;
    const norm = (roleWeight * 1000) / src.sampled;

    totalSampled += src.sampled;
    totalColored += src.colored;
    totalWash += src.washTotal;
    totalLSum += src.lSum;
    totalLSqSum += src.lSqSum;
    darkNeutrals += src.darkNeutralCount;
    lightNeutrals += src.lightNeutralCount;

    for (let b = 0; b < OKLCH_BUCKETS; b++) {
      const s = src.buckets[b];
      const d = combined[b];
      d.weight += s.weight * norm;
      d.sumCos += s.sumCos * norm;
      d.sumSin += s.sumSin * norm;
      d.sumC += s.sumC * norm;
      d.sumL += s.sumL * norm;
      d.darkWeight += s.darkWeight * norm;
      d.darkSumCos += s.darkSumCos * norm;
      d.darkSumSin += s.darkSumSin * norm;
      d.darkSumC += s.darkSumC * norm;
      d.washPixels += s.washPixels;
      d.washWeight += s.washWeight * norm;
      d.washSumCos += s.washSumCos * norm;
      d.washSumSin += s.washSumSin * norm;
      d.washSumC += s.washSumC * norm;
      for (let c = 0; c < d.cells.length; c++) {
        d.cells[c] += s.cells[c] > 0 ? 1 : 0;
      }
    }
  }

  if (totalSampled === 0) return FALLBACK_PALETTE;

  // Prefer desktop left edge when available; fall back to mobile upper blend edge
  const blendEdge = analyzed.find(a => a.device === 'desktop' && a.blendEdge)?.blendEdge
    ?? analyzed.find(a => a.blendEdge)?.blendEdge
    ?? null;
  const edgeHue = blendEdge ? paletteHue(blendEdge) : null;

  const useWash = totalWash >= Math.max(6, Math.ceil(totalSampled * 0.04));
  if (!useWash && totalColored < Math.max(4, totalSampled * 0.012)) {
    const meanL = totalLSum / totalSampled;
    const varianceL = Math.max(0, totalLSqSum / totalSampled - meanL * meanL);
    const darkRatio = darkNeutrals / totalSampled;
    const lightRatio = lightNeutrals / totalSampled;
    // Featureless uniform canvas falls back to safe system blue; rich tonal grayscale uses slate neutral
    if (Math.sqrt(varianceL) >= 0.14 && darkRatio >= 0.08 && lightRatio >= 0.20) {
      return synthesizeNeutralIllustrationPalette(blendEdge);
    }
    return FALLBACK_PALETTE;
  }

  // Group neighboring 15-degree buckets into smooth 45-degree perceptual color families
  const families = combined.map((_, idx) => {
    const prev = combined[(idx - 1 + OKLCH_BUCKETS) % OKLCH_BUCKETS];
    const curr = combined[idx];
    const next = combined[(idx + 1) % OKLCH_BUCKETS];

    // Count spatial cell coverage across the 6x4 grid to resist tiny isolated saturated accents
    let coveredCells = 0;
    for (let c = 0; c < GRID_COLS * GRID_ROWS; c++) {
      if (prev.cells[c] + curr.cells[c] + next.cells[c] > 0) coveredCells++;
    }
    const spatialCoverage = coveredCells / (GRID_COLS * GRID_ROWS);
    const rawWeight = useWash
      ? prev.washWeight + curr.washWeight + next.washWeight
      : prev.weight + curr.weight + next.weight;
    const sumCos = useWash
      ? prev.washSumCos + curr.washSumCos + next.washSumCos
      : prev.sumCos + curr.sumCos + next.sumCos;
    const sumSin = useWash
      ? prev.washSumSin + curr.washSumSin + next.washSumSin
      : prev.sumSin + curr.sumSin + next.sumSin;
    const sumC = useWash
      ? prev.washSumC + curr.washSumC + next.washSumC
      : prev.sumC + curr.sumC + next.sumC;

    // If not using broad wash, gently dampen spatially tiny isolated accents
    const coverageMultiplier = useWash ? 1 : clamp(0.42 + spatialCoverage * 1.15, 0.42, 1.0);
    const darkWeight = prev.darkWeight + curr.darkWeight + next.darkWeight;
    const darkCos = prev.darkSumCos + curr.darkSumCos + next.darkSumCos;
    const darkSin = prev.darkSumSin + curr.darkSumSin + next.darkSumSin;
    const darkSumC = prev.darkSumC + curr.darkSumC + next.darkSumC;

    const H = (Math.atan2(sumSin, sumCos) * 180 / Math.PI + 360) % 360;
    const avgC = rawWeight > 0 ? sumC / rawWeight : 0.06;
    const darkAnchor = darkWeight > 0
      ? {
          H: (Math.atan2(darkSin, darkCos) * 180 / Math.PI + 360) % 360,
          C: darkSumC / darkWeight,
        }
      : null;

    return {
      weight: rawWeight * coverageMultiplier,
      rawWeight,
      H,
      avgC,
      darkAnchor,
    };
  });

  const dominant = families.reduce((best, item) => item.weight > best.weight ? item : best, families[0]);
  if (dominant.weight <= 0) return FALLBACK_PALETTE;

  let chosen = dominant;
  const angularDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  // If the broad wash matches the watercolor paper edge while an independently broad
  // painted motif exists (>= 20% weight and >= 65 deg hue separation), prefer the motif.
  if (useWash && edgeHue !== null) {
    const dominantHslHue = paletteHue(oklchToHex(0.65, Math.max(0.08, dominant.avgC), dominant.H));
    if (dominantHslHue !== null && angularDistance(dominantHslHue, edgeHue) <= 32) {
      const alternatives = families
        .filter(candidate => candidate.weight >= dominant.weight * 0.20 &&
          angularDistance(candidate.H, dominant.H) >= 65)
        .sort((a, b) => b.weight - a.weight);
      if (alternatives.length) chosen = alternatives[0];
    }
  }

  return synthesizeThemeFromHue(chosen.H, chosen.avgC, chosen.darkAnchor, blendEdge);
}

/** Pure single-image extraction supporting desktop, mobile, or auto-detected geometry. */
export function paletteFromPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  device?: ArtworkDeviceKind,
): BannerPalette {
  return paletteFromArtworkSet([{ pixels, width, height, device }]);
}

async function decodeArtworkPixels(source: File | Blob, device?: ArtworkDeviceKind): Promise<BannerArtworkPixels> {
  const bitmap = await createImageBitmap(source);
  try {
    const canvas = document.createElement('canvas');
    const maxDim = 240;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Your browser cannot analyze banner colors.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    return { pixels: imageData.data, width: canvas.width, height: canvas.height, device };
  } finally {
    bitmap.close();
  }
}

export async function analyzeCroppedBanner(file: File, device?: ArtworkDeviceKind): Promise<BannerPalette> {
  const decoded = await decodeArtworkPixels(file, device);
  return paletteFromPixels(decoded.pixels, decoded.width, decoded.height, decoded.device);
}

export async function analyzeBannerArtworkSources(
  sources: Array<{ file: File | Blob; device: ArtworkDeviceKind }>,
): Promise<BannerPalette> {
  const decoded = await Promise.all(sources.map(item => decodeArtworkPixels(item.file, item.device)));
  return paletteFromArtworkSet(decoded);
}
