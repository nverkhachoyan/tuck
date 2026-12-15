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
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { EditTextMenu } from "../../canvas/input/useEditTextGesture";
import { layerBounds } from "../../canvas/selection/layerBounds";
import type { Point, Rect } from "../../document/geometry";
import {
	createTextLayer,
	type TextLayer,
	type TextLayerEdit,
	withPlaceholder,
} from "../../layers/text/text";
import {
	textCaretLayout,
	textCaretRect,
	textHitTest,
	textSelectionRects,
	textVisualLineRange,
} from "../../layers/text/textLayerLayout";
import { onFallbackFonts } from "../../render/fallbackFonts";
import { useStore } from "../../store";
import { selectSelectedTextLayer } from "../../store/selectors";
import type { ToolEnv } from "../defineTool";
import {
	parseTextStyle,
	type TextColorKey,
	textSize,
	withTextEdit,
} from "./textSettings";

export type TextController = ReturnType<typeof useTextTool>;

export type TextEditState = {
	layer: TextLayer;
	// Not in the document until editing ends.
	isNew: boolean;
	selection: TextSelection;
	focused: boolean;
	composition: CompositionRange | null;
	// Where the caret starts, once the input first has focus.
	initialSelection: TextSelection;
	// New text is placed in the part of the photo in view when it began.
	area?: Rect;
};

const MIN_TEXT_SIZE = 1;
const EMPTY_SELECTION: TextSelection = { start: 0, end: 0 };

const isTouchDevice =
	Platform.OS !== "web" ||
	(typeof window !== "undefined" &&
		window.matchMedia("(pointer: coarse)").matches);

const tuckClipboard: ClipboardAdapter = {
	readText: () => Clipboard.getStringAsync(),
	writeText: (text) => Clipboard.setStringAsync(text),
};

// What's typed and restyled stays on the edit until `commit`, as one undo step.
// Closing any other way drops it.
export function useTextTool({
	document,
	open,
	close,
	view,
}: Pick<ToolEnv, "document" | "open" | "close" | "view">) {
	const selectedTextLayer = useStore(selectSelectedTextLayer);
	const {
		addTextLayer,
		updateTextLayer,
		updateSelectedText,
		deleteLayer,
		selectLayer,
		transformLayer,
	} = useStore((state) => state.actions);
	// New text starts in the style text was last given.
	const [textStyle, setTextStyle] = usePreference("textStyle", parseTextStyle);
	const inputRef = useRef<HiddenTextInputHandle>(null);
	const [edit, setEdit] = useState<TextEditState | null>(null);
	const [draggingHandle, setDraggingHandle] = useState(false);
	const [menuDismissed, setMenuDismissed] = useState(false);
	if (!open && edit) setEdit(null);
	// The text the panel styles: what's being typed, or else the selection.
	const styledText: TextLayer | undefined = edit?.layer ?? selectedTextLayer;
	// A picker for one of the styled text's colors. It closes, and stays
	// closed, once other text is styled.
	const [picker, setPicker] = useState<{
		layerId: string;
		key: TextColorKey;
	} | null>(null);
	if (picker && picker.layerId !== styledText?.id) setPicker(null);

	const change = useCallback(
		(patch: Partial<TextEditState>) =>
			setEdit((current) => current && { ...current, ...patch }),
		[],
	);
	const changeLayer = useCallback(
		(patch: TextLayerEdit) =>
			setEdit(
				(current) =>
					current && { ...current, layer: { ...current.layer, ...patch } },
			),
		[],
	);

	// A new object, so it's measured again with the fonts that loaded.
	useEffect(() => onFallbackFonts(() => changeLayer({})), [changeLayer]);

	const startNew = () => {
		const area = view.visibleArea();
		const start = { start: 0, end: 0 };
		setDraggingHandle(false);
		setMenuDismissed(false);
		setEdit({
			layer: createTextLayer(document, "", textStyle, area),
			isNew: true,
			selection: start,
			initialSelection: start,
			focused: false,
			composition: null,
			area,
		});
	};
	// With the caret at `index`, or the end.
	const startEditing = (layer: TextLayer, index?: number) => {
		const at = index ?? layer.text.length;
		setDraggingHandle(false);
		setMenuDismissed(false);
		setEdit({
			layer,
			isNew: false,
			selection: { start: at, end: at },
			initialSelection: { start: at, end: at },
			focused: false,
			composition: null,
		});
	};
	// New text is left unselected, so Text is still in the dock for the next
	// caption.
	const commit = () => {
		if (!edit) return;
		const { layer, isNew, area } = edit;
		const text = layer.text.trim();
		const { font, color, outlineColor, backgroundColor, align } = layer;
		const style = { font, color, outlineColor, backgroundColor, align };
		if (isNew) {
			if (text) {
				addTextLayer(text, style, area);
				selectLayer(null);
			}
		} else if (text) {
			updateTextLayer(layer.id, { text, ...style });
		} else {
			deleteLayer(layer.id);
		}
		setEdit(null);
	};
	const finish = () => {
		commit();
		close();
	};
	// On web, the panel's buttons take focus from the text being typed, so it
	// takes the keyboard back.
	const style = (patch: TextLayerEdit) => {
		setTextStyle((current) => withTextEdit(current, patch));
		if (!edit) {
			updateSelectedText(patch);
			return;
		}
		changeLayer(patch);
		if (Platform.OS === "web") inputRef.current?.focus();
	};
	const setSize = (size: number) => {
		if (!selectedTextLayer || size < MIN_TEXT_SIZE) return;
		const { id, transform } = selectedTextLayer;
		const scale = size / textSize(selectedTextLayer);
		transformLayer(id, {
			...transform,
			scaleX: transform.scaleX * scale,
			scaleY: transform.scaleY * scale,
		});
	};
	// Reported back through `changeSelection`.
	const select = useCallback(
		(selection: TextSelection) => inputRef.current?.select(selection),
		[],
	);

	// Empty, the text is placed and outlined with its placeholder.
	const editedLayer = edit?.layer;
	const shown = useMemo(
		() => editedLayer && withPlaceholder(editedLayer),
		[editedLayer],
	);
	const layout = useMemo(
		() => (editedLayer ? textCaretLayout(editedLayer) : null),
		[editedLayer],
	);

	const clampedSelection = useMemo(
		() =>
			editedLayer && edit
				? clampSelection(edit.selection, editedLayer.text)
				: EMPTY_SELECTION,
		[editedLayer, edit],
	);
	const hasRangeSelection = clampedSelection.start !== clampedSelection.end;
	const showHandles = Boolean(
		isTouchDevice && edit?.focused && (hasRangeSelection || draggingHandle),
	);

	const changeText = useCallback(
		(text: string) => changeLayer({ text }),
		[changeLayer],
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
		value: editedLayer?.text ?? "",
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
		if (!showHandles || !editedLayer || !hasRangeSelection) return null;
		const startRect = textCaretRect(editedLayer, clampedSelection.start);
		const endRect = textCaretRect(
			editedLayer,
			clampedSelection.end,
			"upstream",
		);
		return {
			start: { x: startRect.x, y: startRect.y },
			end: { x: endRect.x, y: endRect.y + endRect.height },
		};
	}, [showHandles, editedLayer, hasRangeSelection, clampedSelection]);

	const editMenu = useMemo((): EditTextMenu | null => {
		if (
			!isTouchDevice ||
			!edit?.focused ||
			!hasRangeSelection ||
			draggingHandle ||
			menuDismissed ||
			!editedLayer ||
			menu.actions.length === 0
		) {
			return null;
		}
		const rects = textSelectionRects(editedLayer, clampedSelection);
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
		edit?.focused,
		hasRangeSelection,
		draggingHandle,
		menuDismissed,
		editedLayer,
		menu.actions,
		clampedSelection,
	]);

	// The canvas's presses reach the latest `select` and `finish` without
	// changing its input on every render.
	const latest = useRef({ select, finish });
	latest.current = { select, finish };
	const canvasInput = useMemo(
		(): CanvasInput | null =>
			editedLayer && shown
				? {
						type: "editText",
						layer: shown,
						text: editedLayer.text,
						selection: clampedSelection,
						indexAt: (point, padding) =>
							textHitIn(editedLayer, point, padding)?.index ?? null,
						hitTest: (point, padding) => textHitIn(editedLayer, point, padding),
						lineRangeAt: (index, affinity) =>
							textVisualLineRange(editedLayer, index, affinity),
						handleLocalPoints,
						editMenu,
						onDraggingHandle: setDraggingHandle,
						onSelect: (selection) => latest.current.select(selection),
						onDone: () => latest.current.finish(),
					}
				: null,
		[editedLayer, shown, clampedSelection, handleLocalPoints, editMenu],
	);

	return {
		edit,
		shown,
		layout,
		showHandles,
		inputRef,
		styledText,
		picker,
		startNew,
		startEditing,
		commit,
		finish,
		style,
		setSize,
		preview: edit ? changeLayer : undefined,
		select,
		canvasInput,
		openPicker: (key: TextColorKey) => {
			if (styledText) setPicker({ layerId: styledText.id, key });
			if (edit && Platform.OS === "web") inputRef.current?.focus();
		},
		closePicker: () => {
			setPicker(null);
			if (edit && Platform.OS === "web") inputRef.current?.focus();
		},
		changeText,
		changeSelection: useCallback(
			(selection: TextSelection) => {
				setMenuDismissed(false);
				change({ selection });
			},
			[change],
		),
		changeFocus: useCallback(
			(focused: boolean) => {
				if (!focused) setMenuDismissed(true);
				change({ focused });
			},
			[change],
		),
		changeComposition: useCallback(
			(composition: CompositionRange | null) => change({ composition }),
			[change],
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
