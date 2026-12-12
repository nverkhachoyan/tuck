import { createLayerId } from "../layers/base.ts";
import type { ImageLayer } from "../layers/image/image.ts";
import { isCutOut } from "../layers/image/mask.ts";
import type { Layer } from "../layers/layer.ts";
import {
	mirrorRedaction,
	type RedactionLayer,
	redactsSame,
} from "../layers/redaction/redaction.ts";
import { clampCanvasSide } from "./canvasSize.ts";
import { type EditorDocument, findLayer } from "./document.ts";
import {
	documentFraming,
	type Framing,
	framingAnchor,
	framingsEqual,
	type PhotoPlacement,
	rebaseTransform,
	reframeDocument,
} from "./framing.ts";
import {
	type Box,
	normalizeAngle,
	type Size,
	toDocumentSpace,
	toLayerSpace,
} from "./geometry.ts";

export function reframe(
	document: EditorDocument,
	framing: Framing,
	turnLayers: boolean,
): EditorDocument {
	if (framingsEqual(documentFraming(document), framing)) return document;
	return reframeDocument(document, framing, turnLayers);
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
	const target = findLayer(document, id);
	if (target?.type !== "image") return document;
	const flipped = !target.flipped;
	const transform = {
		...target.transform,
		rotation: normalizeAngle(0 - target.transform.rotation),
	};
	if (framingAnchor(document).layer === target) {
		const x = document.width - transform.x;
		return reframeDocument(
			document,
			{
				...documentFraming(document),
				flipped,
				transform: { ...transform, x },
			},
			false,
		);
	}
	if (target.locked) return document;
	return flipInPlace(document, target, { flipped, transform }, boxOf);
}

// A redaction that also hides another layer stays, and a mirrored copy follows
// the photo. Two that mirror each other stay too, so flipping back adds no more.
function flipInPlace(
	document: EditorDocument,
	target: ImageLayer,
	to: PhotoPlacement,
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
	const copyIds = new Map<string, string>();
	const next = layers.flatMap((layer): Layer[] => {
		if (layer === target) return [{ ...target, ...to }];
		if (layer.type !== "redaction" || !over.includes(layer)) return [layer];
		const mirrored = {
			...mirrorRedaction(layer),
			transform: rebaseTransform(layer.transform, target, to, true),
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
	background: string | null,
): EditorDocument {
	if (document.background === background) return document;
	return { ...document, background };
}
