import { type RefObject, useMemo, useState } from "react";
import {
	type LayoutChangeEvent,
	PixelRatio,
	Platform,
	type ViewInstance,
} from "react-native";
import { useDerivedValue } from "react-native-reanimated";
import type { EditorDocument } from "../../document/document";
import type { Point } from "../../document/geometry";
import { maxCanvasTextureSize } from "../../render/photoCaches";
import { fullImageLayerIds } from "../imageResolution";
import { RULER_DEPTH } from "./rulerTicks";
import { useCanvasZoom } from "./useCanvasZoom";
import {
	PHOTO_INSET,
	type ViewFrame,
	visibleDocumentArea,
	visibleFrameArea,
} from "./viewport";

const NO_FULL_IMAGES: ReadonlySet<string> = new Set();

// What floating chrome covers of the canvas. The fit leaves out `tray`, a part
// of `bottom`, so opening a tray holds the document still while zoom can still
// rise clear.
export type CanvasInsets = {
	bottom: number;
	tray: number;
};

export type CanvasView = ReturnType<typeof useCanvasViewport>;

/** Where the document sits on the canvas, and which photos that shows in full. */
export function useCanvasViewport({
	document,
	insets,
	rulers,
	containerRef,
	previewUri,
	previewLongSide,
	onWheelZoom,
}: {
	document: EditorDocument;
	insets: CanvasInsets;
	rulers: boolean;
	containerRef: RefObject<ViewInstance | null>;
	previewUri?: (uri: string) => string | null;
	previewLongSide?: number;
	onWheelZoom?: (factor: number, docFocal: Point) => boolean;
}) {
	const [size, setSize] = useState({ width: 0, height: 0 });
	const handleLayout = (event: LayoutChangeEvent) => {
		const { width, height } = event.nativeEvent.layout;
		setSize({ width, height });
	};

	const rulerDepth = rulers ? RULER_DEPTH : 0;
	const { bottom, tray } = insets;
	// Stable between renders: the gesture captures these, and rebuilds when
	// they change.
	const documentSize = useMemo(
		() => ({ width: document.width, height: document.height }),
		[document.width, document.height],
	);
	const frame = useMemo<ViewFrame>(
		() => ({
			documentSize,
			area: {
				x: rulerDepth,
				y: rulerDepth,
				width: size.width - rulerDepth,
				height: size.height - bottom + tray - rulerDepth,
			},
			inset: PHOTO_INSET,
			covered: tray,
		}),
		[documentSize, size, bottom, tray, rulerDepth],
	);
	const canvasZoom = useCanvasZoom(frame, containerRef, onWheelZoom);
	const { viewport, shownViewport } = canvasZoom;

	const [fullImageIds, setFullImageIds] =
		useState<ReadonlySet<string>>(NO_FULL_IMAGES);
	const pixelRatio =
		Platform.OS === "web" ? window.devicePixelRatio || 1 : PixelRatio.get();
	const nextFullImageIds =
		previewUri && previewLongSide && viewport.scale > 0
			? fullImageLayerIds(document.layers, fullImageIds, {
					viewScale: viewport.scale,
					pixelRatio,
					visibleDocument: visibleDocumentArea(frame, viewport),
					visibleFrame: visibleFrameArea(frame, viewport),
					previewLongSide,
					maxTextureSize: maxCanvasTextureSize(),
				})
			: NO_FULL_IMAGES;
	if (nextFullImageIds !== fullImageIds) {
		setFullImageIds(nextFullImageIds);
	}

	const shownTransform = useDerivedValue(() => [
		{ translateX: shownViewport.offsetX.value },
		{ translateY: shownViewport.offsetY.value },
		{ scale: shownViewport.scale.value },
	]);

	return {
		...canvasZoom,
		size,
		handleLayout,
		documentSize,
		frame,
		shownTransform,
		fullImageIds: nextFullImageIds,
	};
}
