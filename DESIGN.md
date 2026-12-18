---
name: Tuck
description: The last touch for photos and screenshots. A print on a light table, marked up in ink and highlighter.
colors:
  highlighter: "#FFD21F"
  on-highlighter: "#18191A"
  highlighter-soft: "rgba(255, 210, 31, 0.28)"
  highlighter-edge: "#E5BA00"
  row-selected: "rgba(255, 210, 31, 0.34)"
  ink: "#18191A"
  ink-hover: "#2E3031"
  ink-pressed: "#424446"
  on-ink: "#F7F7F5"
  ink-2: "#5A5E5B"
  ink-2-on-mat: "#4A4E4B"
  ink-3: "#8C908C"
  chrome: "#F7F7F5"
  chrome-hover: "#EDEEEA"
  chrome-pressed: "#E3E4E0"
  chrome-2: "#F1F1EE"
  field: "#FFFFFF"
  mat: "#C8CBC7"
  seam: "#DFE0DC"
  seam-strong: "#C9CBC6"
  ruler: "#BBBEBA"
  ruler-ink: "#2F3230"
  grid: "rgba(24, 26, 25, 0.12)"
  grid-minor: "rgba(24, 26, 25, 0.05)"
  selection-blue: "#2F6BFF"
  danger: "#D92D20"
  danger-soft: "rgba(217, 45, 32, 0.1)"
  shadow: "rgba(0, 0, 0, 0.16)"
  checker-dark: "#D5D7D3"
  checker-light: "#EEEFEC"
  swatch-red: "#FF3B30"
  swatch-yellow: "#FFD60A"
  swatch-green: "#34C759"
  swatch-blue: "#0A84FF"
  swatch-purple: "#BF5AF2"
  night-chrome: "#1E1F20"
  night-chrome-2: "#1A1B1C"
  night-field: "#262728"
  night-mat: "#2B2D2C"
  night-seam: "#2F3032"
  night-ink: "#EDEEEB"
  night-ink-2: "#A6A9A6"
  night-ink-3: "#737673"
  night-ruler: "#232524"
  night-ruler-ink: "#C4C8C3"
  night-grid: "rgba(237, 238, 235, 0.1)"
  night-grid-minor: "rgba(237, 238, 235, 0.04)"
  night-row-selected: "rgba(255, 255, 255, 0.08)"
  night-selection-blue: "#5B8CFF"
  night-danger: "#FF6B5E"
typography:
  display:
    fontFamily: "Anton, system-ui, sans-serif"
    fontSize: "72px"
    fontWeight: 400
    lineHeight: 1.2
  title:
    fontFamily: "system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "17px"
    fontWeight: 600
  body:
    fontFamily: "system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  body-strong:
    fontFamily: "system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 600
  label:
    fontFamily: "system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
  label-strong:
    fontFamily: "system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 600
  caption:
    fontFamily: "system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 500
  figure:
    fontFamily: "Archivo Narrow, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    fontFeature: "tnum"
  numeral:
    fontFamily: "Archivo Narrow, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    fontFeature: "tnum"
  numeral-small:
    fontFamily: "Archivo Narrow, system-ui, sans-serif"
    fontSize: "10px"
    fontWeight: 600
    fontFeature: "tnum"
rounded:
  print: "3px"
  small: "8px"
  medium: "12px"
  pill: "17px"
  large: "20px"
spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.medium}"
    padding: "0 18px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-primary-pressed:
    backgroundColor: "{colors.ink-pressed}"
  button-primary-large:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    typography: "{typography.title}"
    rounded: "{rounded.medium}"
    padding: "0 20px"
    height: "56px"
  button-secondary:
    backgroundColor: "{colors.chrome}"
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.medium}"
    padding: "0 18px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.chrome-hover}"
  button-secondary-pressed:
    backgroundColor: "{colors.chrome-pressed}"
  button-small:
    backgroundColor: "{colors.chrome}"
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "34px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.medium}"
    padding: "0 18px"
    height: "44px"
  tool-button:
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.small}"
    size: "48px"
  tool-button-chosen:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
  ring-choice:
    rounded: "18px"
    size: "36px"
  sheet:
    backgroundColor: "{colors.chrome}"
    rounded: "{rounded.large}"
  project-print:
    backgroundColor: "{colors.chrome}"
    rounded: "{rounded.print}"
  tooltip:
    backgroundColor: "{colors.chrome-hover}"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.small}"
    padding: "5px 9px"
---

# Design System: Tuck

## North Star: "Print, Ink & Highlighter"

Tuck treats every photo as a print laid on a neutral light table, and the app as stationery around it. Bars, docks, and sheets are opaque paper; labels, icons, and the main action are ink; the app's only brand color is a highlighter-yellow swipe behind chosen options. Neutral grays keep the photo's own colors accurate.

Night mode is the same stationery on a graphite table, not a pure-black darkroom. Paper turns charcoal and ink turns off-white, while the highlighter and its black ink stay identical. The palette is chosen once at launch from Settings or the OS setting.

## Colors

All UI colors come from `colors` in `apps/tuck/src/ui/theme.ts`.

| Role | `ui/theme.ts` key(s) | Usage |
|---|---|---|
| Highlighter | `highlight`, `onHighlight`, `highlightSoft`, `highlightBorder` | Wordmark band, header mark, drop target tint, ruler selection band. |
| Selected & Segmented | `selectedFill`, `rowSelected`, `segmentTrack`, `segmentThumb` | Borderless muted tonal fill (`selectedFill`, `rowSelected`) for standalone chosen controls and selected rows; recessed `segmentTrack` with lifted paper `segmentThumb` for segmented controls and inspector choice groups. Secondary readouts stay `textSecondary`. |
| Controls & Fields | `controlFill`, `controlFillHover`, `controlFillPressed`, `matSurface`, `field` | Borderless tonal fills for secondary buttons and panel actions (`matSurface` + `cardEdge` when sitting straight on `canvasWell`), and paper `field` + `cardEdge` for resting text/number inputs (focus switches border to `textPrimary`, invalid to `danger`). |
| Floating Card Edge | `cardEdge` | Whisper edge (`6–8%` alpha) on dialogs, popovers, menus, and prints instead of high-contrast grey outlines. |
| Ink | `primary`, `primaryHover`, `primaryPressed`, `onPrimary`, `textPrimary` | Primary action fill, labels, icons. |
| Secondary / Tertiary Ink | `textSecondary`, `textOnMat`, `textTertiary` | Metadata/hints (`textSecondary`, darker `textOnMat` over the mat), disabled/decorative only (`textTertiary`). |
| Chrome & Fields | `background`, `surface`, `surfaceHover`, `surfacePressed`, `chrome2`, `field` | Bars, docks, sheets, secondary chrome strips, text inputs. |
| Mat & Seams | `canvasWell`, `border`, `borderStrong` | Neutral table behind the canvas/prints and hairline dividers. |
| Rulers & Grid | `ruler`, `rulerInk`, `grid`, `gridMinor` | Wide-window rulers and mat grid lines (never drawn on the photo). |
| Checkerboard | `checkerDark`, `checkerLight` | 8 px transparency grid, lighter than the mat. |
| Selection Blue | `selection`, `selectionSoft`, `selectionBorder`, `onSelection` | Anything drawn over the photo (selection outlines/handles, snap guides, detection picks), paired with a `rgba(0,0,0,0.22)` halo. |
| Danger Red | `danger`, `dangerHover`, `dangerPressed`, `dangerSoft` | Destructive actions only. |
| Overlays | `hoverOverlay`, `pressedOverlay`, `scrim`, `sheetScrim`, `shadow` | Borderless control states, modal/sheet backdrops, shadows. |

Document drawing swatches (`swatch-*` plus white/black) are photo content and never change with the palette.

### Color Rules
- **One Marker Rule:** Yellow belongs on the T mark, wordmark swipe, active category underline, drop target tint, and ruler selection band — never yellow buttons, badges, or decoration.
- **Off-Limits Photo Rule:** Chrome never tints or frosts the photo. Only selection blue draws over it (exceptions, both temporary: Cut's green/red mask preview, and the ink filling a brush as it's sized).
- **Same Mark Rule:** Highlighter yellow and its black ink are identical in day and night palettes.

## Typography

| Role | `ui/theme.ts` | Spec | Usage |
|---|---|---|---|
| Display | `fonts.display` | Anton 400 (60 px on empty phone Home, 48 px in the wide drop slot) | Wordmark and Home headings only. |
| Title | `typography.title` | System 600, 17 px | Large buttons, screen/mode titles. |
| Body / Body Strong | `typography.body`, `bodyStrong` | System 400 / 600, 15 px | Running copy, medium buttons, project header title. |
| Label / Label Strong | `typography.label`, `labelStrong` | System 400 / 600, 13 px | Chips, tabs, rows, small buttons, project names. |
| Caption | `typography.caption` | System 500, 12 px | Tool labels, dates, hints, tooltips. |
| Figure | `typography.figure` | Archivo Narrow 600, 28 px, `tnum` | Live readouts (e.g. adjustment dial). |
| Numeral / Small | `typography.numeral`, `numeralSmall` | Archivo Narrow 500 13 px / 600 10 px, `tnum` | Numeric fields, sizes, shortcuts, ruler ticks (`numerals` helper for custom sizes). |

Caption fonts (Anton, Montserrat ExtraBold, Playfair Display Bold, Permanent Marker, Courier Prime Bold) are document content and appear in UI only as font previews.

### Typography Rules
- **Poster Only Rule:** Anton is for the wordmark and Home headings only. Literal font sizes are allowed only for Anton, font previews, and the hidden 16 px text input.
- **No Gray Label Rule:** Standalone interactive labels use ink, never secondary gray (which reads disabled). Inside a recessed `segmentTrack`, unselected labels may step down to `textSecondary` so the active paper `segmentThumb` reads at a glance.
- **Capped Text Rule:** Controls have fixed sizes, so the editor, Home, and Export use `Text` from `ui/Text.tsx`, which stops growing at 1.35× (iOS's largest size before the accessibility ones). Reading pages (Support, Privacy, Licenses) use React Native's, which grows to any size.
- **Figures Only Rule:** Archivo Narrow sets numeric/shortcut readouts; words and sentences stay in the system font.

## Layout & Density

- **Phone (< 744 pt):** 56 pt paper header (`<` project title + dimensions/zoom, Undo, Redo, and solid-ink `Export` pill), light-table canvas (12 pt inset, with a bottom overlay row holding the dock-anchored selection strip beside the icon-only hold-to-compare `Original` button—fading out during active canvas gestures while staying visible with tool trays open—and `Fit` button), and a fixed-height centered bottom dock (max 520 pt wide, 144 pt tall, up to 19 pt more at `1.35×` text scale: 100 pt content + 44 pt footer while a tool is open) with trays. Only tools with a cancellable draft/preview (Crop, Cut, Find, Adjust) show `✕`. At rest, the hybrid dock fills the same fixed 144 pt height with 4 intent tabs (`Mark up`, `Privacy`, `Cut & Heal`, `Tune`) in a recessed `segmentTrack` with a lifted `segmentThumb` and 2.5 px `#FFD21F` active underline (automatically upgrading to a horizontally scrollable `FadeRow` pill strip + pinned `⊞` All Tools `BottomSheet` if categories ever exceed 4) over a horizontally scrollable `FadeRow` of ≥ 48 pt tool tiles (with tonal `selectedFill` spotlighting on `Find` and `Remove BG`). A hairline vertical divider separates the tool strip from a pinned thumb-arc `Layers` button with a solid-ink count badge (`primary` / `onPrimary`), which stays accessible in the right dock footer across non-draft tools (disabled only on `Crop` / `Text`).
- **Wide (≥ 744 pt, web & iPad):** `WideEditorHeader` (mark menu, editable document name, narrow-numeral `W × H` dimensions pill, Undo/Redo, Inspector toggle `I` with solid-ink layer count badge when collapsed or floating, and icon-only `Export`) over a persistent 44 pt options bar and 3-column body — 56 pt left tool rail (icon tiles with shortcut key letters in five grouped sections, and All tools at the foot, a card with the phone's headings), center canvas stage over a slim docked status bar (`WideStatusBar`, 30 pt compact / 36 pt touch, holding hold-to-compare `Original`, zoom controls, and the `Rulers` toggle so nothing floats over the photo; 22 pt top/left rulers and faint mat grid toggleable there or via `⇧R`), and 288 pt right inspector (Properties or the Crop/Cut/Find/Adjust tool panel on top, scrolling when tall, Layers below). At `≥ 1024 pt`, the inspector docks beside the stage (collapsible, persisted); at `744–1023 pt` (iPad mini/Air/11″ portrait and 2/3 Split View), it renders as a collapsible slide-over floating `Surface` card anchored top-right over the stage (default closed, without shifting canvas fit). Zen mode (View menu / `mod+\`) hides the rail, options bar, status bar, inspector, and rulers to maximize the stage without remounting the canvas. Properties styles the selection, so the options bar holds only its actions; with nothing selected it has the canvas's size and background. Select is the resting tool so the options bar is always useful.
- **Fine pointer density (`compactControls`):** Desktop browsers with a mouse/trackpad tighten chrome to 48 pt header, 36 pt options bar, 48 pt rail (32 pt tiles), and 28 pt option chips. iPad keeps touch sizes.
- **Home:** Full-bleed mat under a single `HomeHeader` (`MarkMenu`, `Projects` + count badge). From `744 pt` (wide Web & iPad), the header adds an inline `SearchField` (focusable via `⌘K` or `/` on web) and a 1-click split primary CTA (`+ Upload photo` / `+ Open photo`, with a `▾` popover offering Upload/Open photo, From clipboard, and Empty canvas…); a streamlined mat filter/controls ribbon sits on the mat below with `All | Photos | Canvases` on the left and inline `Sort ▾`, `Grid | List`, and `Select` on the right. Under `744 pt` (phone), the header holds Search, Options (`options-outline`), and Settings icons, the mat holds `All | Photos | Canvases` + `Select`, and a floating split `+ Open photo | ▾` pill sits at the bottom right (hidden while selecting). Selecting projects (via Select, `⌘/Ctrl+click`, `⇧+click`, `⌘/Ctrl+A`, hover checkboxes on web, or long-press/context menu) swaps the mat ribbon in place for the selection actions bar (count, Select all / Clear, Delete, Done); selected prints take a 2 px `selection` blue ring and check badge, and selected rows take `rowSelected`. Grid prints render at natural aspect ratios (clamped `[0.55, 1.65]`) with multi-layer (`N layers`) badges in responsive multi-column masonry (2 columns under `744 pt`; 4–8 columns ≥ 136 pt wide on wide); card `⋯` / long-press opens a card-anchored `Popover` on wide (both Web and native iPad) and a `BottomSheet` on phones (`< 744 pt`). Empty, the wordmark, tagline, and the three start actions sit together mid-mat, with no floating +. Support, Privacy, and Licenses live under `Help ▸` in the header mark menu alongside `New project ▸` and `Settings`.
- **Safe areas & spacing:** Bars and sheets run edge-to-edge and pad bottom content with `useSafeAreaInsets().bottom`. Gaps come from `space` (`4, 8, 12, 16, 24, 32`); one-off values may stay literal.

## Elevation & Shapes

- **Print Rule:** Only prints and floating panels cast shadows. Flat bars, docks, rows, and buttons separate with `seam` / `seam-strong` hairlines, never shadows.
- **Shadows:**
  - *Print contact* (`0 1px 1.5px`) + *Print lift* (`0 8px 14–18px`): drawn in Skia screen pixels on the canvas print and CSS/RN on project cards (plus a 1 px border at night).
  - *Floating* (`0 4px 12px` day / `0 4px 14px` night): sheets, dialogs, popovers, Home's floating +.
  - *Subtle* (`0 1px 4px` day / `0 2px 8px` night): tooltips, toasts, busy banners, zoom/fit/readout pills, phone selection strip, stage notices.
- **Radii:** `3px` prints, `8px` controls/chips/tool tiles/layer rows, `12px` buttons/popovers/dialogs/cards/toasts, `17px` small header pill, `20px` bottom-sheet top corners. Continuous curves on iOS.
- **Highlighter swipe:** The one irregular shape — tilted `-2°` with uneven corners (`4, 10, 5, 12px`) behind chosen items, or a `4px` underline under chosen tabs.

## Components

- **Buttons:** One primary solid-ink bar per screen (`44pt`, or `56pt` for Home's Open a photo). Home's floating + is the one round ink action: `60pt` with `18pt` corners. Secondary and inspector panel buttons use borderless tonal fills (`controlFill` / `controlFillHover` / `controlFillPressed`). Danger uses solid `danger` red for destructive confirmations only. Press scales to `0.98`; disabled is 40% opacity.
- **Tools & subtools:** Dock uses borderless tiles (icon + caption), 48 pt both in the hybrid idle dock strip and in a tool's row (and compact 44 × 38 pt inside `ToolSections` grids); spotlighted phone tools (`Find`, `Remove BG`) take a tonal `selectedFill` tile (never yellow); rail uses icon-only tiles with shortcut letters. Armed tools fill with `ink` / `on-ink` (not highlighter, avoiding clash with the wordmark). Tools with subtool variants show a `◢` corner indicator and open a flyout popover on right-click, long-press, or re-tap.
- **Pens & erasers:** Each pen and eraser tip is a flat standing glyph in ink (`PenGlyph`), its tip filled with its own color — `60 pt` tall on the phone dock (64 × 76 pt unlabeled tiles in one shared `DrawingDock` row: the four pen tips beside a hairline divider and a single Eraser slot; tapping the chosen pen opens its color, size, and opacity card 10 pt clear of the dock with Ends and Smoothing under More, and tapping the chosen eraser opens its Pixel/Stroke mode and size card) and scaled to `20–22 pt` across the wide rail, flyout, options bar, and inspector so mobile and web share the exact same icon language (with Eraser staying separate on the wide rail).
- **Panel buttons & inspector density:** Actions in the right inspector are borderless `controlFill` buttons (`30 pt` compact, `36 pt` touch), two to a line, with `16 pt` horizontal panel padding. Desktop layer rows tighten to `38 pt` (`26 pt` thumbnails, `13 px` labels); hover or focus reveals their action icons, leaving room for the name. Sliders in the inspector are flat and shadow-free (`4 px` neutral track or `6 px` gradient track).
- **Chosen state:** Segmented controls and inspector choice groups sit inside a recessed `segmentTrack` with a lifted `segmentThumb` (`thumbShadow`). Standalone chosen controls use `<Highlight />` (`selectedFill`, or a `2 px` ink underline under chosen tabs); armed tools and wide context-bar segments use solid `ink` fill; color swatches use a `2 px` ink ring (`RingChoice`, hovering with `hoverOverlay` instead of a grey ring).
- **Sheets, dialogs, toasts & banners:** Opaque `surface` paper with `cardEdge` whisper border and floating shadow. Export uses a centered split dialog on wide screens (`≥ 720 pt`) and a bottom sheet with a compact natural-aspect preview summary card on phones (`< 720 pt`), both surfacing a live narrow-numeral `≈` file-size badge in the header. Bottom sheets use a `22%` canvas scrim; dialogs and crop outside areas use `45%`. Toasts and non-blocking `BusyBanner`s share the bottom-center slot above the dock.
- **Project prints:** 3 px thumbnails with print shadows, name (`labelStrong`), and date · size (`caption` on the mat, the size in narrow numerals). List view shows rows instead: a 40 pt print, name over date, the size, and ⋯. Rename edits in place, by double-clicking the name, F2, or the ⋯ menu (long-press on touch).
- **Brush size on the canvas:** With a mouse, Alt + drag changes the Pen's or Eraser's size sideways and its opacity up and down. The brush shows where the drag began, as a `selection-blue` outline filled with its ink, over a paper readout in narrow numerals.
- **Canvas selection:** `1.5px` `selection-blue` outline over a `3.5px` dark halo (`1px` / `2.5px` per member in multi-selection), with touch- or pointer-sized handles.
- **Wordmark:** `"Tuck"` in black Anton over a highlighter swipe (identical in both palettes). The wide editor's header and Home's lead with the mark menu: a straight 26 pt rounded yellow square around a T drawn as two bars, like the app icon's, crisp at small size.
- **Tooltips & focus (web):** Tooltips use `chrome-hover` bubbles with `seam-strong` hairline and shortcut keys in secondary narrow numerals. Keyboard focus uses a `2px` `ink` outline offset `2px` (`+html.tsx`), never browser blue.

## Do's and Don'ts

### Do
- Pull all colors from `colors`, type from `typography`, radii from `radii`, and spacing from `space`.
- Use recessed `segmentTrack` + `segmentThumb` for segmented controls and `<Highlight />` (`selectedFill`) for standalone chosen options.
- Keep one primary ink button per screen and test changes in both day and night palettes.
- Give tappable controls ≥ 44 pt targets via `hitSlop` (36 pt allowed for fine-pointer desktop controls).
- Draw over-photo indicators in `selection-blue` with a dark halo, and keep rulers/grid strictly on the mat.

### Don't
- Build a pure-black darkroom or set interactive labels in secondary gray.
- Add a second accent hue, brand gradients, or translucent frosted glass over the photo.
- Give bars, rows, or buttons drop shadows, or use Anton/caption fonts on UI controls.
- Mark chosen options with outlines or random tinted chips instead of the system rules above.
