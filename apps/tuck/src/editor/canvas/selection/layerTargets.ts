import { makeMutable } from "react-native-reanimated";
import type { EditorDocument } from "../../document/document";
import { boxCorners, type Point, type Size } from "../../document/geometry";
import { assertNever } from "../../document/values";
import { isClippedToCanvas, type Layer } from "../../layers/layer";
import { loupeCornerRadius, loupeSource } from "../../layers/loupe/loupe";
import {
	effectSize,
	effectStrengthFor,
	type RedactionLayer,
	redactionFeatureSize,
	strokesMaxWidth,
} from "../../layers/redaction/redaction";
import { elbowRouteInLayer, lineFrame } from "../../layers/shape/elbowRoute";
import {
	calloutTail,
	isLine,
	lineBend,
	lineRouting,
	supportsCornerRadius,
} from "../../layers/shape/shape";
import { isFilledShape } from "../../layers/shape/shapeGeometry";
import { shapeOutline } from "../../layers/shape/shapeHitTest";
import { spotlightCornerRadius } from "../../layers/spotlight/spotlight";
import type { MaskStroke } from "../../layers/strokes";
import type { ControlMode, ResizeMode } from "./handleGeometry";
import {
	HIT_PADDING_PX,
	hitsShape,
	type LayerTarget,
	type ShapeFillHit,
	type Shared,
} from "./hitTest";
import { layerBounds, layerVisualBounds } from "./layerBounds";
import { liveElbowOf } from "./liveElbow";
import { type LiveCover, NO_COVERS } from "./liveTransform";
import type { LiveEffectFloor } from "./transformGestureMath";

export function effectFloorOf(
	layer: Layer,
	canvasSize: Size,
): LiveEffectFloor | null {
	if (layer.type !== "redaction" || layer.effect.type === "solid") return null;
	const beforeSize = redactionFeatureSize(layer);
	return {
		type: layer.effect.type,
		beforeSize,
		strength: effectStrengthFor(layer.effect, canvasSize, beforeSize),
		strokeWidth: layer.shape === "strokes" ? strokesMaxWidth(layer.strokes) : 0,
		canvasSize,
		committedSize: effectSize(layer.effect),
	};
}

// `viewScale` is screen pixels per document unit and must be > 0.
export function layerTargets(
	document: EditorDocument,
	viewScale: number,
): LayerTarget[] {
	const covers = coversAbove(document.layers);
	const canvasSize = { width: document.width, height: document.height };
	return document.layers
		.filter((layer) => !layer.hidden)
		.map((layer) => {
			const hitPadding = HIT_PADDING_PX / (viewScale * layer.transform.scaleX);
			const control = layerControl(layer);
			return {
				id: layer.id,
				transform: layer.transform,
				box: layerBounds(layer),
				visualBox: layerVisualBounds(layer),
				hitBox: layer.locked ? null : layerVisualBounds(layer, hitPadding),
				hitPadding,
				strokes: layer.locked ? null : sharedStrokes(layer),
				fillShape: layer.locked ? null : layerFillShape(layer),
				clipped: isClippedToCanvas(layer),
				resizeMode: resizeMode(layer),
				controlMode: control.mode,
				control: control.point,
				endpointHalfLength: layerEndpointHalfLength(layer),
				elbow: liveElbowOf(layer),
				anchored: isAnchored(layer),
				covers: layer.locked ? null : (covers.get(layer.id) ?? null),
				effectFloor: layer.locked ? null : effectFloorOf(layer, canvasSize),
			};
		});
}

// Whether `layer` draws over `point`: a tap's test without the finger's padding
// or what locking takes away.
export function layerCovers(layer: Layer, point: Point): boolean {
	const strokes = layerStrokes(layer);
	const hit = hitsShape(
		{
			transform: layer.transform,
			hitBox: layerVisualBounds(layer),
			hitPadding: 0,
			strokes: strokes && { value: strokes },
			fillShape: layerFillShape(layer),
		},
		point,
	);
	// A spotlight draws its dimming around the part it lights.
	return layer.type === "spotlight" ? !hit : hit;
}

const coverLists = new WeakMap<
	Layer,
	{ above: readonly LiveCover[]; covers: readonly LiveCover[] }
>();

// `redactionCovers` for each layer dragged alone. Layers share these lists, and an
// edit keeps those of the redactions it leaves alone. With a list of its own in each
// layer's target, every edit copied layers times redactions to the UI thread.
function coversAbove(
	layers: readonly Layer[],
): ReadonlyMap<string, Shared<readonly LiveCover[]>> {
	const byLayer = new Map<string, Shared<readonly LiveCover[]>>();
	let above = NO_COVERS;
	for (let i = layers.length - 1; i >= 0; i--) {
		const layer = layers[i];
		if (layer.type !== "redaction") {
			if (above.length > 0) byLayer.set(layer.id, shareOnce(above));
		} else if (layer.effect.type !== "solid") {
			let list = coverLists.get(layer);
			if (list?.above !== above) {
				const cover = list?.covers[0] ?? coverOf(layer, [0]);
				list = { above, covers: [cover, ...above] };
				coverLists.set(layer, list);
			}
			above = list.covers;
		}
	}
	return byLayer;
}

function coverOf(layer: RedactionLayer, under: readonly number[]): LiveCover {
	return {
		id: layer.id,
		effect: layer.effect,
		corners: boxCorners(layer.transform, layerBounds(layer)),
		under,
	};
}

/** The redactions that hold still while `moving` layers under them are dragged. */
export function redactionCovers(
	document: EditorDocument,
	moving: readonly Layer[],
): readonly LiveCover[] {
	const indices = new Map(moving.map((layer, index) => [layer.id, index]));
	const below: number[] = [];
	const covers: LiveCover[] = [];
	for (const layer of document.layers) {
		const index = indices.get(layer.id);
		if (index !== undefined) {
			if (layer.type !== "redaction") below.push(index);
		} else if (
			layer.type === "redaction" &&
			layer.effect.type !== "solid" &&
			below.length > 0
		) {
			covers.push(coverOf(layer, [...below]));
		}
	}
	return covers.length > 0 ? covers : NO_COVERS;
}

function isAnchored(layer: Layer): boolean {
	switch (layer.type) {
		case "redaction":
			return true;
		case "image":
		case "text":
		case "drawing":
		case "shape":
		case "spotlight":
		case "loupe":
			return false;
		default:
			return assertNever(layer);
	}
}

export function layerControl(layer: Layer): {
	mode: ControlMode;
	point: Point;
} {
	if (layer.type === "shape" && isLine(layer)) {
		if (lineRouting(layer) === "elbow") {
			const { middle, bendAxis } = elbowRouteInLayer(
				layer.length / 2,
				layer.strokeWidth,
				lineBend(layer),
				lineFrame(layer),
			);
			return { mode: bendAxis === null ? "none" : "bend", point: middle };
		}
		return { mode: "bend", point: { x: 0, y: lineBend(layer) } };
	}
	if (layer.type === "shape" && layer.shape === "callout") {
		return {
			mode: layer.tail === undefined ? "defaultTail" : "point",
			point: calloutTail(layer.width / 2, layer.height / 2, layer),
		};
	}
	if (layer.type === "loupe") {
		return {
			mode: layer.source === undefined ? "defaultSource" : "point",
			point: loupeSource(layer),
		};
	}
	return { mode: "none", point: { x: 0, y: 0 } };
}

export function layerEndpointHalfLength(layer: Layer): number | undefined {
	if (layer.type === "shape" && isLine(layer)) {
		return layer.length / 2;
	}
	return undefined;
}

export function resizeMode(layer: Layer): ResizeMode {
	switch (layer.type) {
		case "redaction":
			return layer.shape === "box" ? "box" : "none";
		case "shape":
			return isLine(layer) ? "endpoints" : "box";
		case "spotlight":
		case "loupe":
			return "box";
		case "image":
			return layer.resizable ? "stretch" : "none";
		case "text":
			return layer.resizable ? "stretch" : "textWidth";
		case "drawing":
			return "none";
		default:
			return assertNever(layer);
	}
}

const shared = new WeakMap<object, Shared<unknown>>();

// Wraps immutable stroke arrays once so the UI thread reads them by reference
// rather than re-copying them on every document update.
export function shareOnce<T extends object>(value: T): Shared<T> {
	let handle = shared.get(value);
	if (!handle) {
		handle = makeMutable(value);
		shared.set(value, handle);
	}
	return handle as Shared<T>;
}

function sharedStrokes(layer: Layer): Shared<MaskStroke[]> | null {
	const strokes = layerStrokes(layer);
	return strokes ? shareOnce(strokes) : null;
}

function layerFillShape(layer: Layer): ShapeFillHit | null {
	if (layer.type === "spotlight") {
		return {
			shape: layer.shape === "ellipse" ? "ellipse" : "rectangle",
			halfWidth: layer.width / 2,
			halfHeight: layer.height / 2,
			cornerRadius: spotlightCornerRadius(layer),
		};
	}
	if (layer.type === "loupe") {
		return {
			shape: layer.shape === "circle" ? "ellipse" : "rectangle",
			halfWidth: layer.width / 2,
			halfHeight: layer.height / 2,
			cornerRadius: loupeCornerRadius(layer),
		};
	}
	if (layer.type !== "shape" || !isFilledShape(layer)) return null;
	return {
		shape: layer.shape,
		halfWidth: layer.width / 2,
		halfHeight: layer.height / 2,
		cornerRadius: supportsCornerRadius(layer.shape)
			? (layer.cornerRadius ?? 0)
			: 0,
		...(layer.sides !== undefined ? { sides: layer.sides } : {}),
		...(layer.points !== undefined ? { points: layer.points } : {}),
		...(layer.innerRatio !== undefined ? { innerRatio: layer.innerRatio } : {}),
		...(layer.shape === "callout"
			? { tail: calloutTail(layer.width / 2, layer.height / 2, layer) }
			: {}),
	};
}

function layerStrokes(layer: Layer): MaskStroke[] | null {
	switch (layer.type) {
		case "drawing":
			return layer.strokes;
		case "redaction":
			return layer.shape === "strokes" ? layer.strokes : null;
		case "shape":
			return isFilledShape(layer) ? null : shapeOutline(layer);
		case "image":
		case "text":
		case "spotlight":
		case "loupe":
			return null;
		default:
			return assertNever(layer);
	}
}
