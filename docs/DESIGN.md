# Baton Liquid Glass Design System

This document specifies the visual system, interaction models, and tokens for the Baton application.

## 1. Overview & Layer Architecture

Baton is an evidence-backed knowledge handover application. Trust, legibility, and verifiable provenance guide every surface.

The interface is structured in three physical layers:
1. **Wallpaper**: Fixed viewport-covering raster wallpapers (`static/baton-wallpaper-light.webp` and `static/baton-wallpaper-dark.webp`) using `object-fit: cover`, providing real organic contrast and color edges for optical refraction.
2. **Reading Surfaces**: Calm, 95–97% opaque surfaces (`--surface-elevated`, `--drawer-body-bg`) for claims, cited source text, subtitles, and tables. Long body text never sits directly on clear glass or raw wallpaper.
3. **Floating Liquid Glass Chrome**: Inset navigation sidebar, floating toolbar, segmented controls, and drawer header/footer powered by `static/vendor/liquid-glass.js`.

## 2. Tokens & Color Palette

The interface supports Light, Dark, and System modes controlled via `data-theme` on `<html>`.

### 2.1 Typography
- Primary UI: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "IBM Plex Sans", system-ui, sans-serif`
- Machine IDs & Cites: `ui-monospace, "SF Mono", "IBM Plex Mono", Menlo, Consolas, monospace`
- Handover Reading: `"Newsreader", Georgia, serif`

### 2.2 Geometry & Spacing
- Spacing steps: `--s1: 4px`, `--s2: 8px`, `--s3: 12px`, `--s4: 16px`, `--s6: 24px`, `--s8: 32px`, `--s12: 48px`, `--s16: 64px`.
- Concentric corner radii: outer radius = inner radius + padding.
  - Controls & badges: 6px - 12px
  - Reading cards: 16px
  - Chrome panels & sidebars: 16px - 22px
  - Capsules: 9999px

### 2.3 Color Tokens & Contrast (WCAG AA >= 4.5:1)

#### Light Theme
- `--paper`: `#F5F7FA`
- `--surface`: `#FFFFFF`
- `--surface-elevated`: `rgba(255, 255, 255, 0.95)`
- `--drawer-body-bg`: `rgba(255, 255, 255, 0.97)`
- `--glass-tint`: `rgba(255, 255, 255, 0.42)`
- `--glass-border`: `rgba(255, 255, 255, 0.72)`
- `--glass-rim`: `rgba(255, 255, 255, 0.92)`
- `--ink`: `#1D1D1F`, `--ink-2`: `#3A3A3D`, `--ink-3`: `#57575C`
- `--mark-bg`: `#FEF08A`, `--mark-ink`: `#1D1D1F`, `--mark-border`: `#D97706`

#### Dark Theme
- `--paper`: `#0E121A`
- `--surface`: `#171C26`
- `--surface-elevated`: `rgba(23, 28, 38, 0.95)`
- `--drawer-body-bg`: `rgba(20, 24, 33, 0.97)`
- `--glass-tint`: `rgba(14, 18, 27, 0.48)`
- `--glass-border`: `rgba(255, 255, 255, 0.16)`
- `--glass-rim`: `rgba(255, 255, 255, 0.24)`
- `--ink`: `#F5F5F7`, `--ink-2`: `#D1D1D6`, `--ink-3`: `#A1A1AA`
- `--mark-bg`: `#3B2E08`, `--mark-ink`: `#FEF08A`, `--mark-border`: `#FACC15`

## 3. Liquid Glass Engine Usage (`static/vendor/liquid-glass.js`)

- **Pattern A (Wrap / Lens)**: Interactive magnifier lens on the Home page.
- **Pattern B (Overlay Copy + `createSpring`)**:
  - Evidence-basis segmented filter bar (`#basis-filter-bar`)
  - Sidebar active navigation indicator (`#sidebar-nav`)
  - Persona switcher (`#persona-switch`)
- **Pattern C (Aligned Wallpaper Copy)**:
  - Floating sidebar (`#sidebar`)
  - Floating toolbar (`#toolbar`)
  - Mobile floating bottom tab bar (`#mobile-tab-bar`)
  - Segmented filter track (`#basis-filter-bar`)
- **Pattern D (Backdrop Refraction / Frosted Fallback)**:
  - Source drawer header (`#drawer .drawer-header`) and footer (`#drawer .drawer-footer`), while `.drawer-body` stays 97% opaque.
  - Type filter popover (`#type-menu-popover`) and command palette (`#cmd-panel`).

## 4. Layout & Accessibility Invariants

- The source drawer on desktop sits below the floating toolbar (`top: 86px`), keeping role switch, theme control, and sign out always visible and interactive.
- Evidence basis is encoded by border pattern (solid, double, dashed, dotted), color, and text word.
- Redaction bars strictly match the server-rendered template pattern.
- `J`/`K`/`A`/`E`/`R`/`Enter` keyboard shortcuts and `Ctrl K` / `⌘K` command palette remain active.
- Respects `prefers-reduced-motion`, `prefers-reduced-transparency`, and `prefers-contrast: more`.
