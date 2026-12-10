# 11 The mat's details

## Settle first

Nothing.

## What the person sees

- The armed tool's tile and each chosen option in the bar carry the tilted yellow swipe; a chosen swatch has an ink ring instead.
- Only the armed tool's icon is in full ink; the others are in `textSecondary`.
- The selection's outline is a 1.5-point blue line over a 3.5-point dark halo, so it reads over any photo.
- Redact's options show each kind by its fill: solid, hatched for blur, dotted for pixelate.
- A layer row shows its eye and lock only when hovered or selected, or when the layer is hidden or locked.
- In dark, the selected row is a faint white wash with a yellow ring around its thumbnail.

## The edits

- `src/ui/controls/Highlight.tsx`: the swipe's shape and tilt from the mockup (`-2°`, uneven corners), used by `ToolsPanel`'s tiles and `BarChip`'s chosen state (`shell/ContextBar.tsx`). `RingChoice` for swatches is unchanged but checked.
- `src/editor/chrome/ToolsPanel.tsx`: icon colors by state.
- `src/editor/canvas/selection/SelectionOverlay.tsx`: the halo under the outline, both scaled by the view so they stay 1.5 and 3.5 points at any zoom.
- `src/editor/shell/redactStyle.tsx`: fills for each effect's icon, drawn as small views or Skia pictures (the hatch and dots), not new icon glyphs.
- `src/editor/chrome/layersPanel/LayerRow.tsx` (or the row's file at HEAD): hover through `onPointerEnter` and `onPointerLeave` on the row, counting only a mouse (AGENTS.md); touch always shows them. `rowSelected` and the dark thumbnail ring.

## Tests

None: views only.

## Docs

DESIGN.md: "Chosen State", "Selection Over the Photo", and the layer rows.

## Checks

`check`, `knip`, `typecheck`.

## By hand

Web in light and dark: the swipe on each tool and bar chip; the halo over a white sky and a black night photo; Redact's three kinds; layer rows by mouse and keyboard (a row with focus shows its eye and lock too). iPad: rows show their controls by touch. Phone: the swipe in the dock and trays.

## Size

S.
