# TaxPay Banner Presentation Contract (Office CMS Preview)

- **Contract Version:** `rev03-citizen-2026-12-16`
- **Owner:** Office Management Frontend (`src/app/pages/administration-requests/BannerFullPreview.tsx`, `src/styles/office-taxpay-hero-preview.css`)
- **Authoritative Public Source:** `shihab-tech04/nbr-taxpay` commit `873272b609553ba7d5a425ad6f2f04de1272e280` (`docs/SOHOJKOR_CITIZEN_V1_HOME2_BANNER_CMS_CONTRACT.md`, `src/components/screens/PublicHeroCarousel.tsx`, `src/components/screens/home2/slider2.css`)

## 1. Citizen V1 Coordination Status

Reconciled directly against Citizen V1 Rev03 (`nbr-taxpay@873272b609553ba7d5a425ad6f2f04de1272e280`):
- **Desktop (`>= 960px`):** `772 × 375px` (`52:48` copy/artwork split, `60:40` narrow desktop), `32px` heading (`28px` narrow), `14px` body (`max-width: 360px`), `padding: 28px 12px 28px 32px` (`46px` left when carousel controls are active), `20px` border-radius, single controlled horizontal gradient.
- **Tablet (`640px–959px`):** `720 × 298px` (`55:45` copy/artwork split), `28px` heading, `padding: 26px 16px 26px 28px` (`44px` left when controls active), desktop `2172×724` artwork source.
- **Mobile (`<= 639px`):** `358 × 392px` (`100%` top text / middle artwork gap / bottom translucent dock), `23px` heading (`clamp(22px, 5.8vw, 24px)`), `padding: 20px 20px 14px`, artwork inset `22% 0 0 0` (`height: 78%`), zero `mask-image` double fade, single vertical top-to-bottom blend (`0% -> 25% -> 33% -> 42% -> 50%`), `object-position: center bottom` for dedicated mobile `768×520` artwork, and `object-position: 84% bottom` (`data-has-mobile-image="false"`) when falling back to desktop `3:1` artwork.

## 2. Reference Dimensions & Typography

All previews render at fixed reference dimensions inside a `ResizeObserver`-scaled container so Office viewport width never alters Citizen breakpoint geometry:

| Device Mode | Target Citizen Viewport | Reference Banner Width | Min Height | Radius | Composition | Heading / Body / Button | Artwork Blend |
|---|---|---|---|---|---|---|---|
| Desktop | `960–1920px` (Home 2 left column at `1240–1440px`) | `772px` | `375px` | `20px` | 52:48 horizontal (`60:40` narrow) | `32px` (`28px` narrow) `700` `lh 1.2` / `14px` / `14px` `min-h 44px` `gap 8px` | `cover`, `right center`, single horizontal gradient |
| Tablet | `640–959px` (`768px` Home 2 container) | `720px` | `298px` | `20px` | 55:45 horizontal | `28px` `700` `lh 1.2` / `14px` / `14px` `min-h 44px` `gap 6px` | `cover`, `right center`, single horizontal gradient |
| Mobile | `< 640px` (`390px` mobile card w/ `16px` page padding) | `358px` | `392px` | `20px` | Vertical ~30% text / ~55% artwork / ~15% dock | `23px` `700` `lh 1.2` / `14px` / 2 equal buttons `min-h 44px` in translucent dock | `cover`, `center bottom` (`84% bottom` fallback), single vertical gradient |

## 3. Carousel & Action Rules

- **Primary action color:** Fixed system blue `#2F55A4` (never overwritten by image-extracted palette).
- **Outlined secondary action & 1px frame border:** `--preview-outline`.
- **Single published/draft slide:** Carousel navigation controls are hidden.
- **Multiple slides:**
  - Desktop/Tablet: Edge `30×30px` frosted circular arrows inside `44×44px` hit areas appear on hover or keyboard focus without permanent pagination dots or slide counters.
  - Mobile: Horizontal swipe-first interaction plus an accessible non-swipe control bar positioned cleanly outside the artwork frame.
- **Non-transactional guarantee:** Preview payment action buttons are inert visual elements (`aria-hidden="true"` `<span>` inside `role="img"`); carousel navigation controls sit cleanly outside `role="img"` and never trigger payment routes or SQL writes.
