import {
	normalizeAngle,
	type Rect,
	toDocumentSpace,
} from "../../document/geometry";
import { type Fields, isFields, isPositive } from "../../document/values";
import { createLayerId, identityTransform, type LayerBase } from "../base";
import { type ImageLayer, imagePixelToLocal } from "../image/image";
import {
	type FlipAxis,
	isMaskStroke,
	type MaskStroke,
	mirrorStrokes,
	recenterDrawing,
} from "../strokes";

// Stamped on every new thumbnail. Raise whenever a fix changes what one may show.
// 2: a loupe's lens stopped showing what's cropped off its photo.
// 3: a blur on an unevenly scaled redaction began hiding as much down as across.
export const THUMBNAIL_DRAWING_VERSION = 3;

// The last of those versions to change what a redaction hides.
const REDACTION_DRAWING_VERSION = 3;

/** Whether a thumbnail's redactions, if it has any, were drawn as they are now. */
export function isRedactionDrawingCurrent(
	drawingVersion: number | undefined,
): boolean {
	return (drawingVersion ?? 0) >= REDACTION_DRAWING_VERSION;
}

/** Whether a thumbnail of `layers` hides what their redactions hide now. */
export function isThumbnailSafe(
	layers: readonly { type: string }[],
	drawingVersion: number | undefined,
): boolean {
	return (
		isRedactionDrawingCurrent(drawingVersion) ||
		!layers.some((layer) => layer.type === "redaction")
	);
}

// `radius` and `size` are in document pixels so scaling a redaction never weakens it.
// Scaled up along with what it hides, it takes `enlargeEffect` to stay as strong,
// and `strengthenRedactions` when what it covers grows without it.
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

/** A blur's radius or a pixelation's size. A solid color has none, so 0. */
export function effectSize(effect: RedactionEffect): number {
	"worklet";
	switch (effect.type) {
		case "solid":
			return 0;
		case "blur":
			return effect.radius;
		case "pixelate":
			return effect.size;
	}
}

/** Returns `effect` itself when it already has that size. */
export function withEffectSize(
	effect: RedactionEffect,
	size: number,
): RedactionEffect {
	"worklet";
	if (size === effectSize(effect)) return effect;
	switch (effect.type) {
		case "solid":
			return effect;
		case "blur":
			return { type: "blur", radius: size };
		case "pixelate":
			return { type: "pixelate", size };
	}
}

/**
 * An effect's size once the redaction is scaled along with what it hides. It
 * never shrinks, so two scales in turn can leave it larger than their product.
 */
export function enlargedEffectSize(size: number, scale: number): number {
	"worklet";
	return size * Math.max(1, scale);
}

/**
 * The size of a redaction that was `before` and is `now`, once what it covered
 * has grown by `growth`. An edit that enlarged it too isn't counted twice.
 */
export function strengthenedEffectSize(
	before: number,
	now: number,
	growth: number,
): number {
	"worklet";
	const wanted = enlargedEffectSize(before, growth);
	// Ratios of scales are inexact, so a hair more than it has isn't more.
	return wanted > now * (1 + 1e-9) ? wanted : now;
}

export function enlargeEffect(
	effect: RedactionEffect,
	scale: number,
): RedactionEffect {
	return withEffectSize(effect, enlargedEffectSize(effectSize(effect), scale));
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
	flippedY?: boolean;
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
	const x = rect.x + rect.width / 2;
	const y = rect.y + rect.height / 2;
	const center = toDocumentSpace(
		image.transform,
		imagePixelToLocal(image, {
			x: image.flipped ? image.width - x : x,
			y: image.flippedY ? image.height - y : y,
		}),
	);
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

/** Mirrored in its own space along `axis`. A box looks the same. */
export function mirrorRedaction(
	layer: RedactionLayer,
	axis: FlipAxis = "horizontal",
): RedactionLayer {
	switch (layer.shape) {
		case "box":
			return layer;
		case "mask":
			if (axis === "vertical") {
				if (layer.flippedY) {
					const { flippedY: _, ...rest } = layer;
					return rest;
				}
				return { ...layer, flippedY: true };
			}
			return { ...layer, flipped: !layer.flipped };
		case "strokes":
			return { ...layer, strokes: mirrorStrokes(layer.strokes, axis) };
	}
}

/** Whether two redactions hide the same area the same way, but for floating-point error. */
export function redactsSame(
	left: RedactionLayer,
	right: RedactionLayer,
): boolean {
	const turned = normalizeAngle(
		left.transform.rotation - right.transform.rotation,
	);
	return (
		left.hidden === right.hidden &&
		effectsEqual(left.effect, right.effect) &&
		Math.abs(left.transform.x - right.transform.x) < 0.01 &&
		Math.abs(left.transform.y - right.transform.y) < 0.01 &&
		Math.abs(turned) < 1e-6 &&
		left.transform.scaleX === right.transform.scaleX &&
		left.transform.scaleY === right.transform.scaleY &&
		sameShape(left, right)
	);
}

function sameShape(left: RedactionLayer, right: RedactionLayer): boolean {
	if (left.shape === "strokes") {
		return (
			right.shape === "strokes" &&
			JSON.stringify(left.strokes) === JSON.stringify(right.strokes)
		);
	}
	if (
		right.shape === "strokes" ||
		left.width !== right.width ||
		left.height !== right.height
	) {
		return false;
	}
	if (left.shape === "box") return right.shape === "box";
	return (
		right.shape === "mask" &&
		left.mask === right.mask &&
		(left.flipped ?? false) === (right.flipped ?? false) &&
		(left.flippedY ?? false) === (right.flippedY ?? false)
	);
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
				(value.flippedY === undefined || typeof value.flippedY === "boolean") &&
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
