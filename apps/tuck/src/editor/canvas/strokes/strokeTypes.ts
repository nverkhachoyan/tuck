import type { ReactNode } from "react";
import type { DerivedValue, SharedValue } from "react-native-reanimated";
import type { SkPath } from "react-native-skia";
import type { Point, Size } from "../../document/geometry";
import type { ColorMatrix } from "../../layers/image/adjustments";
import type { Layer } from "../../layers/layer";
import type { ConnectorPortTarget } from "../../layers/shape/connectorBindings";
import type { CanvasTool } from "../input/canvasTool";
import type { LiveBrushSize } from "../input/useBrushSizing";
import type { LiveTransform } from "../selection/liveTransform";

// Drawn live until `landedId` says the document has it. Clearing `points` instead
// would blink: a shared value redraws the canvas before the new document renders.
export type LiveStroke = {
	tool: CanvasTool;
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
	// Shape ids, then stroke indices by drawing id, dimmed until the Eraser lifts.
	crossed: SharedValue<string[]> | null;
	crossedStrokes: SharedValue<Record<string, number[]>> | null;
	hoveredStroke: DerivedValue<HoveredStroke | null> | null;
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

export function unlanded(stroke: LiveStroke): number[] {
	"worklet";
	return stroke.id.value > stroke.landedId ? stroke.points.value : [];
}

export function dragEnds(points: number[]): [Point, Point] {
	"worklet";
	return [
		{ x: points[0], y: points[1] },
		{ x: points[points.length - 2], y: points[points.length - 1] },
	];
}
