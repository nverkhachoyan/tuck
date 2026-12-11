import {
	type Box,
	type Point,
	type Transform,
	toDocumentSpace,
} from "../../document/geometry.ts";

type Corner = "top-left" | "top-right" | "bottom-right" | "bottom-left";
type Side = "top" | "right" | "bottom" | "left";
export type Handle = Corner | Side | "rotate";
export type ResizeHandle = Corner | Side;

// `box` resizes box dimensions, `stretch` scales scaleX/scaleY, `endpoints`
// drags either end of a line independently.
export type ResizeMode = "none" | "box" | "stretch" | "endpoints";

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
): Point {
	"worklet";
	const { halfWidth: w, halfHeight: h } = box;
	if (handle === "rotate") {
		const top = toDocumentSpace(transform, { x: 0, y: -h });
		const upX = Math.sin(transform.rotation);
		const upY = -Math.cos(transform.rotation);
		return { x: top.x + upX * knobOffset, y: top.y + upY * knobOffset };
	}
	const sides = HANDLE_SIDES[handle];
	return toDocumentSpace(transform, { x: sides.x * w, y: sides.y * h });
}

export function handleAt(
	transform: Transform,
	box: Box,
	point: Point,
	radius: number,
	knobOffset: number,
	handles: readonly Handle[],
): Handle | null {
	"worklet";
	let nearest: Handle | null = null;
	let nearestDistance = radius;
	for (const handle of handles) {
		const position = handlePosition(transform, box, handle, knobOffset);
		const distance = Math.hypot(point.x - position.x, point.y - position.y);
		if (distance <= nearestDistance) {
			nearest = handle;
			nearestDistance = distance;
		}
	}
	return nearest;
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
