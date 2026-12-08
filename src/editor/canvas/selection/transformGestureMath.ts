import {
	type Box,
	boundingBox,
	type Point,
	type Transform,
	toLayerSpace,
} from "../../document/geometry.ts";
import {
	handleSides,
	type ResizeHandle,
	type ResizeMode,
	resizeByDrag,
	resizeLockedByDrag,
} from "./handleGeometry.ts";
import { dragLineEnd } from "./shapeDrag.ts";
import {
	type AxisLines,
	ROTATION_SNAP,
	snapAngle,
	snapSides,
	snapSpan,
} from "./snapping.ts";

const MIN_LAYER_SCALE = 0.2;
const MAX_LAYER_SCALE = 8;
// Snap reach and minimum free-resize box size, in screen pixels.
const SNAP_PX = 8;
const MIN_BOX_PX = 12;

export function clampScale(scale: number): number {
	"worklet";
	return Math.min(MAX_LAYER_SCALE, Math.max(MIN_LAYER_SCALE, scale));
}

export function computeSnappedMove(
	transform: Transform,
	box: Box,
	x: number,
	y: number,
	lines: { x: AxisLines; y: AxisLines },
	viewScale: number,
): {
	snappedX: number | null;
	snappedY: number | null;
	guideX: number | null;
	guideY: number | null;
} {
	"worklet";
	const tolerance = SNAP_PX / viewScale;
	const extent = boundingBox(transform, box);
	const snapX = snapSpan(
		x,
		extent.halfWidth,
		lines.x.edges,
		lines.x.centers,
		tolerance,
	);
	const snapY = snapSpan(
		y,
		extent.halfHeight,
		lines.y.edges,
		lines.y.centers,
		tolerance,
	);
	return {
		snappedX: snapX?.center ?? null,
		snappedY: snapY?.center ?? null,
		guideX: snapX?.line ?? null,
		guideY: snapY?.line ?? null,
	};
}

export function computeScaledPair(
	scale: number,
	fromScaleX: number,
	fromScaleY: number,
): { scaleX: number; scaleY: number } {
	"worklet";
	const scaleX = clampScale(scale);
	return {
		scaleX,
		scaleY: fromScaleY * (scaleX / fromScaleX),
	};
}

export function computeSnappedRotation(angle: number): number | null {
	"worklet";
	return snapAngle(angle, Math.PI / 2, ROTATION_SNAP);
}

export function computeResizedFrame(
	start: Transform,
	box: Box,
	handle: ResizeHandle,
	from: Point,
	to: Point,
	lines: { x: AxisLines; y: AxisLines },
	viewScale: number,
	aspectLocked: boolean,
	mode: ResizeMode,
): {
	transform: Transform;
	box: Box;
	guideX: number | null;
	guideY: number | null;
	resizedBox: boolean;
} {
	"worklet";
	const minSize =
		MIN_BOX_PX / (viewScale * Math.min(start.scaleX, start.scaleY));
	const a = toLayerSpace(start, from);
	const b = toLayerSpace(start, to);
	const { offset, guideX, guideY } = snapSides(
		start,
		box,
		handleSides(handle),
		{ x: b.x - a.x, y: b.y - a.y },
		lines,
		SNAP_PX / viewScale,
		minSize,
	);
	const next = aspectLocked
		? resizeLockedByDrag(start, box, handle, offset, minSize)
		: resizeByDrag(start, box, handle, offset, minSize);
	if (mode === "stretch") {
		return {
			transform: {
				...next.transform,
				scaleX: start.scaleX * (next.box.halfWidth / box.halfWidth),
				scaleY: start.scaleY * (next.box.halfHeight / box.halfHeight),
			},
			box,
			guideX,
			guideY,
			resizedBox: false,
		};
	}
	return {
		transform: next.transform,
		box: next.box,
		guideX,
		guideY,
		resizedBox: mode === "box",
	};
}

export function computeLineEndDrag(
	start: Transform,
	box: Box,
	handle: ResizeHandle,
	from: Point,
	to: Point,
	viewScale: number,
): {
	x: number;
	y: number;
	halfWidth: number;
	rotation: number;
	snappedRotation: number | null;
} {
	"worklet";
	const line = dragLineEnd(
		start,
		box.halfWidth,
		handleSides(handle).x < 0 ? -1 : 1,
		{ x: to.x - from.x, y: to.y - from.y },
		MIN_BOX_PX / viewScale,
	);
	return {
		x: line.x,
		y: line.y,
		halfWidth: line.width / 2 / start.scaleX,
		rotation: line.rotation,
		snappedRotation: line.snapped ? line.rotation : null,
	};
}
