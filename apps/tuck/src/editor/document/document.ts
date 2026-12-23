import {
	centeredTransform,
	createLayerId,
	layerBlendMode,
} from "../layers/base";
import { isNeutral } from "../layers/image/adjustments";
import {
	hasImageStyle,
	type ImageLayer,
	imageCornerRadius,
	imageFrameBounds,
	imageShapeMask,
	withImageCrop,
} from "../layers/image/image";
import { imageCrop } from "../layers/image/imageCrop";
import { isCutOut } from "../layers/image/mask";
import type { Layer } from "../layers/layer";
import type { DocumentBackground } from "./background";
import { type Point, toLayerSpace, transformsEqual } from "./geometry";

// A group's layers stay in the document's one flat list, so rendering, export,
// and hit testing ignore groups.
export type LayerGroup = {
	id: string;
	name: string;
	layerIds: string[];
	// Find's results, which a tap selects one at a time.
	from?: "find";
};

export type EditorDocument = {
	width: number;
	height: number;
	background: DocumentBackground;
	// Bottom to top.
	layers: Layer[];
	groups?: LayerGroup[];
};

export function createLayerGroup(
	name: string,
	layerIds: readonly string[],
	from?: LayerGroup["from"],
): LayerGroup {
	return {
		id: createLayerId("group"),
		name,
		layerIds: [...layerIds],
		...(from && { from }),
	};
}

// The layer id of the photo a project started from, which no other layer gets.
// Saved version 1 projects call it `background`.
const STARTING_PHOTO_ID = "photo";
const V1_STARTING_PHOTO_ID = "background";

function isStartingPhoto(layer: Layer | undefined): layer is ImageLayer {
	return (
		layer?.type === "image" &&
		(layer.id === STARTING_PHOTO_ID || layer.id === V1_STARTING_PHOTO_ID)
	);
}

// The photo starts locked, so Crop frames it until it's unlocked.
export function createDocumentFromImage(
	uri: string,
	width: number,
	height: number,
	opaque: boolean,
): EditorDocument {
	return {
		width,
		height,
		background: null,
		groups: [],
		layers: [
			{
				type: "image",
				id: STARTING_PHOTO_ID,
				uri,
				width,
				height,
				flipped: false,
				opaque,
				transform: centeredTransform(width, height),
				hidden: false,
				locked: true,
			},
		],
	};
}

export function createBlankDocument(
	width: number,
	height: number,
	background: DocumentBackground,
): EditorDocument {
	return { width, height, background, layers: [], groups: [] };
}

function groupsForLayers(
	groups: readonly LayerGroup[] | undefined,
	layers: readonly Layer[],
): LayerGroup[] {
	const ids = new Set(layers.map((layer) => layer.id));
	return (groups ?? []).flatMap((group) => {
		const layerIds = group.layerIds.filter((id) => ids.has(id));
		return layerIds.length > 0 ? [{ ...group, layerIds }] : [];
	});
}

export function withLayers(
	document: EditorDocument,
	layers: Layer[],
): EditorDocument {
	return {
		...document,
		layers,
		groups: groupsForLayers(document.groups, layers),
	};
}

export function findLayer(
	document: EditorDocument,
	id: string | null,
): Layer | undefined {
	return document.layers.find((layer) => layer.id === id);
}

export function addLayerOnTop(
	document: EditorDocument,
	layer: Layer,
): EditorDocument {
	return withLayers(document, [...document.layers, layer]);
}

export function replaceLayer(
	document: EditorDocument,
	target: Layer,
	next: Layer,
): EditorDocument {
	if (next === target) return document;
	return withLayers(
		document,
		document.layers.map((layer) => (layer === target ? next : layer)),
	);
}

export function hasEdits(document: EditorDocument): boolean {
	const [first, ...rest] = document.layers;
	if (!first) return false;
	return (
		rest.length > 0 ||
		first.type !== "image" ||
		first.hidden ||
		document.background !== null ||
		document.width !== first.width ||
		document.height !== first.height ||
		first.flipped ||
		first.flippedY === true ||
		first.adjustments !== undefined ||
		first.fills !== undefined ||
		imageCrop(first) !== null ||
		(first.opacity ?? 1) !== 1 ||
		layerBlendMode(first) !== "normal" ||
		hasImageStyle(first) ||
		isCutOut(first) ||
		!transformsEqual(
			first.transform,
			centeredTransform(first.width, first.height),
		)
	);
}

/**
 * Derives a transient compare document showing only the unedited starting photo,
 * or null when it isn't the bottom layer or has no visible edits over it. Keeps canvas
 * dimensions and the base layer's id, uri, and transform so swapping into
 * `EditorCanvas` never resets zoom/pan or re-decodes the image.
 */
export function originalCompareDocument(
	document: EditorDocument,
): EditorDocument | null {
	const base = document.layers[0];
	if (!isStartingPhoto(base) || base.sticker) return null;
	const hasOverlayLayers = document.layers.some(
		(layer, index) => index > 0 && !layer.hidden,
	);
	const hasAdjustment =
		base.adjustments !== undefined && !isNeutral(base.adjustments);
	const hasMask = isCutOut(base);
	const hasCrop = imageCrop(base) !== null;
	const hasFills = base.fills !== undefined && base.fills.length > 0;
	const hasStyle = hasImageStyle(base);
	const hasOpacity = (base.opacity ?? 1) !== 1;
	const hasBlend = layerBlendMode(base) !== "normal";
	if (
		!hasOverlayLayers &&
		!base.hidden &&
		!base.flipped &&
		!base.flippedY &&
		!hasAdjustment &&
		!hasMask &&
		!hasCrop &&
		!hasFills &&
		!hasStyle &&
		!hasOpacity &&
		!hasBlend &&
		document.background === null
	) {
		return null;
	}
	// Without its bar, so only the crop moves it.
	const uncropped = withImageCrop(
		{ ...base, chrome: undefined },
		null,
		"pixels",
	);
	const {
		opacity: _opacity,
		blend: _blend,
		flippedY: _flippedY,
		adjustments: _adjustments,
		mask: _mask,
		maskStrokes: _maskStrokes,
		fills: _fills,
		cornerRadius: _cornerRadius,
		borderColor: _borderColor,
		borderWidth: _borderWidth,
		shadow: _shadow,
		chrome: _chrome,
		shapeMask: _shapeMask,
		crop: _crop,
		...plainBase
	} = uncropped;
	return {
		...document,
		background: null,
		groups: [],
		layers: [{ ...plainBase, hidden: false, flipped: false }],
	};
}

// In image pixels: a smaller gap at the card's edge is floating-point error.
const COVER_TOLERANCE = 0.01;

// Whether nothing under `layer` can show at any of `points`, in document space.
// Leaves opacity to the caller.
export function hidesSolidly(
	layer: ImageLayer,
	points: readonly Point[],
): boolean {
	if (
		layer.hidden ||
		!layer.opaque ||
		isCutOut(layer) ||
		imageShapeMask(layer) !== null ||
		layerBlendMode(layer) !== "normal"
	) {
		return false;
	}
	const radius = imageCornerRadius(layer);
	const { width, height } = imageFrameBounds(layer);
	const halfWidth = width / 2 + COVER_TOLERANCE;
	const halfHeight = height / 2 + COVER_TOLERANCE;
	const innerX = Math.max(0, width / 2 - radius);
	const innerY = Math.max(0, height / 2 - radius);
	const radiusLimit = (radius + COVER_TOLERANCE) ** 2;
	return points.every((point) => {
		const local = toLayerSpace(layer.transform, point);
		const ax = Math.abs(local.x);
		const ay = Math.abs(local.y);
		if (ax > halfWidth || ay > halfHeight) return false;
		if (radius <= 0 || ax <= innerX || ay <= innerY) return true;
		const dx = ax - innerX;
		const dy = ay - innerY;
		return dx * dx + dy * dy <= radiusLimit;
	});
}

// Images that only cover the canvas together count as transparent, which exports
// a larger file (PNG), never a wrong one.
export function hasTransparency(document: EditorDocument): boolean {
	if (document.background !== null) return false;
	const corners = [
		{ x: 0, y: 0 },
		{ x: document.width, y: 0 },
		{ x: document.width, y: document.height },
		{ x: 0, y: document.height },
	];
	return !document.layers.some(
		(layer) =>
			layer.type === "image" &&
			imageCrop(layer) === null &&
			(layer.opacity ?? 1) === 1 &&
			hidesSolidly(layer, corners),
	);
}
