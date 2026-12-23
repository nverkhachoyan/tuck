import {
	Caret,
	CompositionUnderline,
	clampSelection,
	HiddenTextInput,
	SelectionHandles,
	SelectionHighlight,
} from "@tuck/skia-text-input";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { Group, Paint, Picture } from "react-native-skia";
import { colorScheme, colors, HEADER_HEIGHT } from "@/ui/theme";
import { SELECTION_HALO } from "../../canvas/selection/SelectionOverlay";
import { ShapeLayerView } from "../../layers/shape/ShapeLayerView";
import type { ShapeLayer } from "../../layers/shape/shape";
import { TextLayerView } from "../../layers/text/TextLayerView";
import {
	textCaretRect,
	textSelectionRects,
} from "../../layers/text/textLayerLayout";
import {
	shapeDraftLabelLayout,
	shapeLabelCaretRect,
	shapeLabelSelectionRects,
} from "../../render/shapeLabel";
import type { TextController } from "./useTextTool";

// Faint enough to read as a hint rather than text that's there.
const PLACEHOLDER_OPACITY = 0.45;
const CARET_FADE_MS = 140;
const SELECTION_HIGHLIGHT_OPACITY = 0.35;

/**
 * Text (or an embedded shape label) being edited, in its layer's space: what's
 * typed so far, with the selection over it, or the caret, blinking while it
 * holds still. Empty, it shows the placeholder, faded, with the caret at start.
 */
export function TextDraft({
	controller: text,
	viewScale,
}: {
	controller: TextController;
	viewScale: DerivedValue<number>;
}) {
	const { edit, editedText, displayLayer, showHandles } = text;
	const { target, focused, composition } = edit;
	// One screen pixel, across the layer, in its own units.
	const scaleX = target.layer.transform.scaleX;
	const pixel = useDerivedValue(
		() => 1 / (viewScale.value * scaleX),
		[viewScale, scaleX],
	);

	// Keep the shape body's object reference stable across keystrokes so
	// `ShapeLayerView`'s WeakMap reuses its Skia paths while typing.
	const [shapeBody] = useState<ShapeLayer | null>(() => {
		if (target.kind !== "shape") return null;
		const { label: _label, labelStyle: _style, ...body } = target.layer;
		return body as ShapeLayer;
	});

	const selection = clampSelection(edit.selection, editedText);
	const collapsed = selection.start === selection.end;

	if (target.kind === "shape") {
		const shape = target.layer;
		const displayShape = displayLayer as ShapeLayer;
		const isEmpty = editedText === "";
		const {
			picture: labelPic,
			turn,
			levelBounds,
		} = shapeDraftLabelLayout(displayShape);
		const shapeOpacity = shape.opacity ?? 1;
		// The caret and selection are laid out level with the label, which an
		// elbow turns about its middle.
		const labelMiddle = {
			x: (levelBounds.minX + levelBounds.maxX) / 2,
			y: (levelBounds.minY + levelBounds.maxY) / 2,
		};
		const compositionRects =
			composition && composition.start < composition.end
				? shapeLabelSelectionRects(shape, {
						start: composition.start,
						end: composition.end,
					})
				: [];
		return (
			<>
				{shapeBody && <ShapeLayerView layer={shapeBody} />}
				{isEmpty ? (
					<Group layer={<Paint opacity={PLACEHOLDER_OPACITY * shapeOpacity} />}>
						<Picture picture={labelPic} />
					</Group>
				) : shapeOpacity < 1 ? (
					<Group layer={<Paint opacity={shapeOpacity} />}>
						<Picture picture={labelPic} />
					</Group>
				) : (
					<Picture picture={labelPic} />
				)}
				<Group origin={labelMiddle} transform={[{ rotate: turn }]}>
					{!collapsed && (
						<SelectionHighlight
							rects={shapeLabelSelectionRects(shape, selection)}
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
							rect={shapeLabelCaretRect(
								displayShape,
								selection.start,
								selection.affinity,
							)}
							pixel={pixel}
							color={colors.selection}
							haloColor={SELECTION_HALO}
							fadeMs={CARET_FADE_MS}
							blinkResetKey={editedText}
						/>
					)}
					{showHandles && !collapsed && (
						<SelectionHandles
							startRect={shapeLabelCaretRect(shape, selection.start)}
							endRect={shapeLabelCaretRect(shape, selection.end, "upstream")}
							pixel={pixel}
							color={colors.selection}
							haloColor={SELECTION_HALO}
						/>
					)}
				</Group>
			</>
		);
	}

	const layer = target.layer;
	const displayTextLayer = displayLayer as typeof layer;
	const compositionRects =
		composition && composition.start < composition.end
			? textSelectionRects(layer, {
					start: composition.start,
					end: composition.end,
				})
			: [];
	return (
		<>
			{displayTextLayer === layer ? (
				<TextLayerView layer={layer} />
			) : (
				// A layer, faded as a whole: a paragraph keeps its own paints, which
				// a group's opacity doesn't reach.
				<Group layer={<Paint opacity={PLACEHOLDER_OPACITY} />}>
					<TextLayerView layer={displayTextLayer} />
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
					rect={textCaretRect(
						displayTextLayer,
						selection.start,
						selection.affinity,
					)}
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
export function TextKeyboardInput({
	controller: text,
}: {
	controller: TextController;
}) {
	const { edit, editedText, layout } = text;
	// The controller arrives a render after the typing that changed it. React
	// Native would write its old text over the typing, and on Android an empty one
	// restarts the keyboard, ending dictation (docs/GOTCHAS.md).
	const [typedText, setTypedText] = useState(editedText);
	const [lastControllerText, setLastControllerText] = useState(editedText);
	if (lastControllerText !== editedText) {
		setLastControllerText(editedText);
		setTypedText(editedText);
	}
	const changeText = (next: string) => {
		setTypedText(next);
		text.changeText(next);
	};
	return (
		<HiddenTextInput
			ref={text.inputRef}
			value={typedText}
			initialSelection={edit.initialSelection}
			layout={layout}
			onChangeText={changeText}
			onSelectionChange={text.changeSelection}
			onFocusChange={text.changeFocus}
			onCompositionChange={text.changeComposition}
			onDone={text.finish}
			style={styles.input}
			keyboardAppearance={colorScheme}
			accessibilityLabel={
				edit.target.kind === "shape" ? "Shape label" : "Caption"
			}
		/>
	);
}

const styles = StyleSheet.create({
	input: {
		height: HEADER_HEIGHT,
		overflow: "hidden",
	},
});
