# AGENTS.md

Read before changing related areas:
- [docs/start-here.md](docs/start-here.md) — onboarding map, entry points, core commands, and full doc index
- [docs/architecture.md](docs/architecture.md) — layout, module boundaries, extension checklists, glossary
- [docs/editor-traces.md](docs/editor-traces.md) — end-to-end Pen stroke and Cut apply walkthroughs across the editor stack
- [docs/development.md](docs/development.md) — native builds, simulators/devices, web/CDP testing, patches, releases
- [docs/on-device-detection.md](docs/on-device-detection.md) — `modules/image-analysis/`
- [DESIGN.md](DESIGN.md) — palette, typography, layout rules
- [docs/GOTCHAS.md](docs/GOTCHAS.md) — past timing/memory/Skia bugs and how to trace them (add new ones when fixed)

Paths below are relative to `apps/tuck/` (`src/`, `modules/`, `app.json`) unless naming repo-root paths (`apps/docs/`, `docs/`, `packages/`, `patches/`, `vercel.json`).

## Checks & Git

- **CI checks** (`.github/workflows/checks.yml`):
  - `pnpm check` (Biome format/lint; `pnpm format` fixes)
  - `pnpm knip` (dead code and unused deps)
  - `pnpm typecheck` (TS 7 across app and workspace packages)
  - `pnpm test` (Jest for the app, Node for `packages/`)
  - `pnpm --dir packages/skia-text-input build`
  - `pnpm --dir apps/docs build` (required when touching `editor/` APIs or imports quoted/used by lessons)
  - `pnpm build:web` (required after changing `.web` files, entry files, assets, or untyped imports)
- **Commits**: Conventional Commits (`feat: …`, `fix: …`, `refactor: …`). No co-author or "Generated with" attribution lines.
- **Releases**: Run `pnpm release <version>` (`--dry-run` to preview) from clean `main`. Pushing `v*.*.*` deploys `tuck.tools`; merging to `main` deploys only `staging.tuck.tools`.
- **Issues**: File one issue per leftover bug/device check using `.github/ISSUE_TEMPLATE/` headings (search open issues first). Sentence-case title with no prefix; add type label (`bug`, `task`, `enhancement`, `documentation`, `accessibility`) plus `tool: <name>`, `platform: …`, and `needs device` as applicable.

## Conventions

- **Import direction**: `app` → `screens` → `session` → `editor` / `projects` (with `photos/` beside them, `ui/` and `platform/` beneath). Most rules are convention ([docs/architecture.md](docs/architecture.md)); `src/__tests__/imports.test.ts` enforces plain-TS files in `document/`/`layers/`, no static Skia from `index.web.ts`/`src/app/`, no `editorMode`/`tools/` in `canvas/`, no `chrome/` in `tools/` or `controls/`, and no tool importing another (except `cut/` → `fill/`). Keep `biome.json` minimal with no import rules.
- **Editor entrypoints**: Outside `src/editor/`, import only `@/editor`, `@/editor/openDocument` (store without Skia), or `@/editor/core` (plain TS). No other internal barrels or compatibility shims; update call sites directly.
- **Layer & tool layout**: Routes only in `src/app/`; screens in `src/screens/` never import each other. Each layer type lives in `editor/layers/<type>/` (plain TS except `.tsx` views and `textLayerLayout.ts`); `render/` and layer views never read the store. Shared layer edits go in `layers/layerEdits.ts`, canvas edits in `document/documentEdits.ts`. Tools live in `editor/tools/<name>/` and never import each other, except that Cut fills its selection with `fill/` (one way: `fill/` never imports `cut/`); explicit wiring lives in `toolSpecs.ts`, `activeTool.tsx`, `useEditorTools.ts`, `useToolVariants.ts`, `chrome/PanelViews.tsx`, and `chrome/PropertiesPanel.tsx`. Active tool hooks run in `<ActiveToolSession>` above `EditorContext` (takes `ToolEnv`, store, preferences); only tool views and Properties sections read `tools/editorContext.ts`. Prefer explicit typed unions/switches, positive ownership routers (e.g. `canvas/input/dragRouter.ts`), and single-source registries (`STROKE_BEHAVIORS` / `STROKE_RENDERERS`) over type-erased plugin abstractions or inverted boolean flags.
- **Theme tokens**: Take colors from `colors` (`ui/theme.ts`), text from `typography`, radii from `radii`, and spacing from `space` (one-off gaps may stay literal). Never hardcode palette-specific colors (day/night is chosen at launch). Draw over photos in `colors.selection`; fade with `fadeTo`. Literal font sizes only for Anton display text, font previews, and the hidden 16px text input.
- **Naming & files**: PascalCase components, camelCase modules. Split files along cohesive responsibilities (separate platform layouts, pure routing/state logic, registries) rather than braiding unrelated concerns into one file, while avoiding trivial pass-through wrappers. Prefer clear, non-overloaded domain names over compressed shorthand (e.g. `openedFromLayerId`, `hasUnappliedWork`, `activeChromePanel` instead of `on`, `holds`, `panel`). Always name the editor document `document`, never `doc` (global DOM `document` hides missing params).
- **Tests**: Put in `__tests__/` beside the source file. Import without file extensions, as everywhere in the app. The app's run in Jest (`jest-expo`) and can load hooks, components, `@/` paths, and Skia on CanvasKit; native modules are stubbed in `jest/setup.js`. They load the iOS files, so `.web` variants, gestures, UI-thread worklets, and GPU drawing still need Chrome or a device. Import `describe`, `test`, and `jest` from `@jest/globals`, and start a file that uses Node modules with `/// <reference types="node" />`. `packages/skia-text-input` runs on `node --test`: its files import with `.ts` extensions, and tested ones stay free of React Native.
- **Code comments**: Default to no comment. Comment non-obvious *why* (invariants, gotchas, cross-file sync obligations, workarounds, units/ranges) adjacent to the line it governs, or add a brief contract comment at a key module boundary (priority order, lifecycle, ownership). Never narrate code, restate types/names, or narrate the diff ("fixed X", "removed fallback"). Comments must stand alone without links; never cite temporary plan docs or section numbers (stable `docs/*.md` paths or issue links are fine as trailing breadcrumbs). Use the `comment-cleanup` skill for cleanup passes.

## Platform & Library Footguns

### Expo & Native
- **HEIC**: Skia can't decode HEIC; re-encode picked photos to JPEG via `expo-image-manipulator`.
- **SDK 58 APIs**: Check `.d.ts` before assuming old signatures. `expo-image-manipulator`: use `ImageManipulator.manipulate(uri)…renderAsync()` → `ImageRef.saveAsync()`. `expo-media-library`: use `MediaLibrary.Asset.create(uri)` after `requestPermissionsAsync(true, ["photo"])` (`saveToLibraryAsync` throws). `expo-file-system`: no web impl (add `.web.ts`); native `write`/`move`/`copy` are async (`*Sync` are sync) — always `await write` before `move`.
- **Native config**: Dev build only (no Expo Go). `ios/` and `android/` are generated — edit `app.json` and config plugins. After `pnpm expo install`, run `pnpm format`.
- **Android R8**: Release builds shrink with R8 (`modules/image-analysis/android/consumer-rules.pro`). Test any new native dependency in a Release build.
- **Hermes**: No `Array.prototype.toSorted` — sort a copy.

### pnpm & Tooling
- **Workspace links**: Run `pnpm install` at root. Shared deps in `apps/docs` and `packages/` use `link:` to `apps/tuck/node_modules/…` — never replace with a version or `catalog:` (duplicate RN/native copies crash iOS at launch; see [docs/development.md](docs/development.md)).
- **Strict deps & builds**: List every direct import (or resolve from its owning package). Install scripts need `allowBuilds` in `pnpm-workspace.yaml`. Same-day packages hit `minimumReleaseAge`; override in shell with `pnpm_config_minimum_release_age=0` (never commit exclusions). After upgrading deps, start Metro with `--clear`.
- **TypeScript 7 / 6**: Root `typescript` is TS 7 (`pnpm typecheck`, `apps/docs`, `packages/skia-text-input`, `.zed/settings.json`, `.vscode/settings.json`); `apps/tuck` stays on TS 6 until Expo CLI drops the JS API requirement.
- **Test data**: Projects in simulators, emulators, and local web storage are disposable test data; don't restore or report edits to them.

### Layout
- **Flex traps**: `alignItems`/`justifyContent: "center"` collapses a `flex: 1` child's cross-axis to 0 (never wrap Skia `<Canvas>`). Avoid `flex: 0` (shrinks to 0 on web). Only use `flex: N` when the parent has a constrained size.
- **Safe areas & hit targets**: Root `SafeAreaView` excludes the bottom edge — add `useSafeAreaInsets().bottom` to bottom padding on each screen/overlay (no negative offsets). Add `hitSlop` to small buttons.

### Skia
- **Image loading & cache**: Never use `useImage()` (fails silently); use `decodeImage` / `decodedImages` (`editor/render/decodedImages.ts`). Forget a held image in the same cleanup that releases it, cache `SkPicture`s by decoded image, and gate delayed frees by release generation ([docs/GOTCHAS.md](docs/GOTCHAS.md)).
- **Layers & filters**: Draw document layers straight onto the canvas (backdrop filters and blend modes only read the current saved layer). Bound any `Group layer` with an outer `Group` clip (a `Group` saves its layer before its own `clip`), and skip unnecessary layers on iOS. `Group` `opacity` doesn't fade paragraphs — use `<Group layer={<Paint opacity={…} />}>`. Skia drops a paintless `Group layer` around a single `<Picture>` — save the layer inside the picture.
- **Web filter limits**: Skia web throws on runtime-shader, matrix-transform, tile, and picture image filters — stick to blur, displacement map, shader, offset, and morphology. `beginRecording` needs explicit bounds (web defaults to `(0, 0)`).
- **Color space**: Preview canvases must set `colorSpace="srgb"` (iOS defaults to Display P3; offscreen is sRGB). `ColorMatrix` offset column is `0–1`, not `0–255`.
- **Async readbacks & Gray_8**: `readPixels`, `encodeToBytes`, `encodeToBase64`, and `makeRasterImage` return Promises — always `await` (watch template literals). CanvasKit `readPixels` returns `null` for `Gray_8` on GPU surfaces — read `RGBA_8888` and keep one channel (`MakeRaster` with `Gray_8` works).
- **Offscreen & web memory**: Use `drawOffscreen` (`editor/render/drawOffscreen.ts`) so web reuses and frees its WebGL context (restoring `<Canvas>`'s shared WebGL context afterward), `offscreenPhotos` for offscreen photos, and `canvasPhotos` for interactive canvas photos on web (`editor/render/photoCaches.web.ts`; both browser-decoded, GPU-only, non-readable) to avoid growing CanvasKit's WASM heap. Don't pass a rapidly disposed `SkImage` to an interactive `<Canvas>`. On web, GC doesn't free paths, path builders, paints, fonts, paragraphs, paragraph builders, or picture recorders: dispose owned ones immediately, use `freeWhenCollected` for caches, `useFreeReplaced` for per-frame derived values (never cached items), and `holdUntilDrawn` for render-built objects (`editor/render/skiaMemory.ts`). Call `ParagraphBuilder.dispose?.()` (missing at runtime on native).
- **Text & web startup**: Web paragraphs need `getFontProvider()` (inside `LoadFonts` or after `loadLayerFonts()`). CanvasKit has no system fonts: other languages and emoji load on demand through `fallbackFonts` (`editor/render/`), and what a text draws can change when they arrive. Measure empty lines via `caretText` filler (`packages/skia-text-input/`). Mount web Skia scenes only after `onLayout` has non-zero size. Never statically import `react-native-skia` from `index.web.ts` or `src/app/`; load through `loadSkia()` / `withSkia`.

### Web & React Native Web
- **Static export & Vercel**: Runs with `__EXPO_ROUTER_HYDRATE__ = false`. `vercel.json` CSP is self-only (`build:web` verifies inline script hashes); never widen `connect-src` (blocks MediaPipe telemetry). Add rewrites (without `.html`) for new dynamic routes.
- **Service worker**: Check `CURRENT` cache before older caches; to remove SW, deploy a self-unregistering `sw.js`.
- **Platform files**: Keep identical extensions (`.web.ts` beside `.ts`, `.web.tsx` beside `.tsx`); `.web` files can only import types from their counterpart. Guard browser APIs with `Platform.OS === "web"`, not `typeof window`.
- **RNW gaps**: Use `showAlert` and `Announcement` (`ui/overlays/`). Pair `accessibilityState`/`accessibilityValue` with `aria-*` props; set `inert` via DOM ref (iOS: `accessibilityViewIsModal`). `Image` `onLoad` lacks `nativeEvent.source` (use `Image.getSize`). Vertical `ScrollView` `onLayout` includes scrollbar (measure an inner `View`). `onLayout` uses `ResizeObserver` (remount with `key` to remeasure moved views).
- **Events & focus**: Don't wrap a `TextInput` in a tap-to-dismiss `Pressable` (DOM clicks bubble) — use an `absoluteFill` sibling behind it. On web, `autoFocus` skips `onFocus` (focus in a mount effect; ref is DOM `<textarea>` with `setSelectionRange`). On iOS, `selectTextOnFocus` ignores `autoFocus` (call `setSelection` in `onFocus`) and programmatic `setSelection` skips `onSelectionChange`. `Popover` stops Escape in capture phase (honor `defaultPrevented`) and restores focus via ref on unmount.
- **Hover, styles & animations**: Read web hover with `interaction()` + `webTransition` (under `Link asChild`, style via children callback), or wrapper `onPointerEnter`/`onPointerLeave` filtering `pointerType === "mouse"`. Cast web CSS (`cursor`) via `as unknown as ViewStyle` inside `Platform.OS === "web"`; omit keys instead of setting `undefined`. Use `gradientBackground` fading to zero-alpha color, not `transparent`. Put `pointerEvents="box-none"` on a plain wrapper around `Animated.View`. Avoid Reanimated `entering` animations inside an animating `BottomSheet`, and size sheet content in JS. Don't trust cleanup-freed state on a screen reopened mid-close.

### Gestures & Worklets
- **Pan & tap**: `usePanGesture` with `minDistance: 0` activates at touch-down on web but only on move on iOS — commit in `onFinalize` and cancel on multi-touch manually (`numberOfPointers`, `onTouchesDown`) instead of `maxPointers`.
- **RNGH ScrollView on web**: `onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER` emits a new object every render — update state only when `handlerTag` changes.
- **Worklets**: Worklet function declarations aren't hoisted — declare helpers above callers; worklets can only call worklets. `scheduleOnUI` is next-frame on web (call directly when sync order matters; use `scheduleOnUI` on native for atomic read/write). Wrap large immutable data with `shareOnce` (`canvas/selection/layerTargets.ts`) to avoid per-update UI-thread copies.

### Active Patches
Check whether upstream fixed these on upgrades (verification steps in [docs/development.md](docs/development.md)):
- `patches/react-native-skia@3.9.0.patch` — honors `colorSpace="srgb"` on web; forgets failed `LoadSkiaWeb` loads.
- `patches/expo-router@58.1.0.patch` — replaces cached `React.lazy` on route error boundary mount so failed web chunks can retry.
- `patches/react-native-worklets@0.13.0.patch` — weakly caches serialized worklet clones so closed editors don't leak memory.

## Dev Servers & Ports

- **Never touch port 8081.** The user's own Metro runs there — never kill, restart, bind to it, or send automated traffic to it. Always pass `--port` to `pnpm start` / `pnpm web` / `expo start`, and reopen the dev client URL on your port after `expo run:ios --no-bundler`.
- **Agent port ranges**: `8082–8099` (Metro / static servers), `5180–5189` (Vite docs), `9333–9339` (Chrome CDP). Check `.claude/launch.json` for standard launch configs.
- **Reuse & ownership**: Check running listeners (`lsof -nP -iTCP -sTCP:LISTEN`) and verify `cwd` (`lsof -a -p <pid> -d cwd`) before reusing a Metro server. Never stop another session's server.
- **Clean up**: Stop only processes you started (by PID), never `pkill node`, `killall`, or `kill $(lsof -ti :<port>)` (except orphaned `PPID=1` agent-port servers or `/lean-machine`). Shut down every dev server, static server, and headless Chrome profile you started before finishing — an idle Metro holds 1–2 GB.
