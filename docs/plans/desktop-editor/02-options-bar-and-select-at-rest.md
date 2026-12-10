# 02 Options bar and Select at rest

## Settle first

Nothing.

## What the person sees

On a wide window, the header always shows the project's name, and a 44-point bar under it, across the canvas, always holds options: Select's (Select all, Select none, Paste) and the selection's actions at rest, or the armed tool's. The rail shows Select chosen whenever no other tool is. Pen, Shape, Text, Eraser, Redact, Select, and Stickers have no ✓; Escape, or another tool, puts them down and arms Select. Crop, Cut, Find, and Adjust keep ✕ and their Apply or Done at the bar's end. On web, holding Space and dragging pans the view with a grab cursor. A phone is unchanged.

## The edits

- **The resting tool.** `src/editor/editorMode.ts`:
  - `EditorModeState` gains `resting: ToolId | null`, and `ToolMode` a `resting: boolean`.
  - A new action `{ type: "setResting"; tool: ToolId | null }`: arms that tool when the mode is idle, and puts the resting tool down when it's set to null. `endTool` arms the resting tool rather than going idle, when there is one.
  - `settle` arms it too, so a tool put away because its image went also lands on Select.
  - `shortcutCommand`: Escape in the resting tool with nothing selected is `"held"` rather than `putDownTool`; its own key is `"held"` rather than `nextVariant`.
  - Plain TypeScript, so all of this is tested in Node.
- `src/editor/useEditorMode.ts` takes the resting tool and dispatches `setResting` when it changes. `Editor` passes `"select"` while `wide` (and the toolbox has it) and null otherwise, so a window crossing 1024 points puts it down or arms it.
- `src/editor/chrome/editorChrome.ts`, `modeChrome`: the resting tool's actions have no `done`, and nothing else changes. Any tool without `cancels`, on a wide window, also loses `done`: its work is already in the document, and putting it down is Escape or another tool. A tool with `cancels` keeps both.
- **The bar's row.** `src/editor/chrome/EditorHeader.tsx` stops passing `bar` to `ScreenHeader`, and drops `titled`'s `!bar`. `Editor.tsx` renders `ContextBarContent` in a new `OptionsBar` (`chrome/OptionsBar.tsx`): a 44-point row (36 where `compactControls`), `chrome2` with a seam under it, as wide as the window, mounted whenever `wide` so its height never changes as tools open. `ScreenHeader`'s `bar` prop goes once nothing passes it.
- **Space to pan.** `src/editor/canvas/viewport/`: a web-only key listener (Space down and up, ignored while a text input has focus or a tool takes the keys) that makes the canvas's one-finger rule `"anywhere"` while held, through `inputRules`' caller in `EditorCanvas` rather than `inputRules` itself, and shows a grab cursor. `canvas/` imports nothing from `editorMode` or `tools/`, so the flag stays inside the canvas.

## Tests

- `src/editor/__tests__/editorMode.test.ts`: `endTool` arms the resting tool; `setResting` arms it from idle and puts it down when cleared; `settle` lands on it; Escape in the resting tool with nothing selected is held, and with a selection deselects.
- `src/editor/__tests__/shortcuts.test.ts`: V in the resting Select is held.
- `src/editor/chrome/__tests__/editorChrome.test.ts`: on a wide window, Pen has no `done`, Crop has `cancel` and `done`, the resting Select has neither; on a phone, every tool keeps today's ✓.

## Docs

- `docs/architecture.md`, "Editor Layouts": the options bar's row and the resting tool; the `select/` bullet's note on what happens "with no tool open" holds only for phones now.
- DESIGN.md, "Layout": the bar's row, and that only Crop, Cut, Find, and Adjust have ✕ and ✓ on a wide window.

## Checks

`check`, `knip`, `typecheck`, `test`.

## By hand

On web at each size: open each tool from the rail and by key, then Escape: Select is chosen again. Open Crop, change it, Escape: it cancels, as today. Type text, Escape: it commits and Select is armed. Drag a box on empty canvas, Shift-drag to add. Zoom in and pan with Space-drag, the wheel, and a trackpad; Space while typing types a space. Resize the window across 1024 points with a tool open and at rest. On the iPad simulator: a one-finger box, two fingers off the selection pan and zoom. On the iPhone simulator: nothing changed, and ✓ still closes each tool.

## Size

M.
