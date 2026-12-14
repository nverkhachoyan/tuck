import {
	Caret,
	CompositionUnderline,
	clampSelection,
	HiddenTextInput,
	SelectionHandles,
	SelectionHighlight,
} from "@tuck/skia-text-input";
import { StyleSheet } from "react-native";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { Group, Paint } from "react-native-skia";
import { colorScheme, colors, HEADER_HEIGHT } from "@/ui/theme";
import { SELECTION_HALO } from "../../canvas/selection/SelectionOverlay";
import { TextLayerView } from "../../layers/text/TextLayerView";
import {
	textCaretRect,
	textSelectionRects,
} from "../../layers/text/textLayerLayout";
import type { TextController } from "./useTextTool";

// Faint enough to read as a hint rather than text that's there.
const PLACEHOLDER_OPACITY = 0.45;
const CARET_FADE_MS = 140;
const SELECTION_HIGHLIGHT_OPACITY = 0.35;

/**
 * Text being edited, in its layer's space: what's typed so far, with the
 * selection over it, or the caret, blinking while it holds still. Empty, it
 * shows the placeholder, faded, with the caret at its start.
 */
export function TextDraft({
	controller: text,
	viewScale,
}: {
	controller: TextController;
	viewScale: DerivedValue<number>;
}) {
	const { edit, shown, showHandles } = text;
	// One screen pixel, across the layer, in its own units.
	const scaleX = edit?.layer.transform.scaleX ?? 1;
	const pixel = useDerivedValue(
		() => 1 / (viewScale.value * scaleX),
		[viewScale, scaleX],
	);
	if (!edit || !shown) return null;
	const { layer, focused, composition } = edit;
	const selection = clampSelection(edit.selection, layer.text);
	const collapsed = selection.start === selection.end;
	const compositionRects =
		composition && composition.start < composition.end
			? textSelectionRects(layer, {
					start: composition.start,
					end: composition.end,
				})
			: [];
	return (
		<>
			{shown === layer ? (
				<TextLayerView layer={layer} />
			) : (
				// A layer, faded as a whole: a paragraph keeps its own paints, which
				// a group's opacity doesn't reach.
				<Group layer={<Paint opacity={PLACEHOLDER_OPACITY} />}>
					<TextLayerView layer={shown} />
				</Group>
			)}
			{!collapsed && (
				<SelectionHighlight
					rects={textSelectionRects(layer, selection)}
					color={colors.selection}
					opacity={SELECTION_HIGHLIGHT_OPACITY}
				/>
			)}
			{compositionRects.length > 0 && (
				<CompositionUnderline
					rects={compositionRects}
					pixel={pixel}
					color={colors.selection}
				/>
			)}
			{focused && collapsed && (
				<Caret
					rect={textCaretRect(shown, selection.start, selection.affinity)}
					pixel={pixel}
					color={colors.selection}
					haloColor={SELECTION_HALO}
					fadeMs={CARET_FADE_MS}
					blinkResetKey={layer.text}
				/>
			)}
			{showHandles && !collapsed && (
				<SelectionHandles
					startRect={textCaretRect(layer, selection.start)}
					endRect={textCaretRect(layer, selection.end, "upstream")}
					pixel={pixel}
					color={colors.selection}
					haloColor={SELECTION_HALO}
				/>
			)}
		</>
	);
}

/**
 * The input that takes the keyboard while text is typed, behind the header,
 * which stays in use, so focusing it never scrolls the screen.
 */
export function TextInput({
	controller: text,
}: {
	controller: TextController;
}) {
	const { edit, layout } = text;
	if (!edit) return null;
	return (
		<HiddenTextInput
			ref={text.inputRef}
			value={edit.layer.text}
			initialSelection={edit.initialSelection}
			layout={layout}
			onChangeText={text.changeText}
			onSelectionChange={text.changeSelection}
			onFocusChange={text.changeFocus}
			onCompositionChange={text.changeComposition}
			onDone={text.finish}
			style={styles.input}
			keyboardAppearance={colorScheme}
			accessibilityLabel="Caption"
		/>
	);
}

const styles = StyleSheet.create({
	input: {
		height: HEADER_HEIGHT,
		overflow: "hidden",
	},
});
