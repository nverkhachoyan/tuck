import { createLayerId } from "../layers/base";
import {
	canFrameImage,
	holdImagePixels,
	type ImageLayer,
	type ImageStyleEdit,
	imageChromeHeight,
	imageLocalToPixel,
	imageShapeMask,
	maxImageCornerRadius,
	withImageCrop,
	withImageStyle,
} from "../layers/image/image";
import {
	imageVisibleSize,
	MIN_IMAGE_CROP_PIXELS,
} from "../layers/image/imageCrop";
import { replacePhoto } from "../layers/image/imageEdits";
import { flipLayer, type Layer } from "../layers/layer";
import {
	mirrorRedaction,
	type RedactionLayer,
	redactsSame,
} from "../layers/redaction/redaction";
import { softShadow } from "../layers/shadow";
import { recomputeBoundLines } from "../layers/shape/connectorBindings";
import type { FlipAxis } from "../layers/strokes";
import {
	backgroundsEqual,
	DEFAULT_FRAME_BACKGROUND,
	type DocumentBackground,
	normalizeDocumentBackground,
} from "./background";
import {
	type EditorDocument,
	findLayer,
	hidesSolidly,
	replaceLayer,
} from "./document";
import {
	documentFraming,
	type Framing,
	type FramingAnchor,
	framingAnchor,
	framingsEqual,
	type PhotoPlacement,
	rebaseTransform,
	reframeDocument,
} from "./framing";
import {
	type Box,
	boundingBox,
	boxCorners,
	cosSin,
	liesOver,
	normalizeAngle,
	rectFromCorners,
	type Size,
	toLayerSpace,
} from "./geometry";
import { clampCanvasSide, MAX_CANVAS_PIXELS, MAX_CANVAS_SIDE } from "./values";

export const CANVAS_PADDING_PRESETS = ["none", "s", "m", "l"] as const;
export type CanvasPaddingPreset = (typeof CANVAS_PADDING_PRESETS)[number];

const PADDING_SHARE: Record<Exclude<CanvasPaddingPreset, "none">, number> = {
	s: 0.06,
	m: 0.12,
	l: 0.2,
};
const PADDING_MIN: Record<Exclude<CanvasPaddingPreset, "none">, number> = {
	s: 16,
	m: 32,
	l: 48,
};
const FRAME_CORNER_RADIUS_SHARE = 0.03;
const FRAME_CORNER_RADIUS_MIN = 8;

// In canvas pixels: whole-pixel canvas sides can leave this much of a photo out.
const CANVAS_FIT_TOLERANCE = 0.5;

export type CanvasFrameStyle = {
	imageStyle?: ImageStyleEdit;
	background?: DocumentBackground;
	/** Applied only when `document.background === null` and `background` is omitted. */
	defaultBackground?: DocumentBackground;
};

export function reframe(
	document: EditorDocument,
	framing: Framing,
	turnLayers: boolean,
	anchorStyle?: ImageStyleEdit,
	boxOf?: (layer: Layer) => Box,
): EditorDocument {
	const normalizedFraming: Framing = {
		...framing,
		background: normalizeDocumentBackground(framing.background),
	};
	const framed = framingsEqual(documentFraming(document), normalizedFraming)
		? document
		: reframeDocument(document, normalizedFraming, turnLayers, boxOf);
	if (!anchorStyle) return framed;
	const anchor = framingAnchor(framed).layer;
	if (!anchor) return framed;
	return replacePhoto(framed, anchor, withImageStyle(anchor, anchorStyle));
}

function anchorCanvasSize(anchor: FramingAnchor): Size {
	const { cos, sin } = cosSin(anchor.transform.rotation);
	const absCos = Math.abs(cos);
	const absSin = Math.abs(sin);
	const scaledWidth = anchor.width * Math.abs(anchor.transform.scaleX);
	const scaledHeight = anchor.height * Math.abs(anchor.transform.scaleY);
	return {
		width: Math.max(
			1,
			Math.round(scaledWidth * absCos + scaledHeight * absSin),
		),
		height: Math.max(
			1,
			Math.round(scaledWidth * absSin + scaledHeight * absCos),
		),
	};
}

/**
 * Whether the canvas, `side` long, cuts off an anchor that runs from `start` to
 * `end`. A window bar added to a photo that filled the canvas pushes half its
 * height (`halfBar`) out at both ends, which nobody cropped off.
 */
function cutsOff(
	start: number,
	end: number,
	side: number,
	halfBar: number,
): boolean {
	const before = -start;
	const after = end - side;
	const over = Math.max(before, after);
	if (over <= CANVAS_FIT_TOLERANCE) return false;
	return (
		Math.abs(before - after) > 0.01 || over > halfBar + CANVAS_FIT_TOLERANCE
	);
}

/**
 * The document with what the canvas cuts off its photo cropped off the photo
 * itself, so a larger canvas can't bring it back. Nothing moves on the canvas.
 * Null when an image crop can't do that: the photo is straightened, a cutout,
 * or shape-masked, or too little of it is left.
 */
function clipAnchorToCanvas(document: EditorDocument): EditorDocument | null {
	const { layer, width, height, headerHeight, transform } =
		framingAnchor(document);
	if (!layer) return document;
	const { halfWidth, halfHeight } = boundingBox(transform, {
		halfWidth: width / 2,
		halfHeight: height / 2,
	});
	const { cos, sin } = cosSin(transform.rotation);
	const axisAligned = Math.abs(cos * sin) < 1e-6;
	const halfBar = axisAligned ? (headerHeight * transform.scaleY) / 2 : 0;
	let left = transform.x - halfWidth;
	let right = transform.x + halfWidth;
	let top = transform.y - halfHeight;
	let bottom = transform.y + halfHeight;
	const cutX = cutsOff(left, right, document.width, halfBar * Math.abs(sin));
	const cutY = cutsOff(top, bottom, document.height, halfBar * Math.abs(cos));
	if (!cutX && !cutY) return document;
	// A shape mask would be refitted to the crop, showing what it hides now.
	if (!axisAligned || !canFrameImage(layer) || imageShapeMask(layer)) {
		return null;
	}
	if (cutX) {
		left = Math.max(0, left);
		right = Math.min(document.width, right);
	}
	if (cutY) {
		top = Math.max(0, top);
		bottom = Math.min(document.height, bottom);
	}
	if (right <= left || bottom <= top) return null;

	const shown = rectFromCorners(
		toLayerSpace(transform, { x: left, y: top }),
		toLayerSpace(transform, { x: right, y: bottom }),
	);
	const photoTop = Math.max(shown.y, headerHeight - height / 2);
	const photoBottom = shown.y + shown.height;
	if (photoBottom <= photoTop) return null;
	const pixels = rectFromCorners(
		imageLocalToPixel(layer, { x: shown.x, y: photoTop }),
		imageLocalToPixel(layer, { x: shown.x + shown.width, y: photoBottom }),
	);
	// `withImageCrop` would grow a smaller crop back over what was cut off.
	if (
		pixels.width < Math.min(MIN_IMAGE_CROP_PIXELS, layer.width) - 1e-6 ||
		pixels.height < Math.min(MIN_IMAGE_CROP_PIXELS, layer.height) - 1e-6
	) {
		return null;
	}

	// A window bar can't be cropped, so it goes once its title line, halfway
	// down, is cut off.
	const barCutOff =
		headerHeight > 0 &&
		(shown.y + height / 2 - headerHeight / 2) * transform.scaleY >
			CANVAS_FIT_TOLERANCE;
	const unbarred = barCutOff
		? holdImagePixels(layer, withImageStyle(layer, { chrome: null }))
		: layer;
	const clipped = withImageCrop(
		unbarred,
		{
			x: pixels.x / layer.width,
			y: pixels.y / layer.height,
			width: pixels.width / layer.width,
			height: pixels.height / layer.height,
		},
		"pixels",
	);
	return replaceLayer(document, layer, clipped);
}

/** Clamps uniform padding so `base + 2 * pad` stays within side and pixel limits. */
function clampCanvasPadding(base: Size, padding: number): number {
	const wanted = Math.max(0, Math.round(padding));
	if (wanted === 0) return 0;
	const maxBySide = Math.floor(
		Math.min(MAX_CANVAS_SIDE - base.width, MAX_CANVAS_SIDE - base.height) / 2,
	);
	if (maxBySide <= 0) return 0;
	const halfSum = (base.width + base.height) / 2;
	const disc =
		halfSum * halfSum - (base.width * base.height - MAX_CANVAS_PIXELS);
	const maxByPixels =
		disc >= 0 ? Math.floor((-halfSum + Math.sqrt(disc)) / 2) : 0;
	return Math.max(0, Math.min(wanted, maxBySide, maxByPixels));
}

function canvasPaddingForSize(size: Size, preset: CanvasPaddingPreset): number {
	if (preset === "none") return 0;
	const short = Math.min(size.width, size.height);
	const raw = Math.max(
		PADDING_MIN[preset],
		Math.round(short * PADDING_SHARE[preset]),
	);
	return clampCanvasPadding(size, raw);
}

export function canvasPaddingForPreset(
	document: EditorDocument,
	preset: CanvasPaddingPreset,
): number {
	const clipped = clipAnchorToCanvas(document) ?? document;
	return canvasPaddingForSize(anchorCanvasSize(framingAnchor(clipped)), preset);
}

function defaultFrameCornerRadius(layer: ImageLayer): number {
	const { width, height } = imageVisibleSize(layer);
	const raw = Math.max(
		FRAME_CORNER_RADIUS_MIN,
		Math.round(Math.min(width, height) * FRAME_CORNER_RADIUS_SHARE),
	);
	return Math.min(maxImageCornerRadius(layer), raw);
}

export function matchingCanvasPaddingPreset(
	document: EditorDocument,
): CanvasPaddingPreset | null {
	const clipped = clipAnchorToCanvas(document);
	if (!clipped) return null;
	const anchor = framingAnchor(clipped);
	if (!anchor.layer) return null;
	if (
		Math.abs(anchor.transform.x - document.width / 2) > 1 ||
		Math.abs(anchor.transform.y - document.height / 2) > 1
	) {
		return null;
	}
	const base = anchorCanvasSize(anchor);
	for (const preset of CANVAS_PADDING_PRESETS) {
		const pad = canvasPaddingForSize(base, preset);
		const expectedWidth = clampCanvasSide(
			base.width + pad * 2,
			base.width,
			base.height + pad * 2,
		);
		const expectedHeight = clampCanvasSide(
			base.height + pad * 2,
			base.height,
			expectedWidth,
		);
		if (
			Math.abs(document.width - expectedWidth) <= 1 &&
			Math.abs(document.height - expectedHeight) <= 1
		) {
			return preset;
		}
	}
	return null;
}

/**
 * Expands or contracts canvas padding around `framingAnchor(document)` using
 * `reframeDocument` so every existing annotation moves cleanly with the base
 * photo. Idempotent relative to the anchor size (toggling None/S/M/L never
 * compounds). Optionally pairs an anchor image style and backdrop in one step.
 * What the canvas cuts off the photo stays off: when it couldn't
 * (`clipAnchorToCanvas`), the document is left as it is.
 */
export function padCanvas(
	document: EditorDocument,
	padding: number,
	frameStyle?: CanvasFrameStyle,
): EditorDocument {
	const clipped = clipAnchorToCanvas(document);
	if (!clipped) return document;
	const anchor = framingAnchor(clipped);
	const base = anchorCanvasSize(anchor);
	const safePad = clampCanvasPadding(base, padding);
	const wantedWidth = base.width + safePad * 2;
	const wantedHeight = base.height + safePad * 2;
	const width = clampCanvasSide(wantedWidth, base.width, wantedHeight);
	const height = clampCanvasSide(wantedHeight, base.height, width);
	const nextBackground =
		frameStyle?.background !== undefined
			? frameStyle.background
			: frameStyle?.defaultBackground !== undefined &&
					clipped.background === null
				? frameStyle.defaultBackground
				: clipped.background;
	return reframe(
		clipped,
		{
			...documentFraming(clipped),
			width,
			height,
			background: nextBackground,
			transform: {
				...anchor.transform,
				x: width / 2,
				y: height / 2,
			},
		},
		false,
		frameStyle?.imageStyle,
	);
}

/**
 * 1-tap screenshot framing: applies coordinated padding, proportional corner
 * radius, soft drop shadow, and a default gradient backdrop (when transparent)
 * to the framing anchor in a single atomic document edit.
 */
export function applyCanvasFrame(
	document: EditorDocument,
	preset: Exclude<CanvasPaddingPreset, "none"> = "m",
): EditorDocument {
	const clipped = clipAnchorToCanvas(document);
	const anchor = clipped && framingAnchor(clipped).layer;
	if (!anchor) return document;
	const padding = canvasPaddingForPreset(clipped, preset);
	const imageStyle: ImageStyleEdit = canFrameImage(anchor)
		? {
				cornerRadius: defaultFrameCornerRadius(anchor),
				shadow: softShadow(),
			}
		: { shadow: softShadow() };
	return padCanvas(clipped, padding, {
		imageStyle,
		defaultBackground: DEFAULT_FRAME_BACKGROUND,
	});
}

/**
 * Resized about its center, to the whole pixel, so photos stay sharp and what's
 * on the canvas is back in its place at the size it had.
 */
export function resizeCanvas(
	document: EditorDocument,
	size: Partial<Size>,
): EditorDocument {
	const width = clampCanvasSide(
		size.width ?? document.width,
		document.width,
		document.height,
	);
	const height = clampCanvasSide(
		size.height ?? document.height,
		document.height,
		width,
	);
	const framing = documentFraming(document);
	const { transform } = framing;
	return reframe(
		document,
		{
			...framing,
			width,
			height,
			transform: {
				...transform,
				x: transform.x + halfwayMove(document.width, width),
				y: transform.y + halfwayMove(document.height, height),
			},
		},
		false,
	);
}

function halfwayMove(from: number, to: number): number {
	return Math.floor(to / 2) - Math.floor(from / 2);
}

/**
 * Mirrors image `id` left to right. The photo the canvas is framed around takes
 * the layers over it along, as it does in Crop. Any other stays in its place and
 * takes only the redactions over it.
 */
export function flipImage(
	document: EditorDocument,
	id: string,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	return flipDocumentLayer(document, id, "horizontal", boxOf);
}

/**
 * Mirrors layer `id` along `axis` ("horizontal" | "vertical"):
 * - locked framing-anchor photo reframes the document so overlays follow
 * - unlocked images flip in place and mirror covering redactions
 * - unlocked shapes, drawings, and redactions flip via `flipLayer`
 */
export function flipDocumentLayer(
	document: EditorDocument,
	id: string,
	axis: FlipAxis,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const target = findLayer(document, id);
	if (!target) return document;
	if (target.type === "image") {
		const flipped = axis === "horizontal" ? !target.flipped : target.flipped;
		const flippedY =
			axis === "vertical" ? !target.flippedY : Boolean(target.flippedY);
		const transform = {
			...target.transform,
			rotation: normalizeAngle(0 - target.transform.rotation),
		};
		if (framingAnchor(document).layer === target) {
			const nextTransform =
				axis === "horizontal"
					? { ...transform, x: document.width - transform.x }
					: { ...transform, y: document.height - transform.y };
			const next = reframeDocument(
				document,
				{
					...documentFraming(document),
					flipped,
					...(flippedY ? { flippedY: true } : { flippedY: false }),
					transform: nextTransform,
				},
				false,
				boxOf,
			);
			return recomputeBoundLines(next, [id], boxOf);
		}
		if (target.locked) return document;
		const next = flipInPlace(
			document,
			target,
			{ flipped, ...(flippedY ? { flippedY: true } : {}), transform },
			axis,
			boxOf,
		);
		return recomputeBoundLines(next, [id], boxOf);
	}
	if (target.locked) return document;
	const next = flipLayer(target, axis);
	if (next === target) return document;
	return recomputeBoundLines(replaceLayer(document, target, next), [id], boxOf);
}

// A redaction that also hides another layer stays, and a mirrored copy follows
// the photo. Two that mirror each other stay too, so flipping back adds no more.
function flipInPlace(
	document: EditorDocument,
	target: ImageLayer,
	to: PhotoPlacement,
	axis: FlipAxis,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const { layers } = document;
	const at = layers.indexOf(target);
	const over = layers.filter(
		(layer, index): layer is RedactionLayer =>
			index > at &&
			layer.type === "redaction" &&
			overlaps(layer, target, boxOf),
	);
	const flippedTarget = { ...target, transform: to.transform };
	const coversAnother = (redaction: RedactionLayer) => {
		const corners = boxCorners(redaction.transform, boxOf(redaction));
		const hidden =
			(target.opacity ?? 1) === 1 &&
			hidesSolidly(target, corners) &&
			hidesSolidly(flippedTarget, corners);
		return layers
			.slice(hidden ? at + 1 : 0, layers.indexOf(redaction))
			.some(
				(layer) =>
					layer !== target &&
					layer.type !== "redaction" &&
					!layer.hidden &&
					overlaps(redaction, layer, boxOf),
			);
	};
	const from = { ...target, headerHeight: imageChromeHeight(target) };
	const copyIds = new Map<string, string>();
	const next = layers.flatMap((layer): Layer[] => {
		if (layer === target) {
			const { flippedY: _prevFlippedY, ...rest } = target;
			return [
				{
					...rest,
					transform: to.transform,
					flipped: to.flipped,
					...(to.flippedY ? { flippedY: true } : {}),
				},
			];
		}
		if (layer.type !== "redaction" || !over.includes(layer)) return [layer];
		const mirrored = {
			...mirrorRedaction(layer, axis),
			transform: rebaseTransform(layer.transform, from, to, true),
		};
		if (over.some((other) => redactsSame(other, mirrored))) return [layer];
		if (!coversAnother(layer)) return [mirrored];
		const copy = { ...mirrored, id: createLayerId("redaction") };
		copyIds.set(layer.id, copy.id);
		return [layer, copy];
	});
	return {
		...document,
		layers: next,
		groups: document.groups?.map((group) => ({
			...group,
			layerIds: group.layerIds.flatMap((id) => {
				const copyId = copyIds.get(id);
				return copyId === undefined ? [id] : [id, copyId];
			}),
		})),
	};
}

function overlaps(
	layer: Layer,
	under: Layer,
	boxOf: (layer: Layer) => Box,
): boolean {
	return liesOver(
		boxCorners(layer.transform, boxOf(layer)),
		under.transform,
		boxOf(under),
	);
}

export function setBackground(
	document: EditorDocument,
	background: DocumentBackground,
): EditorDocument {
	const normalized = normalizeDocumentBackground(background);
	if (backgroundsEqual(document.background, normalized)) return document;
	return { ...document, background: normalized };
}
