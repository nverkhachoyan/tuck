import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { useSimultaneousGestures } from "react-native-gesture-handler";
import { Skia, type SkParagraph, type SkPicture } from "react-native-skia";
import {
	registerCanvasKitFallback,
	unregisterCanvasKitFallback,
} from "./canvasKitFinalizer.ts";
import {
	type CaretLayout,
	createCaretLayout,
	type HitTestResult,
	type TextDirection,
	type TextPoint,
	type TextRect,
} from "./caretLayout.ts";
import { type ClipboardAdapter, useEditMenu } from "./EditMenu.tsx";
import type {
	CompositionRange,
	HiddenTextInputHandle,
	HiddenTextInputProps,
} from "./HiddenTextInput.tsx";
import { createResourceLifecycle } from "./resourceLifecycle.ts";
import {
	DEFAULT_HANDLE_KNOB_RADIUS,
	type SelectionHandlePoints,
	useSelectionHandleGesture,
} from "./SelectionHandles.tsx";
import { clampSelection, type TextSelection } from "./selection.ts";
import { useCanvasTextGesture } from "./useCanvasTextGesture.ts";

export type UseSkiaTextInputOptions = {
	value: string;
	onChangeText: (text: string) => void;
	/** Available layout width for wrapping in canvas units (`<= 0` defers layout). */
	width: number;
	/** Builds a styled `SkParagraph` for any text string (called for text, caret layout, and placeholder). */
	buildParagraph: (text: string) => SkParagraph;
	/** Optional separate builder for the placeholder (defaults to `buildParagraph`). */
	buildPlaceholderParagraph?: (text: string) => SkParagraph;
	placeholder?: string;
	textDirection?: TextDirection;
	/** Top-left offset of the paragraph inside the gesture view (default `{ x: 0, y: 0 }`). */
	origin?: TextPoint;
	/** Extra hit padding around the paragraph bounds in view points (default `8`). */
	hitPadding?: number;
	multiline?: boolean;
	editable?: boolean;
	readOnly?: boolean;
	maxLength?: number;
	autoFocus?: boolean;
	initialSelection?: TextSelection;
	clipboard?: ClipboardAdapter;
	/** Show touch selection handles when a range is selected (default: `true` on native, `false` on web). */
	showHandles?: boolean;
	/** Show floating Cut/Copy/Paste/Select All menu on selection (default: `true` on native, `false` on web). */
	showEditMenu?: boolean;
	returnKeyType?: HiddenTextInputProps["returnKeyType"];
	submitBehavior?: HiddenTextInputProps["submitBehavior"];
	autoCorrect?: HiddenTextInputProps["autoCorrect"];
	autoCapitalize?: HiddenTextInputProps["autoCapitalize"];
	autoComplete?: HiddenTextInputProps["autoComplete"];
	spellCheck?: HiddenTextInputProps["spellCheck"];
	keyboardType?: HiddenTextInputProps["keyboardType"];
	keyboardAppearance?: HiddenTextInputProps["keyboardAppearance"];
	accessibilityLabel?: string;
	onFocusChange?: (focused: boolean) => void;
	onSelectionChange?: (selection: TextSelection) => void;
	onCompositionChange?: (composition: CompositionRange | null) => void;
	onSubmitEditing?: () => void;
	onDone?: () => void;
};

type TrackedPicture = {
	picture: SkPicture;
	height: number;
	token: object;
	registered: boolean;
	disposed: boolean;
};

const EMPTY_RECT: TextRect = { x: 0, y: 0, width: 0, height: 0 };

function deferAfterDraw(callback: () => void) {
	if (Platform.OS === "web" && typeof requestAnimationFrame === "function") {
		requestAnimationFrame(() => {
			requestAnimationFrame(callback);
		});
	} else {
		setTimeout(callback, 0);
	}
}

function disposePicture(entry: TrackedPicture) {
	if (entry.disposed) return;
	entry.disposed = true;
	// On native, JSI `sk_sp<SkPicture>` releases safely after async render threads
	// finish; synchronous `dispose()` would race with an in-flight draw.
	if (Platform.OS !== "web") return;
	deferAfterDraw(() => {
		if (entry.registered) unregisterCanvasKitFallback(entry.token);
		entry.picture.dispose?.();
	});
}

function trackPicture(picture: SkPicture, height: number): TrackedPicture {
	const token = {};
	const registered = registerCanvasKitFallback(picture, token);
	return { picture, height, token, registered, disposed: false };
}

function recordFromPaint(
	width: number,
	height: number,
	paint:
		| ((
				canvas: ReturnType<
					ReturnType<typeof Skia.PictureRecorder>["beginRecording"]
				>,
		  ) => void)
		| null,
): TrackedPicture {
	const margin = Math.max(32, height);
	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(-margin, -margin, width + margin * 2, height + margin * 2),
	);
	paint?.(canvas);
	const picture = recorder.finishRecordingAsPicture();
	recorder.dispose();
	return trackPicture(picture, height);
}

function recordPlaceholderPicture(
	text: string,
	width: number,
	buildParagraph: (text: string) => SkParagraph,
): TrackedPicture {
	const paragraph = buildParagraph(text || " ");
	paragraph.layout(width);
	const height = paragraph.getHeight();
	const tracked = recordFromPaint(width, height, (canvas) => {
		paragraph.paint(canvas, 0, 0);
	});
	paragraph.dispose?.();
	return tracked;
}

/**
 * High-level controller hook that wires `createCaretLayout` (with Strict Mode–safe
 * disposal), single-pass `SkPicture` recording, directional selection, soft-wrap
 * affinity, IME composition, multi-tap + handle gestures, and edit-menu actions.
 */
export function useSkiaTextInput({
	value,
	onChangeText,
	width,
	buildParagraph,
	buildPlaceholderParagraph,
	placeholder = "",
	textDirection = "ltr",
	origin = { x: 0, y: 0 },
	hitPadding = 8,
	multiline = true,
	editable = true,
	readOnly = false,
	maxLength,
	autoFocus = false,
	initialSelection,
	clipboard,
	showHandles = Platform.OS !== "web",
	showEditMenu = Platform.OS !== "web",
	returnKeyType,
	submitBehavior,
	autoCorrect,
	autoCapitalize,
	autoComplete,
	spellCheck,
	keyboardType,
	keyboardAppearance,
	accessibilityLabel,
	onFocusChange,
	onSelectionChange,
	onCompositionChange,
	onSubmitEditing,
	onDone,
}: UseSkiaTextInputOptions) {
	const isEditable = editable && !readOnly;
	const inputRef = useRef<HiddenTextInputHandle>(null);
	const resolvedInitial: TextSelection = initialSelection ?? {
		start: value.length,
		end: value.length,
	};
	const [selection, setSelection] = useState<TextSelection>(() =>
		clampSelection(resolvedInitial, value),
	);
	const [focused, setFocused] = useState(false);
	const [composition, setComposition] = useState<CompositionRange | null>(null);
	const [cursor, setCursor] = useState<"default" | "text">("default");
	const [draggingHandle, setDraggingHandle] = useState(false);
	const [menuDismissed, setMenuDismissed] = useState(false);

	const layoutWidth = width > 0 ? width : 0;

	const layout: CaretLayout | null = useMemo(
		() =>
			layoutWidth > 0
				? createCaretLayout(value, layoutWidth, buildParagraph, {
						textDirection,
					})
				: null,
		[value, layoutWidth, buildParagraph, textDirection],
	);
	const [layoutLifecycle] = useState(() =>
		createResourceLifecycle<CaretLayout>(
			(item) => item.dispose(),
			deferAfterDraw,
		),
	);
	useEffect(() => layoutLifecycle.mount(layout), [layoutLifecycle, layout]);

	const isPlaceholder = value.length === 0 && placeholder.length > 0;
	const trackedPicture: TrackedPicture | null = useMemo(() => {
		if (!layout || layoutWidth <= 0) return null;
		if (isPlaceholder) {
			return recordPlaceholderPicture(
				placeholder,
				layoutWidth,
				buildPlaceholderParagraph ?? buildParagraph,
			);
		}
		if (value.length === 0) {
			return recordFromPaint(layoutWidth, layout.height, null);
		}
		return recordFromPaint(layoutWidth, layout.height, (canvas) => {
			layout.paint(canvas, 0, 0);
		});
	}, [
		layout,
		layoutWidth,
		isPlaceholder,
		placeholder,
		value.length,
		buildPlaceholderParagraph,
		buildParagraph,
	]);
	const [pictureLifecycle] = useState(() =>
		createResourceLifecycle<TrackedPicture>(disposePicture, deferAfterDraw),
	);
	useEffect(
		() => pictureLifecycle.mount(trackedPicture),
		[pictureLifecycle, trackedPicture],
	);

	const picture = trackedPicture?.picture ?? null;
	const height = trackedPicture?.height ?? 0;

	const clampedSelection = useMemo(
		() => clampSelection(selection, value),
		[selection, value],
	);
	const collapsed = clampedSelection.start === clampedSelection.end;

	const caretRect: TextRect = useMemo(
		() =>
			layout
				? layout.caretRect(clampedSelection.start, clampedSelection.affinity)
				: EMPTY_RECT,
		[layout, clampedSelection.start, clampedSelection.affinity],
	);

	const selectionRects: TextRect[] = useMemo(
		() => (!layout || collapsed ? [] : layout.selectionRects(clampedSelection)),
		[layout, collapsed, clampedSelection],
	);

	const compositionRects: TextRect[] = useMemo(
		() =>
			layout && composition && composition.start < composition.end
				? layout.selectionRects({
						start: composition.start,
						end: composition.end,
					})
				: [],
		[layout, composition],
	);

	const startHandleRect: TextRect | null = useMemo(
		() =>
			!layout || collapsed ? null : layout.caretRect(clampedSelection.start),
		[layout, collapsed, clampedSelection.start],
	);
	const endHandleRect: TextRect | null = useMemo(
		() =>
			!layout || collapsed
				? null
				: layout.caretRect(clampedSelection.end, "upstream"),
		[layout, collapsed, clampedSelection.end],
	);

	const handleSelectionChange = useCallback(
		(next: TextSelection) => {
			setSelection(next);
			setMenuDismissed(false);
			onSelectionChange?.(next);
		},
		[onSelectionChange],
	);

	const handleFocusChange = useCallback(
		(next: boolean) => {
			setFocused(next);
			if (!next) setMenuDismissed(true);
			onFocusChange?.(next);
		},
		[onFocusChange],
	);

	const handleCompositionChange = useCallback(
		(next: CompositionRange | null) => {
			setComposition(next);
			onCompositionChange?.(next);
		},
		[onCompositionChange],
	);

	const select = useCallback((next: TextSelection) => {
		inputRef.current?.select(next);
	}, []);

	const applyEdit = useCallback(
		(nextText: string, nextSelection: TextSelection) => {
			if (inputRef.current) {
				inputRef.current.applyEdit(nextText, nextSelection);
			} else {
				onChangeText(nextText);
				select(nextSelection);
			}
		},
		[onChangeText, select],
	);

	const originX = origin.x;
	const originY = origin.y;

	const hitTestView = useCallback(
		(viewX: number, viewY: number, clamp: boolean): HitTestResult | null => {
			if (!layout || layoutWidth <= 0) return null;
			const x = viewX - originX;
			const y = viewY - originY;
			if (!clamp) {
				const inside =
					x >= -hitPadding &&
					x <= layoutWidth + hitPadding &&
					y >= -hitPadding &&
					y <= Math.max(height, layout.height) + hitPadding;
				if (!inside) return null;
			}
			return layout.hitTest({ x, y });
		},
		[originX, originY, hitPadding, layoutWidth, height, layout],
	);

	const handlePoints: SelectionHandlePoints | null = useMemo(() => {
		if (!showHandles || !focused || !startHandleRect || !endHandleRect) {
			return null;
		}
		return {
			start: {
				x: originX + startHandleRect.x,
				y: originY + startHandleRect.y - DEFAULT_HANDLE_KNOB_RADIUS,
			},
			end: {
				x: originX + endHandleRect.x,
				y:
					originY +
					endHandleRect.y +
					endHandleRect.height +
					DEFAULT_HANDLE_KNOB_RADIUS,
			},
		};
	}, [showHandles, focused, startHandleRect, endHandleRect, originX, originY]);

	const handle = useSelectionHandleGesture({
		selection: clampedSelection,
		handlePoints,
		hitTest: useCallback(
			(x: number, y: number) => hitTestView(x, y, true),
			[hitTestView],
		),
		onSelect: select,
		onDraggingChange: setDraggingHandle,
		enabled: showHandles && focused && (!collapsed || draggingHandle),
	});

	const handleDone = useCallback(() => {
		if (onDone) onDone();
		else inputRef.current?.blur();
	}, [onDone]);

	const lineRangeAt = useCallback(
		(index: number, affinity?: "upstream" | "downstream") =>
			layout
				? layout.visualLineRange(index, affinity)
				: { start: 0, end: value.length },
		[layout, value.length],
	);

	const textGesture = useCanvasTextGesture({
		text: value,
		hitTest: hitTestView,
		lineRangeAt,
		selection: clampedSelection,
		onSelect: select,
		// Android's Back hides the keyboard but leaves the input focused.
		onTap: () => inputRef.current?.focus(),
		onDone: handleDone,
		onCursor: setCursor,
		standsAside: handle.isOnHandle,
		enabled: true,
	});

	const gesture = useSimultaneousGestures(handle.gesture, textGesture);

	const menuState = useEditMenu({
		value,
		selection: clampedSelection,
		editable: isEditable,
		multiline,
		maxLength,
		clipboard,
		onChangeText,
		onSelect: select,
		onApplyEdit: applyEdit,
		onAction: (action) => {
			if (action !== "selectAll") setMenuDismissed(true);
		},
	});

	const editMenuVisible =
		showEditMenu &&
		focused &&
		!collapsed &&
		!draggingHandle &&
		!menuDismissed &&
		menuState.actions.length > 0 &&
		selectionRects.length > 0;

	const editMenuAnchor: TextPoint | null = useMemo(() => {
		if (selectionRects.length === 0) return null;
		const first = selectionRects[0];
		return {
			x: originX + first.x + first.width / 2,
			y: originY + first.y,
		};
	}, [selectionRects, originX, originY]);

	const editMenuBelowAnchor: TextPoint | null = useMemo(() => {
		if (selectionRects.length === 0) return null;
		const last = selectionRects[selectionRects.length - 1];
		return {
			x: originX + last.x + last.width / 2,
			y: originY + last.y + last.height,
		};
	}, [selectionRects, originX, originY]);

	const inputProps: HiddenTextInputProps = {
		ref: inputRef,
		value,
		initialSelection: resolvedInitial,
		onChangeText,
		onSelectionChange: handleSelectionChange,
		onFocusChange: handleFocusChange,
		onCompositionChange: handleCompositionChange,
		onDone: handleDone,
		onSubmitEditing,
		layout,
		autoFocus,
		multiline,
		editable,
		readOnly,
		maxLength,
		returnKeyType,
		submitBehavior,
		autoCorrect,
		autoCapitalize,
		autoComplete,
		spellCheck,
		keyboardType,
		keyboardAppearance,
		accessibilityLabel,
	};

	return {
		inputRef,
		inputProps,
		layout,
		picture,
		isPlaceholder,
		height: layout ? Math.max(height, layout.height) : 0,
		selection: clampedSelection,
		focused,
		composition,
		cursor,
		draggingHandle,
		caretRect,
		selectionRects,
		compositionRects,
		startHandleRect,
		endHandleRect,
		showHandles: showHandles && focused && !collapsed,
		gesture,
		select,
		editMenu: {
			...menuState,
			visible: editMenuVisible,
			anchor: editMenuAnchor,
			belowAnchor: editMenuBelowAnchor,
		},
	};
}
