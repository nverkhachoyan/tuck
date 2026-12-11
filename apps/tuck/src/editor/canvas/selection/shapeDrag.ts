import {
	type Point,
	rectFromCorners,
	type Transform,
	toDocumentSpace,
} from "../../document/geometry.ts";
import {
	isLineShape,
	type ShapeKind,
	type ShapePlacement,
} from "../../layers/shape/shape.ts";
import { ROTATION_SNAP, snapAngle } from "./snapping.ts";

type LinePlacement = ShapePlacement & { snapped: boolean };

// Turns about `pivot`, snapping to quarter turns and clamping length to `minLength`.
export function lineBetween(
	tail: Point,
	head: Point,
	pivot: "tail" | "head",
	minLength = 0,
): LinePlacement {
	"worklet";
	const dx = head.x - tail.x;
	const dy = head.y - tail.y;
	const angle = Math.atan2(dy, dx);
	const snapped = snapAngle(angle, Math.PI / 2, ROTATION_SNAP);
	const rotation = snapped ?? angle;
	const length = Math.max(Math.hypot(dx, dy), minLength);
	const halfX = (Math.cos(rotation) * length) / 2;
	const halfY = (Math.sin(rotation) * length) / 2;
	const [x, y] =
		pivot === "tail"
			? [tail.x + halfX, tail.y + halfY]
			: [head.x - halfX, head.y - halfY];
	return {
		x,
		y,
		rotation,
		width: length,
		height: 0,
		snapped: snapped !== null,
	};
}

export function shapeFromDrag(
	shape: ShapeKind,
	start: Point,
	end: Point,
): ShapePlacement {
	"worklet";
	if (isLineShape(shape)) return lineBetween(start, end, "tail");
	const rect = rectFromCorners(start, end);
	return {
		x: rect.x + rect.width / 2,
		y: rect.y + rect.height / 2,
		rotation: 0,
		width: rect.width,
		height: rect.height,
	};
}

// `side` is -1 for tail or 1 for head; returned `width` is in document units.
export function dragLineEnd(
	transform: Transform,
	halfLength: number,
	side: -1 | 1,
	offset: Point,
	minLength: number,
): LinePlacement {
	"worklet";
	const tail = toDocumentSpace(transform, { x: -halfLength, y: 0 });
	const head = toDocumentSpace(transform, { x: halfLength, y: 0 });
	return side === 1
		? lineBetween(
				tail,
				{ x: head.x + offset.x, y: head.y + offset.y },
				"tail",
				minLength,
			)
		: lineBetween(
				{ x: tail.x + offset.x, y: tail.y + offset.y },
				head,
				"head",
				minLength,
			);
}
