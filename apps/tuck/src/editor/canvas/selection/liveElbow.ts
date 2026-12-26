import type { Box, Point, Transform } from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import {
	elbowRouteInLayer,
	type LineFrame,
	lineSide,
} from "../../layers/shape/elbowRoute";
import { lineBounds } from "../../layers/shape/lineGeometry";
import {
	isLine,
	type LineParams,
	type LineShapeKind,
	lineBend,
	lineEndTip,
	lineRouting,
	lineStartTip,
} from "../../layers/shape/shape";

export type LineSides = Omit<LineFrame, "rotation">;

/** What the UI thread needs to route an elbow again as it, or its ends, move. */
export type LiveElbow = {
	shape: LineShapeKind;
	strokeWidth: number;
	halfLength: number;
	params: LineParams;
	bend: number;
	// The sides its ends leave from while it lies at `attachedAt`.
	sides: LineSides;
	// Moving the line lets go of every shape that doesn't move with it.
	movedSides: LineSides;
	attachedAt: Transform;
};

/** `movedWith` are the ids of the layers that move when `layer` does. */
export function liveElbowOf(
	layer: Layer,
	movedWith: readonly string[] = [],
): LiveElbow | undefined {
	if (
		layer.type !== "shape" ||
		!isLine(layer) ||
		lineRouting(layer) !== "elbow"
	) {
		return undefined;
	}
	const { startBinding, endBinding } = layer;
	const startSide = lineSide(startBinding?.anchor);
	const endSide = lineSide(endBinding?.anchor);
	return {
		shape: layer.shape,
		strokeWidth: layer.strokeWidth,
		halfLength: layer.length / 2,
		params: {
			startTip: lineStartTip(layer),
			endTip: lineEndTip(layer.shape, layer),
			routing: "elbow",
		},
		bend: lineBend(layer),
		sides: { startSide, endSide },
		movedSides: {
			startSide:
				startBinding && movedWith.includes(startBinding.layerId)
					? startSide
					: null,
			endSide:
				endBinding && movedWith.includes(endBinding.layerId) ? endSide : null,
		},
		attachedAt: layer.transform,
	};
}

export function elbowBox(
	{ shape, strokeWidth, params }: LiveElbow,
	halfLength: number,
	bend: number,
	frame: LineFrame,
): Box {
	"worklet";
	return lineBounds(shape, halfLength, strokeWidth, { ...params, bend }, frame);
}

export function elbowHandle(
	{ strokeWidth }: LiveElbow,
	halfLength: number,
	bend: number,
	frame: LineFrame,
): { middle: Point; bendAxis: Point | null } {
	"worklet";
	return elbowRouteInLayer(halfLength, strokeWidth, bend, frame);
}

/** An elbow's bend as the point `setLayerControl` takes. */
export function bendPoint(bend: number, axis: Point | null): Point {
	"worklet";
	return axis ? { x: axis.x * bend, y: axis.y * bend } : { x: 0, y: 0 };
}
