# Gotchas

Non-obvious bugs in Tuck's own code (races, memory leaks, framework edge cases) and how to trace them. Platform/library quirks live in [platform-footguns.md](./platform-footguns.md). Add an entry when root-causing took more than reading the code; before adding a prose rule, check whether a type or `src/__tests__/invariants.test.ts` test can prevent recurrence (keep the tracing recipe).

## A delayed free can belong to an earlier release

*In `editor/render/imageCache.ts`.*

- **Symptom:** On web, a second Cut tap threw `"Cannot pass deleted object as a pointer of type Image const*"` from CanvasKit with no app frames.
- **Cause:** `decodedImages` waits two frames after release (`afterSkiaDraws`) before freeing since Skia can replay the prior recording. Each release scheduled its own timer checking only `refCount === 0`. Cut read/released the old mask while the canvas still drew it; 25 ms after the canvas switched masks, the first timer fired, saw `refCount === 0`, and freed before Skia redrew.
- **Fix:** Track a release counter per entry; a delayed free runs only if no newer release happened after it was scheduled.
- **Rule:** A deferred callback must verify it still belongs to the latest generation, not just inspect current state.

**How to trace freed Skia images on web:**
1. Reproduce in headless Chrome over CDP ([development.md](./development.md)) — hidden browser panes throttle to ~2 fps and distort frame-timed races.
2. Wrap `CanvasKit.Image.prototype.delete` to stamp a stack + timestamp on the object, and wrap a failing getter (e.g. `width`) to log both stacks when `isDeleted()` is true.
3. Log `acquire`/`release` with URI, ref count, stack, and `performance.now()`.

## An offscreen surface's dispose left its WebGL context alive

*In `editor/render/drawOffscreen.web.ts` ([#60](https://github.com/nverkhachoyan/tuck/issues/60)).*

- **Symptom:** In Chrome, GPU memory grew by ~0.7 GB per multi-photo export and stayed high back on Home.
- **Cause:** `Skia.Surface.MakeOffscreen` creates a WebGL + Skia GPU context per surface on web; `surface.dispose()` only deletes the surface. The context stayed registered with CanvasKit, retaining its drawing buffer (183 MB at 6000×4000) and textures.
- **Fix:** Create the offscreen surface on an `OffscreenCanvas` and tear down like Skia's web `<Canvas>` on unmount: abandon/delete the GPU context, lose the WebGL context, unregister from CanvasKit.
- **Rule:** On web, check whether a library's `dispose()` releases underlying WebGL contexts.

**How to trace WebGL/GPU leaks in Chrome:** ignore OS GPU VRAM/GTT counters (drivers reclaim lazily); use CDP `Tracing.start` with `disabled-by-default-memory-infra` → `Tracing.requestMemoryDump` (`levelOfDetail: "detailed"`) → `Tracing.end` and inspect `webgl/offscreen_context_*` and `gpu/shared_images`. CanvasKit's WASM heap (`HEAPU8.buffer.byteLength`) grows but never shrinks and `gpu/transfer_memory` stays pooled — neither is a leak if it plateaus after the first pass.

## A live stroke's paths stayed in CanvasKit's heap

*In `editor/canvas/useFreeReplaced.ts` and `editor/render/strokePaths.ts`.*

- **Symptom:** Live strokes built new Skia paths/outlines every frame in a derived value, leaking CanvasKit WASM memory on web (GC doesn't free `Path`/`PathBuilder`).
- **Cause:** Three leaks: (1) `strokePath` called `PathBuilder.build()` (copies) without disposing the builder; (2) the Eraser's tracking path rebuilt every frame while any tool drew; (3) freeing from a reaction watching the derived value missed the initial value (before subscription) and the final value on unmount.
- **Fix:** Dispose the `PathBuilder` in `strokePath` and record objects at creation (`noted`) so `useFreeReplaced` frees previous values on change and the rest two frames after unmount (Strict Mode safe).
- **Rule:** Track disposable derived-value objects at creation, not by watching changes from a reaction.

**How to trace leaked CanvasKit handles on web:**
- Inject via CDP `Page.addScriptToEvaluateOnNewDocument`: wrap `Object.create` to record each CanvasKit handle's internal `count` object (never retain the handle itself), constructor name, and stack (skip `Canvas`). Launch Chrome with `--js-flags=--expose-gc`, call `gc()` a few times, and inspect entries where `count.value > 0`.

## Keys never reached React inside a popover

*In `ui/overlays/Popover.web.tsx`.*

- **Symptom:** Arrow keys stopped working on sliders inside a web popover despite an attached `onKeyDown`.
- **Cause:** Popovers portal into `document.body`, where React attaches its delegated listener. Calling `stopPropagation()` on the popover's container blocked `keydown` before it reached `document.body`.
- **Fix:** Move the `keydown` blocker to `document.body` (registered after React's listener), stopping only events originating inside the popover layer.
- **Rule:** A native listener that stops propagation must sit at or above React's root/portal container, never between target and React's root.

## A moved group snapped back for a frame on release

*In `editor/canvas/selection/liveTransform.ts`.*

- **Symptom:** On web, releasing a multi-layer drag snapped layers back to start for one frame before jumping to the end; single-layer drags were fine.
- **Cause:** Group members drew in a `useDerivedValue` combining a React-closure document transform with a live delta. On commit, `useLayoutEffect` reset the delta *before* Reanimated's passive `useEffect` refreshed the closure with new transforms.
- **Fix:** Write updated member transforms to `live.groupMembers` in the same layout-effect sync that resets the delta, and read both from shared values.
- **Rule:** Never mix React-closure values with shared values written in `useLayoutEffect` inside a `useDerivedValue`; move both to shared values and update together.

## A selected layer moved before the rest

*In `editor/canvas/selection/liveTransform.ts` (`SyncSelection`), `editor/canvas/viewport/shownViewport.ts` (`SyncViewport`), and `editor/canvas/live/useResting.ts` ([#704](https://github.com/nverkhachoyan/tuck/issues/704)).*

- **Symptom:** With one layer selected, a crop, undo, or redo drew it in its new place 1–4 frames before the other layers and the canvas, so a redaction slipped off what it hid.
- **Cause:** `<Canvas>` children render in Skia's own React root, which commits after the app's. The app's layout effect wrote the new pose to `live`, which the tree still on screen draws from too. The viewport went ahead in the same way.
- **Fix:** Write them from a layout effect inside `<Canvas>`, through `scheduleOnUI`. Skia queues stopping the old mapper and drawing the new tree as it commits, just before layout effects run, so the write follows in the same batch.
- **Rule:** Only gestures write from outside `<Canvas>` what it draws from. A plain `.value =` in there is still early on web, where it repaints the old tree. A component that mounts with a new selection reads `live` before the write, so keep it mounted (`SelectionHandles`), and a resting value that changes with the document goes through `useResting`, not a closure.
- **Trap:** A drag can start after React has the last one's result and before `live` does. So a drag commits what it changed since it began (`carryDrag`, `carryGroupChange`), on top of the newest document.

**How to trace:** Read the canvas's pixels after every frame around the step. The bad frames are too short to see or screenshot.

## A quick second drag jumped back, or moved a group too far

*In `editor/canvas/selection/liveTransform.ts` (`SyncSelection`) and `useLayerTransformGesture.ts` ([#786](https://github.com/nverkhachoyan/tuck/issues/786)).*

- **Symptom:** With several quick drags of a group, one moved it twice as far as the finger or undid the one before, and that was saved. A single layer jumped back for 0.2–0.4 s after its second drag, then returned. Seen on development bundles; a minified one does the same once the document comes later than a pause and a drag take together.
- **Cause:** The first drag's document reached the canvas after the second drag had ended. Nothing was held, so the sync put `live` back to the first drag's result. A group's third drag then started from there, and its commit took the second one out of the document.
- **Fix:** Drags number everything they send the document (`sent`), and `landed` advances in the same render as the document, as `landedStrokeId` does for strokes. A sync that's behind is skipped.
- **Rule:** Anything a drag sends the document goes through `send`, and so does a drag that ends without a result: the render it causes is what syncs again after a skipped one. Never call `scheduleOnRN` for an edit or a selection directly.

**How to trace:** Delay the `scheduleOnUI` in `SyncSelection` with a `setTimeout` a little longer than a pause and a drag. It then happens every time, on web too.

## A joined stroke jumped for a frame on release

*In `editor/canvas/SceneLayer.tsx` and `editor/canvas/live/LiveRedaction.tsx` ([#474](https://github.com/nverkhachoyan/tuck/issues/474)).*

- **Symptom:** When a new Pen stroke joined the previous mark (`continuesMark`/`openedFromLayer`), the mark jumped opposite its growing bounding box for one frame on release, then snapped back. Standalone strokes were fine.
- **Cause:** `addStroke` → `recenterDrawing` keeps layer `id` while shifting `layer.transform` by `+(centerX, centerY)` and points by `-(centerX, centerY)`. `<Canvas>` commits the updated `<Picture>` in `useLayoutEffect`, while `SceneLayer` stayed mounted and updated its transform closure only in a passive `useEffect` — drawing at the old transform for one frame.
- **Fix:** Keep one value per layer and hand its mapper what the document changes through `useResting`, queued behind Skia's drawing of the new tree (`useLayerTransformList` in `SceneLayer.tsx`, `LiveFilteredStrokes`, `LiveRedactionStrokes`). A fresh value per commit also avoids the jump, but ignores a running drag until a passive effect ([#758](https://github.com/nverkhachoyan/tuck/issues/758)).
- **Rule:** Never drive a Skia prop that must stay atomic with a React-committed `<Picture>` from a `useDerivedValue` closing over a React prop; use `useResting`, or key the leaf component when it changes.

## A drawing jumped for a frame while something else redrew

*In `editor/canvas/live/useResting.ts` (`showQueuedWrites`) ([#789](https://github.com/nverkhachoyan/tuck/issues/789)).*

- **Symptom:** On web, with a line faded under the Stroke eraser, an undo or a second quick erase drew a drawing's new ink at its old place for one frame.
- **Cause:** Skia draws the new tree in one UI job and the writes queued behind it run later in the same animation frame, so they show in it only if their mappers run before the paint. After a mapper has written during a run, as a chain of derived values does, Reanimated holds the next run for the following frame.
- **Fix:** Behind each queued write, run the mappers (`showQueuedWrites`). Native draws a new tree from a mapper run, so the two can't come apart there.
- **Rule:** A queued write that must show with a new tree is followed by `showQueuedWrites`; `useResting` and `SyncSelection` do.

## A swiped line looked whole again when the next erase began

*In `editor/canvas/strokes/eraseFades.ts` ([#790](https://github.com/nverkhachoyan/tuck/issues/790)).*

- **Symptom:** With the Stroke eraser, a second swipe right after the first drew the first line whole again and faded a line nobody touched, until the canvas drew the first erase (0.1–1.8 s on Android with 50 to 500 strokes). An undo or redo under a resting pointer faded the wrong line for one frame.
- **Cause:** Strokes are faded by their place in the drawing, and a place means a stroke only in one version of it. The press emptied the list while the old drawing was still on screen, and the new swipe wrote places in the app's newer drawing over the old one.
- **Fix:** Swipes are tested against the drawings on screen (`shownTargets`), not the app's. `SyncErase` changes those behind Skia's drawing of the new tree, drops the swipes that landed in it, and finds the places of the others again from their points.
- **Rule:** The canvas can be some frames behind the document, so never write a stroke's place into what's drawn from the document's newest version, and never clear a finished swipe at the next press. The same goes for a cancel: it drops only the swipe still down.

## A finished stroke vanished when the next one began

*In `editor/canvas/input/strokePlaces.ts` and `editor/canvas/strokes/FollowStrokes.tsx` ([#809](https://github.com/nverkhachoyan/tuck/issues/809)).*

- **Symptom:** With quick strokes, a finished pen stroke, shape or redaction disappeared at the next press and came back once the canvas drew it from the document (up to 0.25 s on Android, seconds with a slow canvas). A redaction showed what it hides meanwhile.
- **Cause:** (1) All strokes were drawn live from one shared value, which the next press emptied. (2) The live nodes were mounted again each time a stroke landed. A new derived value holds what it read while rendering and follows its inputs only after a passive effect, which waits behind the app's next render, so a stroke begun in between was missing.
- **Fix:** Each stroke has its own place (`placeStroke`), and every one the canvas doesn't have in the document yet is drawn: `UnlandedStrokes` puts them in one recording. Pens keep a node per stroke in `EachStroke`, keyed by the stroke's id and with its first props, so one that lands takes only its own node away and the others don't start over. `FollowStrokes` runs the passive effects right behind the commit for derived values that are new.
- **Rule:** What the canvas draws ahead of the document stays until the canvas has that document, not until the next gesture. Don't mount a live node per place: Skia replays every node and reads every shared value in each frame, so 12 empty places took a third of the frames from a shape with a shadow. One recording costs the same however many places are empty. While idle it still draws a stroke without points: the GPU compiles a paint's pipelines the first time it's used, and that would otherwise hold up the first stroke by up to 0.3 s.

**How to trace:** Copy the canvas in a `ResizeObserver` callback, which runs after the animation frame's drawing, and look at a pixel of each stroke in every frame. 500 strokes in the document and software rendering make it happen on every stroke.

## Erased ink came back when the next erase began

*In `editor/canvas/strokes/useEraseTracking.ts` and `editor/canvas/strokes/erase.tsx` ([#807](https://github.com/nverkhachoyan/tuck/issues/807)).*

- **Symptom:** With quick pixel erases, ink just erased was drawn again at the next press until the canvas had the document without it (0.02–0.4 s). The same happened on switching to another tool right after an erase.
- **Cause:** The live eraser was one path and one list of the drawings it had come near. The next press replaced both, and leaving the tool emptied the path from the app's render, before the canvas drew the new document.
- **Fix:** `erasePath` is built from `EraseFades.swipes`, which keeps each erase with its points and the drawings it came near. `SyncErase` drops them behind Skia's drawing of the tree they landed in, or of the one without the eraser.
- **Rule:** Never empty what an older tree may still draw from the app's render or at a press. Change it behind Skia's drawing of the new tree.

## The picture from before a crop flashed after Done

*In `editor/canvas/CanvasCover.tsx` and `editor/chrome/EditorStage.tsx` ([#794](https://github.com/nverkhachoyan/tuck/issues/794)).*

- **Symptom:** After Done in Crop on the canvas, the old picture showed for 1–4 frames (0.3 s on an Android dev bundle), with the part just cut off at full strength.
- **Cause:** Crop's stage is a view over the editor's canvas, which stays mounted underneath. React took the view away in its own commit, and Skia drew the new document some frames later.
- **Fix:** While a stage covers the canvas, it draws a plain fill over its picture. Once the tool closes, the stage stays up until the canvas reports that the tree without the fill is on screen.
- **Rule:** Hide the canvas behind a view only with `covered`, and take the view away in `onUncovered`. Native Skia doesn't say when a frame is on screen, so the report is an estimate; the fill is what keeps the old picture from showing.
- **Trap:** A wrapper with only layout styles is flattened on Android, and a style such as `pointerEvents` brings it back, which moves the canvas inside to a new parent and blanks it for two frames. Set `collapsable={false}`.

## The picture went blank as Crop opened or closed

*In `editor/tools/crop/CropCanvas.tsx`, `editor/chrome/EditorStage.tsx` and `editor/render/useDecodedImage.ts` ([#821](https://github.com/nverkhachoyan/tuck/issues/821)).*

- **Symptom:** Opening Crop hid the picture for 0.04–0.6 s before Crop drew it. Done or Cancel after cropping a placed photo left a hole where the photo was for a frame or more.
- **Cause:** (1) Crop's stage had a background color, so it hid the canvas as soon as it mounted, before its own canvas had a size, a photo, or a frame. (2) Opening and closing a photo's crop each mount a new view of the photo. A cached image still came through a promise, one commit after the photo's first empty one. (3) The hold on the preview was let go of in the app's React tree, and the cache freed the file before Skia's tree, some frames behind, had mounted the view that needed it: about one closing in 30 on a phone.
- **Fix:** (1) Nothing on the stage has a color but Crop's canvas, which spans the whole stage and draws nothing until every file is decoded and the view has its first fit. Its first frame hides the canvas. The plain fill of `CanvasCover` only goes on well after that. (2) `useDecodedImage` and `useDecodedFills` take a cached image in the first render (`ImageCache.peek`). (3) `HeldPreview` holds it from inside the `<Canvas>`.
- **Rule:** A canvas that takes over from another hides it with its first frame, never with a view's color. Native Skia doesn't say when that frame is on screen, so make a late signal harmless rather than guess the frame. Hold what a canvas will draw next from inside that canvas.
- **Trap:** A shared value written in an effect reaches derived values later than React's own state. Mounted in between, Crop's frame and rulers were missing from its first frame.

## A second finger counted as a tap

*In `editor/canvas/input/useCanvasTap.ts` ([#271](https://github.com/nverkhachoyan/tuck/issues/271)).*

- **Symptom:** On web touch, adding a second finger mid-drag canceled the Select box, but lifting the second finger also fired a canvas tap.
- **Cause:** The first finger's drag failed the tap handler, so Gesture Handler's web orchestrator reset mid-touch, zeroing pointers while finger 1 stayed down; finger 2 then arrived as `DOWN` (fresh tap).
- **Fix:** Run a never-activating pan (`useLoneFinger`) alongside canvas gestures to record whether each pointer landed alone; `useCanvasTap` ignores taps from pointers that didn't.
- **Rule:** A failed gesture resets mid-touch and loses pointers still down; track pointer counts in a gesture that lives until all fingers lift.

## A route chunk that failed once never loaded again

*In `patches/expo-router@58.1.0.patch` ([#245](https://github.com/nverkhachoyan/tuck/issues/245)).*

- **Symptom:** On web, a failed project route chunk wasn't requested again by "Try again" or reopening until full reload.
- **Cause:** Expo Router's `getQualifiedRouteComponent` (`useScreens.js`) caches one `React.lazy` per route in a `WeakMap` for the page lifetime, and `React.lazy` caches rejected imports forever. Resetting the boundary re-rendered the same rejected wrapper.
- **Fix:** Patch `useScreens.js` so mounting the route's error boundary replaces the cached entry with a fresh `React.lazy` (replacing inside `.catch` would infinite-loop as React retries on settlement).
- **Rule:** A `React.lazy` outliving its error boundary must be replaced after failure; resetting the boundary alone does not retry the import.

## Text crashed Crop on iOS

*In `editor/layers/text/textLayerLayout.ts`.*

- **Symptom:** With a text layer, changing the crop ratio once or twice killed the iOS app with no red screen and `malloc: pointer being freed was not allocated`.
- **Cause:** react-native-skia's native `<Paragraph>` calls `layout()` on the shared paragraph each draw across a render-thread pool. Two frames in flight, or two canvases showing one layer, laid it out at once and freed the same lines twice.
- **Fix:** Lay text out once on the JS thread, record it into an `SkPicture`, and draw that.
- **Rule:** Never give `<Paragraph>` a paragraph. Render threads may only share immutable Skia objects (pictures, images, paths).

**How to trace native Skia crashes:** attach `lldb` to the simulator's process (`lldb -p <pid>`, `continue`), reproduce, then `bt all`: look for a second `RNSkia Render` thread inside the same object.

## A variable font made typing slow on web

*In `scripts/subset-fallback-fonts.mjs` ([#421](https://github.com/nverkhachoyan/tuck/issues/421)).*

- **Symptom:** Typing in a 120-character Japanese text layer took ~92 ms per key on web.
- **Cause:** CanvasKit lays out text in a variable font ~20× slower than a static one (18 ms vs 1 ms per paragraph).
- **Fix:** Cut fallback fonts to one weight; typing dropped to 48 ms per key.
- **Rule:** Ship static fonts for anything CanvasKit lays out. It also can't draw SVG emoji glyphs, only COLR.

## Dictation stopped after the first word on Android

*In `TextKeyboardInput` (`editor/tools/text/TextEditing.tsx`).*

- **Symptom:** On Android, dictating into new text typed the first word, then the microphone turned off; typing was fine.
- **Cause:** Tool state reaches the workspace via `ActiveToolStore` (published in a layout effect), so the input rendered once with pre-edit text. RN saw a `value` differing from typing and sent old text to the native field; for the first word that was empty (`setText(null)`), and Android restarts the keyboard on every `setText`.
- **Fix:** Hold typed text in the input's own component until the controller catches up.
- **Rule:** A controlled `TextInput` needs its new `value` in the same commit as `onChangeText`; don't feed it from a store publishing in an effect.

**How to trace keyboard restarts:** `adb shell dumpsys input_method` lists each restart with time and reason (`APP_CALLED_RESTART_INPUT_API`). To see the caller, make the release build `debuggable`, attach `jdb`, and stop in `android.view.inputmethod.InputMethodManager.restartInput`.

## Asyncify ONNX Runtime blew up Safari's memory

*In `modules/image-analysis/src/web/onnxWorker.js` ([#411](https://github.com/nverkhachoyan/tuck/issues/411)).*

- **Symptom:** Heal strokes on a 12 MP photo in Safari 27.2 peaked at 3.7–4.8 GB (11 GB+ when ending MobileSAM's worker between strokes) despite models under 60 MB.
- **Cause:** `ort.webgpu.bundle.min.mjs` uses `ort-wasm-simd-threaded.asyncify.wasm` (28.7 MB), whose Asyncify rewrites bloat JSC's WASM compiler (`WebKit Malloc` + `Untagged` ~1.5–2.2 GB across two workers); separate MobileSAM/MI-GAN workers duplicated the WASM runtime, WebGPU device, and buffer pool (~0.5 GB).
- **Fix:** Share one ONNX worker across MobileSAM, MI-GAN, U²-Net-p; load the JSPI build (`ort.jspi.bundle.min.mjs` + `ort-wasm-simd-threaded.jspi.wasm`, 17.9 MB) where `WebAssembly.Suspending` exists, else JSEP (`ort.bundle.min.mjs` + `ort-wasm-simd-threaded.jsep.wasm`), never Asyncify.
- **Rule:** `invariants.test.ts` blocks Asyncify/`ort.webgpu` ONNX builds; keep WebGPU ONNX models in one shared worker.

**How to trace WebKit process memory on macOS:** Run `footprint -p <pid>` on `com.apple.WebKit.WebContent` and `com.apple.WebKit.GPU` (no sudo for your own processes) to separate `Owned physical footprint (unmapped) (graphics)` (WebGPU/WebGL buffers) from `WebKit Malloc` (JSC/WASM compiler) and `WebAssembly Memory`.

## `SkFont.drawText` ignores letter spacing in worklet previews

*In `editor/render/liveText.ts`.*

- **Symptom:** Tracked text (`letterSpacing !== 0`) rendered untracked during 60fps width-handle drags, then jumped to tracked spacing on release when `SkParagraph` took over.
- **Cause:** `canvas.drawText` and `SkFont` do not apply `letterSpacing`.
- **Fix:** When `trackingPx !== 0`, resolve glyph IDs and advances (`font.getGlyphIDs`, `font.getGlyphWidths`), accumulate `x` offsets with `+ trackingPx` per glyph, and call `canvas.drawGlyphs`.
- **Rule:** Use `canvas.drawGlyphs` whenever drawing tracked text outside `SkParagraph`.

## `TextDockPanel` needs `minWidth: 0` inside `Dock`'s row wrapper

*In `editor/tools/text/TextDockPanel.tsx`.*

- **Symptom:** On web, horizontal `FadeRow` strips inside `TextDockPanel` pushed the dock wider than the viewport instead of scrolling.
- **Cause:** Inside `Dock`'s `flexDirection: "row"` container, `flex: 1` children default to `minWidth: "auto"` on RNW, expanding to intrinsic scroll content width instead of shrinking.
- **Fix:** Set `minWidth: 0` on `TextDockPanel`'s `flex: 1` container and scroll wrappers.
- **Rule:** Any `flex: 1` child holding a horizontal scroll strip inside a row needs `minWidth: 0`.

## Uppercase text expansion shifts UTF-16 caret offsets

*In `editor/layers/text/text.ts` and `editor/layers/text/textLayerLayout.ts`.*

- **Symptom:** With `textCase: "uppercase"`, expanding characters such as `"ß"` → `"SS"` misaligned carets, selection rects, and hit-testing against `layer.text`.
- **Cause:** `SkParagraph` lays out the transformed display string, whose UTF-16 indices no longer match the stored source `layer.text`.
- **Fix:** Build a bidirectional `DisplayTextMap` (`toDisplay`/`toSource`) alongside the uppercased string and wrap `CaretLayout` (`wrapMappedCaretLayout`) so caret, selection, and hit-test indices translate transparently.
- **Rule:** Never index a transformed display `SkParagraph` with raw source offsets; map both directions through `DisplayTextMap`.

## Worklet `function` declarations do not hoist in web bundles

*In `editor/render/shadowFilter.ts`.*

- **Symptom:** Calling a `"worklet"` helper declared below its caller worked in Jest/Node but threw a Temporal Dead Zone `ReferenceError` in the web bundle.
- **Cause:** Babel's worklet transform rewrites `"worklet"` `function` declarations into `const` bindings, removing hoisting.
- **Fix:** Declare shared helper worklets (`colorWithOpacity`, `makeDropShadowFilterRaw`) above every worklet that calls them.
- **Rule:** Always declare `"worklet"` helpers above their callers in the same file; `src/__tests__/invariants.test.ts` enforces this.

## Passive `useEffect` cleanups leak transient filters inside `drawOffscreen`

*In `editor/layers/image/ImageFrameGroup.tsx`.*

- **Symptom:** Exporting a project with a shadowed `ImageLayer` leaked `ImageFilter` handles in CanvasKit (`totalLiveHandles > 0`) despite `useEffect` cleanup.
- **Cause:** `drawOffscreen` renders the scene synchronously via `drawAsPicture`; passive `useEffect` hooks/cleanups aren't guaranteed to flush before teardown.
- **Fix:** Dispose transient render-time Skia filters in `useLayoutEffect` and register them with `holdUntilDrawn(filter)`.
- **Rule:** Never rely on passive `useEffect` cleanup to dispose Skia objects allocated during render in `DocumentRenderScene` components; use `useLayoutEffect` + `holdUntilDrawn`.

## `FadeGroup` collapses React Fragments into a vertical stack

*In `ui/controls/FadeRow.tsx` and `ui/color/BackgroundPicker.tsx`.*

- **Symptom:** Wrapping a horizontal swatch list in `<>...</>` inside `FadeGroup` stacked swatches vertically in one column.
- **Cause:** `FadeGroup` iterates `Children.toArray(children)` and wraps each top-level child in a column-default `<MeasuredItem>` `View`; a Fragment is one child.
- **Fix:** Pass a flat element array directly to `FadeGroup`.
- **Rule:** Never wrap siblings in a Fragment (`<>...</>`) inside `FadeGroup` or `BarSections`.

## `CropCanvas` gradients must track the live crop `box`, not viewport `visible`

*In `editor/tools/crop/CropCanvas.tsx` and `editor/document/background.ts`.*

- **Symptom:** Passing a `LinearGradientBackground` through `CanvasBackground` inside `CropCanvas` stretched the gradient across the full viewport instead of matching the committed canvas and export.
- **Cause:** `CropCanvas` passes viewport-sized `visible` bounds to `CanvasBackground` so its checkerboard cache doesn't rebuild during drags, whereas gradient endpoints depend on the canvas rect (`gradientEndpoints(angle, width, height)` using CSS Images Level 3 exact half-length `(abs(w * sin(a)) + abs(h * cos(a))) / 2`).
- **Fix:** Render `LinearGradientBackground` in `CropCanvas` via `AnimatedGradientBackground` evaluated over the live crop `box`.
- **Rule:** Backdrops whose geometry depends on canvas dimensions (e.g. linear gradients) must evaluate against the live crop `box`, not viewport checkerboard bounds.

## `SkPath` is immutable in `react-native-skia@3.9.0` — set `FillType` on `SkPathBuilder`

*In `editor/layers/spotlight/SpotlightLayerView.tsx` ([#540](https://github.com/nverkhachoyan/tuck/issues/540)).*

- **Symptom:** Calling `path.setFillType(FillType.EvenOdd)` on a built `SkPath` failed typecheck and threw at runtime.
- **Cause:** Path mutation methods (`setFillType`, `moveTo`, `addRect`, `addOval`, `addRRect`) live on `SkPathBuilder`, not the built `SkPath` returned by `buildPath(builder)`.
- **Fix:** Call `builder.setFillType(FillType.EvenOdd)` immediately before `buildPath(builder)`.
- **Rule:** Configure fill type and geometry on `SkPathBuilder` before finalizing via `buildPath`.

## Worklet default parameters don't capture module constants on native Hermes

*In `editor/layers/loupe/loupe.ts` ([#543](https://github.com/nverkhachoyan/tuck/issues/543)).*

- **Symptom:** Drawing a `LoupeLayer` passed Jest/Web but crashed the native iOS UI thread with `Property 'LOUPE_SOURCE_DETACH_THRESHOLD' doesn't exist` inside `isLoupeSourceDetached(source, threshold = LOUPE_SOURCE_DETACH_THRESHOLD)`.
- **Cause:** `react-native-worklets`'s Babel transform captures module-level identifiers in a `"worklet"` body, but misses identifiers in default parameter initializers on native Hermes.
- **Fix:** Accept an optional parameter (`threshold?: number`) and resolve the constant inside the body (`threshold ?? LOUPE_SOURCE_DETACH_THRESHOLD`).
- **Rule:** Never reference module constants in a `"worklet"` default parameter; use an optional parameter with `??` inside the body. `src/__tests__/invariants.test.ts` enforces this.

## Loading a font twice crashed Android at launch

*In `bundledAsset` (`platform/bundledAsset.ts`, [#561](https://github.com/nverkhachoyan/tuck/issues/561)).*

- **Symptom:** A fresh Pixel 3a install died at launch about one time in ten with native `SIGBUS` in `expo.modules.font.FontVariationAxes.findFvarTable`.
- **Cause:** In a native build `Asset.fromModule` returns a new `Asset` each call. `Font.loadAsync` and Skia each made one for the same font, both downloaded to one cache path, and the second emptied the file while expo-font had it memory-mapped.
- **Fix:** `bundledAsset` keeps one `Asset` per file so a second load joins the running download.
- **Rule:** Get bundled files with `bundledAsset`, not `Asset.fromModule`, when anything else might load the same file; `src/__tests__/invariants.test.ts` restricts `Asset.fromModule` to `platform/bundledAsset.ts`.

## The keyboard covered text fields in bottom sheets

*In `BottomSheet` (`ui/overlays/BottomSheet.tsx`), first fixed only in `LayersPanel` ([#561](https://github.com/nverkhachoyan/tuck/issues/561)), then for every sheet ([#610](https://github.com/nverkhachoyan/tuck/issues/610)).*

- **Symptom:** On a phone, the keyboard covered the field being typed in: a layer's name, a kit's name (the whole Kits sheet), the Frame sheet's title or URL, and Empty canvas's width and height. Scrolling couldn't reach them.
- **Cause:** A sheet is pinned to the window bottom, and neither iOS nor edge-to-edge Android resizes the window for the keyboard. The first fix sat in the Layers sheet, so the others kept the bug.
- **Fix:** `BottomSheet` pads itself above the keyboard and shares the overlap through `SheetKeyboardContext`; `SheetScrollView` scrolls the focused field into view.
- **Rule:** Scroll a sheet's fields with `SheetScrollView`, not `ScrollView`. Give `useKeyboardOverlap` a view that doesn't move with the keyboard (measuring the sheet itself reads no overlap once lifted). Measure what the keyboard covers, not a neighbor: the docked inspector used the stage's overlap and lost its last 58 pt when the status bar moved in.

## Sliders in a sheet did nothing on Android

*In `Modal` (`ui/overlays/Modal.tsx`, [#561](https://github.com/nverkhachoyan/tuck/issues/561)).*

- **Symptom:** On Android, the Frame sheet's Corner radius and Border width sliders ignored drags/taps, and sheets couldn't be swiped closed; buttons worked, iOS/web worked.
- **Cause:** Android draws a React Native `Modal` in its own window, outside the app's `GestureHandlerRootView`, so no touch reached gesture-handler. The usual "must be used as a descendant" error stayed quiet because React context does cross a modal.
- **Fix:** `ui/overlays/Modal` puts a root inside each modal, and every modal uses it.
- **Rule:** Never use React Native's `Modal` directly; `src/__tests__/invariants.test.ts` checks this.

## Android couldn't save a photo with a comma in its name

*In `withEncodedFileName` (`screens/export/exportEstimate.ts`, [#561](https://github.com/nverkhachoyan/tuck/issues/561)).*

- **Symptom:** On Android, Save to gallery failed with `Primary directory DCIM not allowed for content://media/external/file` for default names like `Photo · Dec 19, 6-25 PM`.
- **Cause:** expo-media-library gets MIME type from `MimeTypeMap.getFileExtensionFromUrl`, which gives up on anything but ASCII letters, digits, and `._-()%`. With no type, Android files it as a document, and documents can't go in `DCIM`.
- **Fix:** Percent-encode the whole file name in the URI; the library decodes it for the gallery name.
- **Rule:** Encode user-named file names before giving their URI to a native library; `encodeURIComponent` alone leaves `!'*~`.

## Large exports kept 250–300 MB of GPU memory alive on Android

*In `editor/render/drawOffscreen.ts`, `screens/export/useRenderedDocument.tsx`, and `patches/react-native-skia@3.9.0.patch` ([#565](https://github.com/nverkhachoyan/tuck/issues/565)).*

- **Symptom:** After exporting a 3750 × 4758 photo on a Pixel 3a and returning to Projects, `dumpsys meminfo` stayed at ~350–390 MB Graphics (~485–505 MB PSS), pushing later exports into `lowmemorykiller`.
- **Cause:** Five retentions: (1) `drawAsImage` never disposed its `SkPicture`/`SkSurface`/snapshot `SkImage`; (2) `previewOf` drew the full-res CPU export through `drawOffscreen`, uploading a 68 MB texture just to shrink to ~550 × 700; (3) `trimThreadRecorders` ran only on render-pool threads — not JS (offscreen surfaces/recorders), `PresentThread`, or Graphite's `Context` (256 MB cache retained the ~70 MB `asyncRescaleAndReadPixels` staging buffer); (4) Dawn's Vulkan `ResourceMemoryAllocator` queues freed `VkDeviceMemory` at the next serial, so idle `DeviceTick`/`ReduceMemoryUsage` can't release slabs until an empty `fQueue.Submit(0, nullptr)` advances it; (5) `PlatformContext.java` ignored `ComponentCallbacks2.onTrimMemory`/`onLowMemory`.
- **Fix:** Dispose `picture`/`surface`/`snapshot` in `drawOffscreen.ts`; downscale native previews on a CPU `Skia.Surface.MakeRaster`; patch `react-native-skia` to trim JS, `PresentThread`, render pool, Graphite `Context`, and Dawn (`Submit(0, nullptr)` + `DeviceTick` + `ReduceMemoryUsage`) after idle waves, readbacks, and trim callbacks.
- **Rule:** `invariants.test.ts` bans `drawAsImage`/`drawAsImageFromPicture`; never upload a raster to the GPU just to downscale it, and advance the Dawn command serial before `ReduceMemoryUsage` while idle.

## Android canvas stayed blank after a refused GPU frame

*In `patches/react-native-skia@3.9.0.patch` (`FrameScheduler.java`, `SkiaView.java`, `RNSkWindowSurface.cpp`, `RNDawnContext.h`, [#566](https://github.com/nverkhachoyan/tuck/issues/566)).*

- **Symptom:** Under severe memory pressure on a Pixel 3a (Adreno 615), after `TRIM_MEMORY_RUNNING_CRITICAL` and two KGSL `IOCTL_KGSL_GPU_COMMAND` `errno 71` refusals, the canvas showed only a top strip and stayed blank while RN controls worked; reopening fixed it without a device-loss log.
- **Cause:** Four gaps: (1) `FrameScheduler` sets `mFrameInWindow = true` on `TextureView` after each `PRESENTED` frame and blocks presents until `onSurfaceTextureUpdated()`; a refused/dropped frame or skipped HWUI draw deadlocks until unmount; (2) `RNSkWindowSurface::presentRecordings`/`presentImage` ignored `SurfaceGetCurrentTextureStatus` (`Outdated`, `Lost`, `Error`, `SuccessSuboptimal`) and `_surface.Present()`, never reconfiguring the swapchain, still returning `true`; (3) `DawnContext::insertRecordings`/`submitRecording` ignored `context->submit()`'s `bool`, never checking `isDeviceLost()` or escalating repeated failures when a driver wedged without `DeviceLostCallback`; (4) `DawnUtils::requestDevice`'s error callback only logged `OutOfMemory` instead of reclaiming GPU caches.
- **Fix:** Arm a 250 ms consume-stall watchdog in `FrameScheduler` (cancelled by `onFrameConsumed`) to clear `mFrameInWindow`, invalidate `TextureView`, and present queued frames; handle every texture/present/submit failure in `RNSkWindowSurface`/`DawnContext` (reconfigure, recreate `wgpu::Surface` after flushing deferred deletions, check `isDeviceLost()`, escalate to `onDeviceLost`, trim on `OutOfMemory`).
- **Rule:** Never return `PRESENTED` without checking both `submit()` and `Present()`, and never let one missed `TextureView` frame-consumed callback block future frames without a timeout.

## A sibling export hook read a disposed SkImage during a Scope transition

*In `screens/export/useRenderedDocument.tsx` ([#582](https://github.com/nverkhachoyan/tuck/issues/582)).*

- **Symptom:** On web, clicking `Selection only` in Export (switching both `activeDocument` and `format` from JPEG to PNG) crashed with `BindingError: Cannot pass deleted object as a pointer of type Image const*` inside `Image.width`.
- **Cause:** `useRenderedDocument` kept its prior `{ status: "ready", image }` during the render where `document` changed and disposed `image` in its `useEffect` cleanup. Because `format` changed in the same commit, sibling `useEncodedExport`'s `useEffect` ran right after cleanup still closing over the disposed `image`.
- **Fix:** Key the stored entry by `(document, scale, attempt)` and synchronously derive `{ status: "rendering", previous }` during render when any key changes, so downstream hooks never observe a superseded `SkImage` in the commit that disposes it.
- **Rule:** Any hook owning and disposing a CanvasKit handle in a `useEffect` cleanup must stop returning that handle synchronously on the render whose deps change — never wait for `setState` inside the effect.

## Editor shortcuts stole keys from a kit rename field

*In `editor/tools/kits/KitSheet.tsx` and `editor/EditorWorkspace.tsx`.*

- **Symptom:** On web, renaming a kit in the Kits popover lost typed characters to editor shortcuts (`P` opened photo picker, `K` toggled Kits), and the field sometimes mounted unfocused despite `autoFocus`.
- **Cause:** The popover portals outside the editor's DOM subtree while global `useEditorShortcuts` stayed enabled, so single-key shortcuts fired for every keystroke; RNW `autoFocus` also fails to grab focus cleanly inside the portaled popover.
- **Fix:** Disable editor shortcuts while the Kits sheet is open (`!kitsOpen` in `useEditorShortcuts`'s `enabled`) and focus the rename `TextInput` explicitly from a `useEffect` after render.
- **Rule:** A text field in a portaled web popover must suppress global single-key shortcuts and focus itself from an effect rather than relying on `autoFocus`.

## An optional Skia path memo must stay above the opacity early return

*In `editor/layers/image/ImageLayerView.tsx`.*

- **Symptom:** Hiding or zero-opacity-guarding a shape-masked image could violate React's hook order or leak the mask's `SkPath` handle in CanvasKit on web.
- **Cause:** `maskPath` is built with `useMemo` and scheduled for disposal with `useLayoutEffect` + `holdUntilDrawn`, while `ImageLayerView` returns `null` early when `opacity <= 0`; moving either hook below makes it conditional.
- **Fix:** Compute `maskPath` and run its `useLayoutEffect` disposal before any early `return null` guard.
- **Rule:** Optional Skia handle memos and their `useLayoutEffect` + `holdUntilDrawn` registration must run before every early return so hook order stays fixed and every built handle is disposed.

## In-place layer type swap under the same `id` retained stale Skia and panel state

*In `editor/canvas/EditorScene.tsx`, `editor/render/DocumentRenderScene.tsx`, `editor/chrome/layersPanel/LayerRow.tsx`, `editor/chrome/PropertiesPanel.tsx`, and `editor/layers/image/photoSlots.ts`.*

- **Symptom:** Filling a `photoSlot` and then undoing (or redoing) could keep the old shape thumbnail, stale Skia subtrees, or the Properties `boxFree` state, and visual shadows changed size when the shape became an image.
- **Cause:** Filling replaces a `ShapeLayer` with an `ImageLayer` keeping the same `id` so connector bindings and groups survive. Keying only by `layer.id` reused Skia subtrees, layer thumbnails, and local `PropertiesPanel` `boxFree` state across the type swap and undo/redo, and copying shadow parameters between `shapeShadowScaleForBox` and `imageShadowScale` units skipped the scale conversion.
- **Fix:** Key those four wrappers by layer type as well as `id` (`${layer.id}:${layer.type}` on scene nodes, `layer.type` on `LayerThumbnail` and `PropertyFields`), and rescale shadows across shape ↔ image scale units via `rescaleShadow`.
- **Rule:** When an edit changes a layer's `type` while preserving its `id`, key render/panel/thumbnail state on both and convert type-specific units instead of copying them.

## Skia `<Canvas>` reconciler does not inherit React Context

*In `editor/canvas/EditorScene.tsx` and `editor/tools/crop/ImageCropOverlay.tsx`.*

- **Symptom:** Components mounted inside `@shopify/react-native-skia`'s `<Canvas>` could not read `EditorContext` via `useEditorContext()` (the image crop draft view needed the preview `uri` resolver).
- **Cause:** `<Canvas>` draws through Skia's custom reconciler, which mounts children outside the React tree that owns `EditorContext`, so context hooks see no provider.
- **Fix:** Resolve context data above the canvas and pass it explicitly: `EditorScene` resolves the preview `uri` and calls `SceneDraft.render(viewScale, uri)`, which hands it to the crop draft view.
- **Rule:** Never call React context hooks from components mounted inside `<Canvas>`; pass host/context data in as props instead.

## Android ignored a share after a share had started the app

*In `modules/share-target/app.plugin.js`.*

- **Symptom:** After a share launched Tuck, the next share only brought Tuck forward, on the old project, and Tuck was missing from Recents.
- **Cause:** `ShareActivity` had the app's task affinity, so it started Tuck's task and `MainActivity` joined it. Android took the next share for a relaunch of that task and never created `ShareActivity`; the task also inherited its `excludeFromRecents`.
- **Fix:** `android:taskAffinity=""` on `ShareActivity`. The share link is then the task's first intent, and Android sends it again when it restarts the app after ending it in the background, so `+native-intent.ts` opens Home if the link's photo is already gone.
- **Rule:** A trampoline activity that hands off to the app must not share its task affinity. Treat a launch link as one that may arrive twice.

## The eyedropper picked what was under a blur

*In `editor/render/renderDocument.tsx`.*

- **Symptom:** A color picked inside a Blur or Pixelate redaction was close to what it hid, not what export shows.
- **Cause:** `sampleColor` drew only the pixels it averaged, and a backdrop filter reads nothing past its surface.
- **Fix:** Draw a window as wide as the redactions reach (`redactionReach`), cut to the canvas, inside a layer its size: web's shared offscreen surface can be larger, and filters would clamp at its edges instead.
- **Rule:** A partial render of a document with backdrop filters needs their reach around it, and its own layer to bound what they read.

## A picker opened from the Tuck menu never came

*In `ui/overlays/useAfterPopover.ts`.*

- **Symptom:** On iOS, Open photo in the Tuck menu closed the menu, showed no picker and left Home busy until a restart.
- **Cause:** The command ran while the popover's `Modal` was still up. iOS drops a picker, share sheet or alert presented then, and the picker's promise never settles.
- **Fix:** On iOS, run a menu's command from the popover's `onDismiss`; elsewhere run it at once, as the web needs the click.
- **Rule:** Run a popover menu's commands through `useAfterPopover`.

## Quick drags were lost while gesture handlers were swapped

*In `patches/react-native-reanimated@4.7.1.patch`.*

- **Symptom:** On Android, a drag or stroke started right after another did nothing, and sometimes no later drag was saved until the editor was reopened. Release bundles had it too, with touches less than about 150 ms apart.
- **Cause:** Reanimated's `updateEventHandler` removed every handler and only then serialized the new ones, which takes tens of milliseconds. Events in between were dropped. A drag that lost its `onDeactivate` left the count of active gestures above zero, so nothing committed again.
- **Fix:** Serialize the new handlers first, then swap them in back to back.
- **Rule:** A gesture callback can be lost, not only run late. Replace a native listener by building the new one before removing the old, without ever letting both answer one event.

**How to trace lost gesture callbacks:** log `onBegin`, `onActivate`, `onDeactivate` and `onFinalize` from the worklets, send back-to-back swipes with `adb shell input swipe`, and look for a gap in the sequence (`adb logcat -s ReactNativeJS`). Swipes 200 ms apart don't show it in a release bundle.

## A slow slider drag stopped the canvas for good

*In `editor/canvas/EditorCanvas.tsx` ([#824](https://github.com/nverkhachoyan/tuck/issues/824)).*

- **Symptom:** On an iPad with a minified bundle, a slow Letter spacing or Gap drag left the canvas frozen: the layers were saved, but nothing new was drawn, and export often stayed on "Preparing" until a restart.
- **Cause:** The context menu's effect called `setContextMenuState(null)` whenever `selectForContextMenu` changed, which is every preview. Each commit then ended with an update pending, and after 50 in a row React threw "Maximum update depth exceeded" from the slider's handler. React Native drops every queued task after an uncaught error, including the one Skia's own React renderer was waiting for; it believes that task is still queued, so it never renders again.
- **Fix:** Clear the menu in its own effect, which runs only when the menu is turned on or off.
- **Rule:** An effect that runs on every preview must not set state unconditionally, not even to the value it has. On native, any uncaught JavaScript error can stop the canvas until a restart, so look for one first when it freezes.

**How to trace nested updates:** a development bundle is too slow to reach the limit. Render the component in Jest and send it 100 previews with `flushSync` (`EditorCanvas.test.tsx`). On a device, install `__REACT_DEVTOOLS_GLOBAL_HOOK__` before React loads and count the commits in a row whose root still has `pendingLanes` in `onPostCommitFiberRoot`; wrap `useState` setters to log the stack of the one that repeats.

## Undo removed the stroke before the last one

*In `editor/chrome/HeaderActions.tsx` ([#818](https://github.com/nverkhachoyan/tuck/issues/818)).*

- **Symptom:** On Android and iOS, Undo right after two quick strokes, erases or drags took back the first. The second then landed as a new edit, so Redo couldn't bring the first one back.
- **Cause:** React Native queues one task for a batch of touches, and that task delivers every touch that has arrived by the time it runs. The second stroke's touch-down queued it, the stroke's `scheduleOnRN` came behind it, and while JavaScript was busy the press on Undo joined the batch in front.
- **Fix:** On native, Undo and Redo take their tap from a gesture on the UI thread and send it with `scheduleOnRN`, so it stays in order with what the canvas sends. `Pressable` still answers a screen reader or a keyboard. Whether there's something to undo is judged when it runs. A press that starts with a finger on the canvas is ignored, as it was: the canvas gesture used to cancel React's touches.
- **Rule:** A React press can run before a gesture that ended earlier. Sending the press to the UI thread and back isn't enough either: it would then come behind strokes drawn after it.

## A drag right after an undo brought the undone move back

*In `editor/canvas/selection/carryDrag.ts`, `liveTransform.ts` (`SyncSelection`), and `useLayerTransformGesture.ts` ([#820](https://github.com/nverkhachoyan/tuck/issues/820)).*

- **Symptom:** Undo a move, then drag the same layer at once: it moved on from where it was before the undo, and that was saved. On a busy canvas the drag could start well after the undo.
- **Cause:** A drag starts from `live`, which an undo reaches only when Skia draws the new tree. Its result was saved as the layer's whole pose, so the undone move was in it. An undo also restores the selection from back then, and a drag of a layer outside it was dropped.
- **Fix:** A drag records where it began (`live.dragFrom`), and its result is what it changed, applied to where the newest document has the layer (`carryDrag`, `carryGroupChange`). When an undo reaches the canvas during a drag, `applySync` starts the drag again from there, moved by as much as so far. The store counts undos (`undos`), because other edits must not move a held layer.
- **Rule:** What a gesture reads from `live` can be older than the document. Send what changed and where it began, not a finished pose.

**How to trace:** Press the undo key and start a drag in the same task (`Input.dispatchKeyEvent`, then mouse events without waiting). It then happens every time on web. Log `live.x` as the drag begins and the layer's `x` in the store.

## The last stroke was lost when leaving for Home

*In `platform/gesturesLanded.ts` ([#831](https://github.com/nverkhachoyan/tuck/issues/831)).*

- **Symptom:** On Android and iOS, two quick strokes, erases or redactions followed at once by a tap on Home saved only the first. Back, a swipe and a link come later and never lost one when measured, but nothing kept them in order either. Home could then show a picture without a redaction that had just been drawn.
- **Cause:** A finished stroke crosses from the UI thread with `scheduleOnRN`, but the press that leaves can run first, as with Undo above. The project was saved and closed, and the stroke then found no open document.
- **Fix:** Leaving, closing and the save on going to the background wait for `gesturesLanded()`, a round trip through the UI thread, before they save. After a second without an answer they go on, once JavaScript has nothing else queued. Home hides its picture at the first edit, not at the save.
- **Rule:** Before closing or replacing the document, wait for `gesturesLanded()`. Work that comes back from the UI thread stays in order, so the answer is behind everything already on its way. Undo can't use this, since it would also wait for strokes drawn after the press. Timers and React presses keep no such order.

## A quick drag did nothing, or stopped short

*In `ui/lateDrag.ts` ([#816](https://github.com/nverkhachoyan/tuck/issues/816)).*

- **Symptom:** On a busy canvas, a quick drag of a crop handle, a dial, a number or a Layers row did nothing or stopped short on iOS and Android, while the same drag done slowly worked.
- **Cause:** Touches held back by a slow frame arrive together. `translation` counts from where the pan activates, which is then far from the press. If the lift arrives with the moves, the pan ends without an update for them: iOS sends none at all, Android only the first one, which repeats the activation.
- **Fix:** Remember the press in `onBegin`, add the travel before a late activation to `translation`, and follow the lift when no update came after the activation's.
- **Rule:** A pan that does its work in `onUpdate` needs `onDeactivate` too, for the drag that had none. Use `lateTravel`, `pressAfterUpdate` and `isUnseenDrag`; a drag that had more than the first update keeps the place of its last one.

## A Layers row's drag ended by the drop before the last

*In `editor/chrome/layersPanel/reorderStack.tsx` ([#892](https://github.com/nverkhachoyan/tuck/issues/892)).*

- **Symptom:** On a slow tablet, of five quick drags one after another in Layers, two did nothing. Two in a row always worked.
- **Cause:** React rendered the first drop after the second one. That order wasn't what the second had left, so `syncStack` took it for a change from elsewhere, put the rows back and ended the third drag.
- **Fix:** The UI thread counts the drops, and each render says how many React has saved. One that is behind is ignored, and another always follows once React has them all, also when a drop changed nothing.
- **Rule:** A render can be more than one gesture behind. Comparing it with the last result isn't enough to tell an old one from a change made elsewhere.

## A color dragged there and back kept the first drag's color

*In `editor/tools/newestLayer.ts`, `useShapeTool.ts`, `usePenTool.ts`, `useFocusTool.ts`, and `SizeControls.tsx` ([#837](https://github.com/nverkhachoyan/tuck/issues/837)).*

- **Symptom:** On a busy iPad, a quick color drag followed at once by one back to the first color left the color of the first drag.
- **Cause:** React Native delivers every touch that has arrived in one task, so both drags can end in it, and React renders only after the task. The second drag's color was compared with the one last rendered, which was the same, so nothing was saved.
- **Fix:** `change` and `preview` take an updater, which is given the settings of the newest document and preferences. The slider and the number field remember what they committed until it renders.
- **Rule:** In a gesture's callback, props and state can be one edit behind. Never use them to decide that nothing changed: compare with the store, or save the edit and let the store ignore one that changes nothing.

**How to trace:** Number the JavaScript tasks with a flag that a microtask resets, and log it with the rendered value and the store's as each drag ends. A synthetic test on web can't show this, since Gesture Handler ignores a second press in the same task.

## Quick strokes were saved half a minute late

*In `editor/canvas/selection/layerTargets.ts` ([#840](https://github.com/nverkhachoyan/tuck/issues/840)).*

- **Symptom:** On an older Android phone, 21 quick strokes in a project with 165 layers were on screen at once but reached the document and the saved project up to 48 seconds later, each round slower than the one before.
- **Cause:** Every edit sends the UI thread a target for each layer, and each target had its own list of the blurs above it. 140 layers under 24 blurs made 3,360 of them, over a second of copying in `react-native-worklets` per stroke. The next strokes waited behind it, and garbage collection made each copy slower than the last.
- **Fix:** Layers with the same blurs above them share one list. It's handed over once with `shareOnce`, and an edit to another layer keeps it.
- **Rule:** On native, a value written to a shared value is copied in full unless the same object was copied before. Put nothing in a per-layer value that grows with the number of layers; share it by reference.

**How to trace:** Record a CPU profile over the inspector (`Tracing.start` with `disabled-by-default-v8.cpu_profiler`). The copying runs in a microtask, under `flushUIQueue`, so the profile doesn't show which value it is: count what the shared values written by an edit contain.

## The canvas stood still until a slider was let go

*In `patches/react-native-skia@3.9.0.patch` (`sksg/HostConfig`) ([#827](https://github.com/nverkhachoyan/tuck/issues/827)).*

- **Symptom:** On an iPad, text followed a Letter spacing or Line height drag only once the finger lifted, or in a few jumps, while the slider and its number kept up. A development bundle showed it most. Web didn't have it.
- **Cause:** The app's tree and the canvas's are drawn by two React renderers. React Native renders a touch's update before it takes the next touch, but Skia's renderer gave the same update default priority. React Native's queue lets that wait up to 5 seconds behind touches, which wait for nothing. When handling one took about as long as the next needed to arrive, the canvas's turn never came.
- **Fix:** Skia's renderer gives its updates the priority of a touch, so each takes its turn among the touches already waiting.
- **Rule:** Work that shows what a finger is doing can't be queued at a lower priority than the touches. Making the slider cheaper only hides it on faster devices.

**How to trace:** Record the screen of an iPad simulator during `agent-device gesture pan`, and count how often the slider and the text each change. A `gesture path` arrives there in one jump and shows nothing. `canvasPriority.test.tsx` plays React Native's queue in Jest.

## Delete, Duplicate and Lock acted on what came before the last gesture

*In `editor/chrome/QueuedPress.tsx` ([#832](https://github.com/nverkhachoyan/tuck/issues/832)).*

- **Symptom:** On Android and iOS, a button pressed right after a stroke, drag or tap on the canvas acted on the state before it. Delete removed an older stroke or the layer selected before, Duplicate copied a layer from its old place, and Lock in Layers lost the drag, since a locked layer refuses to move.
- **Cause:** React's press overtook the gesture, as with Undo above. The callbacks could also hold the selection from a render that didn't have the gesture yet.
- **Fix:** `QueuedPress` gives these buttons the tap from the UI thread that Undo and Redo had. It runs the newest `onPress`, and Delete asks the store for the selection.
- **Rule:** Wrap a button in `QueuedPress` if it's within reach while the canvas is, and changes the selected layers or a layer the canvas may be moving (buttons that open a menu or sheet beside the canvas need it too; see below).

## A crop left a grey pattern beside the canvas

*In `editor/canvas/EditorScene.tsx` (`useCanvasOutset`) and `editor/layers/layer.ts` (`firstBesideCanvas`) ([#826](https://github.com/nverkhachoyan/tuck/issues/826)).*

- **Symptom:** After a crop left a blur or a pixelation outside the canvas, wholly or in part, a broken grey pattern showed there.
- **Cause:** The photo is drawn only within the canvas, so out there the filter finds nothing and paints black, which shows through the mat's veil.
- **Fix:** A redaction is cut off 1.5 device pixels past the canvas, unless something below it can show beside the canvas: a visible text, shape, drawing, loupe or unlocked photo. Then it's drawn whole, as it hides that there too.
- **Rule:** Never clip a redaction to the canvas's own edge. A clip's edge is soft, and where the canvas ends inside a pixel, the photo and what covers it are each drawn in part, so up to 47 of 255 of the photo showed through. The clip has to follow the zoom that's shown, and take a new canvas size in the frame that draws it (`useResting`), or an undone crop uncovers what it brings back for a frame.

## Android's canvas stayed blank in a project with many blurs

*In `patches/react-native-skia@3.9.0.patch` (`RNSkGraphiteProducer.cpp`, `RNRecorder.h`, `DrawingCtx.h`, `RNSkGraphiteTarget.h`, `RNDawnContext.h`) ([#839](https://github.com/nverkhachoyan/tuck/issues/839)).*

- **Symptom:** On a Pixel 3a, about half the openings of a project with 165 blurs left the canvas blank for over 15 seconds, with `waitForever: Throttling EGL Production` in the log. The other half drew it in 160 ms.
- **Cause:** Each backdrop filter reads the canvas, which ends a render pass, and a frame was one submission. The Adreno 615 driver stalls at random on a submission with too many passes: never seen with 120 blurs, often with 140. It isn't the blur: a backdrop filter that only copies stalls too. Drawing without MSAA or depth only moved the limit.
- **Fix:** On Android a frame is recorded in parts of at most 32 reads, each its own submission. Every part replays the whole scene for its transforms and clips, and draws only its share. If a part fails, the frame isn't shown: the photo would be there without its blurs. A saved layer around the scene can't be split, so drawing the canvas in one brought the blank canvas back with 165 blurs; the editor only does it up to 32 reads.
- **Rule:** A GPU frame time that's normal most of the time and a hundred times longer now and then isn't load. Find the count where it starts before making anything cheaper.

## Fast pen strokes crashed Android

*In `editor/canvas/input/usePaintGesture.ts` and `usePenNib.ts` ([#848](https://github.com/nverkhachoyan/tuck/issues/848)).*

- **Symptom:** On Android, a burst of quick pen strokes in a large project sometimes crashed with `[Worklets] Tried to synchronously call a Remote Function` from `mutables.native.ts`, and the burst was lost.
- **Cause:** When React updates a gesture, Gesture Handler clears `dispatchesReanimatedEvents` on the JavaScript thread and then sets it again. A touch in between is sent to the JavaScript thread, where the gesture's worklets run as plain functions. There, `modify` sends its callback to the UI thread, and a callback without its own `"worklet"` can't be called on it.
- **Fix:** Every `modify` callback is a worklet of its own. `invariants.test.ts` checks it. The touch still runs late and out of order: a stroke whose `onBegin` goes that way is saved joined to the one before.
- **Rule:** A gesture's worklet can run on either thread. A function it hands to another call needs its own `"worklet"`; being inside one isn't enough.

**How to trace:** Log `globalThis.__RUNTIME_KIND` in the gesture's callbacks (1 is the JavaScript thread). It's rare, and `cmd input` sends too few moves to hit it often, so call the worklet from a `useEffect` to see the crash every time.

## A button did nothing right after the canvas was touched

*In `editor/canvas/input/useCanvasTap.ts` (`useLoneFinger`), `editor/canvas/CanvasOverlays.tsx` and `editor/chrome/SelectionBar.tsx` ([#849](https://github.com/nverkhachoyan/tuck/issues/849)).*

- **Symptom:** Pick or drag a layer and press Delete or Arrange within about 40 ms: nothing happened. Seen on the iPad and on a phone.
- **Cause:** Three things dropped the press. On iOS a gesture that never activates is finalized when UIKit resets it, which can be after the next touch began, so `canvasTouched` still said a finger was down and `QueuedPress` ignored the tap. React's touch recognizer is reset as late, and never hears of a touch that starts before. On a phone, the strip had the selection as its `key`, so picking another layer took the pressed button away.
- **Fix:** `canvasTouched` ends with the last finger's `onTouchesUp`. Arrange and the other buttons that open something from the selection's bar or strip are in `QueuedPress` too. The strip stays mounted, and closes what it has open when the selection changes.
- **Rule:** `onFinalize` doesn't say when a finger left the screen. Next to the canvas, a button that only opens a menu needs `QueuedPress` as well, and nothing there may be remounted by a change of selection.

## The canvas lost its drop shadow after opening a project

*In `patches/react-native-skia@3.9.0.patch` (`RNSkGraphiteTarget.h`) ([#845](https://github.com/nverkhachoyan/tuck/issues/845)).*

- **Symptom:** On Android, a project sometimes opened without the shadow around its canvas, mostly when one project was opened over another. It stayed away until something redrew the canvas.
- **Cause:** A blurred rectangle samples a small table that Skia uploads once and then keeps in the recorder. The canvases share a few recorders, one per render thread, and a frame counts on the table as soon as an earlier one on its recorder has recorded the upload. But the frames of a canvas that's covered wait, and are dropped when it closes. The next canvas on that recorder read a table that was never filled.
- **Fix:** Each frame clears what its recorder has cached once it's recorded, so it uploads all it needs itself.
- **Rule:** Skia replays recordings in any order only as far as its atlases go: `snap()` clears those, but not its cached textures. A frame must not count on a recording that another canvas may show late or never.

**How to trace:** Log each `snap()` with its recorder and each `insertRecording`, then look for a frame that ran while an earlier one on its recorder hadn't. To see it often, send `adb shell am send-trim-memory com.nverk.tuck RUNNING_CRITICAL` before each `tuck://projects/…` link, four links in a row: it empties the recorders, so each table has to be uploaded again.

## Fast strokes ran on the JavaScript thread during gesture config updates

*In `patches/react-native-gesture-handler@3.3.0.patch` (`RNGestureHandlerModule.kt`, `GestureHandler.kt`, `RNGestureHandlerInteractionManager.kt`, `RNGestureHandler.mm`, [#850](https://github.com/nverkhachoyan/tuck/issues/850)).*

- **Symptom:** In dense pen bursts on a busy Android project, rare strokes (about 1–3 per 500) arrived on the JavaScript thread (`__RUNTIME_KIND === 1`) and were saved joined to the previous stroke or cut short.
- **Cause:** On Android, `setGestureHandlerConfig`, `updateGestureHandlerConfig`, and `configureRelations` ran directly on the NativeModules thread while the UI thread handled `MotionEvent`s, and `setConfig` called `resetConfig()` (clearing `dispatchesReanimatedEvents`, `needsPointerData`, and bouncing `isEnabled`) before re-applying config. On iOS, `setConfig:` ran on the main thread but still cleared `_dispatchesReanimatedEvents` before `self.enabled` ran in `updateConfig:`.
- **Fix:** Dispatch Android config and relation updates onto the UI thread, configure handlers before registering them, synchronize relation maps, and apply dispatch flags directly without transiently clearing them or bouncing `enabled`/`manualActivation` on Android and iOS.
- **Rule:** Never mutate gesture handler config or relations off the Android UI thread, and never reset dispatch routing flags to `false` before applying incoming config.

## Closed editors stayed pinned because the Worklets UI runtime never ran Old-Gen GC

*In `patches/react-native-worklets@0.13.0.patch` (`WorkletsModule.kt`, `WorkletsModule.cpp`, `WorkletsModuleProxy.cpp`, `JSIWorkletsModuleProxy.cpp`) and `session/appSession.ts` ([#870](https://github.com/nverkhachoyan/tuck/issues/870)).*

- **Symptom:** On Android, repeated open → export → Home cycles left unmounted `EditorScreen` fibers, `Shareable`s, and ~1,000+ `NativeState` C++ objects alive across forced JS GCs and `TRIM_MEMORY_RUNNING_CRITICAL` / `TRIM_MEMORY_BACKGROUND`.
- **Cause:** `WorkletHermesRuntime` allocates too slowly per cycle for Hades to trigger an Old-Gen collection on its own, and `WorkletsModule.kt` registered no `ComponentCallbacks2` handler. Uncollected Old-Gen UI closures kept `std::shared_ptr<SerializableRemoteFunction>` alive, pinning JS callbacks as strong `(Custom)` GC roots in the main JS runtime. Even when React Native's `MemoryPressureRouter` ran a JS GC on `onTrimMemory`, it ran before any UI runtime GC could drop those roots.
- **Fix:** Patch `WorkletsModule.kt` to register `ComponentCallbacks2` (unregistering in `invalidate()`), filter to severe/background trim levels (`TRIM_MEMORY_RUNNING_CRITICAL`, `>= TRIM_MEMORY_BACKGROUND`, and `onLowMemory`), schedule `rt.instrumentation().collectGarbage(cause)` on each queued `WorkletRuntime`'s own thread/lock, and schedule a follow-up JS GC only after every worklet runtime finishes. Also expose `collectGarbageOnUI` and call it once idle after `appSession` closes a document (`platform/trimWorklets.ts`), freeing UI-held roots before OS pressure arrives (~15 ms on Pixel 3a while idle on Home).
- **Rule:** Cross-runtime GC must collect worklet runtimes before the main JS runtime, and never hold `RNRuntimeStatus`'s `shared_mutex` across `collectGarbage` (finalizers take the same `shared_lock`, which can deadlock with a waiting writer on Bionic).

## Reanimated `FadeIn*` layout animations stalled or mispositioned overlays on Android

*In `ui/overlays/FadePresence.tsx`, `editor/chrome/WideEditorLayout.tsx`, `editor/controls/ToolTray.tsx`, `editor/tools/LibraryOverlay.tsx`, and `editor/chrome/ToolsDock.tsx` ([#864](https://github.com/nverkhachoyan/tuck/issues/864)).*

- **Symptom:** On an Android 13 tablet in multi-window mode or during rotation/resize, opening the floating right inspector (`FadeInRight`) intermittently left it stuck at partial opacity (~3%–45%) with shifted `translateX`, or permanently locked at its pre-resize horizontal coordinate (±80 px, clipped off the window or floating in the middle of the stage) until closed and reopened.
- **Cause:** On Android push-model Fabric (`enableMountingCoordinatorPullModelAndroid == false`), React commits call `LayoutAnimationsProxy::pullTransaction` on the JS thread while Reanimated flushes layout animations on the UI thread, exposing two races in `react-native-reanimated@4.7.1`:
  1. When a JS-thread `pullTransaction` runs between UI-thread `_notifyAboutEnd` and `performOperations()`, `addOngoingAnimations()` returns early because `preserveMountedTags_()` rejects non-UI-thread calls, and `cleanupCompletedAnimations()` immediately reconciles from stale `animation.currentView` props (with `animation.opacity` already cleared on frame 0 by `progressLayoutAnimation`) and deletes `updateMap_[tag]` and `completedAnimations_[tag]`, discarding the final `{ opacity: 1, translateX: 0 }` frame forever.
  2. When a window resize commits an `Update` while `ENTERING` is still in `pendingLayoutAnimations_`, `updateEnteringAnimationTarget()` updates `start->after` and drops the `UpdateMutation` (leaving the native view at its old frame); `materializeLayoutAnimation()` then sets `currentView = after`, making subsequent `UpdateMutation`s carry identical old/new `layoutMetrics` so Fabric never calls `updateLayout`.
- **Fix:** Drive enter/exit opacity and slide transitions over the canvas with component-owned `FadePresence` (`useSharedValue` + `useAnimatedStyle` + `withTiming`), bypassing `LayoutAnimationsProxy` completely so `ReanimatedCommitHook` merges animated props into every commit and layout updates pass straight to Fabric.
- **Rule:** Never use Reanimated `entering`/`exiting` layout animations (`FadeIn*`/`FadeOut*`) for interactive overlays over the canvas; use `FadePresence`.
