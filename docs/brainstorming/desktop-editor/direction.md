# Direction: the desktop editor

Decided December 9 and 10, 2026, at `833a3ca`. What the wide editor (1024 points and up) becomes. The phone's layout is out of scope.

The mockup is [mock/mat.html](mock/mat.html): open it in a browser, with `?scheme=dark` for night and `?state=pen` for a tool's options (it loads its fonts and icons from the web). [light-select.png](mock/light-select.png) and [dark-pen.png](mock/dark-pen.png) are two renders of it at 1440 × 900.

## Why

The web header's three buttons beside Export (Undo, Redo, Keyboard shortcuts) didn't read as a photo markup tool. They were a symptom: the wide editor kept the phone's model, where nothing is open at rest.

- Nothing is armed at rest, and every tool's options end in a ✓ that only closes it.
- Nothing says how big the photo is or how far it's zoomed. Zoom is only ⌘=, ⌘-, and ⌘0, and a Fit button once zoomed.
- The rail is the dock turned sideways: twelve equal labeled tiles, ungrouped.
- The header is a phone's nav bar: a back chevron and a centered title made from the date, with no mark or menu.
- The right side is empty below 960 points tall, and above it holds only a short Layers card.

## Who

People who are somewhat tech literate: at home with apps and keyboard shortcuts, who won't set anything up or read about it first. The common edit still takes seconds. Icon-only tools, named by tooltips with their keys, are fine for them. (PRODUCT.md says they won't learn the app at all; that overstates it.)

## The loop

Open, edit, download. Export stays the one primary action (⌘E). Copy stays inside Export's sheet, not beside it.

## The layout: docked

Tools down the left, properties and layers down the right, the armed tool's options in a bar under the header. Chosen over a floating options bar (Canva) and a floating tool dock with options by the selection (tldraw): it's familiar, and each new feature has an obvious place without working out where it should float.

- **Header**, 48 points: the Tuck mark with a ▾ menu, the project's name (editable) with "Saved" beside it; then Undo, Redo, Keyboard shortcuts, and Export.
- **Options bar**, 44 points, under the header across the canvas: the armed tool's options, or the selection's actions.
- **Tool palette**, docked to the left edge: icons only, each with its key letter, in groups: Select V, Crop C · Pen D, Shape S, Text T, Eraser X · Redact R, Find F · Cut B, Adjust E, Remove BG G · Sticker A, Add photo P.
- **Right panel**, 288 points, docked to the right edge: Properties on top (the selection's X, Y, W, H, and rotation), Layers under it, and the document's size.
- **The canvas** between them, with a zoom pill: −, the zoom as a percentage, +, and Fit.
- **A tool is always armed.** Select at rest, so the editor is never in an empty state.

## The look: the measured mat

The table is a gray cutting mat ruled in the document's own pixels.

- A grid on the mat in document pixels, major every 100 and minor every 50.
- Rulers along the top and left (22 points), with the zoom in their corner, and while zoomed in, the span in view.
- The selection's extent shows in yellow on both rulers.
- Faint 45° and 60° guides on the mat.
- The armed tool and each chosen option get the tilted yellow swipe; a chosen swatch gets an ink ring.
- The selection's outline is a 1.5-point blue line over a 3.5-point dark halo.
- Every readout (rulers, properties, zoom, sizes) is in tabular narrow numerals (Archivo Narrow in the mockup).
- Only the armed tool is in full color.
- Redaction's kinds show by their fill: solid, hatched for blur, dotted for pixelate.
- A layer row shows its eye and lock only on hover or when selected.

## Light and dark

Both ship. Yellow is the same in each.

| Token | Light | Dark |
| --- | --- | --- |
| chrome | `#F7F7F5` | `#1E1F20` |
| chrome-2 | `#F1F1EE` | `#1A1B1C` |
| seam | `#DFE0DC` | `#2F3032` |
| ink | `#18191A` | `#EDEEEB` |
| ink-2 | `#5A5E5B` | `#A6A9A6` |
| ink-3 | `#8C908C` | `#737673` |
| mat (table) | `#C8CBC7` | `#2B2D2C` |
| ruler | `#BBBEBA` | `#232524` |
| ruler ink | `#2F3230` | `#C4C8C3` |
| grid, major | `rgba(24, 26, 25, 0.12)` | `rgba(237, 238, 235, 0.10)` |
| grid, minor | `rgba(24, 26, 25, 0.05)` | not set in the mockup |
| armed | `#FFD21F` | `#FFD21F` |
| primary | `#18191A` | `#EDEEEB`, with dark text |
| field | `#FFFFFF` | `#262728` |
| selected row | `rgba(255, 210, 31, 0.34)` | `rgba(255, 255, 255, 0.08)` |
| selection | `#2F6BFF` | `#5B8CFF` |
| danger | `#D92D20` | `#FF6B5E` |

In dark, the selected layer's thumbnail gets a 2-point armed ring, since a yellow row read as olive.

## Left out

- The green mat of the first round: the mat is gray.
- The other looks shown: Instant print, Graphite console, and the current Print, Ink & Highlighter world as is.
- A Copy button in the header.
- The phone's layout, which keeps its dock and trays.
