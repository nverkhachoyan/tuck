import type { ReactNode } from "react";
import type { DerivedValue, SharedValue } from "react-native-reanimated";
import type { SkPath } from "react-native-skia";
import type { Point, Size } from "../../document/geometry";
import type { ColorMatrix } from "../../layers/image/adjustments";
import type { Layer } from "../../layers/layer";
import type { ConnectorPortTarget } from "../../layers/shape/connectorBindings";
import type { CanvasTool } from "../input/canvasTool";
import type { StrokePlaces } from "../input/strokePlaces";
import type { LiveBrushSize } from "../input/useBrushSizing";
import type { LiveTransform } from "../selection/liveTransform";
import type { EraseFades, StrokeOpacities } from "./eraseFades";

// Drawn live until `landedId` says the document has it. Clearing `points` instead
// would blink: a shared value redraws the canvas before the new document renders.
export type LiveStroke = {
	tool: CanvasTool;
	// Holds it and those finished before it, which the canvas may not show in the
	// document yet.
	places: StrokePlaces;
	// Flat pairs in document space.
	points: SharedValue<number[]>;
	// A tapered pen's `PenNib.shares`.
	shares: SharedValue<number[]>;
	id: SharedValue<number>;
	landedId: number;
	previewsInLayer: (layer: Layer) => boolean;
	previewsNewLayer: boolean;
	erasePath: DerivedValue<SkPath> | null;
	// By drawing id: only drawings the Eraser has come near save a layer for it.
	nearDrawings: SharedValue<Record<string, boolean>> | null;
	erase: {
		mode: "stroke" | "eraser";
		fades: EraseFades;
		// Worklet; what `SyncErase` queues for this version of the document.
		show: () => void;
		// By drawing id, for the drawings the Stroke eraser reaches.
		opacities: ReadonlyMap<string, StrokeOpacities>;
	} | null;
	shiftHeld?: SharedValue<boolean>;
	altHeld?: SharedValue<boolean>;
	singleHeld?: SharedValue<boolean>;
	connectorTargets?: SharedValue<readonly ConnectorPortTarget[]>;
	live?: LiveTransform;
};

export type HoveredStroke = { id: string; index: number };

export const DIMMED_OPACITY = 0.33;

type LayerStrokeProps = {
	layer: Layer;
	uri?: string;
	stroke: LiveStroke;
	live: LiveTransform;
	matrix?: DerivedValue<ColorMatrix>;
	selectionColor: string | undefined;
	dimmed: boolean;
	onImageError: (error: unknown) => void;
};

export type StrokeOverlayProps<T extends CanvasTool = CanvasTool> = {
	tool: T;
	ring: {
		x: DerivedValue<number>;
		y: DerivedValue<number>;
		shown: SharedValue<boolean>;
	};
	scale: DerivedValue<number>;
	stroke: LiveStroke | null;
	selectionColor: string;
	// Only for a brush a drag can size.
	sizing?: { live: LiveBrushSize; shortSide: number };
};

export type StrokeRenderer<T extends CanvasTool = CanvasTool> = {
	renderInLayer?: (props: LayerStrokeProps & { tool: T }) => ReactNode;
	renderNewLayer?: (
		stroke: LiveStroke,
		tool: T,
		viewScale: DerivedValue<number>,
		documentSize?: Size,
	) => ReactNode;
	renderOverlay?: (props: StrokeOverlayProps<T>) => ReactNode;
};

// Stroke `id`, or a later one that took its place.
export function strokeInPlace(stroke: LiveStroke, id: number): LiveStroke {
	return {
		...stroke,
		...stroke.places[id % stroke.places.length],
		landedId: id - 1,
	};
}

export function unlanded(stroke: LiveStroke): number[] {
	"worklet";
	return stroke.id.value > stroke.landedId ? stroke.points.value : [];
}

// The points of each stroke the canvas doesn't show in the document yet, oldest first.
export function unlandedStrokes(
	places: StrokePlaces,
	landedId: number,
): number[][] {
	"worklet";
	const strokes: number[][] = [];
	for (let next = landedId + 1; next <= landedId + places.length; next++) {
		const { id, points } = places[next % places.length];
		if (id.value > landedId && points.value.length > 0) {
			strokes.push(points.value);
		}
	}
	return strokes;
}

export function dragEnds(points: number[]): [Point, Point] {
	"worklet";
	return [
		{ x: points[0], y: points[1] },
		{ x: points[points.length - 2], y: points[points.length - 1] },
	];
}
