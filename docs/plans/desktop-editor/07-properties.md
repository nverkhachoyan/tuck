# 07 Properties

## Settle first

Nothing.

## What the person sees

With a layer selected, the right panel's top shows X and Y (its box's top-left before rotation), W and H, and rotation in degrees, in document pixels, in narrow numerals. They follow a drag live. Typing a value and pressing Enter, or Tab out, moves, resizes, or turns it, as one undo step; ↑ and ↓ step by 1, with Shift by 10; Escape puts the old value back. W and H keep the aspect ratio, with a lock between them that a free-resizable layer (images and text, `resizable`) can open. With several layers, the fields show and edit their combined box, and rotation is blank. A locked layer's fields are read-only. With nothing selected, the section says "No selection".

## The edits

- **Measuring.** `layerBounds` (`canvas/selection/layerBounds.ts`) already gives a layer's unrotated box in its own space, text measured with Skia; with the layer's `Transform` that is W, H, and the box's top-left. Several layers measure through `groupBounds` (`document/geometry.ts`). The arithmetic goes in a plain helper, `chrome/properties.ts`, that takes a `Box` and a `Transform`, so Node tests it without Skia.
- `src/editor/chrome/PropertiesPanel.tsx` (new): reads the selection from the store and the live transform (`LiveTransform` on the UI thread) so the numbers follow a drag; Reanimated's text props, or a value scheduled to React at most once a frame.
- **Committing.** The fields compute the new `Transform` and commit through the edits a drag commits: `transformLayer`, `resizeBox` for a shape or box redaction (which takes scale into its box), and `transformSelectedLayers` for several, so a typed resize and a dragged one give the same document. Each is one undo step already.
- `src/ui/controls/NumberField.tsx` (new): a compact field with a label or icon, arrow-key steps, Enter and blur commit, Escape reverts, `aria-valuenow`, and `typography.numeral`. On web it's an `<input inputmode="decimal">`; while it has focus, the editor's shortcuts stand down (`useEditorShortcuts`' `enabled`) so Delete and arrows edit the number.
- `src/editor/chrome/EditorInspector.tsx`: Properties in the top slot unless a tool's `Panel` is open.

## Tests

- `src/editor/chrome/__tests__/properties.test.ts` (new), for `chrome/properties.ts`: the fields of a rotated, scaled box; a typed X; a typed W with the ratio held and with it free; rotation about the box's center; a group's box.

## Docs

- `docs/architecture.md`: Properties under `chrome/`.
- DESIGN.md: the panel's Properties.

## Checks

`check`, `knip`, `typecheck`, `test`.

## By hand

Web: type each field for an image, text, a shape, a box redaction, and a mark; undo each in one step; compare a typed W with the same width dragged. Drag the selection and watch the fields follow without the frame rate dropping. Delete inside a field deletes a digit, not the layer. Several layers with mixed rotation. iPad: the on-screen keyboard's numeric layout, and the panel scrolling above it.

## Size

M.
