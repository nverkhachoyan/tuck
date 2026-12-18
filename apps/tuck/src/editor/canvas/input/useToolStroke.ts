import { useCallback, useEffect, useMemo, useState } from "react";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import type { EditorDocument } from "../../document/document";
import type { Point, Size } from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import { findLayerAt, type LayerTarget } from "../selection/hitTest";
import {
	canAddTo,
	strokeBehaviorOf,
	strokeIntent,
} from "../strokes/strokeBehaviors";
import type { LiveStroke } from "../strokes/strokeTypes";
import {
	type CanvasHover,
	useEraseTracking,
} from "../strokes/useEraseTracking";
import type { DocumentViewport } from "../viewport/viewport";
import type { CanvasLookups, CanvasTool, ToolStroke } from "./canvasTool";
import { usePaintGesture } from "./usePaintGesture";
import { usePenNib } from "./usePenNib";

// `landedStrokeId` advances in the same render as the document update so the
// scene stops drawing the live stroke only once the committed layer renders.
export function useToolStroke({
	tool,
	viewport,
	scale,
	documentSize,
	document,
	targets,
	selectedLayer,
	lookups,
	shiftHeld,
	altHeld,
	shouldTakeDrag,
	onToolStroke,
	onSelectLayer,
	onTapLayer,
	onToolInteractionEnd,
	hover = null,
	enabled = true,
}: {
	tool: CanvasTool | null;
	viewport: DocumentViewport;
	scale: number;
	documentSize: Size;
	document: EditorDocument;
	targets: readonly LayerTarget[];
	selectedLayer: Layer | undefined;
	lookups: CanvasLookups;
	shiftHeld: SharedValue<boolean>;
	altHeld: SharedValue<boolean>;
	// Worklet; returns true when this gesture owns the touch-down point.
	shouldTakeDrag?: (screenX: number, screenY: number) => boolean;
	onToolStroke?: (stroke: ToolStroke) => void;
	onSelectLayer?: (id: string | null) => void;
	onTapLayer?: (id: string, point: Point) => void;
	onToolInteractionEnd?: () => void;
	hover?: CanvasHover | null;
	enabled?: boolean;
}) {
	const strokePoints = useSharedValue<number[]>([]);
	const strokeId = useSharedValue(0);
	const painting = useSharedValue(false);
	const nib = usePenNib();
	const [landedStrokeId, setLandedStrokeId] = useState(0);
	const paintEnabled = enabled && Boolean(tool);
	useEffect(() => {
		if (!paintEnabled) painting.value = false;
	}, [paintEnabled, painting]);
	const handleStroke = useCallback(
		(
			points: number[],
			id: number,
			startedAt: number,
			endedAt: number,
			shares: number[],
		) => {
			if (!tool || points.length < 2) return;
			setLandedStrokeId(id);
			onToolInteractionEnd?.();
			const intent = strokeIntent(
				tool,
				points,
				scale,
				documentSize,
				{ startedAt, endedAt },
				shares,
				{ shift: shiftHeld.value, alt: altHeld.value },
			);
			switch (intent.type) {
				case "finish":
					onToolStroke?.(intent.stroke);
					break;
				case "tapAway":
					lookups.tapAway(intent.point);
					break;
				case "select": {
					const hit = findLayerAt(targets, intent.point);
					const tapped = document.layers.find((layer) => layer.id === hit?.id);
					if (tapped?.type === intent.kind) {
						onSelectLayer?.(tapped.id);
						onTapLayer?.(tapped.id, intent.point);
					} else if (intent.fallbackStroke) {
						onToolStroke?.(intent.fallbackStroke);
					} else {
						onSelectLayer?.(null);
					}
					break;
				}
				case "none":
					break;
			}
		},
		[
			tool,
			onToolStroke,
			onToolInteractionEnd,
			onSelectLayer,
			onTapLayer,
			lookups,
			documentSize,
			scale,
			targets,
			document,
			shiftHeld,
			altHeld,
		],
	);
	const { onSegment, fields: eraseFields } = useEraseTracking({
		tool,
		viewport,
		scale,
		document,
		targets,
		strokePoints,
		strokeId,
		landedStrokeId,
		hover,
	});
	const paintOptions = tool
		? strokeBehaviorOf(tool).paintOptions?.(tool)
		: undefined;
	const paintGesture = usePaintGesture({
		viewport,
		points: strokePoints,
		strokeId,
		onStroke: handleStroke,
		shouldTakeDrag,
		straighten: paintOptions?.straighten ?? false,
		straightenAtStart: paintOptions?.straightenAtStart ?? false,
		smoothing: paintOptions?.smoothing ?? 0,
		shiftHeld,
		nib: paintOptions?.tapered ? nib : null,
		onSegment,
		active: painting,
		enabled: paintEnabled,
	});
	const liveStroke = useMemo<LiveStroke | null>(() => {
		if (!tool) return null;
		const appendLayerId =
			selectedLayer && canAddTo(tool, selectedLayer) ? selectedLayer.id : null;
		const behavior = strokeBehaviorOf(tool);
		return {
			tool,
			points: strokePoints,
			shares: nib.shares,
			id: strokeId,
			landedId: landedStrokeId,
			previewsInLayer: (layer: Layer) =>
				behavior.previewsInLayer?.(tool, layer, appendLayerId) ?? false,
			previewsNewLayer: behavior.previewsNewLayer?.(appendLayerId) ?? false,
			shiftHeld,
			altHeld,
			...eraseFields,
		};
	}, [
		tool,
		strokePoints,
		nib,
		strokeId,
		landedStrokeId,
		selectedLayer,
		shiftHeld,
		altHeld,
		eraseFields,
	]);
	return { paintGesture, liveStroke, painting };
}
