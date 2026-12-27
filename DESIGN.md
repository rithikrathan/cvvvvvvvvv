# CV Studio Design System — Crimson Night

## Direction

A quiet, editorial resume studio: near-black ink surfaces, warm serif UI typography, one
crimson signal color, and flat hairline-separated rows. The resume paper is the only pure
white surface in the product and stays print-accurate.

## Tokens

Exact Raven Crimson Night values are defined on `:root` in `frontend/src/index.css`.

### Surfaces

- `--ui-bg: #0B0B0C`
- `--ui-surface: #121114`
- `--ui-raised: #1A171C`
- `--ui-elevated: #231E26`
- `--ui-overlay: rgba(11, 11, 12, 0.80)` paired with `backdrop-filter: blur(16px) saturate(150%)`

### Text

- `--ui-text: #ECECED`
- `--ui-text-secondary: #D1D3D4`
- `--ui-muted: #9698A0`
- `--ui-disabled: #575861`
- `--ui-text-inverse: #FFFFFF`

### Accent & Status

- `--ui-accent: #E60026`, active fill / focus ring
- Hover `#FF1A40`, pressed `#BD001E`
- Small accent text on dark uses `--ui-accent-text: #FF5C77` (or `#F4A2B9`), never `#E60026`
- `--ui-crimson-deep: #5C0F1F`, `--ui-crimson-muted: #340A13`
- `--ui-accent-pink: #F4A2B9`, `--ui-accent-pink-soft: rgba(244, 162, 185, 0.14)`
- Success `#34D399` / `rgba(52, 211, 153, 0.12)`
- Warning `#F59E0B` / `rgba(245, 158, 11, 0.14)`
- Danger `#FB3758` / `rgba(251, 55, 88, 0.14)`
- Info `#93C5FD` / `rgba(147, 197, 253, 0.12)`

### Lines, Elevation, Radius

- Hairline `rgba(255, 255, 255, 0.08)`, strong `rgba(255, 255, 255, 0.16)`, crimson `rgba(230, 0, 38, 0.45)`
- Shadows:
  - sm: `0 1px 3px rgba(0,0,0,0.65), 0 1px 2px rgba(0,0,0,0.50)`
  - md: `0 2px 6px rgba(0,0,0,0.65), 8px 24px rgba(0,0,0,0.55)`
  - lg: `0 4px 12px rgba(0,0,0,0.75), 16px 40px rgba(0,0,0,0.70), 0 0 0 1px rgba(255,255,255,0.08)`
- Radii: 4px / 6px / 10px; 16px top-only on bottom sheets.

## Typography

- UI: `'Source Serif 4', 'Lora', 'Liberation Serif', Georgia, 'Times New Roman', serif`
- Mono: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
- Resume paper: `'Liberation Serif', Georgia, 'Times New Roman', Times, serif`
- Counts, zoom percentage, page/word status, diff signs, and level badges use the mono stack with `font-variant-numeric: tabular-nums`.
- Section labels use small caps-style muted serif/sans tracking; headlines and body copy stay serif.

## Component Inventory

- **App shell**: desktop `380px` workbench + always-visible Preview Stage; mobile single column with fixed bottom nav and slide-up Preview Sheet.
- **Navigation**: `role="tablist"` with `ArrowLeft`/`ArrowRight` cycling; underline active tab on desktop; icon + label bottom nav on mobile. Destinations: `Edit`, `Sources`, `AI`, `Settings`.
- **Buttons & inputs**: snug intrinsic label buttons (`height: 38px` desktop / `42px` mobile, `padding: 0 14px`, `white-space: nowrap`); square icon buttons (`40px` desktop / `44px` mobile, `flex: 0 0 auto`); full-width only for single primary submit CTAs.
- **DirectEditTab**: flat outline rows with hairline dividers; header actions `Reorder` + `⋯` overflow menu (`Save`, `Import JSON`, `Export JSON`, `Reset CV`); focused section drill-down; flat `NodeEditorSheet` with collapsible Details.
- **SourcesTab**: segmented `Vault | GitHub | Raw`; vault flat list + `+ New` sheet; compact GitHub sync/search/list; raw editor with `From CV`, `Copy`, `Parse`.
- **AiChatTab**: message history, empty-state suggestion chips, `@` mention popover with keyboard nav, inserted mention chips, inline per-section before/after diffs with unverified-addition warnings, per-section and bulk Accept/Reject, applied badge + in-place Undo, JD quick-edit sheet.
- **PreviewPanel**: compact toolbar (status, zoom cluster, PDF, Undo), single print-accurate `CvSheet` DOM, multi-page gap bands at `n * 1122px`, unscaled blurred selection dock with 48px icon buttons, mobile Peek Bar + Preview Sheet.
- **CvSheet**: pure `#FFFFFF` paper, `#000000` ink; only click selection affordances in preview; all preview chrome marked `no-print`.

## Motion

- Standard transitions animate explicit `background-color`, `border-color`, `color`, `transform`, `opacity` only.
- Preview Sheet: closed `translateY(100%)`; open `translateY(0)` with `320ms cubic-bezier(0.32, 0.72, 0, 1)`.
- Drag: pointer capture, single-touch guard, axis lock `abs(dy) > abs(dx)`, live 1:1 `translate3d(0, y, 0)` with transitions disabled, rubber-band damping beyond bounds.
- Dismiss/open thresholds: velocity > `0.11 px/ms` or travel > `28%`.
- Zoom: 0.35x–2.5x; steppers 0.2; percent toggles Fit/100%; double-tap Fit/1.25x; pinch + Ctrl/Cmd wheel; one-finger pan stays native.
- `prefers-reduced-motion: reduce` shortens transitions/animations and disables smooth scrolling.

## Back Stack & Accessibility

Order for Android back and `Escape`:

1. Close `@` mention popover.
2. Close open sheet/modal/popover (`NodeEditorSheet`, `AddContributionSheet`, JD sheet, `⋯` menu).
3. Deselect preview selection dock.
4. Collapse mobile Preview Sheet to Peek Bar.
5. Drill out of Header/section editor to CV Outline.
6. Return from Sources/AI/Settings to Edit.
7. Return `false` at root Edit outline with nothing open (Android finishes/dispatches default).

- `window.__cvHandleBack()` is wired in React and invoked by `MainActivity`'s `OnBackPressedCallback`; when it returns `false` the callback disables itself and dispatches default back.
- All modals/sheets use `aria-modal="true"` and dialog roles; icon-only buttons have `aria-label` and tooltips.
- `:focus-visible` uses a visible `2px solid #E60026` ring with `2px` offset.

## Non-Goals

- No light theme for the app chrome.
- No changes to resume PDF layout semantics or print pagination rules.
- No diagrams or decorative imagery in the UI.
