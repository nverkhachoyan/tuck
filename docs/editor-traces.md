# Editor Traces

Two end-to-end walkthroughs of the upper editor stack (`chrome/` → `editorMode` / `tools/` → `canvas/` → `store/` → `render/`), complementing the bottom-up [Inside Tuck](../apps/docs/README.md) lessons (`document/`, `store/`, `render/`) and the [Editor](./editor.md) overview and glossary.

Paths below are relative to `apps/tuck/src/editor/`.

---

## Trace 1: Drawing a Pen stroke

How tapping **Pen**, dragging across the photo, lifting, and closing Pen flow through the editor.

### 1. Opening Pen & mounting its session

1. **UI trigger:** Tapping Pen in `chrome/EditorRail.tsx` (wide) or `chrome/ToolsDock.tsx` / `chrome/ToolSections.tsx` (phone), or pressing `D`, calls `startTool.pen()` (`tools/useEditorTools.ts`).
2. **Mode transition:** `startTool` clears selection when opened from the main toolbar (`startsUnselected`; layer-started `layerStarters` set `openedFromLayerId`) and dispatches `{ type: "startTool", start: { tool: "pen", layerId: null, openedFromLayerId } }` to `editorModeReducer` (`editorMode.ts`).
   - The reducer increments `sessionId` and sets `mode = { type: "tool", tool: "pen", sessionId, ... }`.
3. **Session mount:** Inside `Editor.tsx`, `<ActiveToolSession>` (`tools/activeTool.tsx`) looks up `TOOL_SESSIONS[mode.tool]` and mounts `<ToolSession key={"pen-" + mode.sessionId}>`.
   - `useToolSession(mode)` reads `BUILT_IN_SPECS.pen.undoSteps` (`"marks"`) and calls `store.actions.beginToolSession(false, "marks", false)` (`store/sessionActions.ts`).
   - `usePenTool(env)` (`tools/pen/usePenTool.ts`) reads preferences (`usePenSettings`), optionally overlays `openedFromLayer` style (`withSelectedMark`), and builds `canvasInput`: `{ type: "tool", tool: { type: "draw", brush, smoothing, tapered, openedFromLayerId } }`.
   - `ToolSession` publishes Pen's `ActiveTool` (`{ id: "pen", sessionId, canvasInput, finishStroke, renderDock, … }`) to `ActiveToolStore` in `useLayoutEffect` before paint.
4. **Workspace subscription:** Sibling `<EditorWorkspace>` (`EditorWorkspace.tsx`) reads the snapshot via `useSyncExternalStore` without re-rendering `<Editor>` or remounting `<EditorCanvas>`.
   - `useEditorChrome` calls `phoneChrome` or `wideChrome` (`chrome/editorChrome.ts`) → `activeChromePanel = "pen"`.
   - `chrome/PanelViews.tsx` calls the active tool's `renderBar`/`renderDock`/`renderTray`, giving `<PenBar>` (wide options bar) or `<PenPanel>`/`<PenCard>` (phone `Dock` + `ToolTrays`).
   - `canvasInputFor(...)` (`canvas/input/canvasInput.ts`) passes Pen's `CanvasInput` down to `<EditorCanvas>`.

### 2. Touch-down, drag routing, and live preview (UI thread)

1. **Input rules & drag policy:** `useCanvasGestures` (`canvas/input/useCanvasGestures.ts`) computes `inputRules(input, ...)` → `{ selection: "still", twoFingers: "view", oneFinger: null, cursor: "crosshair" }`.
   - `useCanvasDragRouter` memoizes `dragPolicyFor(...)` → `{ mode: "stroke", dragsSelection: false, altSizesBrush }` (`altSizesBrush` on web: Alt+drag sizes the brush).
2. **Positive ownership check:** `useToolStroke` looks up `STROKE_BEHAVIORS.draw.paintOptions(tool)` (`straighten`, `straightenAtStart`, `smoothing`, `tapered`) and passes `shouldTakeStroke` to `usePaintGesture`.
   - On touch-down `usePaintGesture` runs `shouldTakeStroke` on the UI thread → `dragOwnerAt(...)` (`canvas/input/dragRouter.ts`) sees `policy.mode === "stroke"` with `!policy.dragsSelection` and returns `"stroke"`.
   - One `DragOwner` per touch-down means transform, marquee, and one-finger pan receive `false` and stay idle.
3. **UI-thread point accumulation:** `usePaintGesture` maps screen to document space (`viewPointToDocument`, rounded to `0.01`), bumps `strokeId.value`, and appends `[x, y]` to `strokePoints` (`SharedValue<number[]>`). `placeStroke` puts them in the stroke's own place (`canvas/input/strokePlaces.ts`), which the next strokes leave alone. No React state updates mid-stroke.
   - For a tapered pen, `usePenNib` keeps `shares` beside points: width drawn at each point from stylus pressure or speed (`penWidths.ts`). Straightening clears them so it's even.
4. **Live Skia preview:** `useToolStroke` builds a `LiveStroke` from `STROKE_BEHAVIORS.draw.canAddTo`, `previewsInLayer`, and `previewsNewLayer`.
   - `EditorCanvas` draws the hover/active brush ring via `strokeRendererOf(tool).renderOverlay` (`<BrushRing>`).
   - If Pen can append to the selected drawing (`canAddTo` matches unlocked drawing + same `layerBlend`), `SceneLayer` calls `drawStrokeRenderer.renderInLayer` (`canvas/strokes/draw.tsx`) with `<LivePath>` (or `<LiveTaperedPath>` in inverse layer transform) into `<LayerContent stroke={...}>`.
   - Otherwise `EditorScene` calls `renderNewLayer`, wrapping highlighter (`tip === "marker"`) strokes in `<Group layer={<Paint blendMode="multiply" />}>`.
   - `<EachStroke>` draws every stroke the canvas doesn't have in the document yet, one node per place, keyed by stroke id. Tools other than pens draw theirs in one recording (`<UnlandedStrokes>`). `<FollowStrokes>` makes nodes new to a tree follow their strokes right behind its commit.
   - In `LivePath`, `unlanded(stroke)` returns points only while `stroke.id.value > stroke.landedId`, feeding `strokePath` → `<BrushStroke>` (`DrawingLayerView.tsx`); on web `useFreeReplaced` disposes superseded per-frame paths.
   - `LiveTaperedPath` fills an outline (`variedOutline.ts`); `updateLiveWidths` gives points the width they'd save with, keeping all but the last few fixed so each frame builds just the end.

### 3. Finger-up, mark grouping, and store commit

1. **Gesture completion:** `usePaintGesture.onFinalize` schedules `handleStroke(points, id, startedAt, endedAt, shares)` (`useToolStroke.ts`) onto the JS thread via `scheduleOnRN`.
2. **Stroke intent:** `handleStroke` advances `landedStrokeId` in the same batch as the store commit (live preview drops only once the committed layer renders), closes any tray, and calls `strokeIntent(...)` (`strokeBehaviors.ts`).
   - A tap outside the document within `TAP_SLOP_PX / scale` returns `{ type: "tapAway" }` (puts Pen down and selects under the tap).
   - Otherwise `resolveGestureEnd` returns `{ type: "finish", stroke }`; with `shares`, `taperWidths` turns them into `widths` (whole percents so they survive size/scale/tip changes).
3. **Mark grouping:** `EditorWorkspace`'s `finishStroke` → `usePenTool.finishStroke` decides `joinId`:
   - If opened from an existing drawing (`openedFromLayer`) and the new stroke matches its last pen stroke (`sameStyle`), `joinId = mark.id`.
   - Else if the previous mark exists and `continuesMark(...)` (`layers/drawing/marks.ts`) passes (same style, pause ≤ `MARK_PAUSE_MS`, start within `MARK_GAP`/`MARK_QUICK_PX`), `joinId = lastMark.id`.
   - Otherwise `joinId = null` (new mark).
4. **Store mutation:** `usePenTool` calls `store.actions.drawStroke(pen, joinId)` (`store/editorSlice.ts`).
   - `setDocument` runs pure `drawStroke(...)` (`layers/drawing/drawingEdits.ts`), appending into the target layer (`addStroke`, recentering) or adding a new `DrawingLayer` (`createDrawingLayer`).
   - `setDocument` pushes `{ document, selectedLayerIds }` to `past`, clears `future`, updates `selectedLayerIds` (`selectionAfter` selects the new top layer), and `usePenTool` records `{ markId, endedAt }` in `last.current`.

### 4. Settled Skia render & closing Pen

1. **Settled draw:** `Editor` reads the new `document` from Zustand → `EditorWorkspace` → `useRedrawn` (`render/fonts.ts`) → `EditorCanvas` → `EditorScene` → `SceneLayer` → `LayerContent` → `LayerView` → `DrawingLayerView`.
   - `DrawingLayerView` caches settled strokes in an `SkPicture` (`drawingPicture`/`holdDrawingPicture` in `drawingPainter.ts`) and allocates a saved `Group layer` (clipped outside by `inkRect(layer)`) only when `needsOwnLayer`/`multiply`/`opacity < 1`.
   - `strokeWidths(stroke)` (`layers/drawing/drawing.ts`) decides outline (`outlineFor`) vs even stroke.
2. **Closing Pen:** Done or a tool switch runs `useEditorTools.finishTool` → `commitToolSession()` (`sessionActions.ts`), compressing session snapshots via `stepsByMark` (`store/history.ts`) so each mark is one undo step, then dispatches `{ type: "endTool" }` (unmounts Pen's `<ToolSession>`, clears `ActiveToolStore`).

---

## Trace 2: Applying a Cut action

Cut differs from Pen in two ways: while Cut is open, the image's `mask`/`maskStrokes` are edited inside a **preview session** (`previews: true`), and closing Cut via Apply either commits that preview (**Keep only**) or cancels it first and records one clean edit (**Remove**, **Copy to new layer**, **Adjust**).

### 1. Opening Cut & starting the preview session

1. **UI trigger:** Tapping **Cut** in the toolbar/rail (`startTool.cut`) or **Edit cutout** in wide `CutProperties` (`startToolOnImage("cut", image)`) dispatches `{ type: "startTool", start: { tool: "cut", layerId: image.id } }` (`BUILT_IN_SPECS.cut.target === "image"`).
2. **Strict hook order in `<ToolSession>`:** `<ActiveToolSession>` mounts `<ToolSession key={"cut-" + mode.sessionId}>`.
   - `useToolSession(mode)` runs **first**, calling `beginToolSession(true, "one", false)`. Because `previews === true`, `toolSession` captures the pre-Cut `{ document, selectedLayerIds }` and `redoStop`; its unmount cleanup defaults to `cancelToolSession` (switching away never leaves a half-cut mask).
   - `useCutTool(env)` runs **second**. Its mount `useEffect` checks `isCutOut(targetImage)`: if uncut, it calls `cutOut.clear(targetImage, false)` (1×1 black `emptyMask` via `useCutOut` + `setMask`) then `startToolSessionHere()`, advancing `toolSession.opened` so in-session Undo stops at the empty selection while Cancel still restores the original.

### 2. Building a selection & live preview rendering

1. **Tool input:** `useCutTool` derives `canvasInput` via `cutCanvasTool(...)` (`tools/cut/cutSettings.ts`): `{ type: "pickSubject", layerId }` (Tap/box) or `{ type: "cutBrush", layerId, brush }` (Paint in/out).
2. **Selection tint instead of hiding pixels:** `STROKE_BEHAVIORS.cutBrush` and `.pickSubject` expose `cutImageId: (tool) => tool.layerId`.
   - `EditorCanvas` passes `cuttingOutId = cutImageId(tool)` to `EditorScene` → `selectionColor={colors.selection}` down to `ImageLayerView`.
   - Whenever `selectionColor` is set, `ImageLayerView` draws the **entire** photo unmasked and overlays `<Selection>` (tinted `SELECTION_WASH` + dilated `Morphology` outline of `<CutMask>`).
   - While dragging Paint in/out, `cutBrushStrokeRenderer.renderInLayer` (`canvas/strokes/cutBrush.tsx`) injects `<LiveCutPath>` → `<MaskStrokePath>` (white pen, black eraser, in unflipped image space) as `liveMask` inside `<CutMask>`.
3. **Updating the preview mask:** On release, `useToolStroke` → `EditorWorkspace.finishStroke` → `useCutTool.finishStroke`:
   - `cutBrush` calls `store.actions.paintMask(layerId, stroke)` (`imageEdits.ts`, adds to `maskStrokes`).
   - `pickSubject` maps the tap/box into image coords (`imagePointAt`/`imageRectAt` in `layers/image/mask.ts`) and calls `cutOut.pick(...)`, which runs `findObjectMasks` (`detection/subjectDetection.ts`; see [on-device-detection.md](./on-device-detection.md)), merges offscreen (`combineMasks` in `cutMask.tsx`), stores PNG via `host.addImage`, and calls `store.actions.setMask`.
   - While `document !== toolSession.document` (`previews === true`), `EditorWorkspace` sets `hasUnappliedWork = true`, disabling `onTapAway`.

### 3. Triggering an Apply action

Apply actions surface in two layout views backed by `applyButtons` (`tools/cut/CutBar.tsx`):
- **Phone:** `CutPanel` **Actions** opens `CutOptions` (`tray === "apply"`); the primary action (**Keep only** / **Restore photo**) lives on `DockFooter`'s Done button (`useEditorChrome` reads `activeTool.doneMeta`).
- **Wide:** `WideEditorLayout` renders `<ToolPanel>` → `<CutResults>` (`CutProperties.tsx`) in the right inspector; `ContextBar` renders the primary Done button.

Three store/history patterns:

1. **Keep only (Done button)**
   - Done → `useEditorTools.finishTool` → snapshot `commit` → `useCutTool.commit()` → `keepOnly()`.
   - `keepOnly()` calls `commitToolSession()`, squashing preview edits into one undo step in `past` and clearing `toolSession`, then `close()` (`dispatchMode({ type: "endTool" })`).
   - If the document changed, `notify` shows a toast with **Refine** bound to `startToolOnImage("cut", targetImage)`.
2. **Remove (cut a hole out of the photo)**
   - `applyButtons` → `controller.apply.remove()` → `remove(removalTarget.from, removalTarget.selection)` in `runAction("remove", ...)`.
   - `removedMask(baseCutout, selectionImage)` (`cutMask.tsx`) rasterizes selection/prior cutout offscreen via `flattenedCut` (`fill/grayMask.tsx`), inverts/subtracts via `combineMasks(..., "remove")`, and encodes grayscale PNG (`encodeGrayPng`).
   - `storeImage(writeTemporaryPng(bytes))` persists via `host.addImage`.
   - Guards against unmount/layer switch (`activeLayerIdRef.current !== selectionImage.id`), then `cancelToolSession()` (reverts preview mask), `setMask(selectionImage.id, mask)` (one clean undo step), `notify("Selection removed")`, `close()`.
3. **Copy to new layer (and Adjust chaining)**
   - `applyButtons` → `controller.apply.newLayer()` → `copySelectionToNewLayer(imageWithSelection)`.
   - Captures `{ mask, maskStrokes }`, calls `cancelToolSession()` (source photo untouched), then `store.actions.addCutCopy(id, { mask, maskStrokes })`.
   - `addCutCopy` inserts an unlocked, visible copy above the source with the selection's `mask`/`maskStrokes` and selects `[copyId]`, then `close()` ends Cut.
   - **Adjust** (`adjustSelection`) does the same `cancelToolSession()` + `addCutCopy()`, then `startToolOnImage("adjust", copy, { absorbsLastStep: true })` so Adjust's `beginToolSession(..., absorbs = true)` anchors before `addCutCopy` — canceling Adjust reverts color edits and the cutout copy in one step.

### 4. Settled Skia render

1. Once `endTool` unmounts Cut's `<ToolSession>`, `cuttingOutId` drops to `null`, so `EditorScene` no longer passes `selectionColor` to `ImageLayerView`.
2. `LayerContent`'s `AsyncImage` (`layers/LayerContent.tsx`) decodes the photo via `canvasPhotos` and `layer.mask` via `decodedImages` (`useDecodedImage`). While a new mask decodes, `AsyncImage` holds the previous mask or returns `null` so removed background pixels never flash.
3. Once decoded, `ImageLayerView` renders `<Mask mode="luminance" clip={false} mask={<CutMask layer={layer} mask={mask} />}>` around the image (and any `fills`), compositing the cutout directly onto the canvas.
