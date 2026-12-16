# @tuck/skia-text-input

Edit text in place on a [React Native Skia](https://shopify.github.io/react-native-skia/) canvas across iOS, Android, and Web: text renders at its exact font, outline, transform, and wrapping, with native/web text-box ergonomics, UI-thread caret blinking, grapheme-safe Unicode handling, and deterministic CanvasKit memory cleanup.

Private for now: it powers [Tuck](https://tuck.tools)'s in-place canvas text layers and is structured for standalone use.

## How it works

* **Uncontrolled hidden input:** `HiddenTextInput` wraps a real opacity-0 `TextInput`/`<textarea>` so typing, autocorrect, dictation, IME composition, undo/redo, clipboard, and software keyboards stay native. Selection flows one way and is never forced back on every keystroke.
* **Skia paragraph measurement (`/core`):** `createCaretLayout` measures grapheme-aligned caret rects, selection boxes, visual wrapped line metrics, and soft-wrap affinity using `SkParagraph`. Empty lines receive a zero-width space (`\u200B`) filler so Left, Center, and Right alignment match without caller workarounds.
* **Safe `SkPicture` drawing & UI-thread animations:** The turnkey `<SkiaTextInput>` and `<SkiaTextInputContent>` record paragraphs into immutable `SkPicture`s (avoiding concurrent native `<Paragraph>` render-thread crashes) and animate the caret and selection handles on the UI thread via Reanimated without per-keystroke remounting.
* **Desktop & touch ergonomics:** Multi-tap (caret / word / visual line), double-tap-and-drag by word, triple-tap-and-drag by line, Shift+click range extension, visual-line Up/Down with sticky preferred X-column on web, touch selection handles, and a themeable Cut/Copy/Paste/Select All menu.

## Install

```sh
npm install @tuck/skia-text-input react-native-skia
npx expo install react-native-reanimated react-native-worklets react-native-gesture-handler
```

Two entry points are exposed:

* **`@tuck/skia-text-input/core`** — plain TypeScript + Skia types only (no React or React Native runtime): `createCaretLayout`, `caretText`, `EMPTY_LINE_FILLER`, grapheme utilities (`graphemeBoundaries`, `graphemeAt`, `snapToGrapheme`, `prevGrapheme`, `nextGrapheme`, `strongDirection`), selection utilities (`clampSelection`, `wordRange`, `paragraphLineRange`, `prevWordBoundary`, `nextWordBoundary`, `selectionAnchor`, `selectionFocus`, `selectionFromAnchorFocus`, `selectionsEqual`), `navigateSelection`, `createMultiTap`, `extendUnitRange`, and `createDoubleTap`.
* **`@tuck/skia-text-input`** — re-exports `/core` plus React Native / Skia / Reanimated / Gesture Handler primitives and turnkey components: `SkiaTextInput`, `SkiaTextInputContent`, `useSkiaTextInput`, `HiddenTextInput`, `Caret`, `SelectionHighlight`, `CompositionUnderline`, `SelectionHandles`, `DEFAULT_HANDLE_KNOB_RADIUS`, `useSelectionHandleGesture`, `EditMenu`, `useEditMenu`, and `useCanvasTextGesture`.

The package ships compiled ESM with `"worklet"` directives preserved, so your Babel config (including Expo's preset) must run the Worklets plugin on it. Publish with `pnpm publish` (which applies `publishConfig.exports` pointing to `lib/`).

## Quickstart: drop-in `<SkiaTextInput>`

```tsx
import { SkiaTextInput } from "@tuck/skia-text-input";
import { useCallback, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Skia, type SkTypefaceFontProvider } from "react-native-skia";

export function CaptionBox({ fontProvider }: { fontProvider?: SkTypefaceFontProvider }) {
	const [text, setText] = useState("Edit me in place");

	const buildParagraph = useCallback(
		(value: string) => {
			// Pass a `TypefaceFontProvider` with registered fonts on web (CanvasKit).
			const builder = Skia.ParagraphBuilder.Make({}, fontProvider);
			builder.pushStyle({
				fontSize: 28,
				...(fontProvider ? { fontFamilies: ["Inter"] } : {}),
				color: Skia.Color("#18191A"),
			});
			const paragraph = builder.addText(value).build();
			builder.dispose?.();
			return paragraph;
		},
		[fontProvider],
	);

	return (
		<GestureHandlerRootView style={{ flex: 1, padding: 24 }}>
			<SkiaTextInput
				value={text}
				onChangeText={setText}
				placeholder="Type a caption..."
				buildParagraph={buildParagraph}
				caretFadeMs={140}
				// Pass a `ClipboardAdapter` (e.g. `expo-clipboard`) on iOS/Android
				// for Cut/Copy/Paste; web defaults to `navigator.clipboard`.
			/>
		</GestureHandlerRootView>
	);
}
```

For embedding inside an existing `<Canvas>`, call `useSkiaTextInput(...)` and render `<SkiaTextInputContent ... />` inside your `<Canvas>` alongside `<HiddenTextInput {...state.inputProps} />` and `<GestureDetector gesture={state.gesture}>`.

## Custom transformed canvases

For rotated, zoomed, or pan-able canvas layers (like Tuck), compose the low-level primitives directly:

1. Build and cache `createCaretLayout(text, width, buildParagraph)` (calling `layout.dispose()` when replaced/unmounted).
2. Mount `<HiddenTextInput ref={input} value={text} layout={layout} onChangeText={...} onSelectionChange={...} onCompositionChange={...} onFocusChange={...} onDone={...} />`.
3. Render `<SelectionHighlight>`, `<CompositionUnderline>`, `<Caret fadeMs={140} blinkResetKey={text} pixel={pixel} />`, and `<SelectionHandles>` inside your layer's Skia `<Group>`.
4. Compose `useSelectionHandleGesture` + `useCanvasTextGesture` with `useSimultaneousGestures` (passing `handle.isOnHandle` to `standsAside`) and map screen points through your inverse layer/viewport transform in `hitTest`.
5. On web, attach a `mousedown` listener calling `event.preventDefault()` on your canvas wrapper while editing so clicking the canvas never blurs `HiddenTextInput` or aborts active IME composition (`<SkiaTextInput>` does this automatically).
6. Optionally mount `<EditMenu>` outside `<GestureDetector>` with `useEditMenu` (wiring `onApplyEdit` to `inputRef.current?.applyEdit`) and a `ClipboardAdapter` (such as `expo-clipboard` on native).

## API overview

### `/core`

* **`createCaretLayout(text, width, buildParagraph, options?)`** — returns `{ width, height, caretRect(index, affinity?), selectionRects(selection), indexAt(point), hitTest(point), lines(), lineAt(index, affinity?), visualLineRange(index, affinity?), paragraphLineRange(index), moveVertical(index, delta, preferredX?, affinity?), paint(canvas, x?, y?), dispose() }`.
* **Graphemes (`grapheme.ts`)** — uses `Intl.Segmenter` when available with a zero-dependency UAX 29 fallback for Hermes (surrogate pairs, combining marks, spacing marks including Thai/Lao Sara Am, Indic conjuncts via GB9c for Devanagari/Bengali/Gujarati/Oriya/Telugu/Malayalam, variation selectors, skin tones, ZWJ sequences, regional indicator flags, keycaps, Hangul Jamo, CRLF).
* **Selection & navigation (`selection.ts`, `navigation.ts`, `multiTap.ts`)** — `TextSelection` (`{ start, end, direction?, affinity? }`), `clampSelection`, `wordRange`, `paragraphLineRange`, `prevWordBoundary`, `nextWordBoundary`, `navigateSelection`, `createMultiTap`, and `extendUnitRange`.

### React Native / Skia primitives

* **`HiddenTextInput`** — supports `layout` (for web visual-line navigation), `onCompositionChange`, `autoFocus`, `multiline`, `editable`/`readOnly`, `maxLength`, `returnKeyType`, `submitBehavior`, `onSubmitEditing`, `autoCorrect`, `autoCapitalize`, `autoComplete`, `spellCheck`, `keyboardType`, `keyboardAppearance`, `accessibilityLabel`, and imperative handle `{ focus, blur, select, selectAll, applyEdit, isFocused, getSelection }`.
* **`Caret`** — UI-thread shared-value caret that updates and resets blink in-place (no `key` remounting). Accepts `rect` (`TextRect | DerivedValue<TextRect>`), `pixel`, `color`, `haloColor`, `width`, `halo`, `blinkMs`, `fadeMs` (`0` = crisp toggle, `~140` = smooth iOS-style pulse), and `blinkResetKey`.
* **`SelectionHighlight`** — memoized single-path selection highlight with `seamBridge` to eliminate sub-pixel CanvasKit line gaps.
* **`CompositionUnderline`** — underlines active IME marked text ranges.
* **`SelectionHandles` & `useSelectionHandleGesture`** — zoom-invariant Skia selection handles + touch drag gesture supporting crossing handles.
* **`EditMenu` & `useEditMenu`** — floating Cut/Copy/Paste/Select All pill with pluggable `ClipboardAdapter` (`navigator.clipboard` default on web; pass an adapter such as `expo-clipboard` on native so Cut/Copy/Paste appear alongside Select All), `EditMenuTheme`, and `renderMenu` render prop (`renderEditMenu` on `<SkiaTextInput>`).
* **`useCanvasTextGesture`** — single/double/triple tap, word/line drag, desktop Shift+click, soft-wrap affinity, multi-touch cancellation, deduplicated `onCursor`/`onSelect` callbacks, and `onTap` (call the input's `focus()` from it, so a tap brings back a keyboard that Android's Back button hid).
* **`useSkiaTextInput`, `SkiaTextInputContent`, `SkiaTextInput`** — turnkey hook, Skia-only canvas content, and self-contained drop-in component.

## Web & CanvasKit notes

* **Font provider required on web:** Register fonts on a `Skia.TypefaceFontProvider.Make()` and pass it to `Skia.ParagraphBuilder.Make(style, provider)` in `buildParagraph` with an explicit `fontFamilies` entry.
* **Memory disposal:** On CanvasKit (web), GC does not free `ParagraphBuilder` or `Paragraph` handles automatically. Always call `builder.dispose?.()` after `.build()` and `layout.dispose()` when discarding a `CaretLayout` (an internal `FinalizationRegistry` fallback also guards forgotten layouts, and `useSkiaTextInput` disposes deterministically).
* **Canvas startup & web focus:** Mount web `<Canvas colorSpace="srgb">` only after `onLayout` reports a non-zero size, and call `event.preventDefault()` on `mousedown` on custom canvas wrappers so clicking doesn't blur `HiddenTextInput` (`<SkiaTextInput>` handles both automatically).

## Known limits & deferred work

* **Mobile hardware-keyboard Up/Down on soft-wrapped lines & native IME marked text:** React Native's `TextInput` does not deliver hardware arrow keys to `onKeyPress` on iOS/Android and does not expose native `markedTextRange`/composing spans to JS. Left/Right/word/clipboard/IME entry all work natively; visual-line Up/Down interception and composition underlines on mobile would require an optional native module (`UITextView` / `EditText` subclass) as a future follow-up.
* **RTL arrow navigation & mixed-script BiDi run boundaries:** `navigateSelection` moves `ArrowLeft`/`ArrowRight` logically (`prevGrapheme`/`nextGrapheme`) rather than visually in RTL paragraphs. Homogeneous LTR and RTL paragraphs position carets on the correct leading edge, but `react-native-skia` strips per-box `TextBox.direction` from `getRectsForRange`, limiting neutral characters at mixed LTR/RTL run boundaries.
* **Read-only focus on native:** Setting `editable={false}` or `readOnly={true}` prevents native `TextInput` focus on iOS/Android, so `focused`-gated selection handles and `EditMenu` only activate on web in read-only mode.
* **Single-style plain text & non-scrolling box:** `<SkiaTextInput>` targets plain text without an internal scrolling viewport (use custom `buildParagraph` / external scroll containers when needed).
* **Screen readers:** Assistive technologies read the value and `accessibilityLabel` from the hidden `TextInput` rather than individual canvas glyphs.
