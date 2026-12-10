# Gotchas

Bugs in Tuck's own code that looked right and broke under timing or state nobody planned for, each with how it was found. How the platforms behave goes in AGENTS.md's learnings. Write one up here when the cause took more than reading the code to find, so the next search starts from it.

## A delayed free can belong to an earlier release

Fixed October 29, 2026, in `editor/render/imageCache.ts`.

* **Seen:** on web, Cut with Tap and Adds. A first tap selected an object; a second tap elsewhere threw "Cannot pass deleted object as a pointer of type Image const*" from CanvasKit, with a stack of only CanvasKit and Metro frames. It happened every time on a freshly loaded page and rarely on one that had been open a while.
* **Cause:** `decodedImages` frees an image two animation frames after its last user lets go (`afterSkiaDraws`), since a Skia canvas keeps drawing its previous recording for about a frame. Each release started its own wait, and the wait only checked that no one held the image when it ended. On the second tap Cut read the old mask to merge the new pick into it (`withMask`), and its release started a wait while the canvas still drew the mask. About 25 ms later the canvas moved to the new mask and let go. The first wait ended about 5 ms after that, found no users, and freed the mask before the canvas had redrawn.
* **Fix:** each entry counts its releases, and a wait frees the image only if no release came after the one that started it. The wait that frees always starts from the last user's release (the test "waits from the last release, not an earlier one that ends after it").
* **The rule:** a callback that runs later must check that it's still the latest, not only that the state looks right when it runs. A count of users can't say which release a wait belongs to.

How it was found, which works for any freed Skia image on web:

1. Reproduce in headless Chrome over CDP (see docs/development.md): the browser pane, hidden, runs about two frames a second, which changes every frame-timed race. Make the photo with an `OffscreenCanvas` and paste it on `window`, and load the page fresh before each run.
2. Find who freed the image and who drew it. Wrap `CanvasKit.Image.prototype.delete` to keep a stack and a time on the object, and `width` (any method the failing draw calls) to record, when `isDeleted()`, both stacks and both times. The draw came from the canvas's replay (`Player`'s `play`, from `drainUIQueue` and the Reanimated mapper) 0.4 ms after the cache's `dispose`, in the same frame.
3. Log the cache's `acquire` and `release` with the URI, the user count, a stack, and `performance.now()` on `globalThis`, temporarily. The timeline showed two releases and a free 5 ms after the second.

## "No handler for tag 1" after a tool's card opens on a wide window

Seen October 30, 2026, in the wide editor's tool card (`PanelViews.tsx`, `useEditorLayout.ts`). Not root-caused, and the constant reserve below did not remove it. Not checked again since the canvas moved to Gesture Handler 3's hooks. The card has since gone: Find and Adjust open in the right panel, whose width is fixed, so no tool changes the canvas's frame as it opens and this layout no longer reaches the path below.

* **Seen:** on web, in the Browser pane while it was hidden, opening Find or Adjust with the card left the canvas blank and raised "No handler for tag 1" from Gesture Handler's `setGestureHandlerConfig` (three frames, none of them React's), as soon as a screenshot made the pane draw again. A card that measured itself (`onLayout`, then `TrayHeight`, as the phone's tray does) failed nearly every time; one that reserves a constant height in the commit that opens the tool failed in about half the runs. Never seen with the pane drawing at full rate when Find opened, on the phone layout, or six open-and-close cycles in one session. The baseline without the card was clean in two runs.
* **Where to look:** the stack was the microtask `updateHandlers` queued in the legacy `GestureDetector`, which set config for each attached gesture's tag. `EditorCanvas` rebuilds its composed gesture whenever the frame or a tool's canvas input changes, and opening a tool changes both. The canvas now builds its gestures with Gesture Handler 3's hooks (`usePanGesture`, `useSimultaneousGestures`), so that microtask is no longer on this path; first check whether the error still happens.
* **Kept, until the card went:** a constant reserve under the canvas, so opening the tool made one frame change in its opening commit rather than a second one after the card measured itself.
* **To dig further:** log `createGestureHandler`, `dropGestureHandler`, and `setGestureHandlerConfig` with `performance.now()` and a stack in the package's `src` (a temporary edit; Metro loads `src`, its `react-native` field, not `lib/module`), open Find with the pane hidden, then draw it, and compare tag 1's order of calls. Re-check with the pane drawing, since a hidden one batches frames.

## An offscreen surface's dispose left its WebGL context alive

Fixed November 3, 2026, in `editor/render/drawOffscreen.web.ts` ([#60](https://github.com/nverkhachoyan/tuck/issues/60)).

* **Seen:** in Chrome, GPU memory back at the projects grew with each project opened, edited with five 24MP photos, and exported (1.0 GB, then 1.7 GB), and didn't fall while the tab stayed open.
* **Cause:** `drawOffscreen` made its shared surface with `Skia.Surface.MakeOffscreen`, which on web makes a WebGL context and a Skia GPU context for each surface. The surface's `dispose` deletes only the surface. The context stays registered with CanvasKit, so it's never collected, and keeps its drawing buffer (183 MB for a 6000×4000 export) and every texture drawn into it, including the export's photos. A new surface came after each 10-second idle and each growth, so each export and thumbnail left one behind, until Chrome dropped the oldest past 16.
* **Fix:** `drawOffscreen.web.ts` makes its own surface on an `OffscreenCanvas` and frees it as Skia's web canvas does when it unmounts: abandon and delete the GPU context, lose the WebGL context, and unregister it from CanvasKit.
* **The rule:** on web, a Skia object that wraps a WebGL context needs that context freed too. Check what a library's `dispose` actually frees before keeping one around.

How it was found:

1. The kernel's numbers (the GPU process's VRAM and GTT in `/proc/<pid>/fdinfo`) are no good for this. The driver keeps memory it has freed and gives it back late, so they stayed high after a reload and even on `about:blank`.
2. Chrome's memory-infra dump is reliable: over CDP on the browser target, `Tracing.start` with `disabled-by-default-memory-infra` and no triggers, then `Tracing.requestMemoryDump` with `levelOfDetail: "detailed"`, then `Tracing.end`. The renderer's `webgl/offscreen_context_*` entries list each live context and its drawing buffer, and the GPU process's `gpu/shared_images` shows what they share with it.
3. Load photos without the file picker with `DOM.setFileInputFiles` on the app's `input[type=file]` (it exists once "Open a photo" or "Add photo" has been clicked). Then click through with `element.click()`.
4. What stays after the fix and isn't a leak: CanvasKit's WASM heap (`CanvasKit.HEAPU8.buffer.byteLength`), which WebAssembly can grow but never shrink, held the export's peak until the tab reloads (lowered in [#74](https://github.com/nverkhachoyan/tuck/issues/74)), and Chrome's transfer memory for uploads (`gpu/transfer_memory`) stays as a pool. Neither grows after the first pass.

## A live stroke's paths stayed in CanvasKit's heap

Fixed November 23, 2026, in `canvas/useFreeReplaced.ts` and `strokePath` (`editor/render/strokePaths.ts`).

* **Seen:** on web, reading the code for rounded ends: a live stroke built a new path, and now an outline, in a derived value every frame, and nothing freed them. On web only `dispose` frees a path, and CanvasKit's heap never shrinks.
* **Causes:** three, found one after another.
  * `strokePath` built its path with `PathBuilder.build()`, which copies, and never freed the builder: one leaked per call, for every stroke, live or settled.
  * The Eraser's tracking path is rebuilt every frame while any tool draws, not only the Eraser.
  * A first fix freed each path a reaction saw replaced, and two paths per stroke still stayed. A derived value computes its first path before the reaction starts watching, and a view's last path is never replaced. Neither reaches the reaction.
* **Fix:** `strokePath` frees its builder. A derived value notes each object it builds (`noted`), and `useFreeReplaced` frees all but the current ones as they change, and the rest two frames after the view unmounts, unless it mounted again (strict mode).
* **The rule:** to free what a derived value builds, record it where it's built. Watching the value misses its first result and its last.

How it was found, which works for any Skia object on web:

1. Before CanvasKit loads (`Page.addScriptToEvaluateOnNewDocument`), wrap `Object.create`. CanvasKit makes each handle with it, passing a prototype that has `isDeleted` and one property whose value holds a `count` object. Keep the `count`, with `prototype.constructor.name` and `new Error().stack`, and never the handle, which would keep it alive. `count.value` reaches 0 when the object is freed, by `delete` or by CanvasKit's own finalizer, which a wrapped `delete` can't see. Start Chrome with `--js-flags=--expose-gc`, and call `gc()` a few times, a timeout apart, before counting. Leave out `Canvas`, which never owns what it wraps.
2. Draw with synthetic `PointerEvent`s on the canvas element. `setPointerCapture` throws for an untrusted pointer, so wrap it in a `try` first. A hidden Browser pane runs about two frames a second, so count leftovers per stroke, not per frame: the fix left one of each tag however many strokes were drawn.

## Keys never reached React inside a popover

Fixed November 23, 2026, in `ui/overlays/Popover.web.tsx`.

* **Seen:** on web, the pen's Opacity slider, in a popover, didn't step with the arrow keys, though its `onKeyDown` was on the element. Calling the handler from the element's React props worked.
* **Cause:** the popover is portaled into `document.body`, and React listens for its events there. To keep keys from the window's shortcuts, the popover stopped `keydown` on its own layer, which sits between the control and the body, so React's listener never ran: no React key handler inside a popover saw a key.
* **Fix:** the stop moved to `document.body`, added after React's listener there, and stops only keys from inside the layer.
* **The rule:** a native listener that stops an event must sit at or above the element React listens on (the root, or a portal's container), never between it and the target.

## A moved group snapped back for a frame on release

Fixed November 24, 2026, in `editor/canvas/selection/liveTransform.ts`.

* **Seen:** on web, dragging a selection of several drawings with the mouse and letting go: the drawings jumped back to where the drag started, then to where it ended. One selected layer didn't do it.
* **Cause:** a group member draws as its document transform moved by the live group change (`liveTransformOf`), in a `useDerivedValue` whose closure holds the document transform. On release the commit lands, and `EditorCanvas`'s layout effect syncs the live values, resetting the change to nothing. That write re-ran each member's old mapper, which still held the transform from before the commit, so it drew the old place. Reanimated restarts a derived value's mapper with new dependencies only in a passive `useEffect` (`useDerivedValueCommon.ts`), after the layout effect, and that restart drew the new place. A single layer reads the live values whole and never uses its closure's transform, so it didn't jump.
* **Fix:** the sync writes the members' document transforms to `live.groupMembers` in the same step that resets the change, and `liveTransformOf` moves a member from those, not from its closure.
* **The rule:** a `useDerivedValue` that mixes a value from React (through its closure) with shared values that a layout effect writes sees the new shared values before the new closure. Put both halves on the UI thread and write them together.

## A second finger counted as a tap

Fixed December 8, 2026, in `editor/canvas/input/useCanvasTap.ts` ([#271](https://github.com/nverkhachoyan/tuck/issues/271)).

* **Seen:** on web with touch, dragging a Select box and tapping a second finger canceled the box, but the second finger also counted as a tap: it cleared the selection on empty canvas and added or removed a layer under it. The same tap put Adjust down, and a plain two-finger tap undid and also cleared the selection. A second finger held past half a second or dragged didn't do it.
* **Cause:** the first finger's drag failed the tap, and Gesture Handler's web orchestrator then reset it (`cleanupFinishedHandlers` → `reset` → `resetManager`), zeroing the tap's count of fingers down while one still was. The second finger reached it as a first touch-down (`DOWN`, not `ADDITIONAL_POINTER_DOWN`), so the tap began again and fired when it lifted. A second finger that lands before the tap fails is counted, and the tap fires anyway once all fingers lift.
* **Fix:** a pan that never activates (`useLoneFinger`) runs beside the canvas's gestures and notes whether each finger landed alone. Being unfinished, it isn't reset until the last finger lifts. `useCanvasTap`, which every canvas tap goes through, drops a tap whose fingers didn't land alone.
* **The rule:** a gesture that finishes is reset at once, mid-touch, and forgets the fingers still down. Ask a gesture that's still running how many there are.

How it was found: reading `TapGestureHandler.ts` (it begins only on `EventTypes.DOWN`) didn't explain it until `GestureHandlerOrchestrator`'s cleanup showed the reset reached the event manager. Reproduced in headless Chrome at 390 wide with `Input.dispatchTouchEvent` (two touch points, the second added mid-drag), checking the "N selected" status after each case.

## A route chunk that failed once never loaded again

Fixed December 9, 2026, in `patches/expo-router@58.0.32.patch` ([#245](https://github.com/nverkhachoyan/tuck/issues/245)).

* **Seen:** on web, with the project route's own chunk (`index-….js`) blocked, opening a project from Home showed "Loading module … failed". After unblocking it, "Try again" and reopening the project from Home both showed the same error, with no new request for the chunk. Only a page reload recovered. A blocked `EditorScreen` or CanvasKit load did recover.
* **Cause:** Expo Router's `getQualifiedRouteComponent` (`useScreens.js`) makes one `React.lazy` per route and caches it in a `WeakMap` keyed by the route node for the life of the page. `React.lazy` keeps a rejected import forever and rethrows it on every render, so its loader never runs again.
* **Why not the obvious places:** Expo's chunk loader (`loadBundleAsync` in `expo/src/async-require/`) already forgets a failed chunk: `EditorScreen` recovers because `withSkia` drops its own failed promise on "Try again" and calls `import()` again, which requests the chunk afresh. The error boundary (`_layout.tsx`'s `ErrorBoundary`, Expo Router's `Try`) does reset and re-render its children; the rejection sits a level below, in the lazy component it re-renders.
* **Fix:** the patch names the route's loader and wraps the route's error boundary so that, when it mounts, it swaps in a fresh `React.lazy` with that loader. Retrying, or remounting the route, imports again. Swapping when the import rejects instead would retry in a loop, since React re-renders a suspended component as soon as its promise settles.
* **The rule:** a `React.lazy` that lives longer than the tree rendering it needs replacing after a failure; resetting the boundary above it isn't enough.

How it was found: the network log showed no request on retry, so the rejection was cached above the chunk loader. Of the places that hold a route's import, only the lazy component in `useScreens.js` is never rebuilt.
