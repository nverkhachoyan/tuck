# Editor

Internals of `apps/tuck/src/editor/`: entrypoints, folder/tool map, extension checklists, layouts, rendering invariants, and glossary. Paths are relative to `apps/tuck/src/editor/` unless noted.

See [architecture.md](./architecture.md) for app-wide modules and deployment, [editor-traces.md](./editor-traces.md) for Pen/Cut walkthroughs, and [platform-footguns.md](./platform-footguns.md) for platform quirks.

## Entrypoints & Module Map

Outside code imports the editor only via `@/editor/core` (plain TS models, validators, `Size`), `@/editor/openDocument` (Skia-free store access for `session/` and non-drawing screens), and `@/editor` (Skia-backed `Editor`/`EditorHost` and renderers; loaded on web after `loadSkia()`).

Subfolders:
- `document/` — plain TS document model, backgrounds, colors, geometry, edits (padding/frame/flips/connector sync), `documentFromSelection`, framing.
- `layers/` — one folder per type (`image/`, `text/`, `drawing/`, `shape/`, `redaction/`, `spotlight/`, `loupe/`): plain-TS model/validator, edits, View.
  - `shape/`: geometry, hit-testing, Smart Connectors (five anchors, 20 px snap).
  - `image/`: non-destructive crop (`imageCrop.ts`: `imageCrop`, `imageVisibleSize`, `coverCrop`), layer-local ↔ image-pixel conversions (`imageLocalToPixel`/`imagePixelToLocal` in `image.ts`), photo slots (`photoSlots.ts`: `fillPhotoSlot`, `replaceImage`), stored ↔ canvas-pixel radius and border for their sliders (`frameUnits.ts`), framing (radius, border, shadow, `chrome`, `shapeMask`, flips) gated by `canFrameImage`; `ImageFrameChrome` (`macos`/`browser`, `light`/`dark`, `title`, worklet bounds 28–64 px, 0 while masked); 6 worklet masks; a masked photo keeps its `chrome` undrawn, and naming a window without a mask removes the mask. `chromePalette.ts` holds the window colors for the bar and `WindowPicker`. Views split across `ImageLayerView.tsx`, `ImageChromeBar.tsx`, `ImageFrameGroup.tsx`, and `ImagePixels.tsx` (`imageFlipTransform` lives there to avoid a cycle).
  - Root: `base.ts` (7 blend modes), `layer.ts` (flip), `layerEdits.ts` (edits, connector sync, badge resequence; never imports `layerLayout.ts`), `layerLayout.ts` (align, distribute, `tidyLayers` `row`/`column`/`grid`, `fitCanvasToLayers`), `layerStyle.ts`, `shadow.ts`, `strokes.ts`, `LayerContent.tsx`, `layerTransform.ts`.
- `store/` — Zustand store outside `<Editor>`: `editorSlice.ts`, `selectors.ts`, `sessionActions.ts` (undo/redo, sessions with `absorbs`), `history.ts`.
- `render/` — Skia rendering for canvas/export/thumbnails; never reads store. Photo caches, `skiaMemory`, `drawOffscreen`, fonts, scene views, painters.
- `canvas/` — editing surface:
  - Root: `EditorCanvas`, `CanvasOverlays`, `CanvasContextMenu(.web)`, `EditorScene`, `SceneLayer`, `CanvasBackground`, `PhotoSlotHints.tsx` (editor-only "Add photo" overlay), `useFreeReplaced.ts`.
  - `live/`: UI-thread renderers (`LiveShape`, `LiveFocus`, `LiveText`, `LiveRedaction`).
  - `viewport/`: `useCanvasViewport`, zoom/pan, `Rulers`/`MatGrid`.
  - `selection/`: UI-thread `LiveTransform` (`Alt`-drag clone, spacing guides, `connectorPort`, bound-line pose), marquee/transform, group drill-down, snapping, `SelectionOverlay`.
  - `input/`: `useCanvasGestures` (same 11 gestures; double-tap drills into selected group), `useImageCropGesture` (in-place crop handle drag/pinch/hover), `canvasInput`/`canvasTool`, `dragRouter.ts`, stroke pipeline, taps, text gesture, keys, brush sizing.
  - `strokes/`: pure-TS `strokeBehaviors.ts`, Skia `strokeRenderers.ts`, `BrushRing`, `useEraseTracking`, `eraseFades.ts` (what the erasers fade in the document on screen).
- `tools/` — `toolSpecs.ts` (`ToolId` union + `ToolSpec` table), `activeTool.tsx` (`TOOL_SESSIONS`, `<ActiveToolSession>`), `useEditorTools.ts`, `useToolVariants.ts`. Own tools `photo`/`kits` (`P`/`K`). `tools/LibraryOverlay.tsx` serves Kits/Stickers; `tools/kits/` holds `KitSheet`.

| Tool | Structural notes |
|---|---|
| `select/` | Marquee/transform; `undoSteps: "each"`. Wide default (`isDefaultTool`, no undo session). |
| `pen/` | Freehand grouped into marks by pause/gap/style; rail variants; `PenProperties`. |
| `shape/` | Vector shapes; rail variants; keeps stroke width; shadow `Off`/`Soft`/`Crisp`; connector snapping; badges resequence. |
| `focus/` | Shortcut `O`; `FOCUS_VARIANTS`: `Spotlight` and `Loupe` (`1.5×–4×`, detached source, `LayerShadow`). |
| `eraser/` | Erases ink across unlocked drawings/shapes (or one drawing); `Eraser`/`Stroke eraser`. |
| `redact/` | Box/brush; shares `RedactLook` with Find and Cut. |
| `find/` | Face/text detection via `detection/`; phone `Privacy` tab, wide `Panel`; `useReviewZoom`. |
| `cut/` | Masking, refinement, Apply (copy, adjust via `absorbsLastStep`, keep, remove, fill, redact, stickers). Remove BG shares `removeBackground`. |
| `fill/` | Heal: `useFillTool` + `useFillQueue`, `fillSelection`, `grayMask`. Cut imports its helpers; nothing imports `cut/`. |
| `adjust/` | Live color adjustments: active `dial` on phone, `AdjustPropertySection` on wide. |
| `crop/` | Two sessions. Canvas crop (`openedFromLayerId: null`): opaque `CropStage`, Crop and Rotate only; keeps `document.background`, which fills a box dragged past the photo; Done commits once. In-place image crop (`openedFromLayerId` set): live `EditorCanvas` + `ImageCropOverlay`, `ImageCropDock`/`ImageCropPanel`, `imageCropDrag.ts`, `useImageCropTool.ts`; `spec.target = "none"` with `isCroppable` in `targetGone`. Layers above the photo, except redactions, are drawn faded (`canvas/dimmedLayers.ts`, on screen only). Entry points: selected image actions (`actsOn: canCropImage`), double-tap a placed image, desktop context menu `"Crop image"`, Properties `Crop`. Every other Crop button and `C` go through the `crop` starter, which crops the photo when `photoToCrop` (`cropTarget.ts`) finds exactly one selected, shown and croppable, else the canvas; pressed during a crop, it opens the canvas crop. |
| `canvas/` | `useCanvasControls` (size, padding, `Frame photo`, `Fit to content`, background) behind both the phone's Canvas tool (`phoneOnly`, `CanvasDock` + size sheet, `undoSteps: "each"`, `view` canvas input) and the wide Canvas section (`CanvasProperties`). |
| `stickers/` | `StickerSheetOverlay` on `LibraryOverlay` reading bundled + `savedStickers/`; always-on `useAddToStickers`. |
| `text/` | In-place editing via `@tuck/skia-text-input`; 8 static fonts, real-face bold; 5 `TEXT_PRESETS`; reflow handles. |

- `chrome/` — layout shell (`PhoneEditorLayout`, `WideEditorLayout`, `WideEditorHeader`, `Dock`, `ContextBar`, `PanelViews`, `useEditorChrome`).
  - Unified `ImageFrameControls` for the wide panel and phone sheets: window first (`WindowPicker` picture tiles `None`/`macOS`/`Browser`, then theme and title/URL), radius (hidden while masked), shape mask (Window shows None under one, with theme and title hidden), border, shadow. `SelectionBar`/`SelectionSheets`; `PropertiesPanel`; `TidyControls.tsx` (shared Tidy popover / phone `More` sheet controls).
- `controls/` — `BlendControls`, `ColorControls` (project + recent colors), `SizeControls`, `ShadowControls`, `TextControls`, `OptionSegments`, `Dial`, `RedactLook`.
- `detection/` — sole bridge to `image-analysis`. `savedStickers/` — index/storage. `savedKits/` — `savedKits.ts` (model, normalization, `asset-N` mapping), `saveKit.ts` (thumbnail via `renderLayers`; insert via `EditorHost.addImage`, fits for `pasteLayers`), `kitStorage`.
- Editor root — `Editor`, `EditorWorkspace` (web `copyPng`), `editorMode`, `shortcuts.ts`, clipboards, `EditorHost`.

## Extension Checklists

- **Add a tool:**
  1. Create `tools/<name>/use<Name>Tool.ts` and views (`<Name>Panel.tsx`, etc.).
  2. In `tools/toolSpecs.ts`, add its id to `ToolId`, spec to `BUILT_IN_SPECS`, buttons to `BUILT_IN_TOOLBAR` and `BUILT_IN_TOOL_SECTIONS`. A tool the wide editor offers elsewhere is `phoneOnly`: no key, sections only, left out by `wideToolSections`, and put down by `setDefaultTool` as the window widens.
  3. Add its `TOOL_SESSIONS` entry in `tools/activeTool.tsx`: hook and filled `ActiveToolController` slots (canvas input, Done, dock, bar, right panel, …).
  4. Wire a wide inspector section or closed-tool phone styling in `chrome/PropertiesPanel.tsx` / `chrome/PanelViews.tsx` (and `stylingToolFor`).
- **Add a canvas stroke kind:**
  1. Add `CanvasTool` and `ToolStroke` union members in `canvas/input/canvasTool.ts`.
  2. Add a `STROKE_BEHAVIORS` entry in `canvas/strokes/strokeBehaviors.ts` (metadata, targeting, outlining, paint options, `resolveGestureEnd`).
  3. Create `canvas/strokes/<kind>.tsx` (`StrokeRenderer`), register it in `STROKE_RENDERERS`, and handle completion in `finishStroke`.
- **Add a layer type:**
  1. Create `layers/<type>/` (model/factory/validator, edits, view).
  2. Add it to the `Layer` union in `layers/layer.ts` and resolve all `assertNever` errors.

## Editor Layouts

Visual sizing/density live in [DESIGN.md](../DESIGN.md); this covers wiring.

- **Phone (`PhoneEditorLayout`, < 744 pt):**
  - Header (`<`, title/dimensions/zoom, Undo, Redo, `Export`) + stage + fixed-height `Dock` (`useDockHeights`, 144–163 pt) + trays.
  - Selection strip shares the bottom overlay row with `Original` (fades during gestures, visible with trays) and `Fit` (`Arrange` popover, `Style`/`More` sheets).
  - Idle `ToolsDock` fills the same height with `BUILT_IN_TOOL_SECTIONS` (`Mark up`, `Privacy`, `Cut & Heal`, `Tune`): drops idle `select`/`eraser`, filters empty sections when `!hasImage`, upgrades from `segmentTrack` to `FadeRow` + `AllToolsSheet` when `sections.length > 4`.
  - Pinned `Layers (N)` sits beside a divider in idle and `DockFooter` (disabled only when `takesKeys(mode)`), so canvas height never shifts.
- **Wide (`WideEditorLayout`, ≥ 744 pt, web & iPad):**
  - `WideEditorHeader` (dimensions pill, Inspector `I`, `Export`) + collapsible `ContextBar` over tool rail, stage above `WideStatusBar` (`Original`, zoom, `Rulers`; overlays off photo), inspector (`Panel` or `PropertiesPanel` over Layers).
  - `≥ 1024 pt`: inspector docks (persisted); `744–1023 pt`: floating `Surface` card top-right (closed, no fit shift). Zen (`mod+\`) hides rail, bars, inspector, rulers without remounting `EditorCanvas`.
- **Control placement (wide):** rail = what you do next; options bar = armed tool actions; right panel = what is selected (tool `properties`; or canvas size/background). Properties is inert while a `takesKeys` tool without a `Panel` holds a draft.
- **Default tool:** Wide layouts arm `"select"` (`defaultTool: "select"`, `isDefaultTool: true`, no undo session) whenever a phone would go idle.
- **Explicit layout chrome:** `phoneChrome`/`wideChrome` (`chrome/editorChrome.ts`) resolve `ActiveChromePanel`, title, Cancel/Done; only tools with `spec.cancels` show them on wide.
- **Fine pointer density:** `compactControls` (`ui/theme.ts`) is read once at module load, tightening mouse/trackpad controls while iPad keeps touch sizing.
- **Context bar & popovers:** Tools return `BarGroup` children directly so `BarSections` inserts dividers (`Children.toArray` doesn't descend into wrappers). `Popover` portals to body, captures Escape, can `restoreFocus`; `useKeepTextFocus` stops presses from blurring the hidden text input.

## Rendering Invariants

- **Direct drawing:** Layers draw straight onto the canvas (no outer saved layer) so backdrop filters and highlighter `multiply` blend against everything beneath.
- **Blend modes:** The 7 curated modes apply to images/shapes/text/drawings on paint.
  - Multi-part content isolates in `<Group layer={<Paint opacity blendMode>}>` inside an outer `<Group clip>`, so opacity/blend apply once without seam bleed; `ShadowedImageGroup` combines blend/opacity/shadow in one `saveLayer`; live shapes/text mirror.
  - `originalCompareDocument` returns null unless the bottom layer is the photo the project started from (id `photo`, `background` in version 1 saves). It strips `blend` (non-normal base blend is an edit); `hasTransparency` treats non-normal or shape-masked opaque images as transparent.
- **Redactions:** Stroke/mask record an `SkPicture` with an explicit `saveLayer` backdrop; boxes use `BackdropFilter`. Pixelation (`redactionFilters.ts`) chains blur, displacement, shader, offset, morphology for Skia Web. A group's locked redactions move, scale, and rotate with its unlocked layers via `layersToMove` (live and on commit), unless they lie only over stationary locked layers.
- **Drawings:** Only drawings needing isolation (non-normal blend, eraser, dimming, active stroke) allocate a saved layer clipped to `inkRect`; highlighters multiply on group paint so overlapping strokes don't double-darken. Drawings mirror with the photo on flip (`mirrorsWithFrame`) while following `turnLayers` on turn/straighten.
- **Pen:** Tapered strokes fill as one outline whose pieces wind the same way (no sharp-turn hole, no darker see-through overlap); preview, layer, export share it.
- **Opacity:** Images/shapes fade via own paint (or fold into shadow `saveLayer` when `hasLayerShadow`); drawings fold into their saved layer; text saves a layer clipped to `textLayerBounds` + `shadowReach` (paragraphs ignore `Group` opacity).
- **Shadows & framing:**
  - Shape shadows cache a shadowed `SkPicture` in a `WeakMap` inside one `MakeDropShadow` `saveLayer`; live drags rebuild via `useFreeReplaced`.
  - `ImageLayer` supports radius, border, shadow, chrome, shape mask, flips (paired with `RedactionMask.flippedY`; `setImageStyle` works on locked base photos; `hasTransparency` true for rounded base photos when `background === null`; `hasEdits`/`originalCompareDocument` cover framing/shadow, strip base flips).
  - Chrome is included by `hasImageStyle`, copied with style, stripped by `originalCompareDocument`; ignored on stickers/masked cutouts.
  - Shape mask clips via `<Group clip={maskPath}>` (worklet ops in `useMemo`, disposed via `useLayoutEffect` + `holdUntilDrawn` before the opacity early return), hides Corner radius, exclusive with chrome.
  - `ImageLayerView` keeps rounded clip + 1 px border inside `ShadowedImageGroup` (`ImageFrameGroup.tsx`) outside mirror transforms, disposing filters via `useLayoutEffect` + `holdUntilDrawn`.
  - `ImageChromeBar` (`ImageChromeBar.tsx`) stays un-mirrored when only content flips (origin offset by half header); with a border, the bar draws inside it, over the photo's top (`imageChromeBarBox`), leaving the card's geometry alone; title records into an `SkPicture` (fallback fonts, `holdUntilDrawn` on web), preloaded by `loadLayerFonts`.
  - Image crop clips the full image rather than shrinking it: `<Group clip={visible frame box}>` → flip around `(0, headerHeight / 2)` → `translate(imageContentOffset)` → whole-image draw. `mask`, `maskStrokes`, `fills`, `adjustments`, and Find regions stay in full-image pixels; all layer-local ↔ image-pixel conversions go only through `imageLocalToPixel`/`imagePixelToLocal`.
  - `layer.transform` places the middle of the card (window bar + photo), so the photo's middle is at local `(0, headerHeight / 2)`. An edit that changes the bar or crop keeps each pixel where it was (`holdImagePixels`); document edits go through `replacePhoto` (`imageEdits.ts`), which instead keeps the card of the framing anchor, or of a photo covering the canvas, in place and translates every layer by the bar's half-height change. Arrow ends attached to the photo then follow its new card (`recomputeImageEnds`); their other ends stay. A vertical flip mirrors followers around the photo's middle (`rebaseTransform`'s `from.headerHeight`). `chrome.scale` (image pixels per bar unit; absent = 1) is set by `replaceImage` so the bar keeps its size on the canvas, and isn't part of the copied style.
  - Cut and Remove BG ignore crop by contract, so they exclude cropped photos (`imageCrop(layer) !== null`) via `actsOn` and show `inform("Reset crop to edit pixels")` (no Undo button).
  - Photo slots (`BoxShape.photoSlot?: true`, rectangles only) export as plain shapes while empty (`PhotoSlotHints` is editor-only, never seen by `render/`). Filling replaces the shape with an `ImageLayer` keeping the same `id`, with `coverCrop` and `rescaleShadow` across `shapeShadowScale` ↔ `imageShadowScale` so connector bindings, groups, and visual shadows survive; `replaceImageLayer` keeps the visible frame, flips, framing, blend, opacity, and adjustments with `coverCrop` + `rescaleShadow`, dropping pixel-bound `mask`/`maskStrokes`/`fills`.
- **Gradients:** `LinearGradientBackground` uses CSS Images Level 3 half-length endpoints (`gradientEndpoints`) so Skia, CSS previews, and `apps/docs` SVG gradients match. `CropCanvas` evaluates over the live crop `box`, not viewport bounds.
- **Connectors & badges:** Line bindings snap to unlocked connectable layers' five anchors within `CONNECTOR_SNAP_PX` (20 px), with port dots and haptics.
  - Edits recompute endpoints, detach moved/resized lines, remap duplicated/pasted copies (dropping un-copied targets); `liveBoundLinePose` updates live poses on the UI thread.
  - Flipping, turning, or straightening the photo keeps what points at a spot on it (`reframeDocument`, previewed by `CropCanvas`). Lines are in `followsFrame`: both ends stay on their spots and only the geometry mirrors, never the drawing (`rebaseLine`). An attached end stays on its target, on the side facing the same part of the photo. A callout's tail tip and a loupe's source stay on theirs, whatever the box does. Resizing, rotating, or pinching either layer alone keeps them there too (`heldInPlace`); dragging or nudging brings them along, and scaling or turning with a group or the whole document transforms them together. A straight or curved line's label reads along it, so if a move would turn an upright one upside down, `rebaseLine` runs the line from its other end (tips, bindings, and bend swap with it); the preview's `ShapePose` carries the tips.
  - An elbow is routed once, in canvas axes, by `elbowRoute` (`layers/shape/elbowRoute.ts`); its shaft, tips, bounds, label, handle, and hit test all come from those points, turned back into layer space by the line's `rotation`. An end attached to a side leaves it outward for at least 6 stroke widths (24 units minimum); free ends, or ones on a center, make a U or a step.
    - `bend` moves the middle run of a three- or five-segment route along the one canvas axis it can move on. One-corner and four-segment routes ignore it and have no handle. The run is clamped where it's drawn, and the saved `bend` stays what the pointer gave.
    - In four- and five-segment routes a run stays at least half a stub from the leg it would double back along, moved outward or past that end's level. The two end legs keep the levels the ends give them, however close.
    - Everything that measures or draws a line takes a `LineFrame` (its angle and both ends' sides). `live.elbow` holds what the UI thread needs to route again mid-drag; `measureLiveElbow` must follow every write that moves the line.
    - An elbow's label stays level on the canvas. It's laid out in its own space, the layer's turned back by `rotation` about the label's middle (`shapeLabelTurn`, `shapeLabelTransform`): the picture, its bounds, and hit testing turn it into layer space, and the text editor's carets, selections, and presses stay in it. Labels on straight and curved lines follow the line.
    - Routes don't avoid other layers, and a side ignores its shape's own rotation.
  - Deleting a step badge resequences labels; 1-tap `Resequence` when ≥ 2.
  - Copying one (duplicate, drag a copy, paste, kit) never changes the badges already there: if a copy's number is taken, the copies of that sequence count on from the highest (`renumberCopiedBadges`).
- **Text:** `TextLayer` supports outline, background (`lines`/`block`), radius, opacity, line height, letter spacing, and uppercase via bidirectional `DisplayTextMap` mapping stored/display UTF-16 offsets.
  - `recordText` wraps background/outline/fill in one `MakeDropShadow` `saveLayer` (`shadowReach`). Width drags use Paragraph-free 60fps `LiveText`.
- **Spotlight & Loupe:**
  - `SpotlightLayerView` builds an `EvenOdd` veil via `SkPathBuilder.setFillType` before `buildPath` (disposed via `holdUntilDrawn` on web) and relies on the outer scene clip; live resizes use `LiveSpotlight`.
  - `LoupeLayerView` magnifies `loupeSceneLayers` (the visible layers below it, plus every visible redaction above it, so a lens never shows what a redaction hides) through a clipped-subscene `<Group transform>` with zero `MakeMatrixTransform`/`MakePicture` filters (forbidden on Skia Web) and skips other `LoupeLayer`s (no recursion).
  - Detached sources draw connector + reticle; `LayerShadow` uses `makeDropShadowFilterRaw` + `holdUntilDrawn`; live edits use `LiveLoupe`.
- **Color space:** Previews set `colorSpace="srgb"` to match offscreen sRGB exports (skia patch on web).
- **Images & offscreen:**
  - Masks/fills use `decodedImages`; canvas photos use `canvasPhotos` (delayed free via release counter; browser-decoded GPU images on web keep zoomed photos out of WASM heap).
  - Photos over `PREVIEW_LONG_SIDE` (4096 px on web, 1280 px on iOS and Android) draw a preview zoomed out, swapping to the full file once visible (directly or via a `LoupeLayer` source rect) and denser than the preview (`render/imageResolution.ts`, used by the canvas and `CropCanvas` through `useFullImageIds`, and by thumbnails).
  - On iOS and Android, Skia keeps 128 MB of textures; a frame that draws more uploads every photo again. Full files are given out only within `PHOTO_TEXTURE_BUDGET` (`render/photoCaches.ts`; unlimited on web): the photo in the image crop tool first, then the topmost. Photos without a preview count in full.
  - Offscreen uses `drawOffscreen` (reused surface + idle teardown on web, restoring `<Canvas>` context) and `offscreenPhotos`; export previews use a PNG data URL.
- **Worklets:** `"worklet"` helpers in plain-TS files: `document/geometry.ts`, `document/background.ts`, `canvas/selection/snapping.ts`, `layers/base.ts`, `layers/strokes.ts`, `layers/image/*`, `layers/shape/*`, `layers/drawing/penWidths.ts`, `tools/crop/imageCropDrag.ts`, `render/shadowFilter.ts`.

## Glossary

| Term | Where | Meaning |
|---|---|---|
| `defaultTool` / `isDefaultTool` | `editorMode.ts`, `activeTool.tsx`, `useEditorTools.ts` | Wide windows arm `"select"` instead of `"idle"`: no undo session, `wideChrome` falls through to selection, Escape keeps the tool. |
| `openedFromLayerId` / `openedFromLayer` | `editorMode.ts`, `toolEnv.ts`, `usePenTool.ts`, `useEraserTool.ts` | Layer whose action opened the tool; stays selected on Done and scopes Pen or Eraser (`scope`). |
| `absorbsLastStep` / `absorbs` | `editorMode.ts`, `activeTool.tsx`, `sessionActions.ts` | Anchors `beginToolSession` one step earlier so canceling also reverts the spawning step (Cut **Adjust** creating a copy). |
| `hasUnappliedWork` | `EditorWorkspace.tsx`, `activeTool.tsx` | True while a tool holds uncommitted work a tap away would drop (Cut preview edits; Find regions); canvas gets no `onTapAway`. |
| `<ActiveToolSession>` / `ActiveToolStore` | `activeTool.tsx`, `Editor.tsx`, `EditorWorkspace.tsx` | Mounts the open tool's hook + `useToolSession` and publishes the typed `ActiveTool`; `EditorWorkspace` subscribes via `useSyncExternalStore`, so tool updates never re-render `Editor` or remount `EditorCanvas`. |
| `viewport` / `shownViewport` / `liveTransform` | `useCanvasZoom.ts`, `liveTransform.ts`, `EditorWorkspace.tsx` | `viewport` is committed `DocumentViewport`; `shownViewport` mirrors it on the UI thread each frame; `liveTransform` holds the UI-thread selected pose/box. |
| `dragOwnerAt` | `canvas/input/dragRouter.ts` | Pure worklet resolving each single-finger touch-down to one `DragOwner` (`"pan" \| "transform" \| "marquee" \| "stroke" \| "brushSize" \| "none"`). |
| `STROKE_BEHAVIORS` / `STROKE_RENDERERS` | `strokeBehaviors.ts`, `strokeRenderers.ts` | Split exhaustive registries for 11 `CanvasTool` stroke kinds: pure-TS behaviors and Skia preview renderers. |
| `caught` | `useMarqueeGesture.ts`, `SelectionOverlay.tsx` | `SharedValue<readonly string[]>` of layer IDs intersecting an active marquee, outlined live and passed on release. |
| `marks` | `layers/drawing/marks.ts`, `usePenTool.ts`, `store/history.ts` | `DrawingLayer`s created by Pen; same-style strokes within the pause/gap window join the previous mark; `undoSteps: "marks"` = one undo step per mark. |
| `draft` | `EditorScene.tsx`, `EditorWorkspace.tsx`, `editorMode.ts` | Uncommitted in-place editing until Done: Text and image Crop render `SceneDraft`, canvas Crop uses `CropStage`; both satisfy `takesKeys(mode)`, suppressing Export and layer edits. |
| `restyling` | `usePenTool.ts`, `PenProperties.tsx`, `EditorWorkspace.tsx` | Transient `EditorDocument` preview while dragging Pen sliders; committed once on drag end. |
| `activeChromePanel` / `ActiveChromePanel` | `editorChrome.ts`, `useEditorChrome.ts`, `PanelViews.tsx` | Panel (`ToolId \| "layer" \| "idle"`) occupying the phone `Dock` or wide options bar, resolved by `phoneChrome`/`wideChrome`. |
| `ImageCrop` | `layers/image/imageCrop.ts`, `ImageLayer.crop` | Visible fractional rect of the image's own unflipped pixels; `imageCrop()` returns null when absent, full, or not framable (stickers/cutouts); ignored by Cut cutouts. |
| `photoSlot` | `layers/shape/shape.ts`, `layers/image/photoSlots.ts`, `canvas/PhotoSlotHints.tsx` | Rectangle shape marked as an empty photo frame; exports as a plain shape and fills in place (same `id`) with an `ImageLayer`. |
| `Tidy` | `layers/layerLayout.ts`, `chrome/TidyControls.tsx` | `tidyLayers` places the selection's items in a `row`, `column`, or `grid` with gap/columns, previewed live from the SelectionBar popover or phone `More` sheet. An item, for align and distribute too, is an unlocked layer with the redactions over it (locked and hidden ones of its group included) and the lines attached to it; a redaction over several layers makes them one. |
