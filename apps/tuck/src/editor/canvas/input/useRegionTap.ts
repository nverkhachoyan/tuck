import { useCallback } from "react";
import type { SharedValue } from "react-native-reanimated";
import type { EditorDocument } from "../../document/document";
import { hitTestBox, type Point, type Size } from "../../document/geometry";
import type { CanvasRegion } from "../RegionOutline";
import { findLayerAt, type LayerTarget, regionAt } from "../selection/hitTest";
import { layerBounds } from "../selection/layerBounds";
import { insideDocument } from "../strokes/strokeBehaviors";
import type { CanvasLookups } from "./canvasTool";
import { useCanvasTap } from "./useCanvasTap";

export function useRegionTap({
	input,
	scale,
	lookups,
	targets,
	document,
	documentSize,
	tapOnNothing,
	alone,
	enabled = true,
}: {
	input: {
		imageId: string;
		regions: readonly CanvasRegion[];
		onTap: (region: CanvasRegion, point: Point) => void;
	} | null;
	scale: number;
	lookups: CanvasLookups;
	targets: readonly LayerTarget[];
	document: EditorDocument;
	documentSize: Size;
	tapOnNothing: (point: Point | null) => void;
	alone: SharedValue<boolean>;
	enabled?: boolean;
}) {
	const handleRegionTap = useCallback(
		(screenX: number, screenY: number) => {
			if (!input || scale === 0) return;
			const point = lookups.toDocument(screenX, screenY);
			const hit = regionAt(input.regions, point, 10 / scale);
			if (hit) {
				tapOnNothing(null);
				input.onTap(hit, point);
				return;
			}
			const under = findLayerAt(targets, point)?.id ?? null;
			const image = document.layers.find((layer) => layer.id === input.imageId);
			// A locked image can't be hit, and shows only inside the document.
			const onImage =
				under === null
					? image !== undefined &&
						insideDocument(documentSize, point) &&
						hitTestBox(image.transform, layerBounds(image), point)
					: under === input.imageId;
			if (onImage) tapOnNothing({ x: screenX, y: screenY });
			else lookups.tapAway(point);
		},
		[input, scale, lookups, targets, document, documentSize, tapOnNothing],
	);
	return useCanvasTap(handleRegionTap, alone, {
		enabled: enabled && Boolean(input),
	});
}
