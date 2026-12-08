import type { ReactNode } from "react";
import type { DerivedValue, SharedValue } from "react-native-reanimated";
import type { SkPath } from "react-native-skia";
import type { Point } from "../../document/geometry";
import type { ColorMatrix } from "../../layers/image/adjustments";
import type { Layer } from "../../layers/layer";
import type { CanvasTool } from "../input/canvasTool";
import type { LiveTransform } from "../selection/liveTransform";

// `points` are in document space; `landedId` lets the scene stop drawing the
// live stroke in the same render the document commits it, avoiding a blink.
export type LiveStroke = {
	tool: CanvasTool;
	points: SharedValue<number[]>;
	id: SharedValue<number>;
	landedId: number;
	reaches: (layer: Layer) => boolean;
	startsLayer: boolean;
	erasePath: DerivedValue<SkPath> | null;
	nearDrawings: SharedValue<Record<string, boolean>> | null;
	crossed: SharedValue<string[]> | null;
	crossedStrokes: SharedValue<Record<string, number[]>> | null;
	hoveredStroke: DerivedValue<HoveredStroke | null> | null;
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
};

export type StrokeKind<T extends CanvasTool = CanvasTool> = {
	reaches: (tool: T, layer: Layer, selectedId: string | null) => boolean;
	startsLayer: (selectedId: string | null) => boolean;
	renderInLayer?: (props: LayerStrokeProps & { tool: T }) => ReactNode;
	renderNewLayer?: (
		stroke: LiveStroke,
		tool: T,
		viewScale: DerivedValue<number>,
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
