# 08 Layer opacity

## Settle first

How each layer type fades, keeping layers drawn straight onto the canvas (AGENTS.md: a backdrop filter and a blend read only the layer they're drawn in):

- **Image** (photos and stickers): the image's paint opacity, with no saved layer, unless it has a mask or adjustments that need one.
- **Drawing**: its own saved layer already exists when it multiplies or holds an eraser stroke (`needsOwnLayer`); opacity under 1 joins that list, on the layer's paint beside its blend, bounded by `inkRect` as today.
- **Shape**: a fill and a stroke overlap, so it needs a saved layer, bounded by a clip on a group outside it.
- **Text**: a `Group`'s opacity doesn't fade a paragraph, so a bounded saved layer (`<Group layer={<Paint opacity={…} />}>`) with the clip outside.
- **Redaction**: none.

Measure before it ships: 50 faded shapes and 50 faded text layers on the web export, panning and zooming, against the same document unfaded. Pass bar: within 10% of the unfaded frame rate. Fallback: draw a faded layer's content as a picture once and fade the picture.

## What the person sees

An Opacity field in Properties, 0 to 100%, for every selected layer but a redaction (and absent from a mixed selection with one). The layer fades on the canvas, in the layer row's thumbnail, in export, and in the project's print on Home. Undo takes it back in one step.

## The edits

- `src/editor/layers/base.ts`: `opacity?: number` on `LayerBase`, 0 to 1, absent meaning 1.
- `src/editor/layers/layer.ts`, `isLayer`: accepts an absent `opacity` or a finite number from 0 to 1, and rejects one on a redaction.
- `src/editor/layers/layerEdits.ts`: `setLayersOpacity(document, ids, opacity)`, skipping redactions and locked layers, and dropping the field at 1 so a file stays as it was.
- `src/editor/store/editorSlice.ts`: the action, one undo step.
- The views, as settled above: `layers/image/ImageLayerView.tsx`, `layers/drawing/DrawingLayerView.tsx` (its existing `opacity` prop is the dimming; multiply the two), `layers/shape/`, `layers/text/TextLayerView.tsx`. `render/` follows through the same views, so export and thumbnails need nothing more; check `render/markThumbnail.tsx` and `render/drawingPainter.ts`.
- `src/editor/chrome/PropertiesPanel.tsx`: the Opacity field.
- `src/editor/chrome/SelectionBar.tsx`'s Style is unchanged: opacity lives in Properties only.

## Tests

- `src/editor/layers/__tests__/layer.test.ts`: `isLayer` accepts opacity 0, 0.5, and 1 and an absent one; rejects -0.1, 1.1, NaN, a string, and any opacity on a redaction.
- `src/editor/layers/__tests__/layerEdits.test.ts`: `setLayersOpacity` skips redactions and locked layers, and drops the field at 1.
- `src/projects/__tests__/projectFile.test.ts`: a version 5 file from before this step opens unchanged, and a faded layer survives a save and reopen.

## Docs

- `docs/architecture.md`, "Rendering": how a faded layer draws and why each type fades the way it does.
- `docs/interactive`: lessons that render layers through `render/` and the layer views; run its build and update any lesson quoting a changed view.
- AGENTS.md, if fading a type taught something.

## Checks

All five.

## By hand

Web, in light and dark: fade each type over the photo and over a highlight; a faded highlight still multiplies; a redaction under a faded shape still blurs; export a PNG and a JPEG and compare with the canvas; Home's print after leaving. The measurement above. iPhone simulator: a project with faded layers opens and draws the same on a phone.

## Size

M.
