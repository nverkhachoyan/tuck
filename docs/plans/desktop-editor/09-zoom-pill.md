# 09 Zoom pill

## Settle first

- The key for 100%. ⌘1 switches browser tabs, so not that. ⇧0, as Figma uses, matched on the key's `code` since Shift turns `0` into `)`.

## What the person sees

A small pill at the canvas's bottom right on a wide window: −, the zoom as a percentage, +, and Fit. Clicking the percentage goes to 100%. It shows at every zoom, not only once zoomed in. ⌘=, ⌘-, and ⌘0 work as before, and ⇧0 goes to 100%. A phone keeps its Fit button.

## The edits

- `src/editor/canvas/viewport/useCanvasZoom.ts`: `zoomView` takes `"actual"`, a zoom where the viewport's `scale` is 1 (one document pixel per point), about the view's middle, clamped as zooms are.
- `src/editor/canvas/EditorCanvas.tsx`: on a wide window, `ZoomPill` (`canvas/viewport/ZoomPill.tsx`) in place of `FitButton`, with the percentage from the settled `viewport.scale` (React state), so it updates when a pinch or wheel commits. `EditorCanvasHandle.zoom` takes `"actual"`.
- `src/editor/shortcuts.ts`: ⇧0 maps to `{ type: "zoom", to: "actual" }`.
- `src/editor/editorMode.ts`: the `zoom` shortcut's type grows the value; nothing else changes.

## Tests

- `src/editor/canvas/viewport/__tests__/viewport.test.ts`: the actual-size zoom for a document smaller and larger than the view.
- `src/editor/__tests__/shortcuts.test.ts`: ⇧0 is the actual-size zoom, plain 0 still fits.

## Docs

- `docs/architecture.md`, `viewport/`: the pill and 100%.
- DESIGN.md: the pill.

## Checks

`check`, `knip`, `typecheck`, `test`.

## By hand

Web: a 6000 × 4000 photo and a 300 × 200 one; 100% shows the pixels crisp on a 2x screen; the percentage after a trackpad pinch and ⌘-wheel. The pill stays clear of the save-error banner and notices. iPad: the pill by touch.

## Size

S.
