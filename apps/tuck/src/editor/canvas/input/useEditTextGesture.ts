import {
	type CaretAffinity,
	DEFAULT_HANDLE_KNOB_RADIUS,
	type EditMenuAction,
	type HitTestResult,
	type SelectionHandlePoints,
	type TextSelection,
	useCanvasTextGesture,
	useSelectionHandleGesture,
} from "@tuck/skia-text-input";
import { type RefObject, useCallback, useEffect, useMemo } from "react";
import { Platform, type ViewInstance } from "react-native";
import { useSimultaneousGestures } from "react-native-gesture-handler";
import {
	type Point,
	type Rect,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import { HIT_PADDING_PX } from "../selection/hitTest";
import {
	type DocumentViewport,
	documentPointToView,
	viewPointToDocument,
} from "../viewport/viewport";
import { TAP_SLOP_PX } from "./pointerTravel";

export type EditTextMenu = {
	actions: readonly EditMenuAction[];
	/** Selection bounding box in text space. */
	localBounds: Rect;
};

// `indexAt`/`hitTest` take a point in text space, returning null more than
// `padding` layer units off the text. A null `padding` returns the nearest index instead.
export type EditText = {
	layer: Layer;
	// Where the space the text is laid out in lands on the canvas: the layer's
	// transform, except where the text turns apart from its layer. Points and
	// rects here are in that space.
	textTransform: Transform;
	text: string;
	selection?: TextSelection;
	indexAt: (point: Point, padding: number | null) => number | null;
	hitTest?: (point: Point, padding: number | null) => HitTestResult | null;
	lineRangeAt?: (index: number, affinity?: CaretAffinity) => TextSelection;
	handleLocalPoints?: { start: Point; end: Point } | null;
	editMenu?: EditTextMenu | null;
	onDraggingHandle?: (dragging: boolean) => void;
	onSelect: (selection: TextSelection) => void;
	onTap: () => void;
	onDone: () => void;
};

const ignore = () => {};
const EMPTY_SELECTION: TextSelection = { start: 0, end: 0 };

export function useEditTextGesture({
	edit,
	viewport,
	onCursor,
}: {
	edit: EditText | null;
	viewport: DocumentViewport;
	onCursor: (cursor: "default" | "text") => void;
}) {
	const { scale } = viewport;
	const hitTestView = useCallback(
		(
			screenX: number,
			screenY: number,
			clamp: boolean,
		): HitTestResult | null => {
			if (!edit || scale === 0) return null;
			const transform = edit.textTransform;
			const point = viewPointToDocument(viewport, { x: screenX, y: screenY });
			const padding = HIT_PADDING_PX / (scale * transform.scaleX);
			const local = toLayerSpace(transform, point);
			if (edit.hitTest) {
				return edit.hitTest(local, clamp ? null : padding);
			}
			const index = edit.indexAt(local, clamp ? null : padding);
			return index === null ? null : { index, affinity: "downstream" };
		},
		[edit, scale, viewport],
	);

	const handlePoints = useMemo((): SelectionHandlePoints | null => {
		if (!edit?.handleLocalPoints || scale === 0) return null;
		const transform = edit.textTransform;
		// Match `SelectionHandles` knob centers (`±knobRadius` screen px along local Y).
		const knobOffset = DEFAULT_HANDLE_KNOB_RADIUS / (scale * transform.scaleX);
		return {
			start: documentPointToView(
				viewport,
				toDocumentSpace(transform, {
					x: edit.handleLocalPoints.start.x,
					y: edit.handleLocalPoints.start.y - knobOffset,
				}),
			),
			end: documentPointToView(
				viewport,
				toDocumentSpace(transform, {
					x: edit.handleLocalPoints.end.x,
					y: edit.handleLocalPoints.end.y + knobOffset,
				}),
			),
		};
	}, [edit, scale, viewport]);

	const handle = useSelectionHandleGesture({
		selection: edit?.selection ?? EMPTY_SELECTION,
		handlePoints,
		hitTest: useCallback(
			(x: number, y: number) => hitTestView(x, y, true),
			[hitTestView],
		),
		onSelect: edit?.onSelect ?? ignore,
		onDraggingChange: edit?.onDraggingHandle,
		enabled: Boolean(edit && handlePoints),
	});

	const textGesture = useCanvasTextGesture({
		text: edit?.text ?? "",
		hitTest: hitTestView,
		lineRangeAt: edit?.lineRangeAt,
		selection: edit?.selection,
		onSelect: edit?.onSelect ?? ignore,
		onTap: edit?.onTap,
		onDone: edit?.onDone ?? ignore,
		onCursor,
		tapSlop: TAP_SLOP_PX,
		standsAside: handle.isOnHandle,
		enabled: Boolean(edit),
	});

	return useSimultaneousGestures(handle.gesture, textGesture);
}

// While text is typed, a press in `containerRef` leaves the caret in the hidden
// text input on web.
export function useKeepTextFocus(
	containerRef: RefObject<ViewInstance | null>,
	keepFocus: boolean,
) {
	useEffect(() => {
		if (Platform.OS !== "web" || !keepFocus) return;
		const node = containerRef.current as unknown as HTMLElement | null;
		const holdFocus = (event: MouseEvent) => event.preventDefault();
		node?.addEventListener("mousedown", holdFocus, true);
		return () => node?.removeEventListener("mousedown", holdFocus, true);
	}, [containerRef, keepFocus]);
}
