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

## 6. Banner CMS Closure (REV02 FINAL) — Checkpoint

- **Date:** 2026-12-17
- **Source Version:** ZIP03 (`fdb7314ae71619e3b946744d9126082a740c46a51bd3f723169be165ff64ca34`) reconciled over `NBR-Officemanagment-UI-V2` `main` (`e43588cbcda7e0bfe9264cce7e045a83266c7e82`, PR #333 `97fb658f2fa7b426206b9d1a7683626bd529da4c`)
- **Taxpayer Preview Contract:** Preserved verified live contract `rev03-compact-citizen-2026-12-16` (`nbr-taxpay@a9b7e70c4e55bde1cd234008c4d86af2a03c4fa3`). Newer `nbr-taxpay` `main` (`0c8fd81146bacd2e0a19f3aa16abeb454f100fdd`) remains uncertified due to its failing 1024px payment-action alignment assertion; no Taxpayer source was modified.
- **Changed Files (Scoped to Banner CMS, Tests & Contract Docs):**
  - `src/app/pages/administration-requests/bannerPreviewState.ts` (pure non-mutating `deriveBannerPreviewModel` and `resolveArtworkSlotStatus` for UX06–UX09)
  - `src/app/pages/administration-requests/ContentManagementPage.tsx` (UX01 Settings placement for Banner category & Display order; UX03 sticky action bar clearance and clean dirty state; UX04 mobile compact selected-banner switcher; UX05 collapsed `Service-specific stored text` with automatic validation reveal/focus; UX06 honest `Saved image` / `Local crop ready` / `Uploading…` / `Uploaded` / `Public image verified` / `Image unavailable` / `Upload failed` / `Using desktop artwork` badges + post-commit file cleanup so committed-but-unverified uploads display `Uploaded` without blindly re-uploading; UX07–UX09 synchronized `Selected`, `Published carousel (N)` excluding unpublished rows, and `Pending carousel (N)` reflecting visibility/reorder with stable banner-ID slide preservation across device toggles; UX11 explicit `variant="banner"` crop invocation)
  - `src/app/pages/administration-requests/ImageCropDialog.tsx` (UX11 explicit `variant?: 'banner' | 'logo'` isolation preserving Site Logo crop layout and controls untouched)
  - `src/styles/content-management.css` (UX01–UX04 single-row segmented preview controls, improved ~20:36:44 desktop preview proportion at `1440px+`, readable stacked preview at `1280px`/`1024px`, 2-line mobile selector clamping, `scroll-margin-bottom: 140px` sticky-bar clearance)
  - `src/app/pages/administration-requests/ContentManagementPage.test.tsx`, `src/app/pages/administration-requests/bannerPreviewState.test.ts`, `src/app/pages/administration-requests/ImageCropDialog.test.tsx`
  - `docs/CMS_BANNER_PRESENTATION_CONTRACT.md`
  - Removed temporary AI Studio prompt attachment from `public/assets/aistudio/` (Section 29).
- **Accepted CMS Requirement IDs (Local Source, Automated Tests & Local Mocked Chromium):**
  - **REV01 preserved:** `CMS-01` through `CMS-35` (unit/component/cutover tests + local mocked Chromium verification).
  - **REV02 added:** `CMS-36` (published carousel excludes unpublished), `CMS-37` (pending carousel reflects visibility toggles), `CMS-38` (pending carousel reflects existing/new banner reordering without mutating canonical list), `CMS-39` (inline & full preview share `deriveBannerPreviewModel` and stable banner-ID slide tracking across device switches), `CMS-40` (saved SQL path displays `Saved image`, post-commit unverified upload displays `Uploaded`, `Public image verified` only after `verifyPublicImage`), `CMS-41` (sticky action bar clears focused controls and `Remove banner`), `CMS-42` (mobile catalog collapses behind `Switch banner` bar while keeping selected banner visible and auto-collapsing on pick), `CMS-43` (collapsed service text and collapsed advanced colors auto-expand and focus first invalid input), `CMS-44` (Site Logo tab & `1469×496` crop dialog remain unaffected).
- **Remaining / UNVERIFIED IDs (Require Authorized Owner GitHub & Hosted Credentials):**
  - `CMS-45` — **UNVERIFIED** (exact live GitHub Pages deployed SHA and authenticated live hosted write/read-back certification cannot execute inside the container).
- **Local Verification & CI Evidence (Mocked Local Browser — Not Hosted Production):**
  - CMS & Auth/Bridge/Crop/Logo Vitest suite (`13` files, `172/172` tests passed, including `41/41` `ContentManagementPage.test.tsx`, `16/16` `SiteLogoPanel.test.tsx`, `7/7` `ImageCropDialog.test.tsx`, `3/3` `bannerPreviewState.test.ts`).
  - Cutover gate: `node --test scripts/ci/office-cms-cutover-gate.test.mjs` (`8/8` passed).
  - Production build & lint (`npm run build` / `npm run lint`): passed cleanly.
  - Local mocked Chromium screenshots (`playwright-cli` against `http://localhost:3000/administration/content-management` — zero horizontal overflow across all 9 viewports `1920`, `1600`, `1440`, `1280`, `1024`, `768`, `430`, `390`, `375px`): `.playwright-cli/before_desktop_1440.png`, `.playwright-cli/before_edit_1440.png`, `.playwright-cli/before_mobile_390.png`, `.playwright-cli/after_desktop_1440.png`, `.playwright-cli/after_edit_1440.png`, `.playwright-cli/after_full_preview_1440.png`, `.playwright-cli/after_mobile_390.png`, `.playwright-cli/after_site_logo_1440.png`.
- **GitHub / Backup / Deployment / Hosted Publishing Status (Honest Reporting):**
  - **Independent Pre-Release Backup & Restore (`main` `e43588cb`):** **UNVERIFIED / OWNER ACTION REQUIRED** — no `.git` repository or external backup credentials exist in this container.
  - **Main Commit & Safe Merge:** **UNVERIFIED / OWNER ACTION REQUIRED** — container has no `.git` remote; reconcile changed CMS files onto latest `main` while preserving GitHub's `package-lock.json`.
  - **Production Deployment & Deployed Source Identity (`https://shihab-tech04.github.io/NBR-Officemanagment-UI-V2/administration/content-management`):** **UNVERIFIED / OWNER ACTION REQUIRED** — runs automatically via GitHub Actions (`deploy-pages.yml`) after authorized merge to `main`.
  - **Hosted Publishing Acceptance (`Office CMS -> Bridge -> SQL -> Storage -> Anonymous Feed -> TaxPay`):** **UNVERIFIED** — `scripts/verify-live-cms.mjs` is read-only and no authorized live write credentials exist in this container.
- **WHAT IS DONE:**
  - All UX01–UX12 defects resolved cleanly within strict Banner CMS scope; `CMS-01`–`CMS-44` verified via automated tests and real-browser mocked Chromium captures across all 9 viewports; temporary AI Studio prompt asset removed from `public/`; Site Logo and all unrelated Office/SQL/Taxpayer components preserved untouched.
- **RESUME FROM HERE:**
  1. Back up exact current `main` (`e43588cb` or latest head) outside GitHub, verify SHA-256 checksum, and confirm clean archive restoration.
  2. Sync only the scoped Banner CMS, test, and doc files to a branch off latest GitHub `main` (preserving `package-lock.json` and excluding `.playwright-cli/`).
  3. Run GitHub Actions (`banner-cms-integration.yml`, `banner-published-color-audit.yml`, and full CI), merge safely into `main`, and verify deployed GitHub Pages SHA + assets.
  4. Execute an isolated, reversible authorized live write/read-back test against a designated synthetic test banner to certify `CMS-45`, then save this checkpoint to the Sohojkor Library (direct Library write is unavailable from this container).


