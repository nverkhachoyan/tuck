# Gotchas

Non-obvious bugs in Tuck's own code (races, memory leaks, framework edge cases) and how to trace them. General platform and library quirks live in [platform-footguns.md](./platform-footguns.md). Add an entry here when finding the root cause took more than reading the code; before adding a prose rule, check whether a type or a test in `src/__tests__/invariants.test.ts` can prevent recurrence (keep the tracing recipe either way).

## A delayed free can belong to an earlier release

*In `editor/render/imageCache.ts`.*

- **Symptom:** On web, a second Cut tap threw `"Cannot pass deleted object as a pointer of type Image const*"` from CanvasKit with no app frames on the stack.
- **Cause:** `decodedImages` waits two animation frames after release (`afterSkiaDraws`) before freeing, since Skia can still replay the previous recording. Each release scheduled its own timer that only checked `refCount === 0`. When Cut read and released the old mask while the canvas still drew it, then the canvas switched to the new mask 25 ms later, the *first* release's timer fired 5 ms later, saw `refCount === 0`, and freed the mask before Skia redrew.
- **Fix:** Track a release counter per entry; a delayed free runs only if no newer release happened after it was scheduled.
- **Rule:** A deferred callback must verify it still belongs to the latest generation, not just inspect current state.

**How to trace freed Skia images on web:**
1. Reproduce in headless Chrome over CDP ([development.md](./development.md)) — hidden browser panes throttle to ~2 fps and distort frame-timed races.
2. Wrap `CanvasKit.Image.prototype.delete` to stamp a stack + timestamp on the object, and wrap a failing getter (e.g. `width`) to log both stacks when `isDeleted()` is true.
3. Log `acquire`/`release` with URI, ref count, stack, and `performance.now()`.

## An offscreen surface's dispose left its WebGL context alive

*In `editor/render/drawOffscreen.web.ts` ([#60](https://github.com/nverkhachoyan/tuck/issues/60)).*

- **Symptom:** In Chrome, GPU memory grew by ~0.7 GB per multi-photo project export and stayed high back on Home.
- **Cause:** `Skia.Surface.MakeOffscreen` creates a WebGL + Skia GPU context per surface on web, and `surface.dispose()` only deletes the surface. The context stayed registered with CanvasKit, retaining its drawing buffer (183 MB at 6000×4000) and all drawn textures.
- **Fix:** Create the offscreen surface on an `OffscreenCanvas` and tear down like Skia's web `<Canvas>` on unmount: abandon and delete the GPU context, lose the WebGL context, and unregister it from CanvasKit.
- **Rule:** On web, check whether a library's `dispose()` releases underlying WebGL contexts.

**How to trace WebGL/GPU leaks in Chrome:**
- Ignore OS GPU VRAM/GTT counters (drivers reclaim lazily). Use CDP `Tracing.start` with `disabled-by-default-memory-infra` → `Tracing.requestMemoryDump` (`levelOfDetail: "detailed"`) → `Tracing.end`. Inspect `webgl/offscreen_context_*` and `gpu/shared_images`.
- Note: CanvasKit's WASM heap (`HEAPU8.buffer.byteLength`) grows but never shrinks, and `gpu/transfer_memory` stays pooled — neither is a leak if it plateaus after the first pass.

## A live stroke's paths stayed in CanvasKit's heap

*In `editor/canvas/useFreeReplaced.ts` and `editor/render/strokePaths.ts`.*

- **Symptom:** Live strokes built new Skia paths/outlines every frame in a derived value, leaking CanvasKit WASM memory on web (where GC does not free `Path` or `PathBuilder`).
- **Cause:** Three separate leaks:
  1. `strokePath` called `PathBuilder.build()` (which copies) without disposing the builder.
  2. The Eraser's tracking path rebuilt every frame while *any* tool drew.
  3. Freeing paths from a reaction watching the derived value missed both the initial value (computed before the reaction subscribed) and the final value on unmount.
- **Fix:** Dispose the `PathBuilder` in `strokePath`, and record every object at creation time (`noted`) so `useFreeReplaced` frees all previous values on change and the remainder two frames after unmount (safe under Strict Mode remounts).
- **Rule:** Track disposable derived-value objects where they are created, not by watching changes from a reaction.

**How to trace leaked CanvasKit handles on web:**
- Inject via CDP `Page.addScriptToEvaluateOnNewDocument`: wrap `Object.create` to record each CanvasKit handle's internal `count` object (never retain the handle itself), constructor name, and stack trace (skip `Canvas`). Launch Chrome with `--js-flags=--expose-gc`, call `gc()` a few times, and inspect entries where `count.value > 0`.

## Keys never reached React inside a popover

*In `ui/overlays/Popover.web.tsx`.*

- **Symptom:** Arrow keys stopped working on sliders inside a web popover even though `onKeyDown` was attached.
- **Cause:** Popovers portal into `document.body`, which is where React attaches its delegated event listener. Calling `stopPropagation()` on the popover's own container blocked `keydown` before it reached `document.body`.
- **Fix:** Move the `keydown` blocker to `document.body` (registered after React's listener) and stop only events originating inside the popover layer.
- **Rule:** A native listener that stops propagation must sit at or above React's root/portal container, never between the target and React's root.

## A moved group snapped back for a frame on release

*In `editor/canvas/selection/liveTransform.ts`.*

- **Symptom:** On web, releasing a multi-layer drag snapped the layers back to their start position for one frame before jumping to the end. Single-layer drags did not.
- **Cause:** Group members drew in a `useDerivedValue` that combined React's document transform (from closure) with a shared live delta. On commit, `useLayoutEffect` reset the live delta to zero *before* Reanimated's passive `useEffect` refreshed the derived value's closure with the new document transforms.
- **Fix:** Write each member's updated document transform to `live.groupMembers` in the same layout-effect sync that resets the delta, and read both from shared values.
- **Rule:** Never mix React-closure values with shared values written in `useLayoutEffect` inside a `useDerivedValue`; move both halves to shared values and update them together.

## A joined stroke jumped for a frame on release

*In `editor/canvas/SceneLayer.tsx` and `editor/canvas/live/LiveRedaction.tsx` ([#474](https://github.com/nverkhachoyan/tuck/issues/474)).*

- **Symptom:** When a new Pen stroke joined the previous mark (`continuesMark` or `openedFromLayer`), the mark jumped opposite the direction the stroke grew its bounding box for one frame on pointer release, then snapped back. Standalone strokes did not.
- **Cause:** `addStroke` → `recenterDrawing` keeps the layer's `id` while shifting `layer.transform` by `+(centerX, centerY)` and shifting every stroke's points by `-(centerX, centerY)`. `<Canvas>` commits the updated `<Picture>` and queues Frame 1 inside `useLayoutEffect`, while `SceneLayer` stayed mounted and its `useDerivedValue` only updated its `layer.transform` closure in a passive `useEffect` — drawing the recentered picture at the previous transform for one frame.
- **Fix:** Initialize a fresh `makeMutable` synchronously from `layer.transform` whenever its coordinates change (`useLayerTransformList` in `SceneLayer.tsx`, and the committed picture mutable in `LiveFilteredStrokes`), driving live drags with `startMapper` and skipping writes when `live` moves an unrelated layer.
- **Rule:** Never drive a Skia prop that must stay atomic with a React-committed `<Picture>` from a long-lived `useDerivedValue` that closes over the React prop; either start a fresh mutable when that prop changes or key the leaf component.

## A second finger counted as a tap

*In `editor/canvas/input/useCanvasTap.ts` ([#271](https://github.com/nverkhachoyan/tuck/issues/271)).*

- **Symptom:** On web touch, adding a second finger mid-drag canceled the Select box as expected, but lifting that second finger also fired a canvas tap (clearing selection or toggling a layer).
- **Cause:** The first finger's drag failed the tap handler, which Gesture Handler's web orchestrator immediately reset mid-touch — zeroing its active-pointer count while finger 1 was still down. Finger 2 therefore arrived as `DOWN` (a fresh tap).
- **Fix:** Run a never-activating pan (`useLoneFinger`) alongside canvas gestures to record whether each pointer landed alone; `useCanvasTap` ignores taps from pointers that didn't land alone.
- **Rule:** A failed gesture resets mid-touch and loses track of pointers still down; track pointer counts in a gesture that stays alive until all fingers lift.

## A route chunk that failed once never loaded again

*In `patches/expo-router@58.1.0.patch` ([#245](https://github.com/nverkhachoyan/tuck/issues/245)).*

- **Symptom:** On web, if a project route's JS chunk failed to load, neither "Try again" nor reopening the project requested the chunk again until a full page reload.
- **Cause:** Expo Router's `getQualifiedRouteComponent` (`useScreens.js`) caches one `React.lazy` per route in a `WeakMap` for the life of the page, and `React.lazy` caches a rejected import forever. Resetting the error boundary re-rendered the same rejected lazy wrapper.
- **Fix:** Patch `useScreens.js` so mounting the route's error boundary replaces the cached entry with a fresh `React.lazy` (replacing inside `.catch` instead would infinite-loop as React retries on settlement).
- **Rule:** A `React.lazy` that outlives its error boundary must be replaced after failure; resetting the boundary alone does not retry the import.

## Text crashed Crop on iOS

*In `editor/layers/text/textLayerLayout.ts`.*

- **Symptom:** With a text layer, changing the crop's ratio once or twice killed the app on iOS, with no red screen and `malloc: pointer being freed was not allocated` in the log.
- **Cause:** react-native-skia's native `<Paragraph>` calls `layout()` on the shared paragraph each time it draws, and it draws on a pool of render threads. Two frames in flight, or two canvases showing one layer, laid out the same paragraph at once and freed the same lines twice.
- **Fix:** Lay the text out once on the JS thread, record it into an `SkPicture`, and draw that.
- **Rule:** Never give `<Paragraph>` a paragraph. Render threads may only share immutable Skia objects, such as pictures, images, and paths.

**How to trace native Skia crashes:** attach `lldb` to the simulator's process (`lldb -p <pid>`, `continue`), reproduce, then `bt all`: look for a second `RNSkia Render` thread inside the same object.

## A variable font made typing slow on web

*In `scripts/subset-fallback-fonts.mjs` ([#421](https://github.com/nverkhachoyan/tuck/issues/421)).*

- **Symptom:** Typing in a 120-character Japanese text layer took about 92 ms a key on web.
- **Cause:** CanvasKit lays out text in a variable font about twenty times slower than in a static one (18 ms against 1 ms a paragraph).
- **Fix:** Cut the fallback fonts to one weight. Typing dropped to 48 ms a key.
- **Rule:** Ship static fonts for anything CanvasKit lays out. It also can't draw SVG emoji glyphs, only COLR ones.

## Dictation stopped after the first word on Android

*In `TextKeyboardInput` (`editor/tools/text/TextEditing.tsx`).*

- **Symptom:** On Android, dictating into new text typed the first word, then the microphone turned off. Typing looked fine.
- **Cause:** Tool state reaches the workspace through `ActiveToolStore`, which publishes in a layout effect, so the input rendered once with the text from before the edit. React Native saw a `value` that differed from what was typed and sent the old text to the native field. For the first word that text was empty, which React Native sets with `setText(null)`, and Android restarts the keyboard for every `setText`.
- **Fix:** Hold the typed text in the input's own component until the controller catches up.
- **Rule:** A controlled `TextInput` needs its new `value` in the same commit as `onChangeText`. Don't feed it straight from a store that publishes in an effect.

**How to trace keyboard restarts:** `adb shell dumpsys input_method` lists each one with its time and reason (`APP_CALLED_RESTART_INPUT_API`). To see the caller, make the release build `debuggable`, attach `jdb`, and stop in `android.view.inputmethod.InputMethodManager.restartInput`.

## Asyncify ONNX Runtime blew up Safari's memory

*In `modules/image-analysis/src/web/onnxWorker.js` ([#411](https://github.com/nverkhachoyan/tuck/issues/411)).*

- **Symptom:** Running Heal strokes on a 12 MP photo in Safari 27.2 peaked at 3.7–4.8 GB (and over 11 GB when ending MobileSAM's worker between strokes), even though the models total under 60 MB.
- **Cause:** Two compounding costs. First, `ort.webgpu.bundle.min.mjs` uses `ort-wasm-simd-threaded.asyncify.wasm` (28.7 MB), whose Emscripten Asyncify control-flow rewrites bloat JavaScriptCore's WASM compiler (`WebKit Malloc` + `Untagged` reached ~1.5–2.2 GB across two workers). Second, running MobileSAM and MI-GAN in separate workers duplicated the WASM runtime, WebGPU device, and GPU buffer bucket pool (~0.5 GB extra even without Asyncify).
- **Fix:** Share one ONNX Runtime worker across MobileSAM, MI-GAN, and U²-Net-p, and load the JSPI build (`ort.jspi.bundle.min.mjs` + `ort-wasm-simd-threaded.jspi.wasm`, 17.9 MB) where `WebAssembly.Suspending` exists, falling back to JSEP (`ort.bundle.min.mjs` + `ort-wasm-simd-threaded.jsep.wasm`) rather than Asyncify.
- **Rule:** `src/__tests__/invariants.test.ts` blocks Asyncify/`ort.webgpu` ONNX builds, and keep WebGPU ONNX models in one shared worker.

**How to trace WebKit process memory on macOS:** Run `footprint -p <pid>` on `com.apple.WebKit.WebContent` and `com.apple.WebKit.GPU` (no sudo required for your own processes) to separate `Owned physical footprint (unmapped) (graphics)` (WebGPU/WebGL buffers) from `WebKit Malloc` (JSC/WASM compiler) and `WebAssembly Memory`.

## `SkFont.drawText` ignores letter spacing in worklet previews

*In `editor/render/liveText.ts`.*

- **Symptom:** Tracked text (`letterSpacing !== 0`) rendered without tracking during 60fps width-handle drags, then jumped to the tracked spacing on release when `SkParagraph` took over.
- **Cause:** `canvas.drawText` and `SkFont` do not apply `letterSpacing`.
- **Fix:** When `trackingPx !== 0`, resolve glyph IDs and advances (`font.getGlyphIDs`, `font.getGlyphWidths`), accumulate `x` offsets with `+ trackingPx` per glyph, and call `canvas.drawGlyphs`.
- **Rule:** Use `canvas.drawGlyphs` whenever drawing tracked text outside `SkParagraph`.

## `TextDockPanel` needs `minWidth: 0` inside `Dock`'s row wrapper

*In `editor/tools/text/TextDockPanel.tsx`.*

- **Symptom:** On web, horizontal `FadeRow` strips inside `TextDockPanel` pushed the dock wider than the viewport instead of scrolling.
- **Cause:** Inside `Dock`'s `flexDirection: "row"` container, `flex: 1` children default to `minWidth: "auto"` on RNW, so they expand to their intrinsic scroll content width rather than shrinking to the available slot.
- **Fix:** Set `minWidth: 0` on `TextDockPanel`'s `flex: 1` container and scroll wrappers.
- **Rule:** Any `flex: 1` child holding a horizontal scroll strip inside a row needs `minWidth: 0`.

## Uppercase text expansion shifts UTF-16 caret offsets

*In `editor/layers/text/text.ts` and `editor/layers/text/textLayerLayout.ts`.*

- **Symptom:** With `textCase: "uppercase"`, characters whose uppercase form expands in UTF-16 length (such as `"ß"` → `"SS"`) misaligned caret positions, selection rects, and hit-testing against `layer.text`.
- **Cause:** `SkParagraph` lays out the transformed display string, whose UTF-16 indices no longer match the stored source `layer.text`.
- **Fix:** Build a bidirectional `DisplayTextMap` (`toDisplay` / `toSource`) alongside the uppercased string and wrap `CaretLayout` (`wrapMappedCaretLayout`) so all caret, selection, and hit-test indices translate transparently.
- **Rule:** Never index a transformed display `SkParagraph` with raw source offsets; map both directions through `DisplayTextMap`.

## Worklet `function` declarations do not hoist in web bundles

*In `editor/render/shadowFilter.ts`.*

- **Symptom:** Calling a `"worklet"` helper declared below its caller worked in Jest/Node but threw a Temporal Dead Zone `ReferenceError` at runtime in the web bundle.
- **Cause:** Babel's worklet transform rewrites `"worklet"` `function` declarations into `const` bindings, removing JavaScript function hoisting.
- **Fix:** Declare shared helper worklets (`colorWithOpacity`, `makeDropShadowFilterRaw`) above every worklet that calls them.
- **Rule:** Always declare `"worklet"` helpers above their callers in the same file; `src/__tests__/invariants.test.ts` enforces this.

## Passive `useEffect` cleanups leak transient filters inside `drawOffscreen`

*In `editor/layers/image/ImageLayerView.tsx`.*

- **Symptom:** Exporting a project with a shadowed `ImageLayer` leaked `ImageFilter` handles in CanvasKit (`totalLiveHandles > 0`) even though the component disposed its filter in `useEffect` cleanup.
- **Cause:** `drawOffscreen` renders the scene synchronously via `drawAsPicture`; passive `useEffect` hooks and their cleanups are not guaranteed to flush before the offscreen pass tears down.
- **Fix:** Dispose transient render-time Skia filters in `useLayoutEffect` and register them with `holdUntilDrawn(filter)` so offscreen passes release them deterministically.
- **Rule:** Never rely on passive `useEffect` cleanup to dispose Skia objects allocated during render in components used by `DocumentRenderScene`; use `useLayoutEffect` + `holdUntilDrawn`.

## `FadeGroup` collapses React Fragments into a vertical stack

*In `ui/controls/FadeRow.tsx` and `ui/color/BackgroundPicker.tsx`.*

- **Symptom:** Wrapping a horizontal swatch list in `<>...</>` inside `FadeGroup` stacked every swatch vertically in one column instead of laying them out horizontally.
- **Cause:** `FadeGroup` iterates `Children.toArray(children)` and wraps each top-level child in a column-default `<MeasuredItem>` `View`; a React Fragment is treated as a single child.
- **Fix:** Pass a flat element array directly to `FadeGroup`.
- **Rule:** Never wrap siblings in a Fragment (`<>...</>`) inside `FadeGroup` or `BarSections`.

## `CropCanvas` gradients must track the live crop `box`, not viewport `visible`

*In `editor/tools/crop/CropCanvas.tsx` and `editor/document/background.ts`.*

- **Symptom:** Passing a `LinearGradientBackground` through `CanvasBackground` inside `CropCanvas` stretched the gradient across the full viewport instead of matching the committed canvas and offscreen export.
- **Cause:** `CropCanvas` passes viewport-sized `visible` bounds to `CanvasBackground` so its checkerboard cache doesn't rebuild during drags, whereas linear gradient endpoints depend on the canvas rectangle (`gradientEndpoints(angle, width, height)` using CSS Images Level 3 exact half-length `(abs(w * sin(a)) + abs(h * cos(a))) / 2`).
- **Fix:** Render `LinearGradientBackground` in `CropCanvas` via `AnimatedGradientBackground` evaluated directly over the live crop `box`.
- **Rule:** Any backdrop whose geometry depends on canvas dimensions (such as linear gradients) must evaluate against the live crop `box`, not the viewport-sized checkerboard bounds.

## `SkPath` is immutable in `react-native-skia@3.9.0` — set `FillType` on `SkPathBuilder`

*In `editor/layers/spotlight/SpotlightLayerView.tsx` ([#540](https://github.com/nverkhachoyan/tuck/issues/540)).*

- **Symptom:** Calling `path.setFillType(FillType.EvenOdd)` on a built `SkPath` failed typecheck and threw at runtime because `react-native-skia@3.9.0` exposes immutable `SkPath` instances.
- **Cause:** Path mutation methods (`setFillType`, `moveTo`, `addRect`, `addOval`, `addRRect`) live on `SkPathBuilder`, not on the built `SkPath` returned by `buildPath(builder)`.
- **Fix:** Call `builder.setFillType(FillType.EvenOdd)` on the `SkPathBuilder` immediately before `buildPath(builder)`.
- **Rule:** Configure fill type and geometry on `SkPathBuilder` before finalizing via `buildPath`.

## Worklet default parameters don't capture module constants on native Hermes

*In `editor/layers/loupe/loupe.ts` ([#543](https://github.com/nverkhachoyan/tuck/issues/543)).*

- **Symptom:** Drawing a `LoupeLayer` passed Jest and Web but crashed the native iOS UI thread with `Property 'LOUPE_SOURCE_DETACH_THRESHOLD' doesn't exist` inside `isLoupeSourceDetached(source, threshold = LOUPE_SOURCE_DETACH_THRESHOLD)`.
- **Cause:** `react-native-worklets`'s Babel transform captures free module-level identifiers referenced inside a `"worklet"` function body, but misses identifiers referenced in default parameter initializers on native Hermes.
- **Fix:** Accept an optional parameter (`threshold?: number`) and resolve the module constant inside the body (`const limit = threshold ?? LOUPE_SOURCE_DETACH_THRESHOLD`).
- **Rule:** Never reference module-level constants in a `"worklet"` function's default parameters; use an optional parameter with a `??` fallback inside the function body. `src/__tests__/invariants.test.ts` enforces this.

## Loading a font twice crashed Android at launch

*In `bundledAsset` (`platform/bundledAsset.ts`, [#561](https://github.com/nverkhachoyan/tuck/issues/561)).*

- **Symptom:** A fresh install on a Pixel 3a died at launch, about once in ten, with a native `SIGBUS` in `expo.modules.font.FontVariationAxes.findFvarTable`.
- **Cause:** In a native build `Asset.fromModule` returns a new `Asset` each call. `Font.loadAsync` and Skia each made one for the same font, so both downloaded to one cache path, and the second emptied the file while expo-font had it memory-mapped.
- **Fix:** `bundledAsset` keeps one `Asset` per file, so a second load joins the download already running.
- **Rule:** Get a bundled file with `bundledAsset`, not `Asset.fromModule`, when anything else might load the same file. `src/__tests__/invariants.test.ts` restricts `Asset.fromModule` to `platform/bundledAsset.ts`.

## The keyboard covered the Layers sheet

*In `LayersPanel` (`editor/chrome/layersPanel/LayersPanel.tsx`, [#561](https://github.com/nverkhachoyan/tuck/issues/561)).*

- **Symptom:** On a phone-width window, renaming a layer opened the keyboard over the whole sheet, so the name couldn't be seen while typing it.
- **Cause:** The sheet is pinned to the bottom of the window, and neither iOS nor edge-to-edge Android resizes the window for the keyboard.
- **Fix:** The sheet ends at the keyboard's top edge while it's up, and its list scrolls to the focused field.
- **Rule:** Give `useKeyboardOverlap` a view that doesn't move with the keyboard. Measuring the sheet itself would read no overlap once lifted, and drop it back. And measure what the keyboard covers, not a neighbor: the docked inspector used the stage's overlap, and lost its last 58 pt when the status bar moved in under the stage.

## Sliders in a sheet did nothing on Android

*In `Modal` (`ui/overlays/Modal.tsx`, [#561](https://github.com/nverkhachoyan/tuck/issues/561)).*

- **Symptom:** On Android, the Frame sheet's Corner radius and Border width sliders ignored drags and taps, and sheets couldn't be swiped closed. Buttons worked, and so did iOS and web.
- **Cause:** Android draws a React Native `Modal` in a window of its own, outside the app's `GestureHandlerRootView`, so no touch reached gesture-handler. Its usual "must be used as a descendant" error stayed quiet because React context does cross a modal.
- **Fix:** `ui/overlays/Modal` puts a root inside each modal, and every modal uses it.
- **Rule:** Never use React Native's `Modal` directly. `src/__tests__/invariants.test.ts` checks this.

## Android couldn't save a photo with a comma in its name

*In `withEncodedFileName` (`screens/export/exportEstimate.ts`, [#561](https://github.com/nverkhachoyan/tuck/issues/561)).*

- **Symptom:** On Android, Save to gallery failed with `Primary directory DCIM not allowed for content://media/external/file`. It hit every photo with its default name, such as `Photo · Dec 19, 6-25 PM`.
- **Cause:** expo-media-library gets a file's type from `MimeTypeMap.getFileExtensionFromUrl`, which gives up on a name with anything but ASCII letters, digits, and `._-()%`. With no type, Android files it as a document, and documents can't go in `DCIM`.
- **Fix:** Percent-encode the whole file name in the URI. The library decodes it again for the name shown in the gallery.
- **Rule:** Encode the name of a file that a user can name before giving its URI to a native library. `encodeURIComponent` alone still leaves `!'*~`.

## Large exports kept 250–300 MB of GPU memory alive on Android

*In `editor/render/drawOffscreen.ts`, `screens/export/useRenderedDocument.tsx`, and `patches/react-native-skia@3.9.0.patch` ([#565](https://github.com/nverkhachoyan/tuck/issues/565)).*

- **Symptom:** After exporting a 3750 × 4758 photo on a Pixel 3a and returning to Projects, `dumpsys meminfo` stayed at ~350–390 MB Graphics (~485–505 MB PSS) indefinitely, pushing subsequent exports into `lowmemorykiller`.
- **Cause:** Five compounding retentions:
  1. `react-native-skia`'s `drawAsImage` never disposes its `SkPicture`, offscreen `SkSurface`, or GPU snapshot `SkImage`, leaving them to GC.
  2. `previewOf` drew the full-resolution CPU raster export through `drawOffscreen`, uploading a 68 MB texture back to the GPU just to shrink it to ~550 × 700.
  3. `react-native-skia` only ran `trimThreadRecorders` on render-pool threads — never on the JS thread (which owns offscreen surfaces and upload recorders), Android's `PresentThread`, or the Graphite `Context` itself (whose 256 MB cache retained the ~70 MB `asyncRescaleAndReadPixels` staging buffer).
  4. Dawn's Vulkan `ResourceMemoryAllocator` queues freed `VkDeviceMemory` at the next pending command serial; while idle with no subsequent submit, `DeviceTick` and `ReduceMemoryUsage` cannot release those slabs until an empty `fQueue.Submit(0, nullptr)` advances the serial.
  5. `PlatformContext.java` did not handle Android's `ComponentCallbacks2.onTrimMemory` / `onLowMemory`.
- **Fix:** Dispose `picture`, `surface`, and `snapshot` deterministically in `drawOffscreen.ts`; downscale native export previews on a CPU `Skia.Surface.MakeRaster`; patch `react-native-skia` to trim the JS thread, `PresentThread`, render pool, Graphite `Context`, and Dawn (`Submit(0, nullptr)` + `DeviceTick` + `ReduceMemoryUsage`) after idle waves, readback completion/release, and Android memory-trim callbacks.
- **Rule:** `src/__tests__/invariants.test.ts` bans `drawAsImage`/`drawAsImageFromPicture`; never upload a raster image to the GPU just to downscale it, and when reclaiming Dawn Vulkan memory while idle, advance the command serial before calling `ReduceMemoryUsage`.

## Android canvas stayed blank after a refused GPU frame

*In `patches/react-native-skia@3.9.0.patch` (`FrameScheduler.java`, `SkiaView.java`, `RNSkWindowSurface.cpp`, `RNDawnContext.h`, [#566](https://github.com/nverkhachoyan/tuck/issues/566)).*

- **Symptom:** Under severe memory pressure on a Pixel 3a (Adreno 615), after `TRIM_MEMORY_RUNNING_CRITICAL` and two KGSL `IOCTL_KGSL_GPU_COMMAND` `errno 71` refusals, the editor canvas showed only a top strip and stayed blank while React Native controls kept working. Reopening the project fixed it without a device-loss log.
- **Cause:** Four missing error/recovery paths in `react-native-skia`:
  1. `FrameScheduler` sets `mFrameInWindow = true` on `TextureView` after every `PRESENTED` frame and blocks all subsequent presents forever until `onSurfaceTextureUpdated()` fires — if a frame is refused/dropped or HWUI skips drawing it, the view deadlocks until unmounted.
  2. `RNSkWindowSurface::presentRecordings` / `presentImage` ignored `SurfaceGetCurrentTextureStatus` (`Outdated`, `Lost`, `Error`, `SuccessSuboptimal`) and `_surface.Present()`'s `wgpu::Status`, never reconfiguring or recreating the swapchain and still returning `true` (`PRESENTED`).
  3. `DawnContext::insertRecordings` / `submitRecording` ignored `context->submit()`'s `bool` return value and never checked `isDeviceLost()` or escalated repeated submit/present failures when the driver wedged a queue without firing `DeviceLostCallback`.
  4. `DawnUtils::requestDevice`'s uncaptured error callback only logged `OutOfMemory` errors instead of reclaiming GPU caches.
- **Fix:** Arm a 250 ms consume-stall watchdog in `FrameScheduler` (cancelled on normal `onFrameConsumed`) that clears `mFrameInWindow`, invalidates the `TextureView`, and presents queued frames; handle every `SurfaceGetCurrentTextureStatus` and `Present()` / `submit()` failure in `RNSkWindowSurface` and `DawnContext` (reconfiguring, recreating the `wgpu::Surface` after flushing deferred deletions, checking `isDeviceLost()`, escalating persistent failures to `onDeviceLost`, and trimming GPU memory on `OutOfMemory`).
- **Rule:** Never return `PRESENTED` from a window surface without checking both `submit()` and `Present()`, and never let a single missed `TextureView` frame-consumed callback block future frames without a timeout.

## A sibling export hook read a disposed SkImage during a Scope transition

*In `screens/export/useRenderedDocument.tsx` ([#582](https://github.com/nverkhachoyan/tuck/issues/582)).*

- **Symptom:** On web, clicking `Selection only` in Export (which switches both `activeDocument` and `format` from JPEG to PNG in one click) crashed with `BindingError: Cannot pass deleted object as a pointer of type Image const*` inside `Image.width`.
- **Cause:** `useRenderedDocument` kept its prior `{ status: "ready", image }` state during the render where `document` changed, and disposed `image` in its `useEffect` cleanup. Because `format` changed in the same commit, sibling `useEncodedExport`'s `useEffect` ran immediately after `useRenderedDocument`'s cleanup in that same commit while still closing over the just-disposed `image`, calling `readyImage.width()`.
- **Fix:** Key `useRenderedDocument`'s stored entry by `(document, scale, attempt)` and synchronously derive `{ status: "rendering", previous }` during render whenever any key changes, so downstream hooks never observe a superseded `SkImage` in the commit that disposes it.
- **Rule:** Any hook that owns and disposes a CanvasKit handle in a `useEffect` cleanup must synchronously stop returning that handle on the render whose deps change — never wait for `setState` inside the effect to clear it.

## Editor shortcuts stole keys from a kit rename field

*In `editor/tools/kits/KitSheet.tsx` and `editor/EditorWorkspace.tsx`.*

- **Symptom:** On web, renaming a kit in the Kits popover lost typed characters to editor shortcuts (`P` opened the photo picker, `K` toggled Kits), and the field sometimes mounted unfocused despite `autoFocus`.
- **Cause:** The popover portals outside the editor's DOM subtree while global `useEditorShortcuts` stayed enabled, so single-key tool shortcuts fired for every keystroke; RNW `autoFocus` also fails to grab focus cleanly inside the portaled popover.
- **Fix:** Disable editor shortcuts while the Kits sheet is open (`!kitsOpen` in `useEditorShortcuts`'s `enabled`) and focus the rename `TextInput` explicitly from a `useEffect` after it renders.
- **Rule:** A text field in a portaled web popover must suppress global single-key shortcuts and focus itself from an effect rather than relying on `autoFocus`.

## An optional Skia path memo must stay above the opacity early return

*In `editor/layers/image/ImageLayerView.tsx`.*

- **Symptom:** Hiding or zero-opacity-guarding a shape-masked image could violate React's hook order or leak the mask's `SkPath` handle in CanvasKit on web.
- **Cause:** `maskPath` is built with `useMemo` and scheduled for disposal with `useLayoutEffect` + `holdUntilDrawn`, while `ImageLayerView` returns `null` early when `opacity <= 0`. Moving either hook below that guard makes it conditional.
- **Fix:** Compute `maskPath` and run its `useLayoutEffect` disposal before any early `return null` guard.
- **Rule:** Optional Skia handle memos and their `useLayoutEffect` + `holdUntilDrawn` registration must execute before every early return so hook order stays fixed and every built handle is disposed.
