# 04 Docked right panel

## Settle first

Nothing.

## What the person sees

A 288-point panel flush with the right edge, under the options bar, on every wide window whatever its height: Layers, and the document's size at its foot ("1080 × 1350 px"). The canvas fills what's between the palette and the panel, and nothing floats over its sides. The header's Layers button is gone on wide windows. Between 900 and 1023 points, the Layers sidebar works as today.

## The edits

- **The body becomes a row.** `src/editor/Editor.tsx`: on a wide window, the header, then `OptionsBar`, then a row of `EditorRail`, `CanvasStage`, and `EditorInspector`, with the rail and inspector siblings of the stage rather than absolute children of it. A phone's tree is unchanged.
- `src/editor/chrome/useEditorLayout.ts`: on a wide window `canvasInset.left` and `.right` are 0, and `RAIL_INSET`, `INSPECTOR_INSET`, and `coveredRight` drop out of the wide path. The card's reserve (`cardOpen`, `cardLeft`, `CARD_INSET`) stays until 06.
- `src/editor/chrome/editorFrame.ts`: `INSPECTOR_PIN_MIN_HEIGHT` and `inspectorPinned` go; the inspector shows whenever `wide`.
- `src/editor/chrome/Dock.tsx`: `INSPECTOR_WIDTH` becomes 288; `Inspector` is a docked column (`chrome`, a seam on its left, no radius or shadow) with a top slot (07 fills it with Properties, 06 with Find's and Adjust's choices), Layers in a `flex: 1` middle, and a footer.
- `src/editor/chrome/EditorInspector.tsx`: takes the top slot's content and the document's size for the footer, in `typography.numeral`.
- `src/editor/chrome/layersPanel/`: the `"inspector"` layout at 288 points: rows keep their 36-point thumbnail and name, and the eye, lock, and delete still fit (11 makes them show on hover).
- `src/editor/chrome/HeaderActions.tsx` and `Editor.tsx`: the `layers` toggle only where `layersBeside && !wide`. The `L` shortcut does nothing on a wide window (`shortcutCommand` takes whether layers can toggle).
- `src/ui/controls/CanvasStage.tsx`: check what `frameless` still does once nothing floats inside the stage.

## Tests

- `src/editor/chrome/__tests__/editorFrame.test.ts`: a wide, short window shows the inspector; the 960-point cases go.
- `src/editor/__tests__/editorMode.test.ts` or `shortcuts.test.ts`: `L` is left to the browser on a wide window.

## Docs

- `docs/architecture.md`, "Editor Layouts": the inspector "stays open when the window is at least 960 points tall" becomes always on a wide window; the row.
- DESIGN.md, "Layout": the 352-point inspector and its height rule.

## Checks

`check`, `knip`, `typecheck`, `test`.

## By hand

Web at every size, including 1024 × 700: the photo fits between palette and panel, notices and the save-error banner center over the canvas, not the window. Crop's stage and its straighten strip stay inside the canvas. A long layers list scrolls inside the panel and reorders by drag. Find's and Adjust's cards still open (they move in 06). iPad simulators in both orientations: portrait iPad mini is under 1024 points and keeps the phone layout.

## Size

M.
