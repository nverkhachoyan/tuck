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
| Selected | `selectedFill`, `rowSelected` | Borderless muted tonal fill behind chosen controls (`ui/controls/Highlight.tsx`) and selected rows; labels stay `textPrimary` and secondary readouts stay `textSecondary`. |
| Controls & Fields | `controlFill`, `controlFillHover`, `controlFillPressed`, `field` | Borderless tonal fills for secondary buttons, panel actions, and resting text/number fields (fields add a `textPrimary` border on focus and `danger` when invalid). |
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
- **One Marker Rule:** Yellow in chrome means *chosen* (plus the wordmark and ruler selection band) — never yellow buttons, badges, or decoration.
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
- **No Gray Label Rule:** Interactive labels use ink, never secondary gray (which reads disabled).
- **Capped Text Rule:** Controls have fixed sizes, so the editor, Home, and Export use `Text` from `ui/Text.tsx`, which stops growing at 1.35× (iOS's largest size before the accessibility ones). Reading pages (Support, Privacy, Licenses) use React Native's, which grows to any size.
- **Figures Only Rule:** Archivo Narrow sets numeric/shortcut readouts; words and sentences stay in the system font.

## Layout & Density

- **Phone (< 1024 pt):** 56 pt paper header, light-table canvas (12 pt inset), and a centered bottom dock (max 520 pt wide, 144 pt tall, up to 19 pt more at large text sizes: 100 pt content + 44 pt footer while a tool is open) with trays and a floating selection bar. Only tools with a cancellable draft/preview (Crop, Cut, Find, Adjust) show `✕`. With nothing open or selected, the dock holds two rows of six everyday tools over a Tools handle; dragged up, or by the handle, it shows every tool under headings, and the photo shrinks to stay in view above it. Between 900 and 1023 pt, Layers opens as a sidebar overlay.
- **Wide (≥ 1024 pt, web & iPad):** Persistent 44 pt options bar under the header over a docked 3-column body — 56 pt left tool rail (icon tiles with shortcut key letters in five grouped sections, and All tools at the foot, a card with the phone's headings), center canvas stage (nothing floats over its sides, bottom-right zoom and rulers pill, 22 pt top/left rulers and faint mat grid toggleable there or via `⇧R`), and 288 pt right inspector (Properties or the Crop/Cut/Find tool panel on top, scrolling when tall, Layers below). Properties styles the selection, so the options bar holds only its actions; with nothing selected it has the canvas's size and background. Select is the resting tool so the options bar is always useful.
- **Fine pointer density (`compactControls`):** Desktop browsers with a mouse/trackpad tighten chrome to 48 pt header, 36 pt options bar, 48 pt rail (32 pt tiles), and 28 pt option chips. iPad keeps touch sizes.
- **Home:** Full-bleed mat under the header and (when projects exist) the `ProjectsBar` strip holding the count, search (from 768 pt; under 768 pt, header Search swaps the title for a field and Cancel), and a single options menu (`options-outline`) for Select, Grid/List view, and Sort (Last edited, Created, Name). Selecting projects (via Select, `⌘/Ctrl+click`, `⇧+click`, `⌘/Ctrl+A`, hover checkboxes on web, or long-press/context menu) swaps `ProjectsBar` in place for count, Select all / Clear, Delete, and Done; selected prints take a 2 px `selection` blue ring and check badge, and selected rows take `rowSelected`. Prints tile ≥ 136 pt wide (up to 8 across at 1280 pt; 2 on phone). From 768 pt, a compact solid-ink `+ ▾` menu in the header top-right offers Upload/Open photo, From clipboard, and Empty canvas… (which opens the Empty canvas dialog); under 768 pt, a floating + at the bottom right opens a 3-row sheet with the same actions (hidden while selecting). Empty, the wordmark, tagline, and the three start actions sit together mid-mat, with no floating +. Support, Privacy, and Licenses live under `Help ▸` in the header mark menu alongside `New project ▸` and `Settings`.
- **Safe areas & spacing:** Bars and sheets run edge-to-edge and pad bottom content with `useSafeAreaInsets().bottom`. Gaps come from `space` (`4, 8, 12, 16, 24, 32`); one-off values may stay literal.

## Elevation & Shapes

- **Print Rule:** Only prints and floating panels cast shadows. Flat bars, docks, rows, and buttons separate with `seam` / `seam-strong` hairlines, never shadows.
- **Shadows:**
  - *Print contact* (`0 1px 1.5px`) + *Print lift* (`0 8px 14–18px`): drawn in Skia screen pixels on the canvas print and CSS/RN on project cards (plus a 1 px border at night).
  - *Floating* (`0 4px 12px` day / `0 4px 14px` night): sheets, dialogs, popovers, selection bar, Home's floating +.
  - *Subtle* (`0 1px 4px` day / `0 2px 8px` night): tooltips, toasts, busy banners, zoom/fit/readout pills, stage notices.
- **Radii:** `3px` prints, `8px` controls/chips/tool tiles/layer rows, `12px` buttons/popovers/dialogs/cards/toasts, `17px` small header pill, `20px` bottom-sheet top corners. Continuous curves on iOS.
- **Highlighter swipe:** The one irregular shape — tilted `-2°` with uneven corners (`4, 10, 5, 12px`) behind chosen items, or a `4px` underline under chosen tabs.

## Components

- **Buttons:** One primary solid-ink bar per screen (`44pt`, or `56pt` for Home's Open a photo). Home's floating + is the one round ink action: `60pt` with `18pt` corners. Secondary and inspector panel buttons use borderless tonal fills (`controlFill` / `controlFillHover` / `controlFillPressed`). Danger uses solid `danger` red for destructive confirmations only. Press scales to `0.98`; disabled is 40% opacity.
- **Tools & subtools:** Dock uses borderless tiles (icon + caption), 48 pt in a tool's row and 44 × 38 pt in the two rows at rest and under the headings; rail uses icon-only tiles with shortcut letters. Armed tools fill with `ink` / `on-ink` (not highlighter, avoiding clash with the wordmark). Tools with subtool variants show a `◢` corner indicator and open a flyout popover on right-click, long-press, or re-tap.
- **Pens & erasers (phone):** Each tip in the Pen and Eraser docks is a flat pen standing tip up, 60 pt tall in ink, its tip filled with its own color. The tiles are all 64 × 76 pt with no labels: the footer names the chosen one. A small triangle on it shows that tapping it again opens its color, size, and opacity, in a card floating 10 pt clear of the dock (`12px` corners, floating shadow). Ends and Smoothing wait under More. The wide editor keeps the small line icons.
- **Panel buttons:** Actions in the right inspector are `seam-strong` outlined buttons (30 pt, 36 pt touch), two to a line. Layer rows show their buttons on hover or focus (on touch, once selected), leaving the room to the name; a hidden layer keeps its eye and a locked one its lock.
- **Chosen state:** Options use `<Highlight />` (borderless muted `selectedFill`, or a `2px` ink underline under chosen tabs), keeping primary text in `textPrimary` and secondary readouts/sizes in `textSecondary`. Armed tools and wide context-bar segments use solid `ink` fill; color swatches use a 2 px ink ring (`RingChoice`).
- **Sheets, toasts & banners:** Opaque `chrome` paper with `seam-strong` edge and floating shadow. Bottom sheets use a `22%` canvas scrim; dialogs (alerts, the wide New canvas card, the keyboard shortcuts) and crop outside areas use `45%`. Toasts and non-blocking `BusyBanner`s share the bottom-center slot above the dock.
- **Project prints:** 3 px thumbnails with print shadows, name (`labelStrong`), and date · size (`caption` on the mat, the size in narrow numerals). List view shows rows instead: a 40 pt print, name over date, the size, and ⋯. Rename edits in place, by double-clicking the name, F2, or the ⋯ menu (long-press on touch).
- **Brush size on the canvas:** With a mouse, Alt + drag changes the Pen's or Eraser's size sideways and its opacity up and down. The brush shows where the drag began, as a `selection-blue` outline filled with its ink, over a paper readout in narrow numerals.
- **Canvas selection:** `1.5px` `selection-blue` outline over a `3.5px` dark halo (`1px` / `2.5px` per member in multi-selection), with touch- or pointer-sized handles.
- **Wordmark:** `"Tuck"` in black Anton over a highlighter swipe (identical in both palettes). The wide editor's header and Home's lead with the mark menu: a straight 26 pt rounded yellow square around a T drawn as two bars, like the app icon's, crisp at small size.
- **Tooltips & focus (web):** Tooltips use `chrome-hover` bubbles with `seam-strong` hairline and shortcut keys in secondary narrow numerals. Keyboard focus uses a `2px` `ink` outline offset `2px` (`+html.tsx`), never browser blue.

## Do's and Don'ts

### Do
- Pull all colors from `colors`, type from `typography`, radii from `radii`, and spacing from `space`.
- Use `<Highlight />` with `on-highlighter` ink for chosen options (except armed tools, wide segments, and swatches).
- Keep one primary ink button per screen and test changes in both day and night palettes.
- Give tappable controls ≥ 44 pt targets via `hitSlop` (36 pt allowed for fine-pointer desktop controls).
- Draw over-photo indicators in `selection-blue` with a dark halo, and keep rulers/grid strictly on the mat.

### Don't
- Build a pure-black darkroom or set interactive labels in secondary gray.
- Add a second accent hue, brand gradients, or translucent frosted glass over the photo.
- Give bars, rows, or buttons drop shadows, or use Anton/caption fonts on UI controls.
- Mark chosen options with outlines or random tinted chips instead of the system rules above.
