# Editor Traces

Two end-to-end walkthroughs of the upper editor stack (`chrome/` → `editorMode` / `tools/` → `canvas/` → `store/` → `render/`), complementing the bottom-up [Inside Tuck](../apps/docs/README.md) lessons (`document/`, `store/`, `render/`) and the [Architecture](./architecture.md) overview and glossary.

Paths below are relative to `apps/tuck/src/editor/`.

---

## Trace 1: Drawing a Pen stroke

How tapping **Pen**, dragging across the photo, lifting your finger, and closing Pen flow through the editor.

### 1. Opening Pen & mounting its session

1. **UI trigger:** Tapping Pen in `chrome/EditorRail.tsx` (wide) or `chrome/ToolsPanel.tsx` / `chrome/ToolSections.tsx` (phone), or pressing `D`, calls `startTool.pen()` from `tools/useEditorTools.ts` (`startTool`).
2. **Mode transition:** `startTool` clears any existing selection when opened from the main toolbar (`STARTS_UNSELECTED`, unless opened from a selected drawing layer via `layerStarters`, which sets `openedFromLayerId`) and dispatches `{ type: "startTool", start: { tool: "pen", layerId: null, openedFromLayerId } }` to `editorModeReducer` (`editorMode.ts`). The reducer increments `sessionId` and sets `mode = { type: "tool", tool: "pen", sessionId, ... }`.
3. **Session mount:** Inside `Editor.tsx`, `<ActiveToolSession>` (`tools/activeTool.tsx`) switches on `mode.tool` and mounts `<PenSession key={"pen-" + mode.sessionId}>`:
   - `useToolSession(mode)` reads `BUILT_IN_SPECS.pen.undoSteps` (`"marks"` from `tools/pen/penSpec.ts`) and calls `store.actions.beginToolSession(false, "marks", false)` (`store/sessionActions.ts`).
   - `usePenTool(env)` (`tools/pen/usePenTool.ts`) reads saved preferences (`usePenSettings`), optionally overlays `openedFromLayer` style (`withSelectedMark`), and builds `canvasInput`:
     `{ type: "tool", tool: { type: "draw", brush, smoothing, tapered, openedFromLayerId } }`.
   - `usePublishTool` publishes `{ id: "pen", sessionId, controller }` into `ActiveToolStore` in `useLayoutEffect` before paint.
4. **Workspace subscription:** Sibling `<EditorWorkspace>` (`Editor.tsx`) reads the snapshot via `useSyncExternalStore(activeToolStore.subscribe, activeToolStore.getSnapshot)` without re-rendering `<Editor>` or remounting `<EditorCanvas>`.
   - `useEditorChrome` (`chrome/useEditorChrome.ts`) calls `phoneChrome` or `wideChrome` (`chrome/editorChrome.ts`) → `activeChromePanel = "pen"`.
   - `chrome/PanelViews.tsx` renders `<PenBar>` (wide `OptionsBar`) or `<PenPanel>` + `<PenCard>` (phone `Dock` + `ToolTrays`).
   - `useCanvasInput` (`useCanvasInput.ts`) calls `activeCanvasInput(activeTool)` → `canvasInputFor(...)` passes Pen's `CanvasInput` down to `<EditorCanvas>`.

### 2. Touch-down, drag routing, and live preview (UI thread)

1. **Input rules & drag policy:** `canvas/EditorCanvas.tsx` computes `inputRules(input, ...)` (`canvas/input/canvasInput.ts`), which returns `{ selection: "still", twoFingers: "view", oneFinger: null, cursor: "crosshair" }`. `useCanvasDragRouter` (`canvas/input/useCanvasDragRouter.ts`) memoizes `dragPolicyFor(...)` → `{ mode: "stroke", dragsSelection: false, altSizesBrush }` (`altSizesBrush` on web, where Alt+drag sizes the brush).
2. **Positive ownership check:** `useToolStroke` (`canvas/input/useToolStroke.ts`) looks up `STROKE_BEHAVIORS.draw.paintOptions(tool)` (`canvas/strokes/strokeBehaviors.ts`) for `straighten`, `straightenAtStart`, `smoothing`, and `tapered`, and passes `shouldTakeDrag: shouldTakeStroke` to `usePaintGesture` (`canvas/input/usePaintGesture.ts`).
   - On touch-down (`onBegin`), `usePaintGesture` runs `shouldTakeStroke(event.x, event.y)` on the UI thread → `dragOwnerAt(...)` (`canvas/input/dragRouter.ts`) sees `policy.mode === "stroke"` with `!policy.dragsSelection` and returns `"stroke"`.
   - Because `dragOwnerAt` returns one `DragOwner` per touch-down, layer transform, marquee, and one-finger pan all receive `false` and stay idle.
3. **UI-thread point accumulation:** `usePaintGesture` converts screen coordinates to document space (`viewPointToDocument`, rounded to `0.01`), bumps `strokeId.value`, and appends `[x, y]` pairs into `strokePoints` (`SharedValue<number[]>`). No React state updates occur mid-stroke.
   - For a tapered pen, `usePenNib` (`canvas/input/usePenNib.ts`) keeps `shares` beside the points: how much of its width the pen draws at each one, from a stylus's pressure, or else from the speed (`layers/drawing/penWidths.ts`). Straightening a line clears them, so it's even.
4. **Live Skia preview:** `useToolStroke` builds a `LiveStroke` object using `STROKE_BEHAVIORS.draw.canAddTo`, `previewsInLayer`, and `previewsNewLayer`:
   - `EditorCanvas` draws the hover/active brush ring via `strokeRendererOf(tool).renderOverlay` → `drawStrokeRenderer.renderOverlay` (`<BrushRing>`).
   - If Pen can append to the currently selected drawing layer (`canAddTo` matches unlocked drawing + same `layerBlend`), `canvas/SceneLayer.tsx` calls `drawStrokeRenderer.renderInLayer` (`canvas/strokes/draw.tsx`), passing `<LivePath>`, or `<LiveTaperedPath>` for a tapered pen (in inverse layer transform) into `<LayerContent stroke={...}>`.
   - Otherwise, `canvas/EditorScene.tsx` mounts `<NewLayerStroke>` → `drawStrokeRenderer.renderNewLayer`, wrapping highlighter (`tip === "marker"`) strokes in `<Group layer={<Paint blendMode="multiply" />}>`.
   - Inside `LivePath`, `unlanded(stroke)` (`canvas/strokes/strokeTypes.ts`) returns `stroke.points.value` only while `stroke.id.value > stroke.landedId`, feeding `strokePath` (`render/strokePaths.ts`) → `<BrushStroke>` (`layers/drawing/DrawingLayerView.tsx`). On web, `useFreeReplaced` disposes superseded per-frame `SkPath`s.
   - `LiveTaperedPath` fills an outline (`render/variedOutline.ts`) instead. `updateLiveWidths` (`canvas/strokes/liveWidths.ts`) gives each point the width it would be saved with if the line ended there. Only the last few widths can still change, so the outline before them is kept and each frame builds just the end.

### 3. Finger-up, mark grouping, and store commit

1. **Gesture completion:** `usePaintGesture.onFinalize` schedules `handleStroke(points, id, startedAt, endedAt, shares)` (`canvas/input/useToolStroke.ts`) onto the JS thread via `scheduleOnRN`.
2. **Stroke intent:** `handleStroke` advances `landedStrokeId` in the same render batch as the store commit (so the live preview drops only once the committed layer renders), closes any open tray (`onToolInteractionEnd`), and calls `strokeIntent(tool, points, scale, documentSize, times, shares)` (`canvas/strokes/strokeBehaviors.ts`):
   - A tap outside the document within `TAP_SLOP_PX / scale` returns `{ type: "tapAway" }` (which puts Pen down and selects under the tap).
   - Otherwise `STROKE_BEHAVIORS.draw.resolveGestureEnd` returns `{ type: "finish", stroke }`. With `shares`, `taperWidths` turns them into the stroke's `widths`: whole percents of its width, so they survive a new size, scale, or tip.
3. **Mark grouping:** `useCanvasInput.finishStroke` → `finishActiveStroke` (`tools/activeTool.tsx`) → `usePenTool.finishStroke` (`tools/pen/usePenTool.ts`) decides `joinId`:
   - If Pen was opened from an existing drawing (`openedFromLayer`) and the new stroke matches its last pen stroke (`sameStyle`), `joinId = mark.id`.
   - Else if the previous stroke's mark still exists and `continuesMark(...)` (`layers/drawing/marks.ts`) passes (same style, pause ≤ `MARK_PAUSE_MS`, and start point within `MARK_GAP` / `MARK_QUICK_PX`), `joinId = lastMark.id`.
   - Otherwise `joinId = null` (creates a new mark).
4. **Store mutation:** `usePenTool` calls `store.actions.drawStroke(pen, joinId)` (`store/editorSlice.ts`):
   - `setDocument` runs pure `drawStroke(document, joinId, stroke)` (`layers/drawing/drawingEdits.ts`), which either appends into the target layer (`addStroke`, recentering in layer space) or appends a new `DrawingLayer` via `createDrawingLayer(stroke)`.
   - `setDocument` pushes the previous `{ document, selectedLayerIds }` snapshot to `past`, clears `future`, and updates `selectedLayerIds` (`selectionAfter` selects the newly added top layer). `usePenTool` records `{ markId, endedAt }` in `last.current`.

### 4. Settled Skia render & closing Pen

1. **Settled draw:** `Editor` reads the new `document` from Zustand → `useRedrawn` (`render/useRedrawn.ts`) → `EditorCanvas` → `EditorScene` → `SceneLayer` → `LayerContent` (`layers/LayerContent.tsx`) → `LayerView` (`render/LayerView.tsx`) → `DrawingLayerView` (`layers/drawing/DrawingLayerView.tsx`).
   - `DrawingLayerView` caches the settled strokes in an `SkPicture` (`drawingPicture` / `holdDrawingPicture` in `render/drawingPainter.ts`) and only allocates a saved `Group layer` (clipped outside by `inkRect(layer)`) when `needsOwnLayer` / `multiply` / `opacity < 1`.
   - `strokeWidths(stroke)` (`layers/drawing/drawing.ts`) decides whether a stroke is filled as an outline of varying width (`outlineFor`) or stroked evenly, as any stroke without valid `widths` is.
2. **Closing Pen:** Tapping Done or switching tools runs `useEditorTools.finishTool` → `commitToolSession()` (`store/sessionActions.ts`), which compresses the session's snapshots in `past` via `stepsByMark` (`store/history.ts`) so each drawn mark becomes one undo step, then dispatches `{ type: "endTool" }` (`<PenSession>` unmounts and clears `ActiveToolStore`).

---

## Trace 2: Applying a Cut action

Cut differs from Pen in two key ways: while Cut is open, the image's `mask` and `maskStrokes` are edited inside a **preview session** (`previews: true`), and closing Cut via an Apply action either commits that preview (**Keep only**) or cancels the preview first and records a single clean edit (**Remove**, **Copy to new layer**, **Adjust**).

### 1. Opening Cut & starting the preview session

1. **UI trigger:** Tapping **Cut** in the toolbar/rail (`startTool.cut`) or **Edit cutout** in wide `CutProperties` (`tools/cut/CutProperties.tsx` → `startToolOnImage("cut", image)`) dispatches `{ type: "startTool", start: { tool: "cut", layerId: image.id } }` (`editorMode.ts`, `cutSpec.target === "image"`).
2. **Strict hook order in `<CutSession>`:** `<ActiveToolSession>` (`tools/activeTool.tsx`) mounts `<CutSession key={"cut-" + mode.sessionId}>`:
   - `useToolSession(mode)` runs **first**, calling `beginToolSession(true, "one", false)` (`store/sessionActions.ts`). Because `previews === true`, `toolSession` captures the pre-Cut `{ document, selectedLayerIds }` and `redoStop`, and its unmount cleanup defaults to `cancelToolSession` (so switching tools or tapping away never leaves a half-cut mask behind).
   - `useCutTool(env)` (`tools/cut/useCutTool.ts`) runs **second**. Its mount `useEffect` checks `isCutOut(targetImage)`: if the photo starts uncut, it calls `cutOut.clear(targetImage, false)` (setting a 1×1 black `emptyMask` via `useCutOut` + `setMask`) and then `startToolSessionHere()`, which advances `toolSession.opened` so in-session Undo stops at the empty selection while Cancel still restores the original uncut photo.

### 2. Building a selection & live preview rendering

1. **Tool input:** `useCutTool` derives `canvasInput` via `cutCanvasTool(...)` (`tools/cut/cutSettings.ts`): either `{ type: "pickSubject", layerId }` (Tap/box object detection) or `{ type: "cutBrush", layerId, brush }` (Paint in / Paint out).
2. **Selection tint instead of hiding pixels:** `STROKE_BEHAVIORS.cutBrush` and `STROKE_BEHAVIORS.pickSubject` (`canvas/strokes/strokeBehaviors.ts`) both expose `cutImageId: (tool) => tool.layerId`.
   - `EditorCanvas` passes `cuttingOutId = cutImageId(tool)` to `EditorScene`, which passes `selectionColor={colors.selection}` to `SceneLayer` → `LayerContent` → `LayerView` → `ImageLayerView` (`layers/image/ImageLayerView.tsx`).
   - Whenever `selectionColor` is set, `ImageLayerView` draws the **entire** photo unmasked and overlays `<Selection>` (a tinted `SELECTION_WASH` + dilated `Morphology` outline of `<CutMask>`).
   - While dragging Paint in / Paint out, `cutBrushStrokeRenderer.renderInLayer` (`canvas/strokes/cutBrush.tsx`) injects `<LiveCutPath>` → `<MaskStrokePath>` (white for pen, black for eraser, transformed into unflipped image space) as `liveMask` inside `<CutMask>`.
3. **Updating the preview mask:** On release, `useToolStroke` → `useCanvasInput.finishStroke` → `finishActiveStroke` → `useCutTool.finishStroke`:
   - For `cutBrush`, calls `store.actions.paintMask(layerId, stroke)` (`layers/image/imageEdits.ts`, adding to `layer.maskStrokes`).
   - For `pickSubject`, maps the tap point or drag box into image coordinates (`imagePointAt` / `imageRectAt` in `layers/image/mask.ts`) and calls `cutOut.pick(...)` (`tools/cut/useCutOut.ts`), which runs `findObjectMasks` (`detection/subjectDetection.ts`), merges the mask offscreen (`combineMasks` in `tools/cut/cutMask.tsx`), stores the PNG via `host.addImage`, and calls `store.actions.setMask`.
   - Because `document !== toolSession.document` while `toolSession.previews === true`, `EditorWorkspace` sets `hasUnappliedWork = true` (`Editor.tsx`), disabling `onTapAway` so an accidental tap outside the canvas does not discard the selection.

### 3. Triggering an Apply action

Apply actions surface in two layout-specific views backed by the same `applyButtons` helper (`tools/cut/CutBar.tsx`):
- **Phone:** `CutPanel` **Actions** button opens `CutOptions` (`tools/cut/CutPanel.tsx`, `tray === "apply"`), while the primary action (**Keep only** / **Restore photo**) lives on `DockFooter`'s Done button (`useEditorChrome` reads `activeToolDoneMeta(activeTool)` → `controller.doneLabel`).
- **Wide:** `WideEditorLayout` renders `<ToolPanel>` → `<CutResults>` (`tools/cut/CutProperties.tsx`) in the right inspector, and `ContextBar` renders the primary Done button (**Keep only** / **Restore photo**).

Depending on which action the user picks, `useCutTool` follows one of three store/history patterns:

1. **Keep only (Done button)**
   - `DockFooter` / `ContextBar` Done → `useEditorTools.finishTool` (`tools/useEditorTools.ts`) → `commitActiveTool` (`tools/activeTool.tsx`) → `useCutTool.commit()` → `keepOnly()`.
   - `keepOnly()` calls `commitToolSession()` (`store/sessionActions.ts`), squashing all preview mask/stroke edits into a single undo step in `past` and clearing `toolSession`, then calls `close()` (`dispatchMode({ type: "endTool" })`).
   - If the document changed, `notify` displays a toast with a `"Refine"` button bound to `startToolOnImage("cut", targetImage)`.

2. **Remove (cut a hole out of the photo)**
   - `applyButtons` → `controller.apply.remove()` → `remove(removalTarget.from, removalTarget.selection)` inside `runAction("remove", ...)`:
   - `removedMask(baseCutout, selectionImage)` (`tools/cut/cutMask.tsx`) rasterizes the selection (and any prior cutout) offscreen via `flattenedCut` + `drawOffscreen`, inverts or subtracts via `combineMasks(..., "remove")`, and encodes a grayscale PNG (`encodeGray`).
   - `storeImage(writeTemporaryPng(bytes))` persists the PNG via `host.addImage`.
   - Guards against unmount/layer switch (`activeLayerIdRef.current !== selectionImage.id`), then calls `cancelToolSession()` (reverting the preview mask and keeping prior `future` clean), `setMask(selectionImage.id, mask)` (recording one clean undo step), `notify("Selection removed")`, and `close()`.

3. **Copy to new layer (and Adjust chaining)**
   - `applyButtons` → `controller.apply.newLayer()` → `copySelectionToNewLayer(imageWithSelection)`:
   - Captures `{ mask, maskStrokes }` from the previewed selection, calls `cancelToolSession()` (restoring the source photo untouched), then calls `store.actions.addCutCopy(id, { mask, maskStrokes })` (`store/editorSlice.ts` → `layers/image/imageEdits.ts`).
   - `addCutCopy` inserts an unlocked, visible copy of the image layer with the selection's `mask`/`maskStrokes` directly above the source layer and selects `[copyId]`, then `close()` ends Cut.
   - **Adjust** (`adjustSelection`) does the exact same `cancelToolSession()` + `addCutCopy()`, then calls `startToolOnImage("adjust", copy, { absorbsLastStep: true })` so Adjust's `beginToolSession(..., absorbs = true)` anchors before `addCutCopy` — canceling Adjust reverts both the color edits and the cutout copy in one step.

### 4. Settled Skia render

1. Once `endTool` unmounts `<CutSession>`, `cuttingOutId` drops back to `null`, so `EditorScene` no longer passes `selectionColor` to `ImageLayerView`.
2. `LayerContent`'s `AsyncImage` (`layers/LayerContent.tsx`) decodes the photo via `canvasPhotos` and `layer.mask` via `decodedImages` (`useDecodedImage`). While a new mask is still decoding, `AsyncImage` holds the previous mask or returns `null` so removed background pixels never flash.
3. Once decoded, `ImageLayerView` (`layers/image/ImageLayerView.tsx`) renders `<Mask mode="luminance" clip={false} mask={<CutMask layer={layer} mask={mask} />}>` around the image (and any `fills`), compositing the cutout directly onto the canvas.

---

## See Also

- [architecture.md](./architecture.md) — module map, import boundaries, extension checklists, and glossary
- [Inside Tuck](../apps/docs/README.md) — interactive bottom-up lessons for `document/`, `store/`, and `render/`
- [on-device-detection.md](./on-device-detection.md) — subject/object detection behind Cut's Tap and Subjects actions
