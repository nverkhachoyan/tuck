import {
	type Box,
	groupBounds,
	normalizeAngle,
	type Point,
	type Size,
	type Transform,
} from "../document/geometry.ts";

/**
 * A box as the Properties panel shows it, in document pixels: its top-left
 * corner before it's turned, its size, and its turn in degrees.
 */
export type Properties = {
	x: number;
	y: number;
	width: number;
	height: number;
	rotation: number;
};

/** The fields of a box centered on `transform`. */
export function propertiesOf(transform: Transform, box: Box): Properties {
	"worklet";
	const width = 2 * box.halfWidth * Math.abs(transform.scaleX);
	const height = 2 * box.halfHeight * Math.abs(transform.scaleY);
	return {
		x: transform.x - width / 2,
		y: transform.y - height / 2,
		width,
		height,
		rotation: (transform.rotation * 180) / Math.PI,
	};
}

/** The fields of several boxes' upright bounding box, which has no turn. */
export function groupPropertiesOf(
	items: readonly { transform: Transform; box: Box }[],
): Properties | null {
	"worklet";
	const bounds = groupBounds(items);
	return bounds ? propertiesOf(bounds.transform, bounds.box) : null;
}

/** The transform with its box's top-left corner at `x`, `y`. */
export function movedTo(
	transform: Transform,
	box: Box,
	{ x, y }: Partial<Point>,
): Transform {
	const fields = propertiesOf(transform, box);
	return {
		...transform,
		x: x === undefined ? transform.x : x + fields.width / 2,
		y: y === undefined ? transform.y : y + fields.height / 2,
	};
}

/** The transform turned to `degrees` about its center. */
export function turnedTo(transform: Transform, degrees: number): Transform {
	return { ...transform, rotation: normalizeAngle((degrees * Math.PI) / 180) };
}

/**
 * The size after typing one side: with the ratio held, the other side
 * follows; otherwise it stays.
 */
export function sizeFor(
	current: Size,
	typed: Partial<Size>,
	keepRatio: boolean,
): Size {
	if (typed.width !== undefined) {
		return {
			width: typed.width,
			height: keepRatio
				? current.height * (typed.width / current.width)
				: current.height,
		};
	}
	if (typed.height !== undefined) {
		return {
			width: keepRatio
				? current.width * (typed.height / current.height)
				: current.width,
			height: typed.height,
		};
	}
	return current;
}

/**
 * The center of a box resized to `size` with its top-left corner held, in
 * the box's own turned frame, so a turned box grows along its own sides.
 */
export function resizedCenter(
	transform: Transform,
	box: Box,
	size: Size,
): Point {
	const fields = propertiesOf(transform, box);
	const dx = (size.width - fields.width) / 2;
	const dy = (size.height - fields.height) / 2;
	const cos = Math.cos(transform.rotation);
	const sin = Math.sin(transform.rotation);
	return {
		x: transform.x + dx * cos - dy * sin,
		y: transform.y + dx * sin + dy * cos,
	};
}
