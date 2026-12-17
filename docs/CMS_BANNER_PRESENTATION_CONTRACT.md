# TaxPay Banner Presentation Contract (Office CMS Preview)

- **Contract Version:** `rev03-compact-citizen-2026-12-16`
- **Owner:** Office Management Frontend (`src/app/pages/administration-requests/BannerFullPreview.tsx`, `src/styles/office-taxpay-hero-preview.css`)
- **Authoritative Public Source:** `shihab-tech04/nbr-taxpay` commit `a9b7e70c4e55bde1cd234008c4d86af2a03c4fa3` (`docs/SOHOJKOR_CITIZEN_V1_HOME2_BANNER_CMS_CONTRACT.md`, `src/components/screens/PublicHeroCarousel.tsx`, `src/components/screens/home2/slider2.css`)

## 1. Citizen V1 Coordination Status

Reconciled directly against the compact Citizen V1 Rev03 (ZIP56) baseline (`nbr-taxpay@a9b7e70c4e55bde1cd234008c4d86af2a03c4fa3`):
- **Desktop (`>= 960px`):** `772 × 331px` in English / `772 × 322px` in বাংলা (`height: auto` content-driven expansion, `52:48` copy/artwork split, `60:40` narrow desktop), `32px` heading (`28px` narrow), `14px` body (`max-width: 360px`), `padding: 24px 12px 24px 32px` (`46px` left when carousel controls are active), `20px` border-radius, single controlled horizontal gradient.
- **Tablet (`640px–959px`):** `720 × 280px` (`height: auto` expansion, `55:45` copy/artwork split), `28px` heading, `padding: 22px 16px 22px 28px` (`44px` left when controls active), desktop `2172×724` artwork source.
- **Mobile (`<= 639px`):** `358 × 292px` (`height: auto` expansion, compact ~35:40:25 top text / middle artwork gap / bottom translucent dock), `22.6px` heading (`clamp(22px, 5.8vw, 24px)` at `390px`), `padding: 16px 16px 12px`, description `margin: 4px 0 82px`, artwork inset `22% 0 0 0` (`height: 78%`), zero `mask-image` double fade, single vertical top-to-bottom blend (`0% -> 28% -> 36% -> 44% -> 52%`), `object-position: center bottom` for dedicated mobile `768×520` artwork, and `object-position: 84% bottom` (`data-has-mobile-image="false"`) when falling back to desktop `3:1` artwork.

## 2. Reference Dimensions & Typography

All previews render at fixed reference widths with content-driven vertical expansion (`height: auto`, never cropping text or shrinking `>= 44px` buttons) inside a `ResizeObserver`-scaled container so Office viewport width never alters Citizen breakpoint geometry:

| Device Mode | Target Citizen Viewport | Reference Width | Min Height | Radius | Composition | Heading / Body / Button | Artwork Blend |
|---|---|---|---|---|---|---|---|
| Desktop | `960–1920px` (Home 2 left column at `1240–1440px`) | `772px` | `331px` (EN) / `322px` (BN) | `20px` | 52:48 horizontal (`60:40` narrow) | `32px` (`28px` narrow) `700` `lh 1.2` / `14px` / `14px` `min-h 44px` `gap 8px` | `cover`, `right center`, single horizontal gradient |
| Tablet | `640–959px` (`768px` Home 2 container) | `720px` | `280px` | `20px` | 55:45 horizontal | `28px` `700` `lh 1.2` / `14px` / `14px` `min-h 44px` `gap 6px` | `cover`, `right center`, single horizontal gradient |
| Mobile | `< 640px` (`390px` mobile card w/ `16px` page padding) | `358px` | `292px` | `20px` | Vertical ~35% text / ~40% artwork / ~25% dock | `22.6px` `700` `lh 1.2` / `14px` / 2 equal buttons `min-h 44px` in translucent dock | `cover`, `center bottom` (`84% bottom` fallback), single vertical gradient |

## 3. Uploaded Artwork vs Rendered Frame Dimensions

- **Uploaded CMS storage slots (unchanged):** Desktop `2172 × 724px` (`3:1`), Mobile `768 × 520px` (`~1.477:1`).
- Crop outputs and storage paths retain exact `2172 × 724px` and `768 × 520px` upload dimensions; rendered preview dimensions above govern only presentation framing.

## 4. Carousel & Action Rules

- **Primary action color:** Fixed system blue `#2F55A4` (never overwritten by image-extracted palette).
- **Outlined secondary action & 1px frame border:** `--preview-outline`.
- **Single published/draft slide:** Carousel navigation controls are hidden.
- **Multiple slides:**
  - Desktop/Tablet: Edge `30×30px` frosted circular arrows inside `44×44px` hit areas appear on hover or keyboard focus without permanent pagination dots or slide counters.
  - Mobile: Horizontal swipe-first interaction plus an accessible non-swipe control bar positioned cleanly outside the artwork frame.
- **Non-transactional guarantee:** Preview payment action buttons are inert visual elements (`aria-hidden="true"` `<span>` inside `role="img"`); carousel navigation controls sit cleanly outside `role="img"` and never trigger payment routes or SQL writes.

## 5. Banner CMS UX Rework (REV01 FINAL) — Checkpoint

- **Base Source:** `NBR-Officemanagment-UI-V2` PR #333 (`97fb658f`) + compact Taxpayer V1 Rev03 preview contract (`nbr-taxpay@a9b7e70c4e55bde1cd234008c4d86af2a03c4fa3`).
- **Modified CMS Files:**
  - `src/app/pages/administration-requests/ContentManagementPage.tsx` (compact thumbnail banner library, `Editing` state pill, `Display order`, Artwork default section, `Desktop artwork` / `Mobile artwork` + `Upload image` / `Replace image`, `Using desktop artwork` neutral state, 4-swatch `.cms-palette-summary` + `Advanced colors` disclosure, Main vs. Service copy clarity + inline `{charCount}/{max} characters`, `Saved banner preview` / `Unsaved banner preview`, sticky action bar with dynamic `Publish to TaxPay` / `Save as unpublished` and separate `.cms-actions__danger` strip)
  - `src/app/pages/administration-requests/ImageCropDialog.tsx` (`Text area` / `Artwork area` positioning guides, primary Zoom slider, `Advanced adjustments` disclosure for Horizontal / Vertical / PNG-JPEG format)
  - `src/styles/content-management.css` (CSS container queries on `.cms-page` and `.cms-editor` enabling ~20:40:40 three-area desktop workspace at `1440px+` with sidebars open and graceful narrow/mobile stacking)
  - `src/app/pages/administration-requests/ContentManagementPage.test.tsx`, `src/app/pages/administration-requests/ImageCropDialog.test.tsx`
- **Preserved Contracts:** `BannerFullPreview.tsx`, `src/styles/office-taxpay-hero-preview.css`, `SiteLogoPanel.tsx`, upload storage outputs (`2172×724` / `768×520`), Office global shell, SQL/Auth/Bridge/RLS, and all non-CMS modules unchanged.
- **Local Verification Evidence:**
  - `vite build` & lint: passed cleanly.
  - `npm test`: `124/124` files (`803/803` tests) passed; `node --test scripts/ci/office-cms-cutover-gate.test.mjs`: `8/8` tests passed.
  - Headless Chromium (`playwright-cli` against local `http://localhost:3000/administration/content-management` with mocked Office CMS Auth/Edge Bridge/Storage): verified 3-area side-by-side workspace at `1920×1080`, `1600×900`, and `1440×900`, clean stacking at `1280×800`, `1024×768`, `768×1024`, and `390×844` with zero horizontal overflow, crop modal guides & `Advanced adjustments`, OKLab palette swatches & `Advanced colors`, bilingual Mobile/Carousel/Full preview, and Site Logo tab non-regression (`.playwright-cli/before-1440.png`, `.playwright-cli/before-1920.png`, `.playwright-cli/after-r3-1920.png`, `.playwright-cli/after-r3-crop.png`, `.playwright-cli/after-r5-1440.png`, `.playwright-cli/after-r5-390.png`).
- **Unverified / Owner Action Required:**
  - GitHub push, PR / Main merge, and GitHub Pages deployment for `NBR-Officemanagment-UI-V2` (container has no `.git` remote or push credentials).
  - Live hosted verification at `https://shihab-tech04.github.io/NBR-Officemanagment-UI-V2/administration/content-management` and real password-authenticated `Office CMS -> Bridge -> SQL -> Storage -> Anonymous Feed -> TaxPay` E2E publish round-trip.

