import {
	type Box,
	type Point,
	type Transform,
	toDocumentSpace,
} from "../../document/geometry";

type Corner = "top-left" | "top-right" | "bottom-right" | "bottom-left";
type Side = "top" | "right" | "bottom" | "left";
export type Handle = Corner | Side | "rotate" | "control";
export type ResizeHandle = Corner | Side;

// `box` resizes box dimensions, `stretch` scales scaleX/scaleY, `endpoints`
// drags either end of a line independently, `textWidth` scales from corners
// and resizes wrap width from left/right sides.
export type ResizeMode = "none" | "box" | "stretch" | "endpoints" | "textWidth";

// How the custom on-canvas `"control"` handle moves in layer-local space:
// - "none": layer has no custom control handle
// - "bend": along one axis through the origin, snaps to 0 near center (lines/arrows)
// - "point": free 2D point in layer space (e.g. callout tail tip), which stays on
//   its spot in the document as the box is resized
// - "defaultTail": the tip of a callout with no saved tail, worked out from its box
// - "defaultSource": the source of a loupe with none of its own, always its center
export type ControlMode =
	| "none"
	| "bend"
	| "point"
	| "defaultTail"
	| "defaultSource";

// Optional layer-specific handle metadata passed into handle placement & hit tests.
export type HandleExtras = {
	controlMode?: ControlMode;
	control?: Point;
	endpointHalfLength?: number;
};

// Along each of the layer's axes: -1 is its left or top side, 1 its right or
// bottom, and 0 halfway between.
const HANDLE_SIDES: Record<ResizeHandle, { x: -1 | 0 | 1; y: -1 | 0 | 1 }> = {
	"top-left": { x: -1, y: -1 },
	top: { x: 0, y: -1 },
	"top-right": { x: 1, y: -1 },
	right: { x: 1, y: 0 },
	"bottom-right": { x: 1, y: 1 },
	bottom: { x: 0, y: 1 },
	"bottom-left": { x: -1, y: 1 },
	left: { x: -1, y: 0 },
};

export const CORNERS: readonly Corner[] = [
	"top-left",
	"top-right",
	"bottom-right",
	"bottom-left",
];

// All sizes are in screen pixels so handles stay constant at any zoom.
export type HandleHitMetrics = {
	hitRadius: number;
	knobOffset: number;
};

export type HandleMetrics = HandleHitMetrics & {
	size: number;
};

export const FINE_HANDLE_METRICS: HandleMetrics = {
	size: 9,
	hitRadius: 8,
	knobOffset: 22,
};

// 22pt hit radius = half of the 44pt minimum touch target.
export const TOUCH_HANDLE_METRICS: HandleMetrics = {
	size: 10,
	hitRadius: 22,
	knobOffset: 30,
};

const CORNERS_AND_KNOB: readonly Handle[] = [...CORNERS, "rotate"];
const ENDS: readonly Handle[] = ["left", "right"];

export function handleSides(handle: ResizeHandle): {
	x: -1 | 0 | 1;
	y: -1 | 0 | 1;
} {
	"worklet";
	return HANDLE_SIDES[handle];
}

// Returns document-space center; `knobOffset` is in document units independent of layer scale.
export function handlePosition(
	transform: Transform,
	box: Box,
	handle: Handle,
	knobOffset: number,
	extras?: HandleExtras,
): Point {
	"worklet";
	const { halfWidth: w, halfHeight: h } = box;
	if (handle === "control") {
		const pt = extras?.control ?? { x: 0, y: 0 };
		return toDocumentSpace(transform, pt);
	}
	if (handle === "rotate") {
		const top = toDocumentSpace(transform, { x: 0, y: -h });
		const upX = Math.sin(transform.rotation);
		const upY = -Math.cos(transform.rotation);
		return { x: top.x + upX * knobOffset, y: top.y + upY * knobOffset };
	}
	const sides = HANDLE_SIDES[handle];
	if (
		(handle === "left" || handle === "right") &&
		extras?.endpointHalfLength !== undefined
	) {
		return toDocumentSpace(transform, {
			x: sides.x * extras.endpointHalfLength,
			y: 0,
		});
	}
	return toDocumentSpace(transform, { x: sides.x * w, y: sides.y * h });
}

export function handleAt(
	transform: Transform,
	box: Box,
	point: Point,
	radius: number,
	knobOffset: number,
	handles: readonly Handle[],
	extras?: HandleExtras,
): Handle | null {
	"worklet";
	let nearest: Handle | null = null;
	let nearestDistance = radius;
	for (const handle of handles) {
		const position = handlePosition(transform, box, handle, knobOffset, extras);
		const distance = Math.hypot(point.x - position.x, point.y - position.y);
		if (distance <= nearestDistance) {
			nearest = handle;
			nearestDistance = distance;
		}
	}
	return nearest;
}

// Hides handles on boxes too small to leave room to drag: corners need 1
// target (2*hitRadius) on each side, and side/endpoint pairs need 2 targets.
export function shownHandlesFor(
	box: Box,
	scaleX: number,
	scaleY: number,
	viewScale: number,
	mode: ResizeMode,
	hitRadius: number,
	extras?: HandleExtras,
): readonly Handle[] {
	"worklet";
	const target = 2 * hitRadius;
	const width = 2 * box.halfWidth * scaleX * viewScale;
	const height = 2 * box.halfHeight * scaleY * viewScale;
	const hasControl =
		extras?.controlMode !== undefined && extras.controlMode !== "none";
	if (mode === "endpoints") {
		const halfLen = extras?.endpointHalfLength ?? box.halfWidth;
		const lengthPx = 2 * halfLen * scaleX * viewScale;
		const handles: Handle[] = lengthPx >= target * 2 ? [...ENDS] : [];
		if (hasControl) {
			const controlOffsetPx =
				Math.hypot(
					(extras?.control?.x ?? 0) * scaleX,
					(extras?.control?.y ?? 0) * scaleY,
				) * viewScale;
			if (lengthPx >= target * 2 || controlOffsetPx >= target) {
				handles.push("control");
			}
		}
		return handles;
	}
	const hasVerticalSides = mode === "box" || mode === "stretch";
	const hasHorizontalSides =
		mode === "box" || mode === "stretch" || mode === "textWidth";
	const handles: Handle[] =
		Math.min(width, height) >= target ? [...CORNERS_AND_KNOB] : [];
	if (hasVerticalSides && height >= target * 2) handles.push("top", "bottom");
	if (hasHorizontalSides && width >= target * 2) handles.push("left", "right");
	if (hasControl) handles.push("control");
	return handles;
}

export function handleUnderMetrics(
	transform: Transform,
	box: Box,
	mode: ResizeMode,
	point: Point,
	viewScale: number,
	metrics: HandleHitMetrics,
	extras?: HandleExtras,
): Handle | null {
	"worklet";
	return handleAt(
		transform,
		box,
		point,
		metrics.hitRadius / viewScale,
		metrics.knobOffset / viewScale,
		shownHandlesFor(
			box,
			transform.scaleX,
			transform.scaleY,
			viewScale,
			mode,
			metrics.hitRadius,
			extras,
		),
		extras,
	);
}

export function scaleByDrag(
	center: Point,
	from: Point,
	to: Point,
	startScale: number,
): number {
	"worklet";
	const startDistance = Math.hypot(from.x - center.x, from.y - center.y);
	if (startDistance === 0) return startScale;
	const distance = Math.hypot(to.x - center.x, to.y - center.y);
	return startScale * (distance / startDistance);
}

function resizeAxis(
	half: number,
	side: -1 | 0 | 1,
	offset: number,
	minSize: number,
): { half: number; center: number } {
	"worklet";
	if (side === 0) return { half, center: 0 };
	const length = Math.max(
		Math.min(minSize, half * 2),
		half * 2 + side * offset,
	);
	return { half: length / 2, center: side * (length / 2 - half) };
}

// `offset` is in layer-space units. The opposite sides stay put, and the box stays
// at least `minSize` each way, or its starting size where that's smaller.
export function resizeByDrag(
	transform: Transform,
	box: Box,
	handle: ResizeHandle,
	offset: Point,
	minSize: number,
): { transform: Transform; box: Box } {
	"worklet";
	const sides = HANDLE_SIDES[handle];
	const x = resizeAxis(box.halfWidth, sides.x, offset.x, minSize);
	const y = resizeAxis(box.halfHeight, sides.y, offset.y, minSize);
	const center = toDocumentSpace(transform, { x: x.center, y: y.center });
	return {
		transform: { ...transform, x: center.x, y: center.y },
		box: { halfWidth: x.half, halfHeight: y.half },
	};
}

// Preserves aspect ratio; untouched axis on a side drag grows about center.
export function resizeLockedByDrag(
	transform: Transform,
	box: Box,
	handle: ResizeHandle,
	offset: Point,
	minSize: number,
): { transform: Transform; box: Box } {
	"worklet";
	const raw = resizeByDrag(transform, box, handle, offset, minSize);
	const sides = HANDLE_SIDES[handle];
	const scale =
		sides.x === 0
			? raw.box.halfHeight / box.halfHeight
			: sides.y === 0
				? raw.box.halfWidth / box.halfWidth
				: Math.abs(raw.box.halfWidth / box.halfWidth - 1) >=
						Math.abs(raw.box.halfHeight / box.halfHeight - 1)
					? raw.box.halfWidth / box.halfWidth
					: raw.box.halfHeight / box.halfHeight;
	const next = {
		halfWidth: box.halfWidth * scale,
		halfHeight: box.halfHeight * scale,
	};
	const center = toDocumentSpace(transform, {
		x: sides.x === 0 ? 0 : sides.x * (next.halfWidth - box.halfWidth),
		y: sides.y === 0 ? 0 : sides.y * (next.halfHeight - box.halfHeight),
	});
	return { transform: { ...transform, x: center.x, y: center.y }, box: next };
}

export function rotateByDrag(
	center: Point,
	from: Point,
	to: Point,
	startRotation: number,
): number {
	"worklet";
	const startAngle = Math.atan2(from.y - center.y, from.x - center.x);
	const angle = Math.atan2(to.y - center.y, to.x - center.x);
	return startRotation + angle - startAngle;
}
