import { centeredTransform } from "../layers/base";
import {
	type ImageLayer,
	imageChromeHeight,
	imageFrameBounds,
} from "../layers/image/image";
import { flipLayer, type Layer, mirrorLayer } from "../layers/layer";
import {
	connectorPortLocalPoint,
	defaultLayerBox,
	lineEndpoints,
	lineFromEndpoints,
} from "../layers/shape/connectorBindings";
import { elbowRoute, lineFrame } from "../layers/shape/elbowRoute";
import {
	type BoxShape,
	type ConnectorAnchor,
	type ConnectorBinding,
	calloutTail,
	connectorAnchors,
	defaultEndTip,
	isLine,
	type LineShape,
	lineEndTip,
	lineRouting,
	lineStartTip,
	shapeHasLabel,
} from "../layers/shape/shape";
import { backgroundsEqual, type DocumentBackground } from "./background";
import type { EditorDocument } from "./document";
import {
	applyMatrix,
	type Box,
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
 * unless `turn` is set, when it turns with the photo instead. When `mirror` is
 * set and the photo mirrors without turning the layer, its angle reflects
 * across the mirror axis so its mirrored content stays aligned. Mirroring what
 * the layer draws, for one that isn't text, is left to `mirrorLayer`/`flipLayer`.
 * A vertical mirror is about the photo's middle, half of `from.headerHeight`
 * below its origin, since a window bar stays on top.
 */
export function rebaseTransform(
	transform: Transform,
	from: PhotoPlacement & { headerHeight: number },
	to: PhotoPlacement,
	turn: boolean,
	mirror = false,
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
	const rotation = turn
		? normalizeAngle(turned)
		: flip && mirror
			? normalizeAngle(0 - transform.rotation)
			: transform.rotation;
	return {
		x,
		y,
		scaleX: transform.scaleX * scale,
		scaleY: transform.scaleY * scale,
		rotation,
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

/** A layer a line's end is attached to, before and after the photo moves. */
export type AttachedTarget = {
	transform: Transform;
	moved: Transform;
	box: Box;
};

// The side of the target that now faces the part of the photo `anchor` faced,
// keeping `anchor` on a tie.
function facingAnchor(
	anchor: ConnectorAnchor,
	{ transform, moved }: AttachedTarget,
	from: PhotoPlacement & { headerHeight: number },
	to: PhotoPlacement,
): ConnectorAnchor {
	"worklet";
	if (anchor === "center") return anchor;
	const unit = { halfWidth: 1, halfHeight: 1 };
	const upright = { x: 0, y: 0, scaleX: 1, scaleY: 1 };
	const out = toDocumentSpace(
		{ ...upright, rotation: transform.rotation },
		connectorPortLocalPoint(anchor, unit),
	);
	const tip = rebaseTransform(
		{ ...upright, ...out, rotation: 0 },
		from,
		to,
		false,
	);
	const origin = rebaseTransform({ ...upright, rotation: 0 }, from, to, false);
	const facing = toLayerSpace(
		{ ...upright, rotation: moved.rotation },
		{ x: tip.x - origin.x, y: tip.y - origin.y },
	);
	const tie = 1e-9 * Math.hypot(facing.x, facing.y);
	const toward = (side: ConnectorAnchor) => {
		const { x, y } = connectorPortLocalPoint(side, unit);
		return x * facing.x + y * facing.y;
	};
	let best = anchor;
	for (const side of connectorAnchors) {
		if (side !== "center" && toward(side) > toward(best) + tie) best = side;
	}
	return best;
}

function attachedEnd(
	binding: ConnectorBinding,
	target: AttachedTarget,
	end: Point,
	from: PhotoPlacement & { headerHeight: number },
	to: PhotoPlacement,
): { binding: ConnectorBinding; point: Point } {
	"worklet";
	const anchor = facingAnchor(binding.anchor, target, from, to);
	// On the same side it keeps its place in the target, so a text's box, which
	// may only be estimated here, can't move it.
	const local =
		anchor === binding.anchor
			? toLayerSpace(target.transform, end)
			: connectorPortLocalPoint(anchor, target.box);
	return {
		binding: { ...binding, anchor },
		point: toDocumentSpace(target.moved, local),
	};
}

// The sign a mirrored or turned elbow's bend takes. It's along a canvas axis
// that depends on the route, not along the line's own.
function elbowBendSign(
	line: LineShape,
	next: LineShape,
	from: PhotoPlacement & { headerHeight: number },
	to: PhotoPlacement,
	otherwise: 1 | -1,
): 1 | -1 {
	"worklet";
	const bend = line.bend ?? 0;
	const axisOf = ({ length, strokeWidth }: LineShape, frame: LineShape) => {
		"worklet";
		return elbowRoute(length / 2, strokeWidth, bend, lineFrame(frame)).bendAxis;
	};
	const before = axisOf(line, line);
	const after = axisOf(next, next);
	if (!before || !after) return otherwise;
	const upright = { scaleX: 1, scaleY: 1, rotation: 0 };
	const tip = rebaseTransform({ ...upright, ...before }, from, to, false);
	const origin = rebaseTransform({ ...upright, x: 0, y: 0 }, from, to, false);
	const x = tip.x - origin.x;
	const y = tip.y - origin.y;
	const along = x * after.x + y * after.y;
	if (Math.abs(along) <= 1e-6 * Math.hypot(x, y)) return otherwise;
	return along > 0 ? 1 : -1;
}

// Whether a line's label, which reads along it, would be turned upside down.
// An elbow's is always level.
function turnsLabelOver(line: LineShape, next: LineShape): boolean {
	"worklet";
	// An upright line's cosine is 0 only to within rounding.
	const upsideDown = ({ transform }: LineShape) => {
		"worklet";
		return Math.cos(transform.rotation) < -1e-6;
	};
	return (
		shapeHasLabel(line) &&
		lineRouting(line) !== "elbow" &&
		!upsideDown(line) &&
		upsideDown(next)
	);
}

// The same drawing, run from its other end.
function reverseLine(line: LineShape): LineShape {
	"worklet";
	const startTip = lineEndTip(line.shape, line);
	const endTip = lineStartTip(line);
	return {
		...line,
		transform: {
			...line.transform,
			rotation: normalizeAngle(line.transform.rotation + Math.PI),
		},
		startTip: startTip === "none" ? undefined : startTip,
		endTip: endTip === defaultEndTip(line.shape) ? undefined : endTip,
		startBinding: line.endBinding,
		endBinding: line.startBinding,
		...(line.bend ? { bend: -line.bend } : {}),
	};
}

/**
 * A line after the photo moves: both ends stay on their spots, so it turns and
 * mirrors with the photo, by its geometry and never its drawing. An attached end
 * stays on its target, on the side facing the same part of the photo. Start and
 * end swap places when that's what keeps its label the right way up.
 */
export function rebaseLine(
	line: LineShape,
	from: PhotoPlacement & { headerHeight: number },
	to: PhotoPlacement,
	startTarget: AttachedTarget | null,
	endTarget: AttachedTarget | null,
): LineShape {
	"worklet";
	const flipX = from.flipped !== to.flipped;
	const flipY = Boolean(from.flippedY) !== Boolean(to.flippedY);
	// Unturned, its angle is kept exactly rather than added and taken away again.
	const turn =
		flipX || flipY || from.transform.rotation !== to.transform.rotation;
	let transform = rebaseTransform(line.transform, from, to, turn);
	// Turned as a box would be, a line mirrored left to right would run end to start.
	if (flipX) {
		transform = {
			...transform,
			rotation: normalizeAngle(transform.rotation + Math.PI),
		};
	}
	let next: LineShape = { ...line, transform };
	const ends = lineEndpoints(line);
	const start =
		line.startBinding && startTarget
			? attachedEnd(line.startBinding, startTarget, ends.start, from, to)
			: null;
	const end =
		line.endBinding && endTarget
			? attachedEnd(line.endBinding, endTarget, ends.end, from, to)
			: null;
	if (start || end) {
		const free = lineEndpoints(next);
		next = lineFromEndpoints(
			{
				...next,
				...(start ? { startBinding: start.binding } : {}),
				...(end ? { endBinding: end.binding } : {}),
			},
			start?.point ?? free.start,
			end?.point ?? free.end,
		);
	}
	if (line.bend) {
		// Mirrored once, across its own axis.
		let sign: 1 | -1 = flipX !== flipY ? -1 : 1;
		if (lineRouting(line) === "elbow") {
			sign = elbowBendSign(line, next, from, to, sign);
		}
		if (sign < 0) next = { ...next, bend: -line.bend };
	}
	return turnsLabelOver(line, next) ? reverseLine(next) : next;
}

// A callout's tail tip stays on its spot. It's saved only once it has to move in
// the box, so a default one stays a default.
function rebaseCallout(
	layer: BoxShape,
	transform: Transform,
	from: PhotoPlacement & { headerHeight: number },
	to: PhotoPlacement,
): BoxShape {
	const tip = calloutTail(layer.width / 2, layer.height / 2, layer);
	const { x, y } = rebasePoint(tip, layer.transform, transform, from, to);
	if (Math.abs(x - tip.x) < 0.01 && Math.abs(y - tip.y) < 0.01) {
		return { ...layer, transform };
	}
	const tail = {
		x: Math.round(x * 100) / 100,
		y: Math.round(y * 100) / 100,
	};
	return { ...layer, transform, tail };
}

/**
 * Whether a layer always turns and mirrors with the frame. A photo is part of
 * the picture, a redaction that didn't follow would show what it hides, and a
 * line only means something between its two spots. Drawings mirror on flip too
 * (see `mirrorsWithFrame`), while still following the crop tool's turn toggle.
 */
export function followsFrame(layer: Layer): boolean {
	return (
		layer.type === "redaction" ||
		(layer.type === "image" && !layer.sticker) ||
		(layer.type === "shape" && isLine(layer))
	);
}

/**
 * Whether a layer mirrors with the frame when the photo under it is flipped.
 * Drawings mirror alongside photos, redactions, and lines so freehand markup
 * stays fitted to off-center details, while still following `turnLayers` on turns.
 */
export function mirrorsWithFrame(layer: Layer): boolean {
	return followsFrame(layer) || layer.type === "drawing";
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
 * `rebaseTransform` and `rebaseLine` describe, turning along with it as
 * `turnsWithPhoto` says and mirroring as `mirrorsWithFrame` says. If the anchor
 * stays put, so does everything else, exactly. `boxOf` measures what lines are
 * attached to.
 */
export function reframeDocument(
	document: EditorDocument,
	framing: Framing,
	turnLayers: boolean,
	boxOf: (layer: Layer) => Box = defaultLayerBox,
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
		const mirrors = mirrorsWithFrame(layer);
		let transform = rebaseTransform(
			layer.transform,
			anchor,
			to,
			turnsWithPhoto(layer, turnLayers),
			mirrors,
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
		if (layer.type === "shape" && layer.shape === "callout") {
			return rebaseCallout(layer as BoxShape, transform, anchor, to);
		}
		const mirrored =
			(mirroredX || mirroredY) && mirrors ? mirrorFollower(layer) : layer;
		return { ...mirrored, transform };
	};
	const followAll = (): Layer[] => {
		// Lines go last, onto wherever what they're attached to ended up.
		const placed = document.layers.map((layer) => {
			if (layer === anchor.layer) return applyAnchor(layer);
			return layer.type === "shape" && isLine(layer) ? layer : follow(layer);
		});
		const targetOf = (binding: ConnectorBinding | undefined) => {
			const at = document.layers.findIndex(
				(layer) => layer.id === binding?.layerId,
			);
			const target = document.layers[at];
			return target
				? {
						transform: target.transform,
						moved: placed[at].transform,
						box: boxOf(target),
					}
				: null;
		};
		return placed.map((layer) =>
			layer.type === "shape" && isLine(layer)
				? rebaseLine(
						layer,
						anchor,
						to,
						targetOf(layer.startBinding),
						targetOf(layer.endBinding),
					)
				: layer,
		);
	};
	return {
		...document,
		width,
		height,
		background,
		layers: moved ? followAll() : document.layers,
	};
}
