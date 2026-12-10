# 10 Rulers and grid

## Settle first

The frame-rate gate, built first and measured before anything else in this step ships:

- **Build:** the grid on the mat and the two rulers, without the selection's extent or the guides.
- **Where:** the web export (`web-export` in `.claude/launch.json`) in Chrome at 1440 × 900 on a 2x screen, and the iPad Pro 13-inch simulator, with a 6000 × 4000 photo and 200 marks.
- **Measure:** frames per second panning with the trackpad, pinching, and dragging a layer, against the same session with rulers off (docs/development.md says how to read the frame rate).
- **Pass bar:** within 5% of rulers off, and never under 55 fps on web.
- **Fallbacks, each measured again:** (1) the rulers' numerals hide while a gesture runs and come back when it settles; (2) the grid draws only at rest; (3) the grid goes and only the rulers stay, which bends the direction and needs your OK.

## What the person sees

On a wide window, rulers 22 points deep along the canvas's top and left, numbered in document pixels in narrow numerals, with the zoom in their corner and, while zoomed in, the span in view ("1080 × 640"). The selection's extent shows in yellow on both, and follows a drag. The mat is ruled in document pixels, finer as you zoom in, and stops at the canvas's edge, so the photo itself carries no lines. Faint 45° and 60° guides cross the mat. The Tuck menu's Rulers (⇧R) hides rulers and grid together, and the choice is remembered.

## The edits

- `src/editor/canvas/viewport/rulerTicks.ts` (new, plain TypeScript, `"worklet"` where the UI thread calls it): the step for a scale (1, 2, 5, 10, … so lines stay at least 8 points apart), and the ticks and labels for a span.
- `src/editor/canvas/viewport/Rulers.tsx` (new): two strips drawn from the shown viewport (`shown.offsetX`, `.offsetY`, `.scale`), ticks as one path per strip rebuilt in a derived value and freed with `useFreeReplaced` (AGENTS.md), labels laid out for the settled viewport and moved with the shown one between settles. The selection's extent from `LiveTransform` and `liveFrame`.
- `src/editor/canvas/MatGrid.tsx` (new): the grid and guides in the editor's Skia canvas under the document and outside it, in document space under the shown transform, as hairlines (stroke width 0), with `colors.grid` and `colors.gridMinor`. The checkerboard (`canvas/Checkerboard.tsx`, drawn by `EditorScene`) is unchanged.
- `src/editor/canvas/EditorCanvas.tsx`: insets the view by the rulers' depth on a wide window (`ViewFrame.area`), so the photo fits inside them, and mounts both.
- `src/platform/usePreference` key `rulers`, with its parser beside it (`canvas/viewport/rulerSettings.ts`); `Editor` passes it to the canvas, since `canvas/` reads no preferences of tools. The menu item from 05 and ⇧R in `shortcuts.ts` toggle it.

## Tests

- `src/editor/canvas/viewport/__tests__/rulerTicks.test.ts`: the step at 0.05, 0.3, 1, and 8; ticks for a span crossing 0; labels never closer than their width.
- `src/editor/__tests__/shortcuts.test.ts`: ⇧R toggles rulers.

## Docs

- `docs/architecture.md`, `viewport/`: rulers and the grid, and why they draw from the shown viewport.
- DESIGN.md: the measured mat.
- AGENTS.md: whatever the gate teaches about drawing per frame on web.

## Checks

`check`, `knip`, `typecheck`, `test`.

## By hand

The gate above. Then, in light and dark: the selection's extent on both rulers while dragging and rotating; the span while zoomed; the grid over a transparent canvas's surround but not over the checkerboard; the guides over a busy photo's surround, to decide whether they stay (they stay only if they read as the mat's). Crop's stage: rulers hide or follow its own canvas, settled by looking.

## Size

M, plus the gate.
