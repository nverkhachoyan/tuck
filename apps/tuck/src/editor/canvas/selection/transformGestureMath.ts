import {
	type Box,
	boundingBox,
	type GroupTransformChange,
	groupBounds,
	heldInPlace,
	normalizeAngle,
	type Point,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
	transformAbout,
	transformsEqual,
} from "../../document/geometry";
import type { RedactionEffect } from "../../layers/redaction/redaction";
import type { LineFrame } from "../../layers/shape/elbowRoute";
import { defaultCalloutTail } from "../../layers/shape/shape";
import {
	type ControlMode,
	handleSides,
	type ResizeHandle,
	type ResizeMode,
	resizeByDrag,
	resizeLockedByDrag,
} from "./handleGeometry";
import { elbowBox, type LiveElbow } from "./liveElbow";
import { dragLineEnd } from "./shapeDrag";
import {
	type AxisLines,
	ROTATION_SNAP,
	type SnapRect,
	type SpacingGuide,
	snapAngle,
	snapEqualSpacing,
	snapSides,
	snapSpan,
} from "./snapping";

const MIN_LAYER_SCALE = 0.2;
const MAX_LAYER_SCALE = 8;
// Snap reach and minimum free-resize box size, in screen pixels.
const SNAP_PX = 8;
const MIN_BOX_PX = 12;

export function clampScale(scale: number): number {
	"worklet";
	return Math.min(MAX_LAYER_SCALE, Math.max(MIN_LAYER_SCALE, scale));
}

function pickAxisSnap(
	raw: number,
	lineSnap: { center: number; line: number } | null,
	spacingSnap: { center: number; guides: SpacingGuide[] } | null,
): {
	snapped: number | null;
	guide: number | null;
	spacingGuides: SpacingGuide[];
} {
	"worklet";
	if (!lineSnap && !spacingSnap) {
		return { snapped: null, guide: null, spacingGuides: [] };
	}
	if (lineSnap && !spacingSnap) {
		return {
			snapped: lineSnap.center,
			guide: lineSnap.line,
			spacingGuides: [],
		};
	}
	if (!lineSnap && spacingSnap) {
		return {
			snapped: spacingSnap.center,
			guide: null,
			spacingGuides: spacingSnap.guides,
		};
	}
	if (lineSnap && spacingSnap) {
		// When edge/center alignment and equal spacing coincide, show both guides.
		if (Math.abs(spacingSnap.center - lineSnap.center) <= 0.5) {
			return {
				snapped: lineSnap.center,
				guide: lineSnap.line,
				spacingGuides: spacingSnap.guides,
			};
		}
		const lineDist = Math.abs(lineSnap.center - raw);
		const spacingDist = Math.abs(spacingSnap.center - raw);
		if (spacingDist < lineDist) {
			return {
				snapped: spacingSnap.center,
				guide: null,
				spacingGuides: spacingSnap.guides,
			};
		}
		return {
			snapped: lineSnap.center,
			guide: lineSnap.line,
			spacingGuides: [],
		};
	}
	return { snapped: null, guide: null, spacingGuides: [] };
}

export function computeSnappedMove(
	transform: Transform,
	box: Box,
	x: number,
	y: number,
	lines: { x: AxisLines; y: AxisLines },
	viewScale: number,
	siblings?: readonly SnapRect[],
): {
	snappedX: number | null;
	snappedY: number | null;
	guideX: number | null;
	guideY: number | null;
	spacingGuides: SpacingGuide[];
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
	const spacingX =
		siblings && siblings.length >= 2
			? snapEqualSpacing(
					"x",
					x,
					extent.halfWidth,
					y - extent.halfHeight,
					y + extent.halfHeight,
					siblings,
					tolerance,
				)
			: null;
	const spacingY =
		siblings && siblings.length >= 2
			? snapEqualSpacing(
					"y",
					y,
					extent.halfHeight,
					x - extent.halfWidth,
					x + extent.halfWidth,
					siblings,
					tolerance,
				)
			: null;
	const pickedX = pickAxisSnap(x, snapX, spacingX);
	const pickedY = pickAxisSnap(y, snapY, spacingY);
	const spacingGuides: SpacingGuide[] = [];
	for (const guide of pickedX.spacingGuides) spacingGuides.push(guide);
	for (const guide of pickedY.spacingGuides) spacingGuides.push(guide);
	return {
		snappedX: pickedX.snapped,
		snappedY: pickedY.snapped,
		guideX: pickedX.guide,
		guideY: pickedY.guide,
		spacingGuides,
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

/**
 * Shifts `transform`'s center along its rotated local +Y axis so the box's top
 * edge (`y = -halfHeight` in layer space) stays anchored in document space when
 * `halfHeight` changes from `fromHalfHeight` to `toHalfHeight`.
 */
export function anchorTopEdge(
	transform: Transform,
	fromHalfHeight: number,
	toHalfHeight: number,
): Transform {
	"worklet";
	const dy = toHalfHeight - fromHalfHeight;
	if (dy === 0) return transform;
	const center = toDocumentSpace(transform, { x: 0, y: dy });
	return { ...transform, x: center.x, y: center.y };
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
	minBoxWidth?: number,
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
	const effectiveMin =
		mode === "textWidth" && minBoxWidth !== undefined ? minBoxWidth : minSize;
	const { offset, guideX, guideY } = snapSides(
		start,
		box,
		handleSides(handle),
		{ x: b.x - a.x, y: b.y - a.y },
		lines,
		SNAP_PX / viewScale,
		effectiveMin,
	);
	if (mode === "textWidth") {
		const side = handleSides(handle).x;
		if (side === 0) {
			return {
				transform: start,
				box,
				guideX: null,
				guideY: null,
				resizedBox: false,
			};
		}
		const rawLength = box.halfWidth * 2 + side * offset.x;
		const clamped = rawLength < effectiveMin;
		const length = clamped ? effectiveMin : rawLength;
		const halfWidth = length / 2;
		const center = toDocumentSpace(start, {
			x: side * (halfWidth - box.halfWidth),
			y: 0,
		});
		return {
			transform: { ...start, x: center.x, y: center.y },
			box: { halfWidth, halfHeight: box.halfHeight },
			guideX: clamped ? null : guideX,
			guideY: null,
			resizedBox: true,
		};
	}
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

/** Where a layer's control goes as its box is resized, as `resizeLayerBox` saves it. */
export function computeResizedControl(
	controlMode: ControlMode,
	control: Point,
	start: Transform,
	next: { transform: Transform; box: Box },
): Point {
	"worklet";
	if (controlMode === "defaultTail") {
		return defaultCalloutTail(next.box.halfWidth, next.box.halfHeight);
	}
	return controlMode === "point"
		? heldInPlace(control, start, next.transform)
		: control;
}

export function computeLineEndDrag(
	start: Transform,
	halfLength: number,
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
		halfLength,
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

// Computes the layer-space target for a dragged `"control"` handle.
// For `"bend"`, keeps to the unit vector `bendAxis` through the layer's origin and
// snaps cleanly back to 0 within SNAP_PX.
// Every other mode but `"none"` returns the unconstrained layer-space pointer position.
export function computeControlDrag(
	start: Transform,
	controlMode: ControlMode,
	to: Point,
	viewScale: number,
	bendAxis: Point,
): { x: number; y: number; snapped: boolean } {
	"worklet";
	const local = toLayerSpace(start, to);
	if (controlMode === "bend") {
		const scaleY = Math.max(Math.abs(start.scaleY), 1e-4);
		const snapTol = viewScale > 0 ? SNAP_PX / (viewScale * scaleY) : 0;
		const bend = local.x * bendAxis.x + local.y * bendAxis.y;
		if (Math.abs(bend) <= snapTol) {
			return { x: 0, y: 0, snapped: true };
		}
		return {
			x: bendAxis.x * bend + 0,
			y: bendAxis.y * bend + 0,
			snapped: false,
		};
	}
	if (controlMode === "none") return { x: 0, y: 0, snapped: false };
	return { x: local.x, y: local.y, snapped: false };
}

export type GroupMember = {
	transform: Transform;
	box: Box;
	resizeMode: ResizeMode;
	// A line's.
	endpointHalfLength?: number;
	// A curve's `(0, bend)`, or a loupe's source. An elbow's bend is on `elbow`.
	control?: Point;
	elbow?: LiveElbow;
	// A redaction's.
	effect?: RedactionEffect;
};

export function isUnchanged({
	dx,
	dy,
	scale,
	rotation,
}: GroupTransformChange): boolean {
	"worklet";
	return dx === 0 && dy === 0 && scale === 1 && rotation === 0;
}

export function groupElbowFrame(
	transform: Transform,
	elbow: LiveElbow,
	change: GroupTransformChange,
): LineFrame {
	"worklet";
	return {
		rotation: transform.rotation + change.rotation,
		...(isUnchanged(change) ? elbow.sides : elbow.movedSides),
	};
}

// Matches `transformLayerAbout`: a member that resizes its box takes the scale there.
// A redaction's effect depends on more than `change`: see `liveEffectSizeOf`.
export function groupMemberPose(
	{ transform, box, resizeMode, elbow }: GroupMember,
	change: GroupTransformChange,
): { transform: Transform; box: Box } {
	"worklet";
	const moved = transformAbout(transform, change);
	if (resizeMode !== "box" && resizeMode !== "endpoints") {
		return { transform: moved, box };
	}
	const { scale } = change;
	const kept = {
		...moved,
		scaleX: transform.scaleX,
		scaleY: transform.scaleY,
	};
	if (elbow) {
		return {
			transform: kept,
			box: elbowBox(
				elbow,
				elbow.halfLength * scale,
				elbow.bend * scale,
				groupElbowFrame(transform, elbow, change),
			),
		};
	}
	return {
		transform: kept,
		box: {
			halfWidth: box.halfWidth * scale,
			halfHeight:
				resizeMode === "endpoints" ? box.halfHeight : box.halfHeight * scale,
		},
	};
}

// `change`, measured from `before`, as the change that puts the group in the same place
// from `after`. Both are the group's first member. A drag that starts before the last
// one's result is drawn still measures from the members as they were before it.
export function changeSince(
	change: GroupTransformChange,
	before: GroupMember,
	after: GroupMember,
): GroupTransformChange {
	const from = before.transform;
	const to = after.transform;
	// An elbow's box doesn't grow in step with its length.
	const sizeBefore = before.elbow?.halfLength ?? before.box.halfWidth;
	const sizeAfter = after.elbow?.halfLength ?? after.box.halfWidth;
	const scale = (sizeAfter * to.scaleX) / (sizeBefore * from.scaleX);
	if (scale === 1 && transformsEqual(from, to)) return change;
	const rotation = to.rotation - from.rotation;
	const center = {
		x: change.pivot.x + change.dx,
		y: change.pivot.y + change.dy,
	};
	const pivot = transformAbout(
		{ ...from, ...change.pivot },
		{ pivot: from, dx: to.x - from.x, dy: to.y - from.y, scale, rotation },
	);
	return {
		pivot: { x: pivot.x, y: pivot.y },
		dx: center.x - pivot.x,
		dy: center.y - pivot.y,
		scale: change.scale / scale,
		rotation: normalizeAngle(change.rotation - rotation),
	};
}

export function liveGroupFrame(
	members: readonly GroupMember[],
	change: GroupTransformChange,
	rotation: number,
): { transform: Transform; box: Box } | null {
	"worklet";
	return groupBounds(
		members.map((member) => groupMemberPose(member, change)),
		rotation,
	);
}
