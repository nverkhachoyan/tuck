# Architecture

Tuck keeps the original photo untouched and models edits as an immutable `EditorDocument`. Layer transforms live in document-space coordinates (independent of preview resolution). During a gesture, live transforms run on the UI thread outside React and commit to the document when the gesture ends. Skia draws the entire editing surface, offscreen exports, and project thumbnails; React Native views render only the surrounding chrome. Native code stays behind narrow local Expo modules (`modules/`).

## Workspace & Module Map

The repo is a pnpm workspace:
- `apps/tuck/` — the Expo app (paths below are relative to `apps/tuck/` unless rooted)
- `apps/docs/` — "Inside Tuck", interactive Vite lessons importing real `apps/tuck/src/` modules via `@src` and quoting declarations via `SourceView`
- `packages/skia-text-input/` — `@tuck/skia-text-input`, in-place Skia text editing (`/core` plain-TS grapheme/caret/navigation layout + root primitives `HiddenTextInput`, `Caret`, `SelectionHighlight`, `CompositionUnderline`, `SelectionHandles`, `EditMenu`, `useCanvasTextGesture`, plus turnkey `useSkiaTextInput` / `SkiaTextInput`); consumes `.ts` source directly in dev (`lib/` built for publish)
- Root — tooling (`biome.json`, `knip.json`, TypeScript 7), `docs/`, `patches/`, and `vercel.json`

### App layers (`apps/tuck/src/`)

| Folder | Role |
|---|---|
| `app/` | Thin Expo Router route files only (`/projects/[id]`, `/projects/[id]/export`, info pages, `+html.tsx`, `+native-intent.ts`). |
| `screens/` | Screen folders (`home/`, `editor/`, `export/`, `info/`). Screens call `session/` and never import each other. |
| `session/` | Single owner of the active project session (`projectSession.ts` pure controller, `appSession.ts` singleton, `useProjectSession.ts`, `useAutosave.ts`). |
| `editor/` | Self-contained editor component and engine; knows nothing of projects, photos, or routing (communicates through `EditorHost`). |
| `photos/` | Picking, pasting, dropping, or receiving shared photos; re-encodes stored image (JPEG opaque / PNG transparent) and canvas preview in one pass, applying EXIF orientation so stored images are always upright. |
| `projects/` | Local project storage (`projectFile.ts` versioned format, `projectStorage(.web).ts`, `openProjects.ts`, `projectLibrary.ts`, `autosaveQueue.ts`, `projectService.ts`). Home lists projects from a small summary saved beside each project file and made again when it's missing or out of date. Stores per-image previews alongside photos (IndexedDB on web; purgeable `Paths.cache/previews/<id>/` on native). |
| `ui/` | Theme tokens and control density (`theme.ts`), interaction helpers (`interaction.ts`), shared `controls/`, `overlays/` (`Popover`, `Dialog`, sheets, toasts, alerts, `BusyBanner`, `Announcement`), and `color/` pickers/math. |
| `site.tsx` | The website's address, the support email, and `PageHead` (page titles and metadata), used by routes and screens. |
| `platform/` | OS ports (`preferenceStore`/`usePreference`, haptics, temporary files, `perf.ts`, `usePhotoDrop`, `skia(.web).ts` / `withSkia.tsx`, service worker). |

### Local native modules (`apps/tuck/modules/`)
Autolinked without `package.json` entries:
- `modules/image-analysis/` (imported as `image-analysis`) — on-device face, text, subject, and object detection; see [on-device-detection.md](./on-device-detection.md).
- `modules/share-target/` — iOS Share Extension and Android `ShareActivity`.
- `modules/process-memory/` (imported as `process-memory`) — iOS process memory footprint for the Dev HUD.

### Inside `src/editor/`

Outside code imports the editor only through three entrypoints:
- `@/editor/core` (`core.ts`) — plain TypeScript: document types/validators, layer types/factories, `Size` (used by `projects/`, `photos/`, screens).
- `@/editor/openDocument` (`openDocument.ts`) — store access without Skia (`useOpenDocument`, `getOpenDocument`, `openDocument`, `closeDocument`), used by `session/` and non-drawing screens so they never statically pull in Skia.
- `@/editor` (`index.ts`) — Skia-backed surface (`Editor`, `EditorHost`, `renderDocument`, `drawOffscreen`, `renderThumbnail`, font loaders); dynamically imported on web after `loadSkia()`.

Subfolders inside `src/editor/`:
- `document/` — plain TS: `EditorDocument` (canvas size, background, layers, `LayerGroup`s), `documentEdits.ts`, `geometry.ts`, `framing.ts` (crop/rotate/flip reframing anchored on the lowest visible locked image or canvas), `values.ts`.
- `layers/` — one folder per layer type (`image/`, `text/`, `drawing/`, `shape/`, `redaction/`). Each holds its plain-TS model/factory/validator, `<type>Edits.ts`, `<Type>LayerView.tsx`, and type-specific helpers. Root holds `base.ts`, `layer.ts`, `layerEdits.ts` (shared edits, align/distribute, grouping, multi-layer restyle, copy/paste), `strokes.ts`, `LayerContent.tsx`, and `layerTransform.ts`.
- `store/` — single Zustand store outside `<Editor>` (documents open before `<Editor>` mounts): `editorSlice.ts` (document, key, `selectedLayerIds`, edit actions), `selectors.ts`, `sessionActions.ts` (undo/redo, tool sessions with optional `absorbs` for chaining tools like Cut → Adjust), `history.ts`. Tool preferences persist via `usePreference` with a schema-safe parser.
- `render/` — Skia rendering shared by canvas, export, and thumbnails (`decodedImages.ts`, `photoCaches(.web).ts` (`canvasPhotos` and `offscreenPhotos`), `skiaMemory.ts` (delayed and collected frees), `drawOffscreen(.web).ts`, `fonts.ts`, `fallbackFonts(.web).ts`, `LayerView.tsx`, `DocumentRenderScene.tsx`, `renderDocument.tsx`, `strokePaths.ts`, `variedOutline.ts`, `drawingPainter.ts`, `redactionFilters.ts`, `redactionPictures.ts`, `markThumbnail.tsx`). Never reads the store.
- `canvas/` — mode-agnostic editing surface:
  - Root: `EditorCanvas` (joins `useCanvasViewport`, `useCanvasGestures`, the Skia scene, and the overlays), `CanvasOverlays` (native controls beside `<GestureDetector>`: edit menu, selection bar, brush size, zoom), `BrushSizeReadout`, `EditorScene`, `SceneLayer`, `LiveLayerContent`, `RegionOutline`, `CanvasBackground`.
  - `viewport/`: `useCanvasViewport` (the frame, zoom, and which photos show in full), zoom/pan (`useCanvasZoom`, `ZoomPill`, `FitButton`, 100% actual size), wide-window `Rulers` and `MatGrid` driven by the live viewport shared value.
  - `selection/`: UI-thread `LiveTransform` (single layer or virtual `SELECTION_GROUP_ID`), transform/marquee gestures (`useLayerTransformGesture`, `useMarqueeGesture`), handles, snapping, hit-testing.
  - `input/`: `useCanvasGestures` (builds every canvas gesture, always the same 11, with the unused ones disabled), abstract `CanvasInput` & `CanvasTool` types (`canvasInput.ts`, `canvasTool.ts`), positive drag routing (`dragRouter.ts`, `useCanvasDragRouter`), shared stroke pipeline (`useToolStroke`, `usePaintGesture`, `usePenNib`), taps with the region and dial gestures (`useCanvasTap.ts`), text gesture, keys held on web (`heldKeys.ts`: modifiers, Space to pan), and brush sizing by drag (`brushSizing.ts`, `useBrushSizing.ts`: Alt+drag on web changes a `LiveBrushSize`, saved on release).
  - `strokes/`: pure-TS stroke behavior registry (`strokeBehaviors.ts` — metadata, layer targeting, outlining, paint options, gesture-end intent), Skia preview registry (`strokeRenderers.ts`), one preview renderer per visual kind (`draw`, `erase`, `redactBrush`, `redactBox`, `drawShape`, `cutBrush`, `pickSubject`, `fillBrush`), `BrushRing`, and `useEraseTracking`.
- `tools/` — self-contained tool folders wired explicitly through `toolSpecs.ts` (closed `ToolId` union + one plain-TS table of every tool's `ToolSpec`), `activeTool.tsx` (the `ActiveTool` contract, the `TOOL_SESSIONS` table giving each tool's hook and views, and `<ActiveToolSession>` mounting only the open tool), `useEditorTools.ts` (also `isToolAvailable`), and `useToolVariants.ts`:

| Tool | Structural notes |
|---|---|
| `select/` | Marquee/transform selection; `undoSteps: "each"`, keeps selection shortcuts. Acts as the wide window's default tool (`isDefaultTool: true` holds no undo session). |
| `pen/` | Freehand strokes grouped into marks by pause/gap/style (`layers/drawing/marks.ts`); rail variants flyout (`useToolVariants.ts`); self-contained `PenProperties` for wide inspector restyling. |
| `shape/` | Vector shapes; rail variants flyout; keeps stroke width on box resize; self-contained `ShapeProperties` (wide) and `ShapeStyleDock` (phone). |
| `eraser/` | Erases ink across unlocked drawings/shapes (or scoped to one drawing); `Eraser` and `Stroke eraser` rail variants. |
| `redact/` | Box/brush redaction; shares editor-wide `RedactLook` preference (`controls/redactLook.ts`) with Find and Cut; self-contained `RedactProperties` (wide) and `RedactStyleDock` (phone). |
| `find/` | Face/text detection via `detection/`; omitted from phone dock rows when sections exist; opens in wide right `Panel`; `useReviewZoom` refits on unmount. |
| `cut/` | Subject/object masking (`useCutOut.ts`; `cutPick.ts` keeps the last pick's sizes, `cutMask.tsx` combines masks), refinement brushes, and Apply actions (copy, adjust copy via `absorbsLastStep`, keep, remove, fill via `fill/fillSelection.tsx`, redact, add to stickers), in a tray on phone and the wide right `Panel`. Self-contained `CutProperties` edits or restores a cutout and removes fills. Also holds one-tap Remove BG (`useRemoveBg.ts`, an always-on action spinning Cut's button), which shares `removeBackground` and the found subjects with Cut (`subjectMask.ts`). |
| `fill/` | Brush over something to paint in what was behind it: `useFillTool.ts` + always-on `useFillQueue.ts` (finds the object under the strokes, and lets in-flight fills land after closing Fill), `fillBrush.ts`, `fillMath.ts`, `fillSelection.tsx`, and `grayMask.tsx` (a cut read back as a grayscale mask). Cut imports `fillSelection.tsx`, `grayMask.tsx`, and `latestImage` from `useFillQueue.ts`; nothing here imports `cut/`. |
| `adjust/` | Live color adjustments: active `dial` tool on phone, and self-contained `AdjustPropertySection` on wide, where picking Adjust selects the image and focuses the first slider. |
| `crop/` | Replaces canvas with opaque `CropStage` (`CropCanvas` + phone `CropControls`), with every option in the wide right `Panel`; keeps a draft committed in one step on Done. |
| `stickers/` | Dedicated `StickerSheetOverlay` (bottom sheet on phone / rail-anchored popover on wide) reading bundled and `savedStickers/` on open; always-on `useAddToStickers.ts` powers the "Add to stickers" selection button. |
| `text/` | In-place Skia editing via `@tuck/skia-text-input` (`TextDraft` + `TextKeyboardInput`); self-contained `TextProperties` (wide) and `TextStyleDock` (phone) style selected text while closed. |

- `chrome/` — layout shell (`PhoneEditorLayout`, `WideEditorLayout`, `WideEditorHeader`, `EditorStage`, `StageNotices`, `useEditorLayout`, `editorChrome`, `useEditorChrome`, `Dock`, `ContextBar`, `modeActions`, `PanelViews`, `LayerActionsPanel`, `EditorOverlays`, `SelectionBar`, `PropertiesPanel`, `layersPanel/`).
- `controls/` — reusable parts that tools and `chrome/` build panels from (`BarControls`, `ToolTray`, `ToolButton`, `PropertyRow` with `PanelSection`, `ColorControls`, `SizeControls`, `OptionSegments`, `Dial`, and the shared `RedactLook`).
- `detection/` — editor's sole bridge to `image-analysis`.
- `savedStickers/` — user-saved sticker index and storage outside projects.
- Editor root — `Editor` (mode and tool session), `EditorWorkspace` (everything on screen), `editorMode`, `useEditorShortcuts`, `useAddImage`, `useEditNotice`, and app-session in-memory `layerClipboard.ts`.

## Import Boundaries & Platform Files

Imports flow strictly downward:

```text
app → screens → session → editor / projects   (photos/ beside them)
                         ↘ ui → platform      (site.tsx used only by app & screens)
```

Key rules:
- `photos/` and `projects/` import only `@/editor/core` from the editor.
- Outside `src/editor/`, import only `@/editor`, `@/editor/openDocument`, or `@/editor/core`. Nothing inside `src/editor/` imports routes, screens, `session/`, `photos/`, `projects/`, `site.tsx`, or `expo-router`.
- Inside `src/editor/`:
  - `document/` and lowercase `.ts` files in `layers/` are plain TypeScript (no React, React Native, Skia, or Expo; exception: `textLayerLayout.ts`).
  - `layers/` views and `render/` import only each other and plain `document/`/`layers/` files — never the store, and one layer view never imports another.
  - `canvas/` imports only `controls/`, `layers/`, `render/`, and `document/` — never `editorMode`, `tools/`, or `chrome/`.
  - Tools and `chrome/layersPanel/` never import each other; tools never import other tools, except `cut/` → `fill/`, one way (only `toolSpecs.ts`, `activeTool.tsx`, `useEditorTools.ts`, `useToolVariants.ts`, `PanelViews.tsx`, and `PropertiesPanel.tsx` wire tools together).
  - Active tool hooks run in `<ActiveToolSession>` above `EditorContext` (reading `ToolEnv`, store, preferences); only tool views and Properties sections read `tools/editorContext.ts`.
  - `chrome/` renders the tools and `controls/`; nothing in `tools/` or `controls/` imports `chrome/`.
  - `controls/` imports only `document/` and `layers/` from `editor/`; `detection/` imports nothing from `editor/`; `savedStickers/` imports only `render/`, `layers/`, and `document/`.
  - `ui/` never imports app code except `platform/preferenceStore` in `theme.ts`. `platform/` imports only itself, and `site.tsx` nothing from the app.

`biome.json` has no import rules; `src/__tests__/imports.test.ts` enforces the high-risk boundaries (plain-TS `document/` & `layers/`, no static Skia from `index.web.ts` or `src/app/`, no `editorMode`, `tools/`, or `chrome/` in `canvas/`, no `chrome/` in `tools/` or `controls/`, no tool importing another except `cut/` → `fill/`).

Platform differences use `.web.ts` / `.web.tsx` files beside their native counterparts with identical extensions.

## Extension Checklists

- **Add a tool:**
  1. Create `editor/tools/<name>/use<Name>Tool.ts` and views (`<Name>Panel.tsx`, etc.).
  2. In `tools/toolSpecs.ts`, add its id to `ToolId`, its spec to `BUILT_IN_SPECS`, and its button to `BUILT_IN_TOOLBAR` and `BUILT_IN_TOOL_SECTIONS`.
  3. Add its entry to `TOOL_SESSIONS` in `tools/activeTool.tsx`: its hook, and which `ActiveToolController` slots (canvas input, Done, dock, bar, right panel, …) its controller fills.
  4. If it adds a wide inspector section or closed-tool phone styling, wire its self-contained component directly in `chrome/PropertiesPanel.tsx` / `chrome/PanelViews.tsx` (and `stylingToolFor` in `toolSpecs.ts`).
- **Add a canvas stroke kind:**
  1. Add `CanvasTool` and `ToolStroke` union members in `editor/canvas/input/canvasTool.ts`.
  2. Add an entry to `STROKE_BEHAVIORS` in `editor/canvas/strokes/strokeBehaviors.ts` (metadata, targeting, outlining, paint options, and `resolveGestureEnd`).
  3. Create `editor/canvas/strokes/<kind>.tsx` (`StrokeRenderer`) if it draws a live preview, register it in `STROKE_RENDERERS` (`editor/canvas/strokes/strokeRenderers.ts`), and handle completion in the tool's `finishStroke`.
- **Add a layer type:**
  1. Create `editor/layers/<type>/` (model/factory/validator, edits, view).
  2. Add to the `Layer` union in `editor/layers/layer.ts` and resolve all `assertNever` compile errors.

## Editor Layouts

- **Phone (`PhoneEditorLayout`, < 1024 pt):** header + stage + bottom dock/trays + floating selection bar; the dock's footer holds the selection's own button (`selectionAction`), which the options bar has on wide; with no tool or layer, `ToolsDock` takes the dock's place and pulls up to every tool (`sheet: "tools"`), raising the canvas's bottom inset so the photo refits above it; 900–1023 pt opens Layers as a sidebar overlay.
- **Wide (`WideEditorLayout`, ≥ 1024 pt, web & iPad):** `WideEditorHeader` + persistent options bar (`ContextBar`) over a 3-column body: left tool rail, center stage (zero horizontal chrome overlap), and right inspector (top slot for active tool `Panel` or `PropertiesPanel`, which scrolls, over the Layers list).
- **Where a control goes (wide):** the rail holds what you do next; the options bar, the armed tool's settings or actions on the selection; the right panel, what the selection is (its box, then each owning tool's `properties` section, or the canvas's size and background with nothing selected). Properties is inert while a `takesKeys` tool without its own `Panel` holds a draft.
- **Default tool:** On wide layouts, `Editor` defaults to `"select"` (`defaultTool: "select"`, `isDefaultTool: true`, no undo session) whenever a phone would go idle, so the options bar stays populated and canvas dragging works immediately.
- **Explicit layout chrome:** `phoneChrome` and `wideChrome` (`editorChrome.ts`) resolve `ActiveChromePanel`, title, and Cancel/Done behavior separately for each layout; only tools with `spec.cancels` show Cancel/Done on wide layouts.
- **Fine pointer density:** `compactControls` (`ui/theme.ts`) is read once at module load, sizing controls tighter for mouse/trackpad while keeping touch sizing on iPad.
- **Context bar & popovers:** Tools return `BarGroup` children directly so `BarSections` can insert dividers (`Children.toArray` doesn't descend into wrapper components). `ui/overlays/Popover` portals to `document.body` on web, captures Escape so the editor doesn't close the active tool, and can hand focus back to the hidden input (`restoreFocus`). While Text is open, `useKeepTextFocus` keeps a press on the canvas, dock, or options bar from blurring that input.

## Glossary

Recurring editor domain and architecture terms (paths relative to `apps/tuck/src/editor/`):

| Term | Where | Meaning |
|---|---|---|
| `defaultTool` / `isDefaultTool` | `editorMode.ts`, `tools/activeTool.tsx`, `tools/useEditorTools.ts` | Wide windows arm `"select"` in place of `"idle"`. While `isDefaultTool` is true, `useToolSession` opens no undo session, `wideChrome` falls through to selected layers, and Escape with no selection does not close the tool. |
| `openedFromLayerId` / `openedFromLayer` | `editorMode.ts`, `tools/toolEnv.ts`, `tools/pen/usePenTool.ts`, `tools/eraser/useEraserTool.ts` | The layer whose layer-action button opened the tool (vs. the main toolbar). Keeps that layer selected on Done and scopes Pen (restyle + join strokes) or Eraser (`scope`) to it. |
| `absorbsLastStep` / `absorbs` | `editorMode.ts`, `tools/activeTool.tsx`, `store/sessionActions.ts` | Anchors `beginToolSession` one step earlier in `past` so canceling the new tool also reverts the step that spawned it (used when Cut's **Adjust** creates a cutout copy and opens Adjust on it). |
| `hasUnappliedWork` | `EditorWorkspace.tsx`, `tools/activeTool.tsx` | True while the open tool holds work that a tap away would drop: Cut's previewed mask edits (`toolSession.previews` with a changed document), or a tool that says so in its `ActiveTool` (Find, with regions selected). `EditorWorkspace` then gives the canvas no `onTapAway`. |
| `<ActiveToolSession>` / `ActiveToolStore` | `tools/activeTool.tsx`, `Editor.tsx`, `EditorWorkspace.tsx` | Sibling bridge inside `Editor`: `<ActiveToolSession>` mounts only the open tool's hook + `useToolSession` (keyed by `${mode.tool}-${mode.sessionId}`) and publishes the typed `ActiveTool` snapshot; `<EditorWorkspace>` subscribes via `useSyncExternalStore` so internal tool updates never re-render `Editor` or remount `EditorCanvas`. |
| `viewport` / `shownViewport` / `liveTransform` | `canvas/viewport/useCanvasZoom.ts`, `canvas/selection/liveTransform.ts`, `EditorWorkspace.tsx` | `viewport` is React's committed `DocumentViewport` (`scale`, `offsetX`, `offsetY`); `shownViewport` is its UI-thread `SharedValue` mirror updated every pan/pinch/wheel frame before committing; `liveTransform` holds the UI-thread `SharedValue` pose and box of the selected layer (or virtual `SELECTION_GROUP_ID`) during drags and syncs to `PropertiesPanel`. |
| `dragOwnerAt` | `canvas/input/dragRouter.ts` | Pure worklet resolving every single-finger touch-down to one mutually exclusive `DragOwner` (`"pan" \| "transform" \| "marquee" \| "stroke" \| "brushSize" \| "none"`) from `DragPolicy`, hit targets, modifiers, and handle metrics. |
| `STROKE_BEHAVIORS` / `STROKE_RENDERERS` | `canvas/strokes/strokeBehaviors.ts`, `canvas/strokes/strokeRenderers.ts` | Split exhaustive registries for the 9 `CanvasTool` stroke kinds: `STROKE_BEHAVIORS` is pure TS (metadata, targeting, outlining, paint options, `resolveGestureEnd`); `STROKE_RENDERERS` maps each kind to its Skia live-preview renderer (`renderInLayer`, `renderNewLayer`, `renderOverlay`). |
| `caught` | `canvas/selection/useMarqueeGesture.ts`, `canvas/selection/SelectionOverlay.tsx` | `SharedValue<readonly string[]>` of layer IDs currently intersecting an active marquee box, outlined live by `<CaughtOutlines>` and passed to `handleMarquee` on release. |
| `marks` | `layers/drawing/marks.ts`, `tools/pen/usePenTool.ts`, `store/history.ts` | Individual `DrawingLayer`s created by Pen. Strokes with the same style drawn within the pause/gap window (`continuesMark`) join the previous mark; otherwise a new mark starts, and `undoSteps: "marks"` commits one undo step per mark (`stepsByMark`). |
| `draft` | `canvas/EditorScene.tsx`, `EditorWorkspace.tsx`, `editorMode.ts` | Uncommitted in-place editing state held outside the store document until Done: Text renders a `SceneDraft` (`TextDraft`) in place of or above the layer, and Crop replaces the canvas with `CropStage`. Both satisfy `takesKeys(mode)` (`draftOpen`), suppressing Export and layer-panel edits underneath. |
| `restyling` | `tools/pen/usePenTool.ts`, `tools/pen/PenProperties.tsx`, `EditorWorkspace.tsx` | Transient `EditorDocument` preview produced while dragging Pen size/opacity sliders so the canvas redraws smoothly without pushing per-frame history steps; committed once on drag end. |
| `activeChromePanel` / `ActiveChromePanel` | `chrome/editorChrome.ts`, `chrome/useEditorChrome.ts`, `chrome/PanelViews.tsx` | Which panel (`ToolId \| "layer" \| "idle"`) currently occupies the phone bottom `Dock` or the wide options bar, resolved separately by `phoneChrome` and `wideChrome`. |

For click-through vertical walkthroughs of the editor stack (Pen stroke and Cut apply actions), see [editor-traces.md](./editor-traces.md).

## Rendering Invariants

- **Direct canvas drawing:** Document layers draw straight onto the canvas (no outer saved layer), so backdrop filters (redaction blur/pixelate) and highlighter `multiply` blend against everything beneath.
- **Redactions:** Stroke and mask redactions record an `SkPicture` with an explicit `saveLayer` backdrop (`redactionPictures.ts`); boxes use `BackdropFilter`. Pixelation (`redactionFilters.ts`) composes blur, displacement map, shader, offset, and morphology so it runs on Skia Web.
- **Drawings & saved layers:** Only drawings that need isolation (`needsOwnLayer`: multiply blend, eraser strokes, dimming, or active stroke) allocate a saved layer, clipped by an outer `Group` to `inkRect`. Highlighters use `multiply` on the group paint so overlapping strokes in one mark don't double-darken.
- **Pen widths:** A tapered pen stroke is filled as one outline (`variedOutline.ts`) whose pieces all wind the same way, so a nonzero fill leaves no hole at a sharp turn and no darker overlap in see-through ink. The canvas preview, settled layer, and export share that outline.
- **Layer opacity:** Images and shapes fade via their own paint; drawings fold opacity into their saved layer; text uses a clipped saved layer (`textLayerBounds`) because paragraphs ignore `Group` opacity and text parts overlap.
- **Color space:** Preview canvases set `colorSpace="srgb"` to match offscreen sRGB exports (enforced on web via the Skia patch).
- **Images & offscreen:** Canvas masks/fills load through `decodedImages` and canvas photos through `canvasPhotos` (delayed two-frame free gated by release counter; browser-decoded GPU images on web so zoomed full-resolution photos stay out of CanvasKit's WASM heap). Oversized (> 4096 px) canvas photos draw their preview when zoomed out and swap to their full file once visible and drawn denser than the preview (`imageResolution.ts`). Offscreen renders use `drawOffscreen` (reused single surface + full WebGL teardown on idle on web, restoring `<Canvas>`'s shared WebGL context afterward) and `offscreenPhotos` (browser-decoded GPU images on web). Export previews render to a PNG data URL in a React Native `Image`.
- **Worklets:** UI-thread geometry helpers carry the `"worklet"` directive even inside plain-TS files (`document/geometry.ts`, `layers/strokes.ts`, `layers/shape/shape.ts`, `layers/drawing/penWidths.ts`).

## Web & Deployment

- **Lazy Skia startup:** `index.web.ts` starts preloading CanvasKit (`platform/skia.web.ts`) beside a dynamic `import("expo-router/entry")` (after importing `expo` to install Metro's async chunk loader). Drawing routes wrap with `withSkia`; non-drawing routes and `src/app/` never reach Skia statically.
- **No hydration:** `__EXPO_ROUTER_HYDRATE__ = false` in `index.web.ts` because server HTML cannot match the client's chosen palette or icon font; `+html.tsx` applies the saved palette early.
- **Routes & error recovery:** `/projects/[id]` opens directly from storage via `useProjectSession`; `/projects/[id]/export` mounts as a `containedTransparentModal` over the editor. `unstable_settings.screenErrorBoundary` retries in place without reloading the page (losing unsaved state).
- **Vercel & CI deploys:** Vercel Git integration is disabled; GitHub Actions builds and deploys via `vercel deploy --prebuilt`. PRs get preview deployments, merges to `main` alias to `staging.tuck.tools` (via a protected `staging` branch), and pushing a `v*.*.*` tag (`release.yml`) deploys to `www.tuck.tools` and publishes the GitHub Release (prerelease tags skip deploy). See [development.md](./development.md#releasing) for release commands.
  - `vercel.json` enables `cleanUrls` and rewrites dynamic routes without `.html` (`/projects/:id` → `/projects/[id]`); `build:web` copies `+not-found.html` to `404.html`.
- **CSP:** `vercel.json` restricts sources to `'self'`, `blob:`, `data:`, and `'wasm-unsafe-eval'`. `scripts/check-csp.mjs` verifies inline script hashes during `build:web`. Keeping `connect-src 'self'` blocks MediaPipe telemetry.
- **Service worker:** `build:web` generates `dist/sw.js` from `scripts/service-worker.js`, precaching core assets and caching detection engines/stickers on first use. Unhashed files revalidate via ETag; cache lookups check `CURRENT` before older versions. Registered in production only.
- **Shared photos:** Web `share_target` posts through the service worker into the `tuck-shared` cache and redirects to `/?shared=…`; `file_handlers` arrive via `window.launchQueue`.

## Native

- `ios/` and `android/` are generated by `expo prebuild`; keep all native config in `app.json` and config plugins.
- iOS 27 requires Scene lifecycle adoption (provided by Expo 58's `SceneDelegate.swift`).
- iPad (`ios.supportsTablet`) supports all four orientations and resizable windows; iPhone stays portrait.
- `modules/share-target` copies incoming shared images into the iOS App Group (`group.<bundle id>`) or Android cache and opens `<scheme>://share?file=<name>`, mapped by `src/app/+native-intent.ts` via `router.dismissTo`.

See [start-here.md](./start-here.md) for the full documentation map.
