# Platform & Library Footguns

Non-obvious API quirks, Skia/CanvasKit rules, React Native Web gaps, layout traps, and gesture/worklet rules across iOS, Android, and web. Paths are relative to `apps/tuck/` unless rooted.

For past bug postmortems and tracing recipes, see [GOTCHAS.md](./GOTCHAS.md). For builds, dependencies, patches, and releases, see [development.md](./development.md). Static checks (`useImage`, `<Paragraph>`, `drawAsImage`/`drawAsImageFromPicture`, `<Canvas colorSpace="srgb">`, `.toSorted`, `.web` parity and `expo-file-system` counterparts/awaited calls, worklet hoisting/default params, `bundledAsset`, Asyncify/`ort.webgpu` ONNX literals) are also enforced by `src/__tests__/invariants.test.ts`.

## Skia

- **Image loading & cache:**
  - Never use `useImage()` (fails silently); use `decodeImage` / `decodedImages` (`editor/render/decodedImages.ts`).
  - Forget a held image in the same cleanup that releases it.
  - Cache `SkPicture`s by decoded image.
  - Gate delayed frees by release generation ([GOTCHAS.md](./GOTCHAS.md)).
- **Layers & filters:**
  - Draw document layers straight onto the canvas (backdrop filters and blend modes only read the current saved layer).
  - Bound any `Group layer` with an outer `Group` clip (a `Group` saves its layer before its own `clip`).
  - Skip unnecessary layers on iOS.
  - `Group` `opacity` doesn't fade paragraphs — use `<Group layer={<Paint opacity={…} />}>`.
  - Skia drops a paintless `Group layer` around a single `<Picture>` — save the layer inside the picture.
- **Web filter limits:**
  - Skia web throws on runtime-shader, matrix-transform, tile, and picture image filters — stick to blur, displacement map, shader, offset, and morphology.
  - `beginRecording` needs explicit bounds (web defaults to `(0, 0)`).
- **Color space:**
  - Preview canvases must set `colorSpace="srgb"` (iOS defaults to Display P3; offscreen is sRGB).
  - `ColorMatrix` offset column is `0–1`, not `0–255`.
- **Async readbacks & `Gray_8`:**
  - `readPixels`, `encodeToBytes`, `encodeToBase64`, and `makeRasterImage` return Promises — always `await` (watch template literals).
  - CanvasKit `readPixels` returns `null` for `Gray_8` on GPU surfaces — read `RGBA_8888` and keep one channel (`MakeRaster` with `Gray_8` works).
- **Offscreen & web memory:**
  - Use `drawOffscreen` (`editor/render/drawOffscreen.ts`) so web reuses and frees its WebGL context, restoring `<Canvas>`'s shared context afterward.
  - Use `offscreenPhotos` for offscreen photos and `canvasPhotos` for interactive canvas photos on web (`editor/render/photoCaches.web.ts`; both browser-decoded, GPU-only, non-readable) to avoid growing CanvasKit's WASM heap.
  - Don't pass a rapidly disposed `SkImage` to an interactive `<Canvas>`.
  - On web, GC doesn't free paths, path builders, paints, fonts, paragraphs, paragraph builders, or picture recorders: dispose owned ones immediately, use `freeWhenCollected` for caches, `useFreeReplaced` for per-frame derived values (never cached items), and `holdUntilDrawn` for render-built objects (`editor/render/skiaMemory.ts`).
  - Call `ParagraphBuilder.dispose?.()` (missing at runtime on native).
- **Text & web startup:**
  - Web paragraphs need `getFontProvider()` (inside `LoadFonts` or after `loadLayerFonts()`).
  - CanvasKit has no system fonts: other languages and emoji load on demand through `fallbackFonts` (`editor/render/`), and what a text draws can change when they arrive.
  - Measure empty lines via `caretText` filler (`packages/skia-text-input/`).
  - Mount web Skia scenes only after `onLayout` has non-zero size.
  - Never statically import `react-native-skia` from `index.web.ts` or `src/app/`; load through `loadSkia()` / `withSkia`.

## Web & React Native Web

- **RNW gaps:**
  - Use `showAlert` and `Announcement` (`ui/overlays/`).
  - Pair `accessibilityState`/`accessibilityValue` with `aria-*` props; set `inert` via DOM ref (iOS: `accessibilityViewIsModal`).
  - `Image` `onLoad` lacks `nativeEvent.source` (use `Image.getSize`).
  - Vertical `ScrollView` `onLayout` includes scrollbar (measure an inner `View`).
  - `onLayout` uses `ResizeObserver` (remount with `key` to remeasure moved views).
- **Events & focus:**
  - Don't wrap a `TextInput` in a tap-to-dismiss `Pressable` (DOM clicks bubble) — use an `absoluteFill` sibling behind it.
  - On web, `autoFocus` skips `onFocus` (focus in a mount effect; ref is DOM `<textarea>` with `setSelectionRange`).
  - On iOS, `selectTextOnFocus` ignores `autoFocus` (call `setSelection` in `onFocus`) and programmatic `setSelection` skips `onSelectionChange`.
  - `Popover` handles Escape in the bubble phase on `document.body` (after React's delegated listeners there — even when RNW `TextInput` calls `e.stopPropagation()` — with a `document` fallback, before `window` shortcuts), honoring `defaultPrevented` and IME composition, keeping focus inside the popover after an inner cancel, and restoring focus via ref on unmount.
- **Hover, styles & animations:**
  - Read web hover with `interaction()` + `webTransition` (under `Link asChild`, style via children callback), or wrapper `onPointerEnter`/`onPointerLeave` filtering `pointerType === "mouse"`.
  - Cast web CSS (`cursor`) via `as unknown as ViewStyle` inside `Platform.OS === "web"`; omit keys instead of setting `undefined`.
  - Use `gradientBackground` fading to zero-alpha, not `transparent`.
  - Put `pointerEvents="box-none"` on a plain wrapper around `Animated.View`.
  - Avoid Reanimated `entering` animations inside an animating `BottomSheet`, and size sheet content in JS.
  - Don't trust cleanup-freed state on a screen reopened mid-close.

## Layout

- **Flex traps:** `alignItems`/`justifyContent: "center"` collapses a `flex: 1` child's cross-axis to 0 (never wrap Skia `<Canvas>`). Avoid `flex: 0` (shrinks to 0 on web). Only use `flex: N` when the parent has a constrained size.
- **Safe areas & hit targets:** Root `SafeAreaView` excludes the bottom edge — add `useSafeAreaInsets().bottom` to bottom padding on each screen/overlay (no negative offsets). Add `hitSlop` to small buttons.
- **Text in a fixed-height box (Android):** `maxFontSizeMultiplier` caps the font size but not `lineHeight`, which keeps growing with the system text size until the text is pushed out of its box. Text that must not grow needs `allowFontScaling={false}`.

## Gestures & Worklets

- **Pan & tap:** `usePanGesture` with `minDistance: 0` activates at touch-down on web but only on move on iOS — commit in `onFinalize` and cancel on multi-touch manually (`numberOfPointers`, `onTouchesDown`) instead of `maxPointers`.
- **RNGH `ScrollView` on web:** `onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER` emits a new object every render — update state only when `handlerTag` changes.
- **Worklets:** Worklets can only call worklets. `scheduleOnUI` is next-frame on web (call directly when sync order matters; use `scheduleOnUI` on native for atomic read/write). What a `<Canvas>` draws from is the exception: write it with `scheduleOnUI` from a layout effect inside the `<Canvas>` on every platform, so it lands with the tree it belongs to ([GOTCHAS](GOTCHAS.md#a-selected-layer-moved-before-the-rest)). A derived value or animated style runs first on the JS thread, while rendering. Worklets has frozen what a shared value holds there, so an object the UI thread changes in place needs a separate one for that run (`LiveTaperedPath.tsx`): development builds throw, and others lose the change. Wrap large immutable data with `shareOnce` (`canvas/selection/layerTargets.ts`) to avoid per-update UI-thread copies.

## Expo & Native APIs

- **HEIC:** Skia can't decode HEIC; re-encode picked photos to JPEG via `expo-image-manipulator`.
- **SDK 58 APIs:** Check `.d.ts` before assuming old signatures.
  - `expo-image-manipulator`: use `ImageManipulator.manipulate(uri)…renderAsync()` → `ImageRef.saveAsync()`.
  - `expo-media-library`: use `MediaLibrary.Asset.create(uri)` after `requestPermissionsAsync(true, ["photo"])` (`saveToLibraryAsync` throws).
  - `expo-file-system`: no web impl (add `.web.ts`); native `write`/`move`/`copy` are async (`*Sync` are sync) — always `await write` before `move`. `.web` counterpart parity and awaited `write`/`move`/`copy` calls are enforced by `src/__tests__/invariants.test.ts`.
- **Haptics:** On Android, `expo-haptics`' `selectionAsync` and light `impactAsync` play a fixed waveform at 12% strength, which some phones can't make felt. Call `hapticTick` (`platform/haptics.ts`), which plays a system effect there.
- **Hermes:** No `Array.prototype.toSorted` — sort a copy.
