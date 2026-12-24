import { centeredTransform } from "../layers/base";
import {
	type ImageLayer,
	imageChromeHeight,
	imageFrameBounds,
} from "../layers/image/image";
import { flipLayer, type Layer, mirrorLayer } from "../layers/layer";
import { backgroundsEqual, type DocumentBackground } from "./background";
import type { EditorDocument } from "./document";
import {
	applyMatrix,
	invertMatrix,
	type Matrix,
	multiplyMatrices,
	normalizeAngle,
	type Point,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
	transformMatrix,
	transformsEqual,
} from "./geometry";

/**
 * Where the photo, or the anchor standing in for one, sits on the canvas, and
 * whether it's mirrored.
 */
export type PhotoPlacement = {
	transform: Transform;
	flipped: boolean;
	flippedY?: boolean;
};

/**
 * What the canvas is framed around: the lowest visible locked image, which
 * only the crop tool places, or with none, the canvas itself, standing in
 * for a photo its own size. The crop tool crops it, and every other layer
 * follows it. A document's own photo starts locked and added ones don't, so
 * photos added to a blank canvas follow the canvas.
 */
export type FramingAnchor = PhotoPlacement & {
	width: number;
	height: number;
	// The window bar's part of `height`, above the photo.
	headerHeight: number;
	// null when the canvas stands in.
	layer: ImageLayer | null;
};

export function framingAnchor(document: EditorDocument): FramingAnchor {
	const layer = document.layers.find(
		(layer): layer is ImageLayer =>
			layer.type === "image" && layer.locked && !layer.hidden,
	);
	if (layer) {
		const { width, height, headerHeight } = imageFrameBounds(layer);
		const { transform, flipped, flippedY } = layer;
		return {
			layer,
			width,
			height,
			headerHeight,
			transform,
			flipped,
			...(flippedY ? { flippedY: true } : {}),
		};
	}
	const { width, height } = document;
	return {
		layer: null,
		width,
		height,
		headerHeight: 0,
		transform: centeredTransform(width, height),
		flipped: false,
	};
}

/**
 * The image a photo tool (Adjust, Cut, or Find) works on: the selected
 * visible image, or else the photo the canvas is framed around, or else the
 * lowest visible image. Null with none.
 */
export function targetImageLayer(
	document: EditorDocument,
	selected: Layer | undefined,
): ImageLayer | null {
	if (selected?.type === "image" && !selected.hidden && !selected.sticker) {
		return selected;
	}
	return (
		framingAnchor(document).layer ??
		document.layers.find(
			(layer): layer is ImageLayer =>
				layer.type === "image" && !layer.hidden && !layer.sticker,
		) ??
		null
	);
}

export function visibleImageLayer(
	document: EditorDocument,
	id: string,
): ImageLayer | undefined {
	return document.layers.find(
		(layer): layer is ImageLayer =>
			layer.type === "image" && !layer.hidden && layer.id === id,
	);
}

/**
 * The canvas's size and fill, and the anchor's place on it: everything the
 * crop tool changes.
 */
export type Framing = PhotoPlacement & {
	width: number;
	height: number;
	background: DocumentBackground;
};

export function documentFraming(document: EditorDocument): Framing {
	const { transform, flipped, flippedY } = framingAnchor(document);
	const { width, height, background } = document;
	return {
		width,
		height,
		background,
		transform,
		flipped,
		...(flippedY ? { flippedY: true } : {}),
	};
}

export function framingsEqual(left: Framing, right: Framing): boolean {
	return (
		left.width === right.width &&
		left.height === right.height &&
		backgroundsEqual(left.background, right.background) &&
		left.flipped === right.flipped &&
		Boolean(left.flippedY) === Boolean(right.flippedY) &&
		transformsEqual(left.transform, right.transform)
	);
}

const MIRROR_X: Matrix = { a: -1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

/**
 * A layer's transform after the photo moves from one placement to another,
 * keeping it over the same spot of the photo. It keeps its angle on the canvas
 * unless `turn` is set, when it turns with the photo instead. Mirroring what
 * the layer draws, for one that isn't text, is left to `mirrorLayer`/`flipLayer`.
 * A vertical mirror is about the photo's middle, half of `from.headerHeight`
 * below its origin, since a window bar stays on top.
 */
export function rebaseTransform(
	transform: Transform,
	from: PhotoPlacement & { headerHeight: number },
	to: PhotoPlacement,
	turn: boolean,
): Transform {
	"worklet";
	const flipX = from.flipped !== to.flipped;
	const flipY = Boolean(from.flippedY) !== Boolean(to.flippedY);
	const flip = flipX !== flipY;
	let map = invertMatrix(transformMatrix(from.transform));
	if (flipX) map = multiplyMatrices(MIRROR_X, map);
	if (flipY) {
		const mirrorY = { a: 1, b: 0, c: 0, d: -1, tx: 0, ty: from.headerHeight };
		map = multiplyMatrices(mirrorY, map);
	}
	map = multiplyMatrices(transformMatrix(to.transform), map);
	const { x, y } = applyMatrix(map, transform);
	const scale = to.transform.scaleX / from.transform.scaleX;
	const turned = flip
		? to.transform.rotation + from.transform.rotation - transform.rotation
		: transform.rotation + to.transform.rotation - from.transform.rotation;
	return {
		x,
		y,
		scaleX: transform.scaleX * scale,
		scaleY: transform.scaleY * scale,
		rotation: turn ? normalizeAngle(turned) : transform.rotation,
	};
}

/**
 * A point a layer keeps in its own space, such as a loupe's source, after the
 * photo moves and the layer goes from `transform` to `moved`: still over the
 * same spot of the photo, however much the layer itself turned.
 */
export function rebasePoint(
	point: Point,
	transform: Transform,
	moved: Transform,
	from: PhotoPlacement & { headerHeight: number },
	to: PhotoPlacement,
): Point {
	"worklet";
	const spot = toDocumentSpace(transform, point);
	const at = { ...transform, x: spot.x, y: spot.y };
	return toLayerSpace(moved, rebaseTransform(at, from, to, false));
}

/**
 * Whether a layer always turns and mirrors with the frame. A photo is part of
 * the picture, and a redaction that didn't follow would show what it hides.
 */
export function followsFrame(layer: Layer): boolean {
	return (
		layer.type === "redaction" || (layer.type === "image" && !layer.sticker)
	);
}

/**
 * Whether a layer turns with the photo when it's reframed. `turnLayers` is
 * the crop tool's choice for the layers that don't always follow.
 */
export function turnsWithPhoto(layer: Layer, turnLayers: boolean): boolean {
	return turnLayers || followsFrame(layer);
}

/**
 * The document with a new framing. Every layer but the anchor follows it, as
 * `rebaseTransform` describes, turning along with it as `turnsWithPhoto`
 * says. If the anchor stays put, so does everything else, exactly.
 */
export function reframeDocument(
	document: EditorDocument,
	framing: Framing,
	turnLayers: boolean,
): EditorDocument {
	const anchor = framingAnchor(document);
	const { width, height, background, ...to } = framing;
	const mirroredX = anchor.flipped !== to.flipped;
	const mirroredY = Boolean(anchor.flippedY) !== Boolean(to.flippedY);
	const moved =
		mirroredX || mirroredY || !transformsEqual(anchor.transform, to.transform);
	const applyAnchor = (layer: ImageLayer): ImageLayer => {
		const { flippedY: _prevFlippedY, ...rest } = layer;
		return {
			...rest,
			transform: to.transform,
			flipped: to.flipped,
			...(to.flippedY ? { flippedY: true } : {}),
		};
	};
	const mirrorFollower = (layer: Layer): Layer => {
		let next = layer;
		if (mirroredX) next = mirrorLayer(next);
		if (mirroredY) next = flipLayer(next, "vertical");
		return next;
	};
	const follow = (layer: Layer): Layer => {
		let transform = rebaseTransform(
			layer.transform,
			anchor,
			to,
			turnsWithPhoto(layer, turnLayers),
		);
		// A follower's own bar stays on top while its photo flips under it.
		if (mirroredY && layer.type === "image") {
			const { x, y } = toDocumentSpace(transform, {
				x: 0,
				y: -imageChromeHeight(layer),
			});
			transform = { ...transform, x, y };
		}
		if (layer.type === "loupe" && layer.source) {
			const { x, y } = rebasePoint(
				layer.source,
				layer.transform,
				transform,
				anchor,
				to,
			);
			// Stored to hundredths, so a plain crop leaves it exactly as it was.
			const source = {
				x: Math.round(x * 100) / 100,
				y: Math.round(y * 100) / 100,
			};
			return { ...layer, transform, source };
		}
		const mirrored =
			(mirroredX || mirroredY) && followsFrame(layer)
				? mirrorFollower(layer)
				: layer;
		return { ...mirrored, transform };
	};
	return {
		...document,
		width,
		height,
		background,
		layers: !moved
			? document.layers
			: document.layers.map((layer) =>
					layer === anchor.layer ? applyAnchor(layer) : follow(layer),
				),
	};
}
