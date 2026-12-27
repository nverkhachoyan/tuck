import {
	type GroupTransformChange,
	heldInPlace,
	isTransform,
	normalizeAngle,
	type Point,
	type Size,
	shortSide,
	type Transform,
	transformAbout,
	transformsEqual,
} from "../document/geometry";
import { assertNever, isFields } from "../document/values";
import { createLayerId, isNonNormalBlendMode, supportsBlendMode } from "./base";
import {
	type DrawingLayer,
	isDrawingLayer,
	strokeSizeIndex,
} from "./drawing/drawing";
import { type ImageLayer, isImageLayer } from "./image/image";
import {
	isLoupeLayer,
	LOUPE_SOURCE_DETACH_THRESHOLD,
	type LoupeLayer,
	restyleLoupe,
} from "./loupe/loupe";
import {
	effectsEqual,
	enlargeEffect,
	isRedactionLayer,
	mirrorRedaction,
	type RedactionEffect,
	type RedactionLayer,
} from "./redaction/redaction";
import { elbowRouteInLayer, lineFrame } from "./shape/elbowRoute";
import {
	isLine,
	isShapeLayer,
	type LineRouting,
	lineBend,
	lineRouting,
	SHAPE_NAMES,
	type ShapeLayer,
	shapeSizeIndex,
} from "./shape/shape";
import { flipShape, restyleShape } from "./shape/shapeEdits";
import { isSpotlightLayer, type SpotlightLayer } from "./spotlight/spotlight";
import {
	drawingBox,
	type FlipAxis,
	type MaskStroke,
	mirrorStrokes,
} from "./strokes";
import {
	isTextLayer,
	minTextWidth,
	type TextAlign,
	type TextFont,
	type TextLayer,
} from "./text/text";

export type Layer =
	| ImageLayer
	| TextLayer
	| DrawingLayer
	| RedactionLayer
	| ShapeLayer
	| SpotlightLayer
	| LoupeLayer;

const REDACTION_LABELS: Record<RedactionEffect["type"], string> = {
	solid: "Redaction",
	blur: "Blur",
	pixelate: "Pixelate",
};

/** What the layer is called wherever the editor names it. */
export function layerKindName(layer: Layer): string {
	switch (layer.type) {
		case "image":
			return layer.sticker ? "Sticker" : "Photo";
		case "text":
			return "Text";
		case "drawing":
			return "Drawing";
		case "redaction":
			return REDACTION_LABELS[layer.effect.type];
		case "shape":
			return SHAPE_NAMES[layer.shape];
		case "spotlight":
			return "Spotlight";
		case "loupe":
			return "Loupe";
		default:
			return assertNever(layer);
	}
}

// The index of the lowest layer that can show beside the canvas, past the end when
// none does. A redaction above it must cover it there too, wherever either one lies,
// as they can be dragged.
export function firstBesideCanvas(layers: readonly Layer[]): number {
	const index = layers.findIndex(
		(layer) =>
			!layer.hidden && layer.type !== "redaction" && !isClippedToCanvas(layer),
	);
	return index === -1 ? layers.length : index;
}

// A locked image is the photo, drawn and hit only within the canvas.
// A spotlight's dim veil covers the canvas and clips cleanly to its rect.
export function isClippedToCanvas(layer: Layer): boolean {
	switch (layer.type) {
		case "image":
			return layer.locked;
		case "spotlight":
			return true;
		case "text":
		case "drawing":
		case "redaction":
		case "shape":
		case "loupe":
			return false;
		default:
			return assertNever(layer);
	}
}

/** A saved layer this version can open. Each type checks its own fields. */
export function isLayer(value: unknown): value is Layer {
	if (
		!isFields(value) ||
		typeof value.id !== "string" ||
		(value.name !== undefined && typeof value.name !== "string") ||
		typeof value.hidden !== "boolean" ||
		typeof value.locked !== "boolean" ||
		(value.resizable !== undefined && typeof value.resizable !== "boolean") ||
		(value.opacity !== undefined &&
			(value.type === "redaction" ||
				typeof value.opacity !== "number" ||
				!(value.opacity >= 0 && value.opacity <= 1))) ||
		(value.blend !== undefined &&
			(typeof value.type !== "string" ||
				!supportsBlendMode(value.type) ||
				!isNonNormalBlendMode(value.blend))) ||
		!isTransform(value.transform)
	) {
		return false;
	}
	switch (value.type) {
		case "image":
			return isImageLayer(value);
		case "text":
			return isTextLayer(value);
		case "drawing":
			return isDrawingLayer(value);
		case "redaction":
			return isRedactionLayer(value);
		case "shape":
			return isShapeLayer(value);
		case "spotlight":
			return isSpotlightLayer(value);
		case "loupe":
			return isLoupeLayer(value);
		default:
			return false;
	}
}

/**
 * The image files a layer draws: an image layer's image, mask, and fills, or
 * a masked redaction's mask.
 */
export function layerFiles(layer: Layer): string[] {
	if (layer.type === "image") {
		return [
			layer.uri,
			...(layer.mask === undefined ? [] : [layer.mask]),
			...(layer.fills ?? []).map((fill) => fill.uri),
		];
	}
	return layer.type === "redaction" && layer.shape === "mask"
		? [layer.mask]
		: [];
}

/**
 * Moves a layer to `transform`. When `transform` rotates or scales it — or when
 * `holdSpotOffset` is given, as after a two-finger pinch/twist — an aimed
 * callout's saved tail or loupe's source stays on its document spot (shifted by
 * `holdSpotOffset` if a one-finger drag moved it first). Pure translation moves
 * the spot along with the layer.
 */
export function moveLayerTransform(
	layer: Layer,
	transform: Transform,
	holdSpotOffset?: Point,
): Layer {
	const transformChanged = !transformsEqual(layer.transform, transform);
	const holdsSpot =
		holdSpotOffset !== undefined ||
		layer.transform.rotation !== transform.rotation ||
		layer.transform.scaleX !== transform.scaleX ||
		layer.transform.scaleY !== transform.scaleY;
	if (!holdsSpot) {
		return transformChanged ? { ...layer, transform } : layer;
	}
	const from = holdSpotOffset
		? {
				...layer.transform,
				x: layer.transform.x + holdSpotOffset.x,
				y: layer.transform.y + holdSpotOffset.y,
			}
		: layer.transform;
	if (layer.type === "shape" && !isLine(layer) && layer.tail !== undefined) {
		const tail = heldInPlace(layer.tail, from, transform);
		if (
			!transformChanged &&
			tail.x === layer.tail.x &&
			tail.y === layer.tail.y
		) {
			return layer;
		}
		return { ...layer, transform, tail };
	}
	if (layer.type === "loupe" && layer.source !== undefined) {
		const source = heldInPlace(layer.source, from, transform);
		if (
			!transformChanged &&
			source.x === layer.source.x &&
			source.y === layer.source.y
		) {
			return layer;
		}
		return { ...layer, transform, source };
	}
	return transformChanged ? { ...layer, transform } : layer;
}

/**
 * A layer with a box or wrap column its handles resize, resized to `width` by
 * `height` with its center (and, for a line, its angle) moved to `transform`:
 * a redaction's box, a shape (whose length as a line is `width`), or a text
 * layer's fixed wrap width. A callout's saved tail and a loupe's source stay on
 * their spots in the document. Null when it has no such box, or nothing would change.
 */
export function resizeLayerBox(
	layer: Layer,
	transform: Transform,
	width: number,
	height: number,
): Layer | null {
	if (width <= 0 || height <= 0) return null;
	const moved = !transformsEqual(layer.transform, transform);
	if (layer.type === "text") {
		const maxWidth = Math.max(minTextWidth(layer.fontSize), width);
		return moved || layer.maxWidth !== maxWidth || layer.widthMode !== "fixed"
			? { ...layer, transform, maxWidth, widthMode: "fixed" }
			: null;
	}
	if (layer.type === "shape" && isLine(layer)) {
		return moved || layer.length !== width
			? { ...layer, transform, length: width }
			: null;
	}
	if (
		layer.type === "shape" ||
		layer.type === "spotlight" ||
		layer.type === "loupe" ||
		(layer.type === "redaction" && layer.shape === "box")
	) {
		if (!moved && layer.width === width && layer.height === height) return null;
		if (layer.type === "shape" && layer.tail !== undefined) {
			const tail = heldInPlace(layer.tail, layer.transform, transform);
			return { ...layer, transform, width, height, tail };
		}
		if (layer.type === "loupe" && layer.source !== undefined) {
			const source = heldInPlace(layer.source, layer.transform, transform);
			return { ...layer, transform, width, height, source };
		}
		return { ...layer, transform, width, height };
	}
	return null;
}

/**
 * Applies a dragged on-canvas custom control handle (`point` in layer-local
 * units) to `layer`. Returns `null` when `layer` has no control handle or
 * nothing would change.
 */
export function setLayerControl(layer: Layer, point: Point): Layer | null {
	if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
	if (layer.type === "shape" && isLine(layer)) {
		const currentRouting = lineRouting(layer);
		const bendAxis =
			currentRouting === "elbow"
				? elbowRouteInLayer(
						layer.length / 2,
						layer.strokeWidth,
						lineBend(layer),
						lineFrame(layer),
					).bendAxis
				: { x: 0, y: 1 };
		if (bendAxis === null) return null;
		const bend = point.x * bendAxis.x + point.y * bendAxis.y;
		const nextBend = Math.abs(bend) < 0.01 ? 0 : Math.round(bend * 100) / 100;
		const nextRouting: LineRouting =
			currentRouting === "straight" && nextBend !== 0
				? "curved"
				: currentRouting;
		const updated = restyleShape(layer, {
			routing: nextRouting,
			bend: nextBend,
		});
		return updated === layer ? null : updated;
	}
	if (layer.type === "shape" && layer.shape === "callout") {
		const updated = restyleShape(layer, {
			tail: {
				x: Math.round(point.x * 100) / 100,
				y: Math.round(point.y * 100) / 100,
			},
		});
		return updated === layer ? null : updated;
	}
	if (layer.type === "loupe") {
		const nextSource =
			Math.hypot(point.x, point.y) <= LOUPE_SOURCE_DETACH_THRESHOLD
				? null
				: {
						x: Math.round(point.x * 100) / 100,
						y: Math.round(point.y * 100) / 100,
					};
		const updated = restyleLoupe(layer, { source: nextSource });
		return updated === layer ? null : updated;
	}
	return null;
}

/** Whether `resizable` can free a layer's proportions. Boxes always have side handles. */
export function canStretch(layer: Layer): boolean {
	return layer.type === "image" && !layer.sticker;
}

/** Whether a layer type exposes horizontal/vertical Flip controls. */
export function isFlippableLayer(layer: Layer): boolean {
	switch (layer.type) {
		case "image":
		case "shape":
		case "drawing":
		case "redaction":
			return true;
		case "text":
		case "spotlight":
		case "loupe":
			return false;
		default:
			return assertNever(layer);
	}
}

/**
 * Mirrors a layer along `axis` ("horizontal" | "vertical").
 * Images toggle `flipped` / `flippedY` in their own space; shapes, drawings,
 * and redactions mirror their geometry (and reflect rotation where applicable).
 */
export function flipLayer(layer: Layer, axis: FlipAxis): Layer {
	switch (layer.type) {
		case "image":
			if (axis === "vertical") {
				if (layer.flippedY) {
					const { flippedY: _, ...rest } = layer;
					return rest;
				}
				return { ...layer, flippedY: true };
			}
			return { ...layer, flipped: !layer.flipped };
		case "shape":
			return flipShape(layer, axis);
		case "drawing": {
			const rotation = normalizeAngle(0 - layer.transform.rotation);
			return {
				...layer,
				transform:
					rotation === layer.transform.rotation
						? layer.transform
						: { ...layer.transform, rotation },
				strokes: mirrorStrokes(layer.strokes, axis),
			};
		}
		case "redaction": {
			const mirrored = mirrorRedaction(layer, axis);
			const rotation = normalizeAngle(0 - layer.transform.rotation);
			if (mirrored === layer && rotation === layer.transform.rotation) {
				return layer;
			}
			return {
				...mirrored,
				transform:
					rotation === layer.transform.rotation
						? mirrored.transform
						: { ...mirrored.transform, rotation },
			};
		}
		case "text":
		case "spotlight":
		case "loupe":
			return layer;
		default:
			return assertNever(layer);
	}
}

/** A photo, drawing, or redaction mirrored left to right in its own space. Others stay as they are. */
export function mirrorLayer(layer: Layer): Layer {
	if (layer.type === "image") return flipLayer(layer, "horizontal");
	if (layer.type === "drawing") {
		return { ...layer, strokes: mirrorStrokes(layer.strokes, "horizontal") };
	}
	return layer.type === "redaction" ? mirrorRedaction(layer) : layer;
}

/**
 * A layer moved by a group's change. A shape or box redaction takes the scale
 * into its box, as its handles would resize it, so its stroke keeps its width.
 * What a redaction hides is taken to scale with it.
 */
export function transformLayerAbout(
	layer: Layer,
	change: GroupTransformChange,
): Layer {
	const transform = transformAbout(layer.transform, change);
	if (transformsEqual(layer.transform, transform)) return layer;
	const { scale } = change;
	const kept = {
		...transform,
		scaleX: layer.transform.scaleX,
		scaleY: layer.transform.scaleY,
	};
	if (layer.type === "shape" && isLine(layer)) {
		return {
			...layer,
			transform: kept,
			length: layer.length * scale,
			...(layer.bend !== undefined
				? { bend: Math.round(layer.bend * scale * 100) / 100 }
				: {}),
		};
	}
	if (
		layer.type === "shape" ||
		layer.type === "spotlight" ||
		layer.type === "loupe" ||
		(layer.type === "redaction" && layer.shape === "box")
	) {
		return {
			...layer,
			transform: kept,
			width: layer.width * scale,
			height: layer.height * scale,
			...(layer.type === "redaction"
				? { effect: enlargeEffect(layer.effect, scale) }
				: {}),
			...(layer.type === "shape" && layer.tail !== undefined
				? {
						tail: {
							x: Math.round(layer.tail.x * scale * 100) / 100,
							y: Math.round(layer.tail.y * scale * 100) / 100,
						},
					}
				: {}),
			...(layer.type === "loupe" && layer.source !== undefined
				? {
						source: {
							x: Math.round(layer.source.x * scale * 100) / 100,
							y: Math.round(layer.source.y * scale * 100) / 100,
						},
					}
				: {}),
		};
	}
	if (layer.type === "redaction") {
		return {
			...layer,
			transform,
			effect: enlargeEffect(layer.effect, scale),
		};
	}
	return { ...layer, transform };
}

// The color, redaction effect, width (a quick pick's index), font, and text
// alignment the unlocked layers share, null where they differ, or undefined
// where none has one.
export function sharedStyle(
	layers: readonly Layer[],
	canvas: Size,
): {
	color: string | null | undefined;
	effect: RedactionEffect | null | undefined;
	width: number | null | undefined;
	font: TextFont | null | undefined;
	align: TextAlign | null | undefined;
} {
	const unlocked = layers.filter((layer) => !layer.locked);
	const canvasShortSide = shortSide(canvas);
	const texts = unlocked.filter(
		(layer): layer is TextLayer => layer.type === "text",
	);
	return {
		color: shared(unlocked.flatMap(layerColors), (a, b) => a === b),
		effect: shared(
			unlocked.flatMap((layer) =>
				layer.type === "redaction" ? [layer.effect] : [],
			),
			effectsEqual,
		),
		width: shared(
			unlocked.flatMap((layer) => layerSizes(layer, canvasShortSide)),
			(a, b) => a === b,
		),
		font: shared(
			texts.map((layer) => layer.font),
			(a, b) => a === b,
		),
		align: shared(
			texts.map((layer) => layer.align),
			(a, b) => a === b,
		),
	};
}

function shared<T>(
	values: readonly T[],
	equal: (a: T, b: T) => boolean,
): T | null | undefined {
	if (values.length === 0) return undefined;
	return values.every((value) => equal(value, values[0])) ? values[0] : null;
}

function layerSizes(layer: Layer, canvasShortSide: number): number[] {
	switch (layer.type) {
		case "drawing":
			return layer.strokes.flatMap((stroke) =>
				stroke.type === "pen"
					? [strokeSizeIndex(stroke, layer.transform.scaleX, canvasShortSide)]
					: [],
			);
		case "shape":
			return [shapeSizeIndex(layer, canvasShortSide)];
		default:
			return [];
	}
}

function layerColors(layer: Layer): string[] {
	switch (layer.type) {
		case "drawing":
			return layer.strokes.flatMap((stroke) =>
				stroke.type === "pen" ? [stroke.color] : [],
			);
		case "shape":
		case "text":
			return [layer.color];
		default:
			return [];
	}
}

/**
 * A copy of a layer with a new id, nudged down and right so it's visibly
 * separate from the original instead of hiding it. Layers copied together
 * pass one `distance`, so the copies keep their places to each other.
 */
export function duplicateLayer<T extends Layer>(
	layer: T,
	distance = duplicateDistance(layer),
): T {
	return {
		...layer,
		id: createLayerId(layer.type),
		transform: {
			...layer.transform,
			x: layer.transform.x + distance,
			y: layer.transform.y + distance,
		},
	};
}

/** How far a layer's copy is nudged on its own, in document units. */
export function duplicateDistance(layer: Layer): number {
	return duplicateOffset(layer) * layer.transform.scaleX;
}

// In the layer's own units: half a line of text, a tenth of an image or a
// box, a tenth of a line shape's length, or a tenth of a drawing's longer
// side (a line drawn straight has no shorter one).
function duplicateOffset(layer: Layer): number {
	switch (layer.type) {
		case "text":
			return layer.fontSize * 0.5;
		case "image":
			return shortSide(layer) * 0.1;
		case "drawing":
			return strokesOffset(layer);
		case "redaction":
			return layer.shape === "strokes"
				? strokesOffset(layer)
				: shortSide(layer) * 0.1;
		case "shape":
			return isLine(layer) ? layer.length * 0.1 : shortSide(layer) * 0.1;
		case "spotlight":
		case "loupe":
			return shortSide(layer) * 0.1;
		default:
			return assertNever(layer);
	}
}

function strokesOffset(layer: { strokes: MaskStroke[] }): number {
	const { halfWidth, halfHeight } = drawingBox(layer);
	return Math.max(halfWidth, halfHeight) * 0.2;
}

/**
 * `layers` with one layer moved to `toIndex`, clamped to the stack. Returns
 * `layers` itself when nothing would change.
 */
export function reorderLayer(
	layers: Layer[],
	id: string,
	toIndex: number,
): Layer[] {
	const from = layers.findIndex((layer) => layer.id === id);
	const to = Math.min(Math.max(toIndex, 0), layers.length - 1);
	if (from < 0 || from === to) return layers;
	const next = layers.filter((layer) => layer.id !== id);
	next.splice(to, 0, layers[from]);
	return next;
}
