# 06 Find and Adjust in the panel

## Settle first

Nothing.

## What the person sees

Opening Find or Adjust on a wide window fills the top of the right panel; the photo doesn't move. Find shows Faces, Text, and Both, then its results and Review, as its card did. Adjust shows its four adjustments as rows, each with its name, value, and a slider; dragging sideways on the photo turns the one last touched, as the dial did. The options bar keeps what's set once (Find's redaction style) and ✕ and Done. A phone's trays are unchanged.

## The edits

- `src/editor/tools/defineTool.ts`: a tool's `views.Card` becomes `views.Panel`, drawn in the inspector's top slot. Find and Adjust rename theirs.
- `src/editor/chrome/PanelViews.tsx`: `ToolCard` goes; a `ToolPanel` renders the open tool's `Panel` for `EditorInspector`'s top slot.
- `src/editor/chrome/useEditorLayout.ts`, `editorFrame.ts`, `Dock.tsx`: `cardOpen`, `cardLeft`, `cardBeside`, `CARD_INSET`, `CARD_HEIGHT`, and `SIDE_CARD_WIDTH` go, and `coveredBottom` on a wide window is the safe area alone.
- `src/editor/tools/find/FindPanel.tsx`: its card view laid out for 288 points: the scope segments across, results in a scrolling list, Review's row under them.
- `src/editor/tools/adjust/AdjustPanel.tsx`: `AdjustPanelView` (wide) with a row per adjustment; pressing a row's slider makes it the chosen one, so the canvas's dial drag (`useDialDrag`, `dial` input) turns it. `ChangingValue` over the canvas stays. A slider exists only inside `ui/color`'s pickers today: lift its track into `ui/controls/Slider.tsx` if it fits, or add one. The phone keeps `AdjustDial`.
- `docs/GOTCHAS.md`, "No handler for tag 1 after a tool's card opens": the card is gone, so nothing changes the canvas's frame as a tool opens. Keep the entry, saying where it was seen and that this layout no longer reaches it.

## Tests

- `src/editor/chrome/__tests__/editorFrame.test.ts`: `cardBeside`'s tests go with it.
- `src/editor/tools/find/__tests__/`: unchanged, but run.

## Docs

- `docs/architecture.md`, "Editor Layouts": the `Card` paragraph becomes the panel slot; "Add a tool" names `views.Panel`.
- DESIGN.md, "Layout": the card's sizes go.

## Checks

`check`, `knip`, `typecheck`, `test`.

## By hand

Web: run Find on the Solvay photo, choose and unchoose regions on the canvas and in the panel, step through Review (the canvas zooms to each), Done. Adjust: move each slider, drag sideways on the photo, Cancel restores. Cut's Adjust (opened on the copy) lands in the panel. A tall screenshot and a wide panorama: the photo keeps its size as each tool opens. The pane hidden and drawing again, for the GOTCHAS error. iPad: sliders by touch.

## Size

M.
