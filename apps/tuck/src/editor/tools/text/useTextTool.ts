import {
	type ClipboardAdapter,
	type CompositionRange,
	clampSelection,
	type EditMenuActionId,
	type HiddenTextInputHandle,
	type HitTestResult,
	type TextSelection,
	useEditMenu,
} from "@tuck/skia-text-input";
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { usePreference } from "@/platform/usePreference";
import {
	shouldRefocusTextInput,
	useTrackWebInputModality,
} from "@/ui/webFocus";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { EditTextMenu } from "../../canvas/input/useEditTextGesture";
import { layerBounds } from "../../canvas/selection/layerBounds";
import { type EditorDocument, findLayer } from "../../document/document";
import {
	type Point,
	type Rect,
	toDocumentSpace,
	toLayerSpace,
} from "../../document/geometry";
import type { InitialTextEdit } from "../../editorMode";
import {
	type ShapeLabelStyleEdit,
	type ShapeLayer,
	supportsShapeLabel,
} from "../../layers/shape/shape";
import {
	shapeLabelTransform,
	shapeVisualBox,
} from "../../layers/shape/shapeGeometry";
import {
	applyTextLayerEdit,
	createTextLayer,
	type TextLayer,
	type TextLayerEdit,
	textLayerStylePatch,
	withPlaceholder,
} from "../../layers/text/text";
import { updateTextLayer as restyledTextDocument } from "../../layers/text/textEdits";
import {
	textCaretLayout,
	textCaretRect,
	textHitTest,
	textSelectionRects,
	textVisualLineRange,
} from "../../layers/text/textLayerLayout";
import { onFallbackFonts } from "../../render/fallbackFonts";
import {
	shapeDraftLabelLayout,
	shapeLabelCaretLayout,
	shapeLabelCaretRect,
	shapeLabelHitTest,
	shapeLabelSelectionRects,
	shapeLabelVisualLineRange,
} from "../../render/shapeLabel";
import { useStore } from "../../store";
import type { ToolEnv } from "../toolEnv";
import { newTextStyle } from "./newTextStyle";
import {
	applyShapeLabelStyleDraft,
	parseTextStyle,
	shapeLabelCommitEdit,
	type TextPickerKey,
	withTextEdit,
} from "./textSettings";

export type TextController = ReturnType<typeof useTextTool>;

const SHAPE_LABEL_PLACEHOLDER = "Text";

type TextEditTarget =
	| {
			kind: "text";
			layer: TextLayer;
			// Not in the document until editing ends.
			isNew: boolean;
			// New text is placed in the part of the photo in view when it began.
			area?: Rect;
	  }
	| {
			kind: "shape";
			// Draft copy of the shape with its live `label` and `labelStyle`.
			layer: ShapeLayer;
	  };

export type TextEditState = {
	target: TextEditTarget;
	selection: TextSelection;
	focused: boolean;
	composition: CompositionRange | null;
	// Where the caret starts, once the input first has focus.
	initialSelection: TextSelection;
};

const isTouchDevice =
	Platform.OS !== "web" ||
	(typeof window !== "undefined" &&
		window.matchMedia("(pointer: coarse)").matches);

const tuckClipboard: ClipboardAdapter = {
	readText: () => Clipboard.getStringAsync(),
	writeText: (text) => Clipboard.setStringAsync(text),
};

function useTextStylePreference() {
	return usePreference("textStyle", parseTextStyle);
}

/**
 * Restyles a selected text layer directly (used in wide Properties and phone
 * `TextStyleDock`), previewing continuous slider drags without recording
 * intermediate undo steps.
 */
export function useSelectedTextStyle(
	layer: TextLayer,
	onRestylePreview?: (document: EditorDocument | null) => void,
) {
	const { updateTextLayer } = useStore((state) => state.actions);
	const [, setTextStyle] = useTextStylePreference();

	const style = useCallback(
		(patch: TextLayerEdit) => {
			setTextStyle((current) => withTextEdit(current, patch));
			updateTextLayer(layer.id, patch, layerBounds);
		},
		[layer.id, setTextStyle, updateTextLayer],
	);

	const preview = useCallback(
		(patch: TextLayerEdit) => {
			if (!onRestylePreview) return;
			const document = useStore.getState().document;
			if (!document) return;
			onRestylePreview(
				restyledTextDocument(document, layer.id, patch, layerBounds),
			);
		},
		[layer.id, onRestylePreview],
	);

	const endPreview = useCallback(
		() => onRestylePreview?.(null),
		[onRestylePreview],
	);

	useEffect(() => () => onRestylePreview?.(null), [onRestylePreview]);

	return { style, preview, endPreview };
}

// What's typed and restyled stays on the edit until `commit`, as one undo step.
// Closing any other way drops it.
export function useTextTool({
	document,
	close,
	view,
	initialTextEdit,
}: Pick<ToolEnv, "document" | "close" | "view"> & {
	initialTextEdit?: InitialTextEdit;
}) {
	const {
		addTextLayer,
		updateTextLayer,
		setShapeStyle,
		deleteLayer,
		selectLayer,
	} = useStore((state) => state.actions);
	// New text starts in the style text was last given, unless `newTextStyle`
	// darkens it.
	const [textStyle, setTextStyle] = useTextStylePreference();
	useTrackWebInputModality();
	const inputRef = useRef<HiddenTextInputHandle>(null);
	const committed = useRef(false);
	const [edit, setEdit] = useState<TextEditState>(() => {
		const existing = initialTextEdit
			? findLayer(document, initialTextEdit.layerId)
			: undefined;
		if (existing?.type === "shape" && supportsShapeLabel(existing.shape)) {
			const label = existing.label ?? "";
			const at = initialTextEdit?.cursorIndex ?? label.length;
			return {
				target: {
					kind: "shape",
					layer: { ...existing, label },
				},
				selection: { start: at, end: at },
				initialSelection: { start: at, end: at },
				focused: false,
				composition: null,
			};
		}
		if (existing?.type === "text") {
			const at = initialTextEdit?.cursorIndex ?? existing.text.length;
			return {
				target: { kind: "text", layer: existing, isNew: false },
				selection: { start: at, end: at },
				initialSelection: { start: at, end: at },
				focused: false,
				composition: null,
			};
		}
		const area = view.visibleArea();
		const start = { start: 0, end: 0 };
		return {
			target: {
				kind: "text",
				layer: createTextLayer(
					document,
					"",
					newTextStyle(document, textStyle, area),
					area,
				),
				isNew: true,
				area,
			},
			selection: start,
			initialSelection: start,
			focused: false,
			composition: null,
		};
	});
	const [draggingHandle, setDraggingHandle] = useState(false);
	const [menuDismissed, setMenuDismissed] = useState(false);
	const [picker, setPicker] = useState<TextPickerKey | null>(null);

	const updateEdit = useCallback(
		(patch: Partial<TextEditState>) =>
			setEdit((current) => ({ ...current, ...patch })),
		[],
	);
	const updateTextDraft = useCallback(
		(patch: TextLayerEdit) =>
			setEdit((current) => {
				if (current.target.kind !== "text") return current;
				return {
					...current,
					target: {
						...current.target,
						layer: applyTextLayerEdit(current.target.layer, patch),
					},
				};
			}),
		[],
	);
	const updateShapeLabelText = useCallback(
		(label: string) =>
			setEdit((current) => {
				if (current.target.kind !== "shape") return current;
				return {
					...current,
					target: {
						kind: "shape",
						layer: { ...current.target.layer, label },
					},
				};
			}),
		[],
	);
	const updateShapeLabelStyle = useCallback(
		(patch: ShapeLabelStyleEdit) =>
			setEdit((current) => {
				if (current.target.kind !== "shape") return current;
				const nextStyle = applyShapeLabelStyleDraft(
					current.target.layer.labelStyle,
					patch,
				);
				const { labelStyle: _prev, ...rest } = current.target.layer;
				return {
					...current,
					target: {
						kind: "shape",
						layer: nextStyle ? { ...rest, labelStyle: nextStyle } : rest,
					},
				};
			}),
		[],
	);

	// A new object, so it's measured again with the fonts that loaded.
	useEffect(
		() =>
			onFallbackFonts(() =>
				setEdit((current) =>
					current.target.kind === "text"
						? {
								...current,
								target: {
									...current.target,
									layer: { ...current.target.layer },
								},
							}
						: {
								...current,
								target: {
									kind: "shape",
									layer: { ...current.target.layer },
								},
							},
				),
			),
		[],
	);

	// New text is left unselected, so Text is still in the dock for the next
	// caption. Shape labels commit onto the shape in one undo step without
	// deleting the shape when cleared.
	const commit = () => {
		if (committed.current) return;
		committed.current = true;
		const { target } = edit;
		if (target.kind === "shape") {
			const shape = target.layer;
			setShapeStyle(
				shape.id,
				shapeLabelCommitEdit(shape.label ?? "", shape.labelStyle),
			);
			return;
		}
		const { layer, isNew, area } = target;
		const text = layer.text.trim();
		const committedStyle = textLayerStylePatch(layer);
		if (isNew) {
			if (text) {
				addTextLayer(text, committedStyle, area);
				selectLayer(null);
			}
		} else if (text) {
			updateTextLayer(layer.id, { text, ...committedStyle }, layerBounds);
		} else {
			deleteLayer(layer.id);
		}
	};
	const finish = () => {
		commit();
		close();
	};
	// On web, pointer clicks/drags on style controls return focus to the text
	// input so typing continues at the caret; keyboard operation keeps focus on
	// the active control.
	const refocusAfterPointer = () => {
		if (shouldRefocusTextInput()) inputRef.current?.focus();
	};
	const style = (patch: TextLayerEdit) => {
		setTextStyle((current) => withTextEdit(current, patch));
		updateTextDraft(patch);
		refocusAfterPointer();
	};
	const styleShapeLabel = (patch: ShapeLabelStyleEdit) => {
		updateShapeLabelStyle(patch);
		refocusAfterPointer();
	};
	// Reported back through `changeSelection`.
	const select = useCallback(
		(selection: TextSelection) => inputRef.current?.select(selection),
		[],
	);

	const target = edit.target;
	const editedText =
		target.kind === "shape" ? (target.layer.label ?? "") : target.layer.text;
	const isNew = target.kind === "text" && target.isNew;

	// Empty, the text is placed and outlined with its placeholder.
	const displayLayer = useMemo(() => {
		if (target.kind === "text") return withPlaceholder(target.layer);
		return editedText === ""
			? { ...target.layer, label: SHAPE_LABEL_PLACEHOLDER }
			: target.layer;
	}, [target, editedText]);

	const layout = useMemo(
		() =>
			target.kind === "text"
				? textCaretLayout(target.layer)
				: shapeLabelCaretLayout(target.layer),
		[target],
	);

	const clampedSelection = useMemo(
		() => clampSelection(edit.selection, editedText),
		[editedText, edit.selection],
	);
	const hasRangeSelection = clampedSelection.start !== clampedSelection.end;
	const showHandles = Boolean(
		isTouchDevice && edit.focused && (hasRangeSelection || draggingHandle),
	);

	const changeText = useCallback(
		(text: string) => {
			if (target.kind === "shape") updateShapeLabelText(text);
			else updateTextDraft({ text });
		},
		[target.kind, updateShapeLabelText, updateTextDraft],
	);
	const applyEdit = useCallback(
		(nextText: string, nextSelection: TextSelection) => {
			if (inputRef.current) {
				inputRef.current.applyEdit(nextText, nextSelection);
			} else {
				changeText(nextText);
				select(nextSelection);
			}
		},
		[changeText, select],
	);
	const handleMenuAction = useCallback((action: EditMenuActionId) => {
		if (action !== "selectAll") setMenuDismissed(true);
	}, []);

	const menu = useEditMenu({
		value: editedText,
		selection: clampedSelection,
		editable: true,
		multiline: true,
		clipboard: tuckClipboard,
		onChangeText: changeText,
		onSelect: select,
		onApplyEdit: applyEdit,
		onAction: handleMenuAction,
	});

	const handleLocalPoints = useMemo(() => {
		if (!showHandles || !hasRangeSelection) return null;
		const startRect =
			target.kind === "text"
				? textCaretRect(target.layer, clampedSelection.start)
				: shapeLabelCaretRect(target.layer, clampedSelection.start);
		const endRect =
			target.kind === "text"
				? textCaretRect(target.layer, clampedSelection.end, "upstream")
				: shapeLabelCaretRect(target.layer, clampedSelection.end, "upstream");
		return {
			start: { x: startRect.x, y: startRect.y },
			end: { x: endRect.x, y: endRect.y + endRect.height },
		};
	}, [showHandles, target, hasRangeSelection, clampedSelection]);

	const editMenu = useMemo((): EditTextMenu | null => {
		if (
			!isTouchDevice ||
			!edit.focused ||
			!hasRangeSelection ||
			draggingHandle ||
			menuDismissed ||
			menu.actions.length === 0
		) {
			return null;
		}
		const rects =
			target.kind === "text"
				? textSelectionRects(target.layer, clampedSelection)
				: shapeLabelSelectionRects(target.layer, clampedSelection);
		if (rects.length === 0) return null;
		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		for (const r of rects) {
			minX = Math.min(minX, r.x);
			minY = Math.min(minY, r.y);
			maxX = Math.max(maxX, r.x + r.width);
			maxY = Math.max(maxY, r.y + r.height);
		}
		return {
			actions: menu.actions,
			localBounds: {
				x: minX,
				y: minY,
				width: maxX - minX,
				height: maxY - minY,
			},
		};
	}, [
		edit.focused,
		hasRangeSelection,
		draggingHandle,
		menuDismissed,
		target,
		menu.actions,
		clampedSelection,
	]);

	// The canvas's presses reach the latest `select` and `finish` without
	// changing its input on every render.
	const latestCallbacksRef = useRef({ select, finish });
	latestCallbacksRef.current = { select, finish };
	const canvasInput = useMemo(
		(): CanvasInput => ({
			type: "editText",
			layer: displayLayer,
			textTransform:
				target.kind === "text"
					? displayLayer.transform
					: shapeLabelTransform(target.layer),
			text: editedText,
			selection: clampedSelection,
			indexAt: (point, padding) =>
				(target.kind === "text"
					? textHitIn(target.layer, point, padding)
					: shapeHitIn(target.layer, displayLayer as ShapeLayer, point, padding)
				)?.index ?? null,
			hitTest: (point, padding) =>
				target.kind === "text"
					? textHitIn(target.layer, point, padding)
					: shapeHitIn(
							target.layer,
							displayLayer as ShapeLayer,
							point,
							padding,
						),
			lineRangeAt: (index, affinity) =>
				target.kind === "text"
					? textVisualLineRange(target.layer, index, affinity)
					: shapeLabelVisualLineRange(target.layer, index, affinity),
			handleLocalPoints,
			editMenu,
			onDraggingHandle: setDraggingHandle,
			onSelect: (selection) => latestCallbacksRef.current.select(selection),
			// Android's Back hides the keyboard but leaves the input focused.
			onTap: () => inputRef.current?.focus(),
			onDone: () => latestCallbacksRef.current.finish(),
		}),
		[
			target,
			displayLayer,
			editedText,
			clampedSelection,
			handleLocalPoints,
			editMenu,
		],
	);

	return {
		edit,
		editedText,
		isNew,
		displayLayer,
		layout,
		showHandles,
		inputRef,
		picker,
		commit,
		finish,
		style,
		preview: updateTextDraft,
		styleShapeLabel,
		previewShapeLabel: updateShapeLabelStyle,
		select,
		canvasInput,
		openPicker: (key: TextPickerKey) => {
			setPicker(key);
			refocusAfterPointer();
		},
		closePicker: () => {
			setPicker(null);
			refocusAfterPointer();
		},
		changeText,
		changeSelection: useCallback(
			(selection: TextSelection) => {
				setMenuDismissed(false);
				updateEdit({ selection });
			},
			[updateEdit],
		),
		changeFocus: useCallback(
			(focused: boolean) => {
				if (!focused) setMenuDismissed(true);
				updateEdit({ focused });
			},
			[updateEdit],
		),
		changeComposition: useCallback(
			(composition: CompositionRange | null) => updateEdit({ composition }),
			[updateEdit],
		),
	};
}

// Null when `point`, in the layer's space, is off its box and `padding`. A null
// `padding` takes the nearest hit anywhere.
function textHitIn(
	layer: TextLayer,
	point: Point,
	padding: number | null,
): HitTestResult | null {
	if (padding !== null) {
		const box = layerBounds(layer, padding);
		if (
			Math.abs(point.x) > box.halfWidth ||
			Math.abs(point.y) > box.halfHeight
		) {
			return null;
		}
	}
	return textHitTest(layer, point);
}

function shapeHitIn(
	editedLayer: ShapeLayer,
	displayLayer: ShapeLayer,
	point: Point,
	padding: number | null,
): HitTestResult | null {
	if (padding !== null) {
		// The box and bounds are the layer's; `point` is the label's.
		const inLayer = toLayerSpace(
			editedLayer.transform,
			toDocumentSpace(shapeLabelTransform(editedLayer), point),
		);
		const box = shapeVisualBox(editedLayer);
		const labelBounds = shapeDraftLabelLayout(displayLayer).bounds;
		const minX = Math.min(-box.halfWidth, labelBounds.minX) - padding;
		const maxX = Math.max(box.halfWidth, labelBounds.maxX) + padding;
		const minY = Math.min(-box.halfHeight, labelBounds.minY) - padding;
		const maxY = Math.max(box.halfHeight, labelBounds.maxY) + padding;
		if (
			inLayer.x < minX ||
			inLayer.x > maxX ||
			inLayer.y < minY ||
			inLayer.y > maxY
		) {
			return null;
		}
	}
	return shapeLabelHitTest(editedLayer, point);
}
