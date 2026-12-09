# AGENTS.md

Read [docs/architecture.md](docs/architecture.md) before changing how the code is laid out, and [docs/development.md](docs/development.md) before building native code, running on a simulator, emulator, or device, or testing in the browser pane or headless Chrome. Detection (`modules/image-analysis`) has its own notes in [docs/on-device-detection.md](docs/on-device-detection.md); the design system is [DESIGN.md](DESIGN.md). [docs/GOTCHAS.md](docs/GOTCHAS.md) records bugs in the app's own code that took more than reading to find, with how each was found: read it when debugging a race or a freed Skia image, and add to it when such a bug is fixed.

## Learnings

### Expo and native APIs

- Skia can't decode HEIC, the iPhone's default capture format: re-encode picked photos to JPEG (`expo-image-manipulator`) before Skia sees them, or device photos silently fail to render.
- `expo-image-manipulator` (SDK 58) deprecated `manipulateAsync`: use `ImageManipulator.manipulate(uri)...renderAsync()` → `ImageRef.saveAsync(options)`. Check a package's own `.d.ts` rather than assume an old signature.
- `expo-media-library` (SDK 58): the classic top-level functions like `saveToLibraryAsync` type-check but throw. Save with `MediaLibrary.Asset.create(uri)`, after `requestPermissionsAsync(true, ["photo"])` (on iOS `Asset.create` never prompts).
- `expo-file-system` (SDK 58) has no web implementation (`File` and `Directory` are empty stubs), so anything stored with it needs a `.web.ts`. On native, `write`, `move`, and `copy` are async; `writeSync`, `moveSync`, and `copySync` are synchronous. Nothing flags an unawaited `write`, so a write followed by a move must await it.
- The app runs in a development build, not Expo Go. `ios/` and `android/` are generated: native configuration goes in `app.json` and config plugins.
- Android release builds shrink with R8 (Expo 58), and a library that ships no rules can break only there: ML Kit's vision libraries and ONNX Runtime did, kept in `modules/image-analysis/android/consumer-rules.pro`. After adding a native dependency, run what uses it in a Release build.
- Hermes has no `Array.prototype.toSorted` (it throws on iOS and Android, works on web). Sort a copy.
- `pnpm expo install` rewrites `app.json` with 2 spaces when it adds a plugin. Run `pnpm format` afterward.

### pnpm

- pnpm links only what a `package.json` lists, so importing a dependency's dependency fails (`@types/react` came through `@types/react-dom` under npm). List it, or resolve it from the package that owns it, as `copy-web-assets.mjs` and the docs' `vite.config.ts` find CanvasKit through Skia.
- pnpm refuses packages published less than a day ago (`minimumReleaseAge`), lockfile entries included: it picks an older match or fails. `pnpm <script>` reinstalls first when the install is stale. If the lockfile has a same-day release, wait a day or set `pnpm_config_minimum_release_age=0` in your shell; don't commit an exclusion.
- A dependency's install scripts run only once `allowBuilds` in `pnpm-workspace.yaml` allows them; set one to `false` to stop pnpm asking.
- After upgrading a dependency, start Metro with `--clear`: its file map keeps the old version's path, and it goes on bundling that version until then.
- The repo is a pnpm workspace: one `pnpm install` at the root installs the app, `docs/interactive`, and `packages/*`. Run a package's script with `pnpm --dir <path> <script>`.
- The workspace packages link React, React Native, and the native libraries they share with the app to the root's copies (`link:../../node_modules/…`), so upgrade those in the root only. Don't replace a link with a version: a second `react-native` in `pnpm-lock.yaml` bundles two copies, and iOS crashes at launch ("property is not writable", "Cannot read property 'ErrorBoundary' of undefined").

### Layout

- A container with `alignItems`/`justifyContent: "center"` collapses a `flex: 1` child's cross-axis size to 0. Don't wrap a Skia `<Canvas>` (or anything needing a real `onLayout` size) in one; let it stretch and center its own contents.
- `flex: 0` on web is CSS `0 1 0%`: the view starts at zero height and shrinks. To stop a view flexing, leave `flex` off and add `flex: 1` only where it should fill.
- A `flex: N` view in a column sized by its content collapses to zero on native but keeps its content's height on web. Give a view `flex` only where its parent has a size to share.
- The root `SafeAreaView` leaves out the bottom edge. Each screen or full-screen overlay pads its bottom content with `useSafeAreaInsets().bottom` added to its usual padding; don't escape a padded parent with a negative offset (the screen clips it).
- Give buttons real `hitSlop`: React Native's default is the raw layout box.

### Skia

- `useImage()` fails silently (a decode error resolves to `null`, and a failed read rejects unhandled without calling `onError`). Load image layers with `decodeImage` through the `decodedImages` cache (`editor/render/decodedImages.ts`).
- A hook holding an image from `decodedImages` must forget it in the same cleanup that releases it, or a URI that comes back hands Skia a freed image ("Cannot pass deleted object as a pointer of type Image const*" on web). Anything that keeps an image past its holder (an `SkPicture`) must be cached by the decoded image. A delayed free must start from the last release, not any earlier one (docs/GOTCHAS.md).
- A backdrop filter reads only the layer it's drawn in: inside a `Group layer`, a `Mask`, or anything else that saves a layer, it blurs nothing. The same goes for a blend mode, which blends onto that layer alone. Keep document layers drawn straight onto the canvas. A filter's sigma is mapped through the canvas transform, so document-unit blurs look the same at any zoom.
- Skia's web build throws for runtime-shader, matrix-transform, tile, and picture image filters. Build effects from blur, displacement map, shader, offset, and morphology filters. A displacement map samples nearest-neighbor from 8-bit offsets, and its shader draws in the canvas's color space: on a P3 canvas a red or green offset bleeds into other channels, and only gray passes unchanged.
- On a wide-gamut Apple display a `Canvas` defaults to Display P3, while offscreen renders are sRGB: a canvas that previews the document sets `colorSpace="srgb"`. A `ColorMatrix`'s last column is in 0–1 units, not 0–255.
- Skia 3.9's web renderer showed every `Canvas`'s sRGB values as Display P3 and ignored `colorSpace`, so the editor looked more saturated than its export on a P3 screen. `patches/react-native-skia@3.9.0.patch` honors `colorSpace="srgb"` on web (`src/` for Metro, `lib/module/` for the docs' Vite). On a Skia upgrade, carry the patch or check upstream fixed it: on web, a canvas pixel read with `getImageData(…, { colorSpace: "srgb" })` should match the export's.
- Skia 3.9's `LoadSkiaWeb` kept a rejected CanvasKit load for the life of the page, so "Try again" could never recover. The same patch makes it forget a load that fails. On a Skia upgrade, carry it or check upstream fixed it: block `/canvaskit.wasm`, load a project, unblock it, and press "Try again".
- CanvasKit's `readPixels` returns null for `Gray_8` from a GPU surface: read `RGBA_8888` and keep one channel. `Skia.Image.MakeRaster` with `Gray_8` does work on web.
- `readPixels`, `encodeToBytes`, `encodeToBase64`, and `makeRasterImage` return promises (Skia 3 reads back from the GPU off the calling thread). TypeScript flags most callers that don't await, but not one inside a template literal, which writes `[object Promise]` into a data URL.
- On web Skia's offscreen surfaces share one WebGL context for the page's life, and `drawAsImage` never disposes its surface, so each export's render target waits for garbage collection: draw offscreen with `drawOffscreen` (`editor/render/drawOffscreen.ts`), which reuses one surface and frees it and its context once idle. Don't give a Skia canvas that must keep up with quick changes a large `SkImage` something else will dispose.
- On web, CanvasKit decodes into its WebAssembly heap, which grows but never shrinks, so full-size photos drawn offscreen come from `offscreenPhotos` (`editor/render/offscreenPhotos.web.ts`): the browser decodes them and they upload straight to the GPU. Such an image draws only on a GPU surface, can't be read back, and uploads into whichever WebGL context is current when it's drawn.
- A `Group layer` saves a layer the size of whatever clip is current, the whole canvas by default, and costs that much each frame however small its content: 50 unbounded layers dropped web to 11 fps. Bound one with a clip on a `Group` around it (a Group saves its layer before its own `clip`), and on iOS skip a layer that isn't needed, since each still costs a render pass (`DrawingLayerView`).
- On web, garbage collection frees a dropped picture, image, shader, filter, path effect, text blob, font collection, or surface, but not a path, path builder, paint, font, paragraph, paragraph builder, or picture recorder: those stay in CanvasKit's heap until disposed. Free either kind at once where something owns it, since CanvasKit's heap growing doesn't set off a collection. A path or paragraph in a cache with no owner goes through `freeWhenCollected` (`editor/render/freeWhenCollected.ts`). One built every frame in a derived value (a live stroke's path, a redaction's filter or picture) is freed two frames after it's replaced (`useFreeReplaced` in `canvas/useFreeReplaced.ts`), never one from a cache. What a picture or filter is made from is freed as soon as it's made. One a view builds as it renders (a rounded-end outline, a box's filter) is freed from its effect's cleanup, with `holdUntilDrawn` (`editor/render/holdUntilDrawn.ts`).
- Give `beginRecording` explicit bounds: on web it defaults to a rect from (0, 0), culling anything left of or above the origin.
- Skia's recording drops a paintless saved layer (`Group layer`) around a single draw. A `<Picture>` alone in one is a single draw, so a clear or other blend recorded inside it reaches the canvas: save the layer inside the picture instead (`drawingPicture` in `editor/render/drawingPainter.ts`).
- A `Group`'s `opacity` doesn't fade a paragraph: fade through a layer, `<Group layer={<Paint opacity={…} />}>`.
- Skia paragraphs on web throw without a font provider: build every paragraph with `getFontProvider()` from `editor/render/fonts.ts`, inside the editor route's `LoadFonts` or after awaiting `loadFonts` (as `renderDocument` does).
- `getRectsForRange` gives an empty or whitespace-only line no box, so caret geometry measures a copy with a filler on each empty line (`caretText` in `packages/skia-text-input/`).
- On web, Skia can drop redraws asked for while its surface is being set up, so a scene driven only by shared values can stay blank. Mount the drawing once the view has a size, as `EditorCanvas` and `CropCanvas` do.
- On web, Skia binds to CanvasKit when its module is first evaluated, so anything importing Skia before CanvasKit loads gets a dead API that throws only when called. `index.web.ts` starts the router right away and preloads CanvasKit (`platform/skia.web.ts`) beside it; routes and helpers that draw (`projects/[id]`, `projects/[id]/export`, `appSession`'s `renderThumbnail`, `_layout.tsx`'s font preload) dynamically `import()` Skia or `@/editor` only after `loadSkia()` resolves (`platform/withSkia.tsx`), and `src/__tests__/imports.test.ts` checks that `index.web.ts` and `src/app/` never reach `react-native-skia` statically.

### Web and React Native Web

- The static export renders without hydration: server HTML differs from the client's (palette, icon font), so anything that differs between them is safe to render.
- `vercel.json`'s CSP allows only the site itself. Anything new the app loads or connects to, or a new inline script, needs it changed (`build:web` checks inline script hashes). Don't widen `connect-src`: it blocks MediaPipe's telemetry.
- A new dynamic route needs a rewrite in `vercel.json`, naming the page without `.html` (`/projects/[id]`), and a moved route needs a redirect there.
- The service worker's caches hold unhashed files in each version, so look in `CURRENT` before other versions (`caches.match` alone returns the oldest). To remove the worker, deploy a `sw.js` that unregisters itself; deleting the file leaves it running.
- Metro prefers a platform file only over one with the same extension (`.web.ts`, `.ts`, `.web.tsx`, `.tsx` in turn), so `foo.ts` silently beats `foo.web.tsx`: give both the same extension. A `.web` file can import only types from its counterpart, since the path resolves back to itself.
- React Native defines `window` on native too, without `addEventListener`: guard browser-only code with `Platform.OS === "web"`, not `typeof window`.
- React Native Web's `Alert.alert` and `AccessibilityInfo.announceForAccessibility` are no-ops: use `showAlert` and `Announcement` from `ui/overlays/`.
- React Native Web ignores `accessibilityState.expanded`, `checked`, and `selected`, and `accessibilityValue`: also set `aria-expanded`, `aria-checked`, or `aria-selected`, and use the `aria-value*` props for a value. It doesn't pass `inert` through either: set it on the element from a ref (on iOS, use `accessibilityViewIsModal`).
- `Pressable` fires `onPress` from the DOM `click`, which bubbles from any child, including a `TextInput`. Don't wrap an input in a tap-to-dismiss `Pressable`: put an `absoluteFill` `Pressable` behind it as a sibling and give the input `position: "relative"`.
- `Pressable` passes `hovered` to its `style` and `children` callbacks on web: read it with `interaction()` (`ui/interaction.ts`) and ease it with `webTransition`. For hover over a group, use `onPointerEnter`/`onPointerLeave` on a wrapper and count only `pointerType === "mouse"`.
- `Link asChild` hands its child a merged `style` array, so a `Pressable`'s style function never runs: style a view inside from the children callback.
- Reanimated renders an `Animated.View`'s style inline, which drops `pointerEvents: "box-none"`: put `box-none` on a plain `View` around it, keep that mounted, and toggle the animated child.
- A Reanimated `entering` animation inside a parent that's animating in (a `BottomSheet`) can land misplaced. For a small appear animation, drive a shared value from a mount effect (`ui/controls/Highlight.tsx`).
- A `BottomSheet` whose content is taller than its slot shrinks and fights its slide-in: size the content to fit in JavaScript.
- A closing screen opened again before navigation lets go can come back with its state after its effects were cleaned up. Don't trust state a cleanup freed until effects run again (`useRenderedDocument`).
- On web React focuses an `autoFocus` element while its events are off, so `onFocus` never runs: focus from a mount effect instead. The `TextInput` ref is the DOM `<textarea>` (`setSelectionRange`, not `setSelection`). On iOS, `selectTextOnFocus` ignores `autoFocus`: select in `onFocus` with `ref.setSelection(0, length)`. A selection set from code (`setSelection`) never reaches `onSelectionChange` on iOS: report it yourself (`HiddenTextInput` does).
- Web-only CSS values (`cursor: "nwse-resize"`) need an `as unknown as ViewStyle` cast, inside a `Platform.OS === "web"` branch. A later style's `undefined` doesn't clear an earlier value: leave the key off.
- For a gradient behind a view, use `gradientBackground` (`ui/color/gradient.ts`). Fade to a color at zero alpha, not `transparent`, which passes through gray.
- A vertical `ScrollView`'s `onLayout` width includes its scrollbar on web: measure a `View` inside it.
- React Native Web's `Image` `onLoad` has no `nativeEvent.source`: read sizes with `Image.getSize`.
- `ui/overlays/Popover` stops Escape in the window's capture phase; another window listener still runs and must honor `defaultPrevented`. Its `restoreFocus` runs from the unmount cleanup through a ref, since an effect listing the callback re-runs on each new identity.
- `Children.toArray` doesn't enter a component, and an `onLayout` x is relative to the parent, not the scrolled viewport (both matter in `FadeRow`).
- React Native Web runs `onLayout` from a `ResizeObserver`, so it fires when a view changes size, not when it only moves. To measure again a view that a sibling pushed along, remount it (a `key`).

### Gestures and worklets

- A pan with `minDistance: 0` (`usePanGesture`) activates at touch-down on web but only on movement on iOS, so a tap never reaches `onDeactivate` there. Commit from `onFinalize`, and cancel on a second finger yourself (`numberOfPointers`, `onTouchesDown`) rather than with `maxPointers`.
- Gesture Handler 3 hooks API (`useSimultaneousGestures`) automatically inlines and flattens nested same-type compositions, preserving gesture relations without manual leaf flattening.
- On web, Gesture Handler's `ScrollView` calls `onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER` from an effect, and the gesture object is new every render. Keep it only when `handlerTag` changes (`FlatLayerList`); passing `setState` re-renders forever. The native `ScrollView` already drops a repeat tag before it calls back.
- The worklets plugin turns a `"worklet"` function declaration into a constant, so it isn't hoisted: declare helpers above the worklets that use them, or the module throws as it loads.
- A worklet can only call worklets: a new helper called from UI-thread geometry needs the `"worklet"` directive too.
- `scheduleOnUI` on web runs a frame later, while a JS write to a shared value lands at once: call the worklet directly on web where that matters (`syncLiveTransform`). On native, a worklet that must read and write shared values atomically belongs in `scheduleOnUI`.
- Assigning a shared value, or capturing a value in a worklet, unpacks a fresh copy on the UI thread every time, whatever the JS side caches: 200 marks' strokes cost 4–5 ms per document change on an iPhone. Send big immutable data once behind a mutable (`shareOnce` in `canvas/selection/layerTargets.ts`), which the UI thread reads by reference.
- Worklets 0.13 caches each serialized worklet and object strongly, keyed by the original. A worklet that calls a component's callback (`scheduleOnRN(setZoom)`) holds it from native memory, and the callback reaches the worklet again through the React fiber, so neither runtime can collect the cycle: every closed editor stayed in memory. `patches/react-native-worklets@0.13.0.patch` caches those clones weakly. On a worklets upgrade, carry the patch or check upstream fixed it, and open and close a project several times measuring the heap (docs/development.md).

### Tooling

- Type-checks run TypeScript 7, but the root keeps `typescript` on 6, because TypeScript 7's package has no JavaScript API and Expo's CLI imports one. The root's `typecheck` runs `typescript7` (an alias for 7) and then each workspace package's `typecheck`; `docs/interactive` and `packages/skia-text-input` depend on 7 as `typescript`. Bump all three, and the version pinned for Zed's tsgo extension in `.zed/settings.json`, together. Drop the alias once Expo works with 7.
- Projects in the simulators, the emulator, and the local web app are test data: edit them freely while checking a change, and don't restore or report them.

## Conventions

- Keep imports flowing one way (`app` → `screens` → `editor`, with `photos/` and `projects/` beside the screens, and `ui/` and `platform/` beneath); docs/architecture.md lists the rules, and most aren't linted: read it before adding an import across folders, and update it when the structure changes.
- Keep `biome.json` small: formatting and the recommended lint rules, and add to it only when something can't be caught any other way. Nothing in `biome.json` checks imports. One Node test (`src/__tests__/imports.test.ts`) checks the boundaries that break silently or leak across domains: plain-TypeScript files in `document/` and `layers/` import no React, React Native, Skia, or Expo; `index.web.ts` and `src/app/` never reach `react-native-skia` statically; and `src/editor/canvas/` never imports `editorMode` or `tools/`.
- Only routes go in `src/app/`; screens live in `src/screens/` and don't import each other. In `document/` and `layers/`, a file is plain TypeScript unless it's a view (`.tsx`) or is listed in the import test's short list of exceptions (`textLayerLayout.ts`), and its `render/` and layer views never read its store.
- Everything about one layer type lives in `editor/layers/<type>/`: its file (`text.ts`), its edits (`textEdits.ts`), its view (`TextLayerView.tsx`), and helpers only it needs. Edits any layer takes go in `layers/layerEdits.ts`, and edits to the canvas in `document/documentEdits.ts`.
- Take colors from `colors` in `ui/theme.ts`, never literals that assume one palette (day or night is picked at launch and never switches while running). Draw over the photo in `colors.selection`; fade to a palette color with `fadeTo`.
- Take text sizes and weights from `typography`, corners from `radii`, and gaps from `space`; a one-off gap off the scale may stay literal. Literal font sizes only for Anton display text, font previews, and the text editor's 16px hidden input. Circles keep half their size as a radius.
- Name component files in PascalCase, other modules in camelCase. Prefer growing an existing file over adding a single-use one. Split out a component once it keeps state or effects of its own that the rest of the file doesn't read, and a module once its tests would need a separate setup.
- Default to no comment; prefer clearer names and smaller functions. Keep a comment only when the code can't be understood without it — a non-obvious invariant, security or correctness constraint, external bug workaround, or justified lint/type suppression — condensed to 1–2 lines. Delete narration, section banners, milestone tags, obvious parameter docs, and verbose docblocks on internal code.
- No compatibility shims or internal re-export barrels: update call sites directly to the defining module. Only `@/editor`, `@/editor/openDocument`, and `@/editor/core` are kept as domain entrypoints.
- Name the editor document `document`, not `doc`. The DOM lib's global `document` means a missing parameter still type-checks.
- Tests live in `__tests__/` beside what they test, in a file named for the source file it tests, start with `/// <reference types="node" />` (TypeScript 6 no longer includes `@types` packages by default), and import with an explicit `.ts` extension (Node's type stripping needs it). A tested module imports its dependencies by relative `.ts` path and nothing React-based (store slices import only types from `zustand`; tests use `createStore` from `zustand/vanilla`).
- A tool's hook (`useController`) takes what it works on through `ToolEnv`, the store, or a shared preference; its views read the frame around them (`wide`, the tray, the insets) from `tools/editorContext.ts`. The hook runs in `Editor`'s body, above the `EditorContext` provider, so it can't read the context.
- Outside `src/editor/`, import the editor only from `@/editor`, `@/editor/openDocument` (the store without Skia, for `session/` and screens that don't draw), or `@/editor/core` for plain TypeScript (`projects/`, `photos/`, and Node tests, by relative `.ts` path). `core.ts` re-exports only what code outside uses: add a name there when outside code needs it. Inside it, nothing but `tools/builtInSpecs.ts` and `tools/builtInTools.ts` imports a tool, and tools don't import each other.
- Renaming or retyping something a `docs/interactive` lesson covers, or changing the imports of `editor/render/` or the layer views, can break that build: update the lesson in the same change.

## Git Commits

- Use Conventional Commits format for commit messages, such as `feat: add text editing` or `fix: handle invalid image input`.
- Cut releases from a clean `main` with `pnpm release <version>` (use `--dry-run` to preview). Pushing the `v*.*.*` tag triggers `.github/workflows/release.yml`.

## Issues

- File an issue for what a change finds but leaves: a bug seen in passing, a check only a device can make, or a rough edge a plan's findings record. One issue per finding; search open issues first (`gh issue list --search`), and add to one that covers it.
- Write it with a template in `.github/ISSUE_TEMPLATE/` (Bug, Task, Idea), keeping its headings: `gh issue create --title … --body-file …`. The title says the problem or the job in plain words, in sentence case, with no prefix ("Remove BG's label wraps in the wide rail"). Give the PR, commit, or doc it came from.
- Labels: one type (`bug`, `task`, `enhancement`, `documentation`, `accessibility`), then `tool: <name>`, `platform: ios|android|web` where it's limited to one, and `needs device` for what only a simulator, emulator, or phone can check. Add a `tool:` label the first time a tool needs one.
- No attribution lines (co-author, "Generated with").
- When an issue takes over an entry in `docs/plans/`, replace the entry with a link to it.

## Code Checks

- After code changes, run `pnpm check` (formatting and lint; `pnpm format` fixes), `pnpm knip` (dead code and dependencies), `pnpm typecheck` (covers the root and workspace packages), and `pnpm test` when touching the editor's document or layer files, store slices, or other pure modules (covers `modules/` and workspace packages too). Run `pnpm build:web` after changing `.web` files, the entry files, or imports TypeScript doesn't check (assets, untyped imports): Metro catches an import that won't resolve. CI runs all five.

## Dev Servers and Ports

- **Port 8081 is the user's.** Their own Metro runs there (on the Mac or hal9000). Never kill, restart, or bind to whatever holds it, and never send it automated traffic: page reloads from headless Chrome run Expo Router's server render each time and have crashed it. `pnpm start`, `pnpm web`, and `expo start` default to 8081, so always pass `--port`. `expo run:ios --no-bundler` opens 8081 regardless, so reopen the dev client URL with your own port afterward.
- Start servers with `preview_start` and the configurations in `.claude/launch.json` (`web` 8082, `web-export` 8083, `docs` 5180, each moving up when taken). When something isn't covered there (a native Metro, a static server, headless Chrome), use a free port in the same ranges: 8082–8099 for Metro and static servers, 5180–5189 for Vite, 9333–9339 for Chrome's CDP. Run it with `run_in_background` and note its PID.
- Reuse before starting: check `preview_list`, then `lsof -nP -iTCP -sTCP:LISTEN`. Metro serves whatever checkout it was started in, so check a server's working directory (`lsof -a -p <pid> -d cwd`) before trusting it to show your edits. A server another session started belongs to that session: read from it, but don't stop or restart it.
- Stop only processes you started, by their server ID (`preview_stop`) or the PID you noted. Never `pkill node`, `killall`, `kill $(lsof -ti :<port>)`, or `kill-port`: they reach the user's Metro and other sessions' servers. If a port you want is taken, use the next one. When the user invokes `/lean-machine`, the session may also stop stray processes it didn't start, within that skill's limits.
- Tear down before you finish a task: stop each dev server, static server, and headless Chrome you started, and delete their scratchpad profiles. An idle Metro holds 1–2 GB, and leftover servers starve the 16 GB Mac until Metro runs out of memory. Leave a server running only when the user asks, and say which port it's on.
- A server left behind by an earlier session (its parent gone, `PPID` 1) that's on an agent port and matches a `launch.json` configuration or a scratchpad Chrome profile can be stopped. List anything else to the user instead of killing it.
