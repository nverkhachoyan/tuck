import { createLayerId } from "../layers/base";
import {
	canFrameImage,
	type ImageLayer,
	type ImageStyleEdit,
	imageChromeHeight,
	maxImageCornerRadius,
	withImageStyle,
} from "../layers/image/image";
import { replacePhoto } from "../layers/image/imageEdits";
import { isCutOut } from "../layers/image/mask";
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
import { type EditorDocument, findLayer, replaceLayer } from "./document";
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
	cosSin,
	normalizeAngle,
	type Size,
	toDocumentSpace,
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
): EditorDocument {
	const normalizedFraming: Framing = {
		...framing,
		background: normalizeDocumentBackground(framing.background),
	};
	const framed = framingsEqual(documentFraming(document), normalizedFraming)
		? document
		: reframeDocument(document, normalizedFraming, turnLayers);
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
	return canvasPaddingForSize(
		anchorCanvasSize(framingAnchor(document)),
		preset,
	);
}

function defaultFrameCornerRadius(
	layer: Pick<ImageLayer, "width" | "height">,
): number {
	const raw = Math.max(
		FRAME_CORNER_RADIUS_MIN,
		Math.round(Math.min(layer.width, layer.height) * FRAME_CORNER_RADIUS_SHARE),
	);
	return Math.min(maxImageCornerRadius(layer), raw);
}

export function matchingCanvasPaddingPreset(
	document: EditorDocument,
): CanvasPaddingPreset | null {
	const anchor = framingAnchor(document);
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
 */
export function padCanvas(
	document: EditorDocument,
	padding: number,
	frameStyle?: CanvasFrameStyle,
): EditorDocument {
	const anchor = framingAnchor(document);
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
					document.background === null
				? frameStyle.defaultBackground
				: document.background;
	return reframe(
		document,
		{
			...documentFraming(document),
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
	const anchor = framingAnchor(document).layer;
	if (!anchor) return document;
	const padding = canvasPaddingForPreset(document, preset);
	const imageStyle: ImageStyleEdit = canFrameImage(anchor)
		? {
				cornerRadius: defaultFrameCornerRadius(anchor),
				shadow: softShadow(),
			}
		: { shadow: softShadow() };
	return padCanvas(document, padding, {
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
			coverage(layer, target, boxOf) !== "none",
	);
	const hidesBelow =
		target.opaque && !isCutOut(target) && (target.opacity ?? 1) === 1;
	const coversAnother = (redaction: RedactionLayer) => {
		const hidden = hidesBelow && coverage(redaction, target, boxOf) === "full";
		return layers
			.slice(hidden ? at + 1 : 0, layers.indexOf(redaction))
			.some(
				(layer) =>
					layer !== target &&
					layer.type !== "redaction" &&
					!layer.hidden &&
					coverage(redaction, layer, boxOf) !== "none",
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

// In canvas pixels: less than this past an edge is floating-point error.
const EDGE_TOLERANCE = 0.01;

// How much of `layer`'s box lies over `under`'s, measured along `under`'s sides.
function coverage(
	layer: Layer,
	under: Layer,
	boxOf: (layer: Layer) => Box,
): "none" | "part" | "full" {
	const { halfWidth, halfHeight } = boxOf(layer);
	const corners = [-1, 1].flatMap((x) =>
		[-1, 1].map((y) =>
			toLayerSpace(
				under.transform,
				toDocumentSpace(layer.transform, {
					x: x * halfWidth,
					y: y * halfHeight,
				}),
			),
		),
	);
	const box = boxOf(under);
	const sides = [
		{
			along: corners.map(({ x }) => x),
			half: box.halfWidth,
			edge: EDGE_TOLERANCE / under.transform.scaleX,
		},
		{
			along: corners.map(({ y }) => y),
			half: box.halfHeight,
			edge: EDGE_TOLERANCE / under.transform.scaleY,
		},
	];
	if (
		sides.some(
			({ along, half, edge }) =>
				Math.min(...along) >= half - edge || Math.max(...along) <= edge - half,
		)
	) {
		return "none";
	}
	return sides.every(
		({ along, half, edge }) =>
			Math.min(...along) >= -half - edge && Math.max(...along) <= half + edge,
	)
		? "full"
		: "part";
}

export function setBackground(
	document: EditorDocument,
	background: DocumentBackground,
): EditorDocument {
	const normalized = normalizeDocumentBackground(background);
	if (backgroundsEqual(document.background, normalized)) return document;
	return { ...document, background: normalized };
}
