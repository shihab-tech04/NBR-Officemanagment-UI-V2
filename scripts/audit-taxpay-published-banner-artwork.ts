/**
 * Read-only production image -> palette verification.
 * Fetches only PUBLIC banner rows/artwork; no privileged token, writes, or login.
 * Uses Chromium image decoding and the SAME paletteFromPixels / paletteFromArtworkSet
 * implementation that Office CMS runs on uploaded/cropped artwork.
 */
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  backgroundFromArtworkLeft,
  backgroundFromArtworkTop,
  paletteFromArtworkSet,
  paletteFromPixels,
  paletteHueDistance,
  validateBannerPalette,
  type BannerArtworkPixels,
  type BannerPalette,
} from '../src/app/pages/administration-requests/bannerPalette.ts';

const ALLOWED_PUBLIC_CMS_URLS = new Set([
  'https://eyqhoavnitkrajvyqvxn.supabase.co',
  'https://gmuhitmaynfhipcvbvkh.supabase.co',
]);

const projectUrl = process.env.TAXPAY_PUBLIC_URL || 'https://eyqhoavnitkrajvyqvxn.supabase.co';
if (!ALLOWED_PUBLIC_CMS_URLS.has(projectUrl)) {
  throw new Error(`Unsupported TAXPAY_PUBLIC_URL for artwork audit: ${projectUrl}`);
}
const publicKey = process.env.TAXPAY_PUBLIC_KEY;
if (!publicKey) throw new Error('Missing publishable public read key (TAXPAY_PUBLIC_KEY)');

type BannerRow = BannerPalette & {
  id: string;
  version: number;
  desktop_image_path: string | null;
  mobile_image_path: string | null;
  published: boolean;
};

const restUrl =
  `${projectUrl}/rest/v1/taxpay_site_banners` +
  `?select=id,version,published,desktop_image_path,mobile_image_path,background_color,heading_color,body_color,outline_color` +
  `&published=eq.true&order=sort_order.asc`;

const response = await fetch(restUrl, { headers: { apikey: publicKey, Accept: 'application/json' } });
if (!response.ok) {
  throw new Error(`Public published banner read failed: ${response.status} ${(await response.text()).slice(0, 160)}`);
}

const banners = (await response.json()) as BannerRow[];
if (banners.length < 1 || !banners.some(b => b.id === 'intro')) {
  throw new Error(`Expected >= 1 published banners including canonical intro; received ${banners.length}`);
}

const browser = await chromium.launch({ headless: true });
const report = [];
await mkdir('banner-audit-images', { recursive: true });

async function fetchAndDecode(
  page: Awaited<ReturnType<typeof browser.newPage>>,
  rowId: string,
  slot: 'desktop' | 'mobile',
  storagePath: string,
) {
  const url = `${projectUrl}/storage/v1/object/public/taxpay-banners/${storagePath}`;
  const asset = await fetch(url, { headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*' } });
  if (!asset.ok) throw new Error(`${rowId} (${slot}): public image read failed HTTP ${asset.status}`);
  const bin = Buffer.from(await asset.arrayBuffer());
  const mime = asset.headers.get('content-type')?.split(';')[0] ||
    (storagePath.endsWith('.png') ? 'image/png' : storagePath.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
  const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
  await writeFile(`banner-audit-images/${rowId}-${slot}${ext}`, bin);

  const decoded = await page.evaluate(async ({ base64, mimeType }) => {
    const img = new Image();
    img.src = `data:${mimeType};base64,${base64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    const maxDim = 240;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return {
      width: canvas.width,
      height: canvas.height,
      pixels: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data),
      originalWidth: img.naturalWidth,
      originalHeight: img.naturalHeight,
    };
  }, { base64: bin.toString('base64'), mimeType: mime });

  return {
    sha256: createHash('sha256').update(bin).digest('hex'),
    fileBytes: bin.length,
    originalDimensions: [decoded.originalWidth, decoded.originalHeight] as [number, number],
    pixels: Uint8ClampedArray.from(decoded.pixels),
    width: decoded.width,
    height: decoded.height,
    slot,
  };
}

function rgbDistance(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  const aa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const bb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return Math.round(Math.hypot(...aa.map((x, i) => x - bb[i])));
}

try {
  const page = await browser.newPage();
  for (const row of banners) {
    if (!row.desktop_image_path && !row.mobile_image_path) {
      throw new Error(`${row.id}: no published desktop or mobile artwork found`);
    }

    const slots: Array<BannerArtworkPixels> = [];
    const slotMeta: Record<string, unknown> = {};

    const desktopDecoded = row.desktop_image_path
      ? await fetchAndDecode(page, row.id, 'desktop', row.desktop_image_path)
      : null;
    if (desktopDecoded) {
      slots.push({ pixels: desktopDecoded.pixels, width: desktopDecoded.width, height: desktopDecoded.height, device: 'desktop' });
      slotMeta.desktop = {
        path: row.desktop_image_path,
        sha256: desktopDecoded.sha256,
        fileBytes: desktopDecoded.fileBytes,
        dimensions: desktopDecoded.originalDimensions,
        paleLeftEdge: backgroundFromArtworkLeft(desktopDecoded.pixels, desktopDecoded.width, desktopDecoded.height),
        singleImagePalette: paletteFromPixels(desktopDecoded.pixels, desktopDecoded.width, desktopDecoded.height, 'desktop'),
      };
    }

    const mobileDecoded = row.mobile_image_path
      ? await fetchAndDecode(page, row.id, 'mobile', row.mobile_image_path)
      : null;
    if (mobileDecoded) {
      slots.push({ pixels: mobileDecoded.pixels, width: mobileDecoded.width, height: mobileDecoded.height, device: 'mobile' });
      slotMeta.mobile = {
        path: row.mobile_image_path,
        sha256: mobileDecoded.sha256,
        fileBytes: mobileDecoded.fileBytes,
        dimensions: mobileDecoded.originalDimensions,
        paleTopEdge: backgroundFromArtworkTop(mobileDecoded.pixels, mobileDecoded.width, mobileDecoded.height),
        singleImagePalette: paletteFromPixels(mobileDecoded.pixels, mobileDecoded.width, mobileDecoded.height, 'mobile'),
      };
    }

    const generated = paletteFromArtworkSet(slots);
    const saved: BannerPalette = {
      background_color: row.background_color,
      heading_color: row.heading_color,
      body_color: row.body_color,
      outline_color: row.outline_color,
    };

    const colorDiff = Object.keys(generated).map(key => {
      const k = key as keyof BannerPalette;
      return {
        key: k,
        published: saved[k],
        imageDerived: generated[k],
        rgbDistance: rgbDistance(saved[k], generated[k]),
      };
    });

    const rec = {
      id: row.id,
      version: row.version,
      slots: slotMeta,
      legacyPublished: saved,
      oklabImageDerived: generated,
      publishedValidation: validateBannerPalette(saved),
      generatedValidation: validateBannerPalette(generated),
      backgroundHeadingHueDistance: paletteHueDistance(saved.background_color || '', saved.heading_color || ''),
      colorDiff,
    };
    report.push(rec);
    console.log('BANNER_AUDIT ' + JSON.stringify(rec));
  }
} finally {
  await browser.close();
}

await writeFile(
  'banner-palette-live-audit.json',
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      source: projectUrl,
      mode: 'read-only',
      publishedCount: banners.length,
      algorithms: 'Office CMS OKLab perceptual bannerPalette.ts',
      banners: report,
    },
    null,
    2,
  ) + '\n',
);

if (report.some(row => row.publishedValidation || row.generatedValidation)) {
  throw new Error('At least one palette failed current accessibility/hue validation');
}

console.log(`READ_ONLY_AUDIT_COMPLETED ${report.length} published banners checked; all saved & OKLab palettes valid`);
