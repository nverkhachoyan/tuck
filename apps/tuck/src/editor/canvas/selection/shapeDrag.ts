import {
	type Point,
	rectFromCorners,
	type Transform,
	toDocumentSpace,
} from "../../document/geometry";
import {
	isLineShape,
	type ShapeKind,
	type ShapePlacement,
} from "../../layers/shape/shape";
import { ROTATION_SNAP, snapAngle } from "./snapping";

type LinePlacement = ShapePlacement & { snapped: boolean };

export type ShapeDragModifiers = {
	shift?: boolean;
	alt?: boolean;
};

// 15° increments when Shift constrains a line or arrow drag (includes 45° and 90°).
const SHIFT_ANGLE_STEP = Math.PI / 12;

// Turns about `pivot`, snapping to quarter turns (or 15° steps when `constrainAngle`
// is set) and clamping length to `minLength`.
export function lineBetween(
	tail: Point,
	head: Point,
	pivot: "tail" | "head",
	minLength = 0,
	constrainAngle = false,
): LinePlacement {
	"worklet";
	const dx = head.x - tail.x;
	const dy = head.y - tail.y;
	const angle = Math.atan2(dy, dx);
	const snapped = constrainAngle
		? Math.round(angle / SHIFT_ANGLE_STEP) * SHIFT_ANGLE_STEP
		: snapAngle(angle, Math.PI / 2, ROTATION_SNAP);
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
	modifiers?: ShapeDragModifiers,
): ShapePlacement {
	"worklet";
	const shift = modifiers?.shift === true;
	const alt = modifiers?.alt === true;
	if (isLineShape(shape)) return lineBetween(start, end, "tail", 0, shift);
	let dx = end.x - start.x;
	let dy = end.y - start.y;
	if (shift) {
		const side = Math.max(Math.abs(dx), Math.abs(dy));
		dx = (dx < 0 ? -1 : 1) * side;
		dy = (dy < 0 ? -1 : 1) * side;
	}
	if (alt) {
		return {
			x: start.x,
			y: start.y,
			rotation: 0,
			width: Math.abs(dx) * 2,
			height: Math.abs(dy) * 2,
		};
	}
	const rect = rectFromCorners(start, { x: start.x + dx, y: start.y + dy });
	return {
		x: rect.x + rect.width / 2,
		y: rect.y + rect.height / 2,
		rotation: 0,
		width: rect.width,
		height: rect.height,
	};
}

// Preserves snapped connector port endpoints instead of letting quarter-turn
// angle snapping pull an attached tip off its target port.
export function snappedLinePlacement(
	start: Point,
	end: Point,
	startSnapped: boolean,
	endSnapped: boolean,
	modifiers?: ShapeDragModifiers,
): ShapePlacement {
	"worklet";
	if (startSnapped && endSnapped) {
		const dx = end.x - start.x;
		const dy = end.y - start.y;
		const length = Math.hypot(dx, dy);
		return {
			x: (start.x + end.x) / 2,
			y: (start.y + end.y) / 2,
			rotation: length >= 1e-6 ? Math.atan2(dy, dx) : 0,
			width: length,
			height: 0,
		};
	}
	const shift = modifiers?.shift === true;
	if (endSnapped) return lineBetween(start, end, "head", 0, shift);
	return lineBetween(start, end, "tail", 0, shift);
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
