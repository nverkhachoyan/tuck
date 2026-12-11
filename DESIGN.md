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

## Overview

**Creative North Star: "Print, Ink & Highlighter"**

Tuck treats every photo as a print laid on a pale light table, and the app as the stationery around it. The bars, the dock, and every sheet are white paper. Controls, labels, and the main action are black ink. The app's only color of its own is a highlighter-yellow swipe, drawn behind whatever is chosen: a tool, a font, a size, a format. Everything else stays neutral gray, so the photo's own colors read true.

The system is quick and decisive. People use Tuck one-handed, for jobs that take seconds, so the main action is always a solid black bar, the shape of a redaction. Targets are generous, every tool shows at once in two rows, and a press answers immediately. Expression lives in a few precise details: the swipe's slight tilt, the print's two shadows, and the Anton wordmark, which uses the same typeface as the meme captions people make with Tuck.

On a computer or an iPad, from 1024pt wide, the same print lies on a measured mat. The chrome docks around it like a desk's: the tools in a strip on the left, the armed tool's options in a bar across the top, and Properties and Layers in a panel on the right, so nothing floats over the photo's sides. Rulers in document pixels run along the mat's top and left, the mat beyond the photo is faintly ruled, and the selection's extent shows on both rulers in highlighter. The phone keeps its dock, trays, and floating selection bar.

Night is the same system on a graphite table, not a darkroom. The paper turns charcoal and the ink turns off-white, but the highlighter stays the same yellow with black ink on it, so the mark and every chosen state look identical in both palettes. The palette is picked once at launch from Settings or the system setting and kept until the next launch.

**Key Characteristics:**
- The photo is a print: it sits on a gray table with a contact shadow and a soft lift. On a wide window the table is measured, with rulers and a faint grid that stop at the photo's edge.
- The UI is paper and ink: white bars, black labels, hairline edges.
- The only color of the app's own is highlighter yellow, and it means "chosen".
- Blue is reserved for anything drawn over the photo (selection, snap guides, detection picks), and red for destructive actions.
- Controls use the platform's system font. Anton appears only in the wordmark and home's headings.

## Colors

Warm off-white chrome and ink around a gray mat, with one highlighter yellow and two functional hues kept to their jobs. Each token is a key of `colors` in `ui/theme.ts`, given beside it.

### Primary
- **Highlighter** (`highlighter`, `highlight`): the swipe behind a chosen thing (`ui/controls/Highlight.tsx`), and the band behind the wordmark and the editor's mark. Whatever sits on it is drawn in `on-highlighter` ink, in both palettes. **Highlighter Soft** and **Highlighter Edge** tint a drop target or a confirmation. **Row Selected** (`rowSelected`) is the selected layer's row: the highlighter at 34% by day, and white at 8% at night, where a yellow row reads as olive.
- **Ink** (`ink`, `textPrimary` and `primary`): the main action's fill, every label, and every icon. Ink Hover and Ink Pressed lighten it for interaction. **On Ink** (`onPrimary`) is the chrome-colored label on an ink bar.

### Secondary
- **Selection Blue** (`selection-blue`, `selection`): the selected layer's outline and handles, snap guides, and detection candidates, which means anything the app draws over the photo. It's cool so it stands apart from most photos' warm tones. Over the photo its lines get a 3.5px dark halo (`rgba(0, 0, 0, 0.22)`) so they read on light images too. A text selection inside a caption uses `rgba(88, 166, 255, 0.4)`.

### Tertiary
- **Danger Red** (`danger`): Delete and other destructive actions only. **Danger Soft** is its hover tint behind a tool. By day red text on the mat reads under 3:1, so a problem stated there is ink beside a red icon.

### Neutral
- **Chrome** (`chrome`, `background` and `surface`): every bar, the dock, sheets, cards, and screens. **Chrome Hover** and **Chrome Pressed** (`surfaceHover`, `surfacePressed`) are the interaction tints of a chrome button. **Chrome 2** (`chrome2`) is a second tier, for a bar under the header.
- **Field** (`field`): a text field's fill, and what stands for an empty color.
- **Mat** (`mat`, `canvasWell`): the table behind the canvas, Export's preview strip, and the table Home and Create lay their prints on. Neutral gray, so it never tints the photo.
- **Seam** and **Seam Strong** (`border`, `borderStrong`): the edges between bars and the mat, the edges of sheets and secondary buttons, and the grabber.
- **Ink 2** (`ink-2`, `textSecondary`): dates, the tagline, and hints. Never for a control's label, since gray labels look disabled. **Ink 2 on Mat** (`textOnMat`) is the same role for text set straight on the mat, darker by day, where Ink 2 reads at 4:1. **Ink 3** (`ink-3`, `textTertiary`) is for disabled controls and decoration only.
- **Ruler**, **Ruler Ink**, **Grid**, and **Grid Minor** (`ruler`, `rulerInk`, `grid`, `gridMinor`): the rulers along the mat and the lines ruled on it in document pixels. Grid also rules between sections on the mat, where a seam is the mat's own gray.
- **Checker Dark / Checker Light**: the 8px checkerboard that stands for transparency, both lighter than the mat so a transparent canvas reads as one.
- **Shadow** (`shadow`): every shadow in the system, at 16% black by day and 50% at night.
- **Night** (`night-*`): the same tokens in dark, on a charcoal mat. The highlighter and its ink don't change. Selection blue and danger red lighten for contrast. The full night set is in `ui/theme.ts`.

Interaction tints on borderless controls are overlays rather than colors: ink at 6% on hover and 11% when pressed by day, and white at 7% and 13% at night. One pair of values works over any background.

### Document
The drawing swatches are document content, like the caption fonts. A stroke, a shape, a caption, or a redaction can be red (`swatch-red`), yellow (`swatch-yellow`), green (`swatch-green`), or blue (`swatch-blue`), and white or black, which are paper and ink. The custom picker's rainbow also carries purple (`swatch-purple`). They belong to the photo, and they don't change with the palette.

### Named Rules
**The One Marker Rule.** Yellow means "chosen", and nothing else in the chrome is yellow. A yellow stroke or swatch is the photo's content, not a chosen control. No yellow buttons, badges, or decoration. If two things in the chrome are yellow, each must be a chosen option.

**The Off-Limits Photo Rule.** The app's chrome never tints, frosts, or overlaps the photo with color. Only selection blue draws over it, and only to show what's selected or proposed. Cut out's preview is the one exception: while choosing what to keep, what stays is washed green (`rgba(34, 197, 94, 0.35)`) and what goes is dimmed and washed red (`rgba(239, 68, 68, 0.5)`). The tint is only on screen then, and never in the file.

**The Same Mark Rule.** The highlighter and its black ink are identical by day and at night. The wordmark, the icon, and every highlighted choice must look the same in both palettes; a chosen tool's or segment's ink fill turns off-white at night, like all ink.

## Typography

**Display Font:** Anton (bundled, falls back to the system font until it loads)
**Body Font:** the platform's system font (San Francisco on iOS, Roboto on Android, system-ui on web)
**Numeral Font:** Archivo Narrow 500 and 600, subset to Basic Latin and bundled (`apps/tuck/assets/fonts/`), with the system font standing in until it loads

**Character:** a poster face against a utility face. Anton is the classic meme caption's typeface, so the wordmark sounds like the thing people make. Every control stays in the platform's own font, which suits each OS and keeps the chrome quiet. Readouts (sizes, counts, values, and shortcut keys) are in Archivo Narrow's tabular figures, so they hold still as they change and fit a narrow field.

### Hierarchy
- **Display** (Anton 400, 72px wordmark on the empty home, line height 1.2): the wordmark and home's headings only.
- **Title** (600, 17px): large buttons, and screen and mode titles in the 56pt header.
- **Body** (400, 15px) and **Body Strong** (600, 15px): running text in sheets and dialogs, the tagline (22px line height), and the labels of medium buttons.
- **Label** (400, 13px) and **Label Strong** (600, 13px): chips, tabs, rows, small buttons, and project names.
- **Caption** (500, 12px): tool labels (letter spacing 0.1), dates, hints, and tooltips.
- **Figure** (Archivo Narrow 600, 28px, tabular): a value read at a glance while it changes, such as an adjustment dial's.
- **Numeral** (Archivo Narrow 500, 13px, tabular): field values. **Numeral Small** (Archivo Narrow 600, 10px) is for ruler marks.
- A readout at another size keeps it and takes the numeral face (`numerals` in `ui/theme.ts`): Export's sizes, Create's presets, a brush's size, the dial's readout, a hex field, Select's count, Find's place in its review, and the shortcut keys in tooltips and the shortcuts list.

The fonts available for captions (Anton, Montserrat ExtraBold, Playfair Display Bold, Permanent Marker, Courier Prime Bold) are document content, not UI. They're bundled so exports match on every platform. Font previews in the text panel may use them. The rest of the UI may not.

### Named Rules
**The Poster Only Rule.** Anton appears in the wordmark and home's headings, never on a button, label, or title. Literal font sizes are allowed only for Anton, font previews, and the text editor's hidden 16px input.

**The No Gray Label Rule.** A control's label is ink. Gray is for metadata, never for something you can press.

**The Figures Only Rule.** Archivo Narrow sets figures. A word or a sentence stays in the system font, even in a style a readout shares, like a segment's detail or Select's prompt.

## Layout

The phone screen has three bands: a 56pt paper header (Back, Layers, Undo, Redo, Export), the light table with the canvas inset 12pt from its edges, and the paper dock along the bottom. The dock's content area is 100pt tall, plus a 44pt footer (✕ · mode name · ✓) while a tool or a selected layer is open. Only a tool holding a draft, a preview, or settings tried out (Crop, Cut, Find, Adjust) has the ✕: any other tool's work is in the document as it's made, undo takes it back a step at a time, and ✓ just closes it. It's at most 520pt wide and centered. With nothing open, the twelve main tools fill the dock in two balanced rows, six over six (five over four on a blank canvas), each in an equal-width column with 6pt between the rows. Inside a tool, a row of tools centers while it fits, shrinks its 12pt gaps on a narrow screen, and scrolls sideways only once the gaps reach zero.

Bars and sheets reach the screen's bottom edge, and each pads its own content by the bottom safe-area inset. Nothing sits under the home indicator.

Wider windows rearrange the same parts. From 900pt the layers can sit beside the canvas. From 1024pt the header reads, from the left: the Tuck mark (an Anton "T" on a 26pt highlighter square with 6pt corners, neither tilted nor uneven) with a ▾ that opens a menu (All projects, New project, Show or Hide rulers, Keyboard shortcuts, Settings), the project's name in body strong with "Saved" or "Not saved" beside it in secondary caption, then Undo, Redo, Keyboard shortcuts, and Export, 4pt apart. Clicking the name turns it into the rename field Home's cards use; Return or a click away renames, Escape keeps the old name, and a blank name goes back to the date. A seam runs under the header. Layers leaves it, since the panel always shows them. From 1024pt the tools move into a 56pt strip flush with the left edge, under the options bar, on the chrome's ground with a seam on its right: icons only in 40pt tiles, each with its key letter in a corner in tertiary narrow numerals, in five groups split by hairline seams (Select, Crop · Pen, Shape, Text, Eraser · Redact, Find · Cut, Adjust · Sticker, Add photo). Hovering names each with its shortcut. The armed tool's options go in a 44pt options bar under the header, across the window, in the second-tier chrome with a seam under it; the header keeps the project's name. A tool is always armed there: Select whenever nothing else is, so the bar always holds options (Select all, Select none, and Paste, or the selection's styling and actions). Only Crop, Cut, Find, and Adjust have ✕ and ✓ at the bar's end; any other tool is put down by Escape or by picking another, which arms Select again. Crop's options sit in that header like a tool's, with the straighten dial in a strip under the photo, and stickers open beside the rail. A 288pt panel flush with the right edge, under the options bar, on the chrome's ground with a seam on its left, shows on every wide window whatever its height: the layers, with the document's size at its foot in narrow numerals ("1600 × 1000 px"). The canvas fills what's between the strip and the panel, and nothing floats over its sides; notices center over it, not the window. A zoom pill sits at its bottom right at every zoom, a raised surface with 30pt buttons: −, the zoom as a percentage in narrow numerals (clicking it goes to 100%), +, a hairline, and Fit; − and Fit go tertiary at the fit. A phone keeps its Fit button, shown only while zoomed in. The mat is measured: rulers 22pt deep run along the canvas's top and left on the ruler ground, numbered in document pixels in 10pt narrow numerals (the left ruler's read bottom to top), with ticks every 1, 2, or 5 × 10ⁿ pixels so none fall closer than 8pt, the document's span a shade deeper, and numerals beyond it at 55%. Their corner holds the zoom, and while zoomed in the top ruler's end holds the span in view ("1080 × 640"). The selection's extent is a highlighter band on both, with its ticks and numerals in ink. The mat beyond the photo is ruled in hairlines, Grid every labeled step and Grid Minor between, finer as you zoom in, with faint 45° and dashed 60° guides through the document's bottom-left corner; the photo and its checkerboard carry no lines. ⇧R, or the Tuck menu, hides rulers and grid together, and the choice is kept. Otherwise the top of the panel is Properties, under the selected layer's kind ("Rectangle", or "3 layers"): X and Y of its box's top-left before it's turned, W and H with a lock between them, its turn in degrees, and its opacity in percent (which a redaction doesn't have), in document pixels, in 30pt fields on the field ground with a tertiary caption at each one's start and narrow numerals. Return, Tab, or a click away applies what's typed as one step, ↑ and ↓ step it by 1 (10 with Shift), and Escape puts it back. W and H keep their ratio unless the lock is opened, which only a box can do; a line's H is its stroke's and can't be typed. Several layers show the box around them, scale only evenly, and leave the turn blank. With nothing selected it says "No selection". Find's and Adjust's choices, and what they report or turn, fill the top of the panel under the tool's name in body strong, with a seam between them and the layers, and the photo doesn't move as they open: Find's Faces, Text, and Both over its results and Review, and Adjust's four adjustments as rows, each with its name (secondary, primary while it's the one the photo drag turns), its value in narrow numerals, and a slider whose thin line fills from the center tick to the thumb. Home's content column is at most 1080pt wide, and its bottom bar at most 520pt. Its project prints tile at least 150pt wide with a 16pt column gap and 20pt row gap, up to five across (two on a phone). From 1024pt the ways to start sit in the header beside the wordmark, or with the wordmark on an empty home, rather than along the bottom.

A web browser on a computer, with a mouse or trackpad, gets controls sized for the pointer rather than a finger, leaving the room to the photo. Every header is 48pt, with a 36pt Back, and the options bar is 36pt. The rail is 48pt wide, with 32pt tool tiles. The context bar's options and chips are 28pt tall, and its ✕ and ✓ 36pt. An iPad keeps the touch sizes: it reports a coarse pointer even with a trackpad.

Gaps come from the spacing scale (4, 8, 12, 16, 24, 32). A one-off that matches no step may stay literal.

## Elevation & Depth

Depth means content on a table. The canvas and project thumbnails are prints, and things that float over the canvas lift. Bars, the dock, rows, and buttons are flat paper, separated from the table by hairlines rather than shadows.

### Shadow Vocabulary
- **Print contact** (`0 1px 1.5px` in `shadow`): the tight shadow where a print touches the table.
- **Print lift** (`0 8px 14–18px` in `shadow`, the project cards' with a −6px spread): the soft shadow that raises a print. On the canvas, both shadows are drawn in Skia in screen pixels, so they look the same at any zoom. At night a 1px edge is added, since a shadow barely shows on graphite.
- **Floating** (`0 10px 28px` in `shadow`): sheets, the selection bar, tooltips, and any other panel over the canvas. The selection bar shows Separate (`call-split`) before Arrange for a drawing in pieces that don't touch, and Copy (`content-copy`) before Duplicate (`content-duplicate`); its buttons are at least 46pt wide, so seven with their labels fit across a 375pt phone. A copy says "3 layers copied" (or "Text copied" for one) in a toast with no Undo. It floats only on a phone or a narrow window, above or below the selection or out on the table just past the photo, whichever covers less of the photo (above on a tie). A wide window shows the same actions as the last group of the header's context bar, with Style's, Arrange's, and Align's choices in popovers behind icon chips, and Edit, Free resize, Separate, Group, Ungroup, Duplicate, and Delete as icons, all named by their tooltips, and Deselect is a ✕, so a text layer's header fits at 1024pt. Style holds Color, Effect for redactions, and Width for marks and shapes, the tools' five sizes as ringed dots, each taking its own tool's preset. Style shows only where no tool's options already restyle the selection: for several layers, or a single drawing; a single text, shape, or redaction is styled by its tool's options beside it, in the header or the dock. In the Layers panel the selected row is washed in Row Selected with a 2pt highlighter ring around its thumbnail. Where a mouse can hover, a row's eye and lock show only while it's hovered, focused, or selected, or once the layer is hidden or locked; Delete and the reorder handle always show, and a touch screen shows everything. A mark's row shows its ink fitted in the 36pt thumbnail square (a highlight over white, since it multiplies), with the draw icon until the picture is ready, and is named from its kind and color: "Red pen", "Yellow highlight", "Blue marker", "Green neon", or just "Pen" for a custom color; one that mixes tips or colors stays "Drawing", as the selection's footer and the toasts always say.

### Named Rules
**The Print Rule.** Only prints and floating panels cast shadows. A bar, row, or button with a shadow is a bug.

## Shapes

Corners are soft but tight: 8px for controls, chips, and tool tiles, 12px for buttons and cards, and 20px for the top corners of a sheet. The small header button is a full pill (17px on a 34px height). Prints are almost square (3px), like photo paper. Corners use continuous curves on iOS. Round choices such as color swatches are circles: a 36px ring inside a 44px target.

The highlighter swipe is deliberately imperfect, the one irregular shape in the system. It's tilted −2°, with uneven corners (4, 10, 5, and 12px clockwise from top left), and it extends 4px below a tool's label to clear the descenders. Under a tab it becomes a 4px stroke along the label's foot.

Edges are hairlines (the platform's thinnest line) in `seam` or `seam-strong`. Secondary buttons have a 1px border.

## Components

### Buttons
Decisive bars. The main action is unmistakable, and everything else stays out of its way.
- **Shape:** gently rounded (12px). The small header size is a pill.
- **Primary:** a solid ink bar with a white label, 44pt tall (56pt for the large size that opens a photo on home). There's one per screen.
- **Secondary:** paper with a 1px hairline border and an ink label. On hover its border darkens to `seam-strong` and its fill to Paper Hover.
- **Danger:** a solid danger-red bar, only for confirming a destructive action.
- **Press:** scales to 0.98 and darkens one step. On web, hover and press ease over 160ms (`cubic-bezier(0.2, 0, 0, 1)`). On native, a press responds instantly. Disabled is 40% opacity.
- **Icon buttons:** a 22px Ionicons glyph with a 36px round halo that appears on hover or press. A toggle that's on gets the highlighter behind it.
- **Text buttons:** a body-size ink label. Strong and danger variants are semibold.

### Tools
The dock's tools are an icon (24px MaterialCommunityIcons, except Select's pointer, which is Entypo's `mouse-pointer`) in a borderless 48px tile, with a caption label below. A hover or press tints the tile with the overlay, and a press scales it to 0.92. The tool in use fills its tile with ink, its icon in On Ink and its label left as it is; hovering it lightens the fill to Ink Hover. Tools are the one choice that isn't highlighted: in the rail the swipe sat right under the yellow wordmark and read as a second logo, and an ink tile stays distinct from the hover tint. A tool whose tray is open is marked by a bold label alone, so only one thing is ever highlighted. In the rail, which has no labels, the armed tool takes the ink tile and its key letter turns On Ink; every other tool's icon is secondary ink, so the armed one is the only one in full ink. The rail's tool stays selected to a screen reader. A busy tool shows a spinner in place of its icon. A tool with subtool variants (Pen, Shape, Cut, Eraser) carries a small ◢ corner marker in its tile; right-clicking, long-pressing (with a light haptic tick), or tapping an already active tool opens a popover flyout listing its subtools with their icons, labels, and shortcuts; the current subtool's icon sits on a 28pt ink tile, as the rail's does, with its label in label strong, and hovering a row tints it. Choosing a variant updates the tool button's icon and label.

### Chosen State (signature)
Every chosen option except a tool or a segment in the wide editor's context bar uses `ui/controls/Highlight.tsx`: fonts, alignments, brushes, shapes, crop ratios, redaction effects, export sizes and formats, and header and selection-bar toggles. It swipes in from the left over 160ms (ease-out cubic, opacity and scaleX from 0.5), or appears instantly when Reduce Motion is on. Whatever it highlights is drawn in black ink. A chosen tab gets the 4px stroke under its label, so the label keeps its own color at night. Tools in the dock and the rail take an ink tile instead (see Tools), and color swatches are the other exception: a chosen swatch gets a 2px ink ring (`RingChoice`), since a yellow swipe would fight the color being chosen. Redaction effects show the fill each leaves rather than an icon: a tile in the chosen color for Solid, hatched for Blur, dotted for Pixelate, outlined in the ink around them.

In the wide editor's context bar, segmented mode choices (`OptionSegments`) fill the chosen segment with ink, its icon and label in On Ink, as the rail fills its armed tool; hovering it lightens the fill to Ink Hover. Value pickers are chips: a glyph, the current value in words, and a caret, opening a popover whose choices are the same ink-filled segments. A color is a bare swatch, even where several sit together (Text's color, outline, and box), named by its tooltip and accessibility label. Shape's types are icon-only segments, and Text's alignment is one button showing the current alignment that cycles left, center, right on each press ("Alignment: Center"), as in the phone's dock; each is named by its tooltip. The mode's title gives way first: it truncates before any option is squeezed. Its items are 32pt tall (28pt with a mouse) in the 44pt bar (36pt), so a hover or chosen fill clears the bar's edges, while a press still reaches them. The bar's options come in groups: items in a group sit 2pt apart, and groups are split by a 1pt `seam-strong` rule, 24pt tall, with 10pt on each side. The row scrolls, and a fade covers from the first option that doesn't fit whole, on the left as well as the right, settling once scrolling stops. The phone's trays keep their rows.

### Sheets and Floating Surfaces
Opaque paper with a hairline edge in `seam-strong` and the floating shadow, so it reads the same over any photo. A toast (`ui/overlays/Toast.tsx`), such as "Redaction deleted · Undo", is the same paper with 12px corners, floats centered above the dock, rises 6px over 160ms, and leaves after five seconds or once anything else changes. A busy banner (`ui/controls/BusyBanner.tsx`), such as "Removing background…" or "Finding subjects…", shares that bottom toast slot with an ink spinner (rising 6px over 160ms without intercepting touches), revealing a secondary note if the work takes more than a moment. A bottom sheet has 20px top corners, a 52pt header with a centered 36×5 grabber, a semibold title, and a close button. It slides up over 280ms (decelerating) and down over 200ms (accelerating), and can be swiped away. Behind a sheet the canvas stays in view under a 22% black scrim. The export sheet opens with a preview strip under its header: the image being exported, fitted 16pt inside a strip of the table color (180pt tall on a phone, 220pt from 1024pt wide) with the print's two shadows, on black when JPEG fills a transparent canvas and on the checkerboard when PNG keeps it. On a short window the strip gives way first, down to 120pt. While the image renders, the strip says "Preparing the image…" over the last render. Dialogs, overlays, and the photo outside the crop box get a 45% scrim.

### Project Prints
Home lays saved projects on the light table as prints: a 3px-cornered thumbnail with both print shadows (and a 1px edge at night), with its name (Label Strong) and last-changed date (Caption, secondary) underneath. Long-pressing (or right-clicking on web) offers Rename, Duplicate, and Delete, with Rename editing that card's name in place. With a mouse or keyboard focus, Rename, Duplicate, and Delete appear as 30px round paper buttons in the print's corner; hovering lifts the print slightly, and Delete fills red on hover. New Canvas lays its size presets on the same table as proportional prints, with Fill above and Custom below separated by hairlines rather than cards.

### Selection Over the Photo
A selected layer gets a 1.5px selection-blue outline over its 3.5px dark halo, with handles sized for touch on phones and for a fine pointer on web. A selection of two or more layers gets one outline around all of them with corner scale handles and the rotate knob (no side handles), upright until the group is rotated, and a thinner 1px outline over a 2.5px halo around each member, and its floating bar or wide context-bar group offers Arrange, Duplicate, and Delete. A box dragged with the Select tool draws in screen pixels with a 12% selection-blue fill inside the same 1.5px outline and 3.5px halo once dragged past the tap threshold; Select's dock holds **Select all** and **Select none**, and **Paste** (`content-paste`) while layers are copied, beside the selection count ("3 selected", or "Tap or drag over layers" with none); its context bar holds them as icons and shows only the prompt, leaving the room to the selection's actions. A box dragged with Cut's Tap draws the same outline and halo with no fill, at screen size at any zoom, and only once it's too big to be a tap. Snap guides and detection candidates use the same blue. A detected region's check mark is sized to the region: its radius is a fifth of the region's shorter side on screen, from 4px up to 8px, and a region under 12px across has no mark, leaving its fill and outline (thicker and blue when chosen) to show whether it's chosen.

While the Eraser is open on web, a 1.5px selection-blue ring the size of the eraser follows a mouse over the canvas, showing what a drag will clear; it hides off the canvas and while dragging. A shape the Eraser's swath crosses dims to a third of its strength until the finger lifts, when it goes whole. The Eraser has two options, offered as Pen offers its tips: Eraser and Stroke eraser, as two dock buttons (Eraser keeps its size row beside them; Stroke eraser has no size) or two segments in the context bar; the rail's tile keeps the name Eraser, so it never wraps, and shows the option by its icon. With the Stroke eraser, each stroke the finger crosses dims to a third, with a light haptic tick on iOS and Android, and goes whole when it lifts; a tap takes the stroke under it. On web, hovering dims the stroke a click would take, and there's no ring. Opened from a selected drawing's Erase, the Eraser keeps to that drawing: it keeps its outline, and every other drawing and shape dims to a third, so what's out of reach reads as such; the photo, text, stickers, and redactions stay as they are. The dimming is only on screen, never in the file.

### Wordmark
"Tuck" in Anton, in black on a full highlighter swipe, identical in both palettes. The app icon and favicon are a black T on the same swipe, on white. The editor's header has a straight rounded square instead: at 26pt around one letter, the swipe's tilt and uneven corners read as a blob, not a stroke.

### Tooltips (web)
A small paper bubble (Paper Hover fill, a `seam-strong` hairline, 8px corners, the floating shadow) with a caption label and its keyboard shortcut in secondary narrow numerals. It fades and rises 2px over 120ms. It shows below a control, or beside one in the rail, where below would cover the next tool.

### Keyboard Focus (web)
A 2px ink outline, 2px out from the control (`night-ink` at night), set in `apps/tuck/src/app/+html.tsx`. Never the browser's blue, which belongs to marks over the photo.

## Do's and Don'ts

### Do:
- **Do** take every color from `colors` in `ui/theme.ts`, which is the day or the night palette. Never write a literal that assumes one of them.
- **Do** mark a chosen option with `<Highlight />` as the control's first child, and draw what's over it in `on-highlighter`.
- **Do** keep one ink-bar primary action per screen, and make it the thing the user came to do.
- **Do** draw anything over the photo in selection blue, with the dark halo under its lines.
- **Do** take sizes from `typography`, corners from `radii`, and gaps from `space`.
- **Do** give every tappable control at least a 44pt target, with `hitSlop` where the visible shape is smaller. The exception is the controls sized for a mouse, which can be 36pt.
- **Do** pad each bar and sheet's bottom content by the safe-area inset, and let its paper run to the screen's edge.
- **Do** check every change in both palettes. The highlighter must look the same in each.
- **Do** keep measurement on the mat: rulers and grid lines are hairlines in `grid` and `grid-minor`, drawn from the shown viewport so they never lag the photo.

### Don't:
- **Don't** build a darkroom: no mostly black editor, and no gray controls that look disabled. Night is a graphite table, never pure black.
- **Don't** mark a chosen option with an outline, an underline alone, or a filled chip. Chosen means highlighted. Only tools and the wide context bar's segments get an ink fill, and only color swatches get a ring.
- **Don't** add a second accent. No coral, no brand gradients, and no yellow outside a chosen state, the selection's band on the rulers, or the wordmark.
- **Don't** rule the photo. The grid and guides belong to the mat; the print and its checkerboard carry no lines.
- **Don't** put frosted or translucent glass over the photo. Panels are opaque paper.
- **Don't** give bars, rows, or buttons a shadow. Only prints and floating panels lift.
- **Don't** set controls in Anton or a caption font. The poster face belongs to the wordmark and home's headings.
