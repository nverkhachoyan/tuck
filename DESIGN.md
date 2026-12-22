# Design System: Tuck

## North Star: "Print, Ink & Highlighter"

Tuck treats every photo as a print on a neutral light table and the app as stationery around it. Bars, docks, and sheets are opaque paper; labels, icons, and primary actions are ink; the only brand color is a highlighter-yellow swipe behind chosen options. Neutral grays keep photo colors accurate.

Night mode is the same stationery on a graphite table: paper is charcoal, ink off-white, highlighter and its black ink identical. Palette chosen once at launch.

## Colors

All UI colors come from `colors` in `apps/tuck/src/ui/theme.ts`.

| Role | `ui/theme.ts` keys | Usage |
|---|---|---|
| Highlighter | `highlight`, `onHighlight`, `highlightSoft`, `highlightBorder` | Wordmark band, header mark, drop tint, ruler selection. |
| Selected & Segmented | `selectedFill`, `rowSelected`, `segmentTrack`, `segmentThumb` | Tonal chosen controls/rows; recessed track + lifted thumb for segments. |
| Controls, Fields & Card Edge | `controlFill`, `controlFillHover`, `controlFillPressed`, `matSurface`, `field`, `cardEdge` | Tonal secondary actions; paper inputs (`textPrimary` focus, `danger` invalid); `6–8%` edge on dialogs/popovers/menus/prints. |
| Ink | `primary`, `primaryHover`, `primaryPressed`, `onPrimary`, `textPrimary` | Primary actions, labels, icons. |
| Secondary / Tertiary Ink | `textSecondary`, `textOnMat`, `textTertiary` | Hints/metadata (`textOnMat` over mat); tertiary disabled/decorative. |
| Chrome | `background`, `surface`, `surfaceHover`, `surfacePressed`, `chrome2` | Bars, docks, sheets, strips. |
| Mat & Seams | `canvasWell`, `border`, `borderStrong` | Table behind canvas/prints; hairlines. |
| Rulers & Grid | `ruler`, `rulerInk`, `grid`, `gridMinor` | Wide rulers/mat grid (never on photo). |
| Checkerboard | `checkerDark`, `checkerLight` | 8 px transparency grid. |
| Selection Blue | `selection`, `selectionSoft`, `selectionBorder`, `onSelection` | Over-photo indicators with `rgba(0,0,0,0.22)` halo. |
| Danger Red | `danger`, `dangerHover`, `dangerPressed`, `dangerSoft` | Destructive actions only. |
| Overlays | `hoverOverlay`, `pressedOverlay`, `scrim`, `sheetScrim`, `shadow` | States, backdrops, shadows. |

Document swatches (`swatch-*` plus white/black) are photo content, identical in both palettes.

### Color Rules
- **One Marker Rule:** Yellow belongs only on the T mark, wordmark swipe, active category underline, drop-target tint, and ruler selection band — never buttons, badges, or decoration.
- **Off-Limits Photo Rule:** Chrome never tints/frosts the photo; only selection blue draws over it (temporary: Cut's green/red mask preview, ink filling a sized brush).
- **Same Mark Rule:** Highlighter yellow and its black ink match in both palettes.

## Typography

| Role | `ui/theme.ts` | Spec | Usage |
|---|---|---|---|
| Display | `fonts.display` | Anton 400 (60 px phone Home, 48 px wide drop slot) | Wordmark, Home headings only. |
| Title | `typography.title` | System 600, 17 px | Large buttons, screen titles. |
| Body / Strong | `typography.body`, `bodyStrong` | System 400/600, 15 px | Copy, medium buttons, project header. |
| Label / Strong | `typography.label`, `labelStrong` | System 400/600, 13 px | Chips, tabs, rows, small buttons. |
| Caption | `typography.caption` | System 500, 12 px | Tool labels, dates, hints, tooltips. |
| Figure | `typography.figure` | Archivo Narrow 600, 28 px, `tnum` | Live readouts (adjustment dial). |
| Numeral / Small | `typography.numeral`, `numeralSmall` | Archivo Narrow 500 13 px / 600 10 px, `tnum` | Numeric fields, sizes, shortcuts, ruler ticks. |

Caption fonts (Anton, Montserrat, Playfair Display, Permanent Marker, Courier Prime) are document content, UI-only as previews.

### Typography Rules
- **Poster Only Rule:** Anton only for wordmark/Home headings. Literal font sizes only for Anton, font previews, hidden 16 px text input.
- **No Gray Label Rule:** Standalone interactive labels use ink, never secondary gray (reads disabled). Inside recessed `segmentTrack`, unselected labels may use `textSecondary`.
- **Capped Text Rule:** Editor/Home/Export use `ui/Text.tsx` (stops at 1.35×, largest pre-accessibility size); reading pages use RN `Text` (any size).
- **Figures Only Rule:** Archivo Narrow sets numeric/shortcut readouts; words use system font.

## Layout & Density

Wiring: [docs/editor.md](./docs/editor.md).

- **Phone (< 744 pt):**
  - 56 pt header (`<`, title + dimensions/zoom, Undo, Redo, solid-ink `Export`), canvas (12 pt inset) with bottom overlay: selection strip, hold-to-compare `Original` (fades during canvas gestures, stays with trays), `Fit`.
  - Fixed-height centered bottom dock (max 520 pt wide; 144 pt tall, up to 163 pt at `1.35×`: 100 pt content + 44 pt footer while a tool is open) + trays; only cancellable drafts (Crop, Cut, Find, Adjust) show `✕`.
  - Idle dock: 4 intent tabs (`Mark up`, `Privacy`, `Cut & Heal`, `Tune`) in recessed `segmentTrack` with lifted `segmentThumb` + 2.5 px `#FFD21F` underline; upgrades to `FadeRow` pills + `⊞` All Tools sheet above 4 categories, over a scrollable `FadeRow` of ≥ 48 pt tiles (`selectedFill` on `Find`/`Remove BG`).
  - Hairline divider + pinned thumb-arc `Layers` button with solid-ink badge in the footer across non-draft tools (disabled only on `Crop`/`Text`).
- **Wide (≥ 744 pt, web & iPad):**
  - `WideEditorHeader` (mark menu, editable name, narrow-numeral `W × H` pill, Undo/Redo, Inspector `I` with layer count badge when collapsed/floating, icon-only `Export`) over a 44 pt options bar and 3 columns.
  - 56 pt tool rail (shortcut letters, five sections, All tools at foot); stage over docked `WideStatusBar` (30 pt compact / 36 pt touch: `Original`, zoom, `Rulers`; nothing over photo; 22 pt rulers + mat grid via toggle/`⇧R`); 288 pt inspector (tool panel or `PropertiesPanel` over Layers).
  - `≥ 1024 pt`: inspector docks (collapsible, persisted); `744–1023 pt`: top-right floating `Surface` card (closed, no fit shift). Zen (`mod+\`) hides rail, bars, inspector, rulers without remounting.
  - Properties styles selection; options bar holds actions; empty selection shows canvas size/background. Select is the resting tool.
- **Fine pointer density (`compactControls`):** Mouse/trackpad desktop tightens to 48 pt header, 36 pt options bar, 48 pt rail (32 pt tiles), 28 pt chips; iPad keeps touch sizes.
- **Home:**
  - Full-bleed mat under one `HomeHeader` (`MarkMenu`, `Projects` + count).
  - Wide (`≥ 744 pt`): inline `SearchField` (`⌘K`/`/`), split CTA (`+ Upload photo` / `+ Open photo`; `▾`: Upload/Open, From clipboard, Empty canvas…); ribbon: `All | Photos | Canvases` left, `Sort ▾`, `Grid | List`, `Select` right.
  - Phone (`< 744 pt`): Search, Options, Settings in header; `All | Photos | Canvases` + `Select` on mat; floating split `+ Open photo | ▾` pill bottom-right (hidden while selecting).
  - Selection (Select, `⌘/Ctrl+click`, `⇧+click`, `⌘/Ctrl+A`, web hover checks, long-press/menu) swaps the ribbon for actions (count, Select all/Clear, Delete, Done); prints get a 2 px `selection` ring + check badge, rows `rowSelected`.
  - Natural-aspect prints (clamped `[0.55, 1.65]`) with `N layers` badges in responsive masonry (2 columns < 744 pt; 4–8 columns ≥ 136 pt wide); `⋯`/long-press opens `Popover` on wide (web/iPad) or `BottomSheet` on phone.
  - Empty: wordmark, tagline, three start actions mid-mat, no floating +. Support/Privacy/Licenses under `Help ▸` beside `New project ▸`, `Settings`.
- **Safe areas & spacing:** Bars/sheets run edge-to-edge, pad bottom with `useSafeAreaInsets().bottom`. Gaps from `space` (`4, 8, 12, 16, 24, 32`).

## Elevation & Shapes

- **Print Rule:** Only prints and floating panels cast shadows; flat bars, docks, rows, and buttons use `seam`/`seam-strong` hairlines, never shadows.
- **Shadows:**
  - *Print contact* (`0 1px 1.5px`) + *Print lift* (`0 8px 14–18px`): Skia screen pixels on canvas print, CSS/RN on project cards (plus 1 px night border).
  - *Floating* (`0 4px 12px` day / `0 4px 14px` night): sheets, dialogs, popovers, Home's floating +.
  - *Subtle* (`0 1px 4px` day / `0 2px 8px` night): tooltips, toasts, banners, pills, phone selection strip, stage notices.
- **Radii:** `3px` prints, `8px` controls/chips/tiles/layer rows, `12px` buttons/popovers/dialogs/cards/toasts, `17px` small header pill, `20px` bottom-sheet tops. Continuous curves on iOS.
- **Highlighter swipe:** One irregular shape — tilted `-2°` with uneven corners (`4, 10, 5, 12px`) behind chosen items, or `4px` underline under chosen tabs.

## Components

- **Buttons:** One primary solid-ink bar per screen (`44pt`; `56pt` Home Open a photo). Home's floating + is the one round ink action (`60pt`, `18pt` corners). Secondary/inspector use borderless `controlFill`/`Hover`/`Pressed`; solid `danger` only for destructive confirmations. Press `0.98`, disabled 40%.
- **Tools & subtools:** Borderless dock tiles (icon + caption), 48 pt in idle strip/tool row (44 × 38 pt in `ToolSections`); spotlighted phone tools (`Find`, `Remove BG`) take `selectedFill` (never yellow). Rail: icon-only with shortcut letters. Armed tools fill `ink`/`on-ink`; variants show `◢` and open a flyout on right-click, long-press, or re-tap.
- **Pens & erasers:** Flat standing `PenGlyph` in ink with colored tip — `60 pt` on phone (`64 × 76 pt` tiles in `DrawingDock`: four pens, divider, Eraser; chosen pen opens color/size/opacity card 10 pt above dock, Ends/Smoothing under More; Eraser opens Pixel/Stroke + size) and `20–22 pt` on wide rail/flyout/options/inspector.
- **Panel & inspector density:** Inspector actions: borderless `controlFill` (`30 pt` compact, `36 pt` touch), two per line, `16 pt` padding. Desktop layer rows tighten to `38 pt` (`26 pt` thumbs, `13 px` labels) with hover/focus actions. Sliders: flat, `4 px` neutral or `6 px` gradient track.
- **Chosen state:** Segmented groups use `segmentTrack` + `segmentThumb` (`thumbShadow`); standalone chosen controls `<Highlight />` (`selectedFill` or `2 px` ink underline under tabs); armed/context segments solid `ink`; swatches `2 px` ink ring (`RingChoice`, hover `hoverOverlay`).
- **Sheets, dialogs, toasts & banners:** Opaque `surface` paper + `cardEdge` border + floating shadow. Export: centered split dialog on wide (`≥ 720 pt`), bottom sheet with natural-aspect preview on phone (`< 720 pt`), both with live narrow-numeral `≈` file-size badge. Scrims: `22%` sheets, `45%` dialogs/crop outside; toasts/`BusyBanner` bottom-center above dock.
- **Project prints:** 3 px thumbnails with print shadows, `labelStrong` name, `caption` date · narrow-numeral size. List: 40 pt print, name/date, size, ⋯; rename in place (double-click, F2, ⋯, long-press).
- **Brush size:** Alt + drag changes Pen/Eraser size sideways, opacity vertically; `selection-blue` ink-filled outline marks start over a paper narrow-numeral readout.
- **Canvas selection:** `1.5px` `selection-blue` outline over `3.5px` dark halo (`1px`/`2.5px` per multi-selection member), touch/pointer-sized handles.
- **Photo slot hints:** Editor-only `colors.selection` pill with dark halo (never exported): full icon + `"Add photo"` at `≥ 116 pt` slot width, compact `36 × 36 pt` icon-only at `48–115 pt`, hidden below `48 pt` or during gestures / `takesKeys` tools / Original compare / Eyedropper.
- **Image crop overlay:** Ghosted uncropped pixels dimmed under `colors.scrim` outside the frame, `colors.selection` frame and handles with halo, and a rule-of-thirds grid while dragging.
- **Canvas (phone):** Tune's `Canvas` holds the wide Canvas section's controls in two dock rows: padding track + `Frame` (or `Fit to content` without a starting photo), then a `W × H` button that opens the size sheet, a hairline, and the background swatches. Buttons are `controlFill`, never yellow.
- **Tidy & Fit canvas:** `Tidy` (`Row` / `Column` / `Grid`, `Gap` slider, grid `Columns`) lives in the arrange controls (wide SelectionBar popover and phone `More` sheet); `Fit to content` sits in empty-selection canvas Properties (phone: `Canvas`) for unanchored canvases/templates.
- **Wordmark:** `"Tuck"` in black Anton over a highlighter swipe (both palettes). Header/Home mark menu: 26 pt rounded yellow square around a two-bar T.
- **Tooltips & focus (web):** `chrome-hover` bubbles + `seam-strong` hairline + narrow-numeral shortcuts. Focus: `2px` `ink` offset `2px` (`+html.tsx`), never browser blue.

## Do's and Don'ts

### Do
- Pull colors from `colors`, type from `typography`, radii from `radii`, spacing from `space`.
- Use recessed `segmentTrack`/`segmentThumb` for segmented controls and `<Highlight />` (`selectedFill`) for standalone chosen options.
- Keep one primary ink button per screen; test day and night palettes.
- Give tappable controls ≥ 44 pt targets via `hitSlop` (36 pt for fine-pointer desktop).
- Draw over-photo indicators in `selection-blue` with a dark halo; keep rulers/grid on the mat.

### Don't
- Build a pure-black darkroom or set interactive labels in secondary gray.
- Add a second accent hue, brand gradients, or frosted glass over the photo.
- Give bars/rows/buttons drop shadows, or use Anton/caption fonts on UI controls.
- Mark chosen options with outlines or random tinted chips instead of the rules above.
