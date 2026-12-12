import { type Rect, toDocumentSpace } from "../../document/geometry.ts";
import { type Fields, isFields, isPositive } from "../../document/values.ts";
import { createLayerId, identityTransform, type LayerBase } from "../base.ts";
import type { ImageLayer } from "../image/image.ts";
import { isMaskStroke, type MaskStroke, recenterDrawing } from "../strokes.ts";

// `radius` and `size` are in document pixels so scaling a redaction never weakens it.
export type RedactionEffect =
	| { type: "solid"; color: string }
	| { type: "blur"; radius: number }
	| { type: "pixelate"; size: number };

export function effectsEqual(
	left: RedactionEffect,
	right: RedactionEffect,
): boolean {
	switch (left.type) {
		case "solid":
			return right.type === "solid" && left.color === right.color;
		case "blur":
			return right.type === "blur" && left.radius === right.radius;
		case "pixelate":
			return right.type === "pixelate" && left.size === right.size;
	}
}

type RedactionBase = LayerBase & {
	type: "redaction";
	effect: RedactionEffect;
};

export type RedactionBox = RedactionBase & {
	shape: "box";
	width: number;
	height: number;
};

export type RedactionBoxPlacement = Pick<
	RedactionBox,
	"width" | "height" | "transform"
>;

export type RedactionStrokes = RedactionBase & {
	shape: "strokes";
	strokes: MaskStroke[];
};

export type RedactionMask = RedactionBase & {
	shape: "mask";
	// An image stretched over the box: opaque hides what's under it.
	mask: string;
	// Mirrors the mask in the layer's own space.
	flipped?: boolean;
	width: number;
	height: number;
};

export type RedactionLayer = RedactionBox | RedactionStrokes | RedactionMask;

export function createRedactionBox(
	rect: Rect,
	effect: RedactionEffect,
): RedactionBox {
	return createPlacedRedactionBox(
		{
			width: rect.width,
			height: rect.height,
			transform: {
				...identityTransform,
				x: rect.x + rect.width / 2,
				y: rect.y + rect.height / 2,
			},
		},
		effect,
	);
}

export function createPlacedRedactionBox(
	placement: RedactionBoxPlacement,
	effect: RedactionEffect,
): RedactionBox {
	return {
		type: "redaction",
		id: createLayerId("redaction"),
		effect,
		shape: "box",
		...placement,
		hidden: false,
		locked: false,
	};
}

export function createRedactionStrokes(
	stroke: MaskStroke & { type: "pen" },
	effect: RedactionEffect,
): RedactionStrokes {
	return recenterDrawing<RedactionStrokes>({
		type: "redaction",
		id: createLayerId("redaction"),
		effect,
		shape: "strokes",
		strokes: [stroke],
		transform: identityTransform,
		hidden: false,
		locked: false,
	});
}

// `rect` is in the image's pixels as it shows, flipped if it is, from its top left.
export function createMaskedRedaction(
	image: ImageLayer,
	mask: string,
	rect: Rect,
	effect: RedactionEffect,
): RedactionMask {
	const center = toDocumentSpace(image.transform, {
		x: rect.x + rect.width / 2 - image.width / 2,
		y: rect.y + rect.height / 2 - image.height / 2,
	});
	return {
		type: "redaction",
		id: createLayerId("redaction"),
		effect,
		shape: "mask",
		mask,
		width: rect.width,
		height: rect.height,
		transform: { ...image.transform, ...center },
		hidden: false,
		locked: false,
	};
}

function isRedactionEffect(value: unknown): boolean {
	return (
		isFields(value) &&
		((value.type === "solid" && typeof value.color === "string") ||
			(value.type === "blur" && isPositive(value.radius)) ||
			(value.type === "pixelate" && isPositive(value.size)))
	);
}

function isRedactionShape(value: Fields): boolean {
	switch (value.shape) {
		case "box":
			return isPositive(value.width) && isPositive(value.height);
		case "strokes":
			return Array.isArray(value.strokes) && value.strokes.every(isMaskStroke);
		case "mask":
			return (
				typeof value.mask === "string" &&
				(value.flipped === undefined || typeof value.flipped === "boolean") &&
				isPositive(value.width) &&
				isPositive(value.height)
			);
		default:
			return false;
	}
}

export function isRedactionLayer(value: unknown): boolean {
	return (
		isFields(value) &&
		value.type === "redaction" &&
		isRedactionEffect(value.effect) &&
		isRedactionShape(value)
	);
}
