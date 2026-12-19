import {
	type Point,
	type Rect,
	rectFromCorners,
	type Size,
	shortSide,
} from "../../document/geometry";
import { layerBlend, strokeBlend } from "../../layers/drawing/drawing";
import { taperWidths } from "../../layers/drawing/penWidths";
import type { Layer } from "../../layers/layer";
import type { LoupeShape } from "../../layers/loupe/loupe";
import { isLineShape, type ShapePlacement } from "../../layers/shape/shape";
import type { CanvasTool, ToolStroke } from "../input/canvasTool";
import { TAP_SLOP_PX } from "../input/pointerTravel";
import { HIT_PADDING_PX } from "../selection/hitTest";
import { type ShapeDragModifiers, shapeFromDrag } from "../selection/shapeDrag";

// Subject boxes smaller than this on either side are dropped as slipped taps.
const SUBJECT_BOX_MIN_PX = 24;

/**
 * Default tap-to-place size for a step badge centered at `point`: a crisp
 * circle scaled to the document's shorter side, widening into a pill for
 * longer multi-character labels (e.g. "100").
 */
export function badgeTapPlacement(
	point: Point,
	documentSize: Size,
	badgeText?: string,
): ShapePlacement {
	const diameter = Math.round(
		Math.max(36, Math.min(shortSide(documentSize) * 0.065, 96)),
	);
	const len = badgeText?.trim().length ?? 1;
	const width =
		len > 2 ? Math.round(diameter * (1 + (len - 2) * 0.35)) : diameter;
	return {
		x: point.x,
		y: point.y,
		rotation: 0,
		width,
		height: diameter,
	};
}

/**
 * Default tap-to-place rect for a loupe centered at `point`, scaled to the
 * document's shorter side so a single tap drops a clean, usable magnifier.
 */
function loupeTapRect(
	point: Point,
	documentSize: Size,
	shape: LoupeShape,
): Rect {
	const diameter = Math.round(
		Math.max(120, Math.min(shortSide(documentSize) * 0.22, 260)),
	);
	const width = shape === "rect" ? Math.round(diameter * 1.25) : diameter;
	const height = shape === "rect" ? Math.round(diameter * 0.85) : diameter;
	return {
		x: point.x - width / 2,
		y: point.y - height / 2,
		width,
		height,
	};
}

export type StrokeIntent =
	| { type: "finish"; stroke: ToolStroke }
	| { type: "tapAway"; point: Point }
	| {
			type: "select";
			point: Point;
			kind: "redaction" | "shape" | "spotlight" | "loupe";
			// Dispatched when a tap lands on open canvas instead of an existing layer.
			fallbackStroke?: ToolStroke;
	  }
	// A box too thin to show, dropped rather than taken for a tap.
	| { type: "none" };

type GestureEndContext = {
	// Flat [x, y, ...] pairs in document space.
	points: number[];
	start: Point;
	end: Point;
	scale: number;
	documentSize: Size;
	// A tapered pen's share of its width at each point, or none.
	shares: number[];
	times: { startedAt: number; endedAt: number };
	modifiers?: ShapeDragModifiers;
};

export type OutlinedLayerContext = {
	layers: readonly Layer[];
	selectedLayer: Layer | undefined;
};

type StrokePaintOptions = {
	straighten?: boolean;
	straightenAtStart?: boolean;
	smoothing?: number;
	tapered?: boolean;
};

export type StrokeBehavior<T extends CanvasTool = CanvasTool> = {
	// Whether dragging on the selected restylable layer moves it instead of drawing.
	dragsSelectedLayer?: boolean;
	// Layer type whose style this tool shows and edits while selected.
	restylesLayerType?: "drawing" | "redaction" | "shape" | "spotlight" | "loupe";
	// Whether a tap outside the document puts the tool down (defaults to true).
	allowsTapAway?: boolean;
	// Whether a stroke can append to this unlocked layer.
	canAddTo?: (tool: T, layer: Layer) => boolean;
	// Which unlocked layers this stroke modifies (defaults to `canAddTo`).
	reachesLayer?: (tool: T, layer: Layer) => boolean;
	// Whether live preview renders inside `layer` during a gesture.
	previewsInLayer?: (
		tool: T,
		layer: Layer,
		appendLayerId: string | null,
	) => boolean;
	// Whether live preview renders above existing layers as a new layer.
	previewsNewLayer?: (appendLayerId: string | null) => boolean;
	// Image layer being cut out, if any.
	cutImageId?: (tool: T) => string;
	// Layer id kept at full opacity while dimming other drawings and shapes.
	dimExceptId?: (tool: T) => string | null;
	// Layer to outline while active (defaults to selected restyled non-dragging layer).
	outlinedLayer?: (tool: T, context: OutlinedLayerContext) => Layer | null;
	// Live paint-gesture smoothing, tapering, and hold-to-straighten options.
	paintOptions?: (tool: T) => StrokePaintOptions;
	// Turns completed gesture points into a finished stroke, selection, or no-op.
	resolveGestureEnd: (tool: T, context: GestureEndContext) => StrokeIntent;
};

export const STROKE_BEHAVIORS: {
	[K in CanvasTool["type"]]: StrokeBehavior<Extract<CanvasTool, { type: K }>>;
} = {
	draw: {
		restylesLayerType: "drawing",
		canAddTo: (tool, layer) =>
			layer.type === "drawing" && strokeBlend(tool.brush) === layerBlend(layer),
		previewsInLayer: (_tool, layer, appendLayerId) =>
			layer.id === appendLayerId,
		previewsNewLayer: (appendLayerId) => appendLayerId === null,
		// Pen outlines only the mark it was opened on, whose style its
		// settings show: not each mark as it's drawn.
		outlinedLayer: (tool, { selectedLayer }) =>
			selectedLayer?.type === "drawing" &&
			tool.openedFromLayerId === selectedLayer.id
				? selectedLayer
				: null,
		paintOptions: (tool) => ({
			straighten: true,
			straightenAtStart: tool.brush.tip === "marker",
			smoothing: tool.smoothing ?? 0,
			tapered: tool.tapered ?? false,
		}),
		resolveGestureEnd: (tool, { points, scale, shares, times }) => {
			const widths = taperWidths(points, shares, tool.brush.width);
			return {
				type: "finish",
				stroke: {
					...tool,
					points,
					...(widths ? { widths } : {}),
					...times,
					scale,
				},
			};
		},
	},

	erase: {
		reachesLayer: (tool, layer) =>
			layer.type === "drawing" &&
			(tool.scope === null || layer.id === tool.scope),
		// Shapes also preview live dimming while crossed by the eraser.
		previewsInLayer: (tool, layer) =>
			strokeReaches(tool, layer) || layer.type === "shape",
		dimExceptId: (tool) => tool.scope,
		outlinedLayer: (tool, { layers }) =>
			tool.scope !== null
				? (layers.find((layer) => layer.id === tool.scope) ?? null)
				: null,
		resolveGestureEnd: (tool, { points, scale }) => ({
			type: "finish",
			stroke: { ...tool, points, reach: HIT_PADDING_PX / scale },
		}),
	},

	redactBrush: {
		restylesLayerType: "redaction",
		canAddTo: (_tool, layer) =>
			layer.type === "redaction" && layer.shape === "strokes",
		previewsInLayer: (_tool, layer, appendLayerId) =>
			layer.id === appendLayerId,
		previewsNewLayer: (appendLayerId) => appendLayerId === null,
		resolveGestureEnd: (tool, { points }) => ({
			type: "finish",
			stroke: { ...tool, points },
		}),
	},

	redactBox: {
		dragsSelectedLayer: true,
		restylesLayerType: "redaction",
		previewsNewLayer: () => true,
		resolveGestureEnd: (tool, { start, end, scale }) => {
			const box = rectFromCorners(start, end);
			if (Math.max(box.width, box.height) * scale < TAP_SLOP_PX) {
				return { type: "select", point: start, kind: "redaction" };
			}
			if (Math.min(box.width, box.height) * scale < TAP_SLOP_PX) {
				return { type: "none" };
			}
			return { type: "finish", stroke: { ...tool, rect: box } };
		},
	},

	drawShape: {
		dragsSelectedLayer: true,
		restylesLayerType: "shape",
		previewsNewLayer: () => true,
		resolveGestureEnd: (
			tool,
			{ start, end, scale, documentSize, modifiers },
		) => {
			const box = rectFromCorners(start, end);
			if (Math.max(box.width, box.height) * scale < TAP_SLOP_PX) {
				if (tool.shape === "badge") {
					return {
						type: "select",
						point: start,
						kind: "shape",
						fallbackStroke: {
							...tool,
							placement: badgeTapPlacement(
								start,
								documentSize,
								tool.style.badgeText,
							),
						},
					};
				}
				return { type: "select", point: start, kind: "shape" };
			}
			const placement = shapeFromDrag(tool.shape, start, end, modifiers);
			if (
				!isLineShape(tool.shape) &&
				Math.min(placement.width, placement.height) * scale < TAP_SLOP_PX
			) {
				return { type: "none" };
			}
			return {
				type: "finish",
				stroke: { ...tool, placement },
			};
		},
	},

	drawSpotlight: {
		dragsSelectedLayer: true,
		restylesLayerType: "spotlight",
		previewsNewLayer: () => true,
		resolveGestureEnd: (tool, { start, end, scale, modifiers }) => {
			const box = rectFromCorners(start, end);
			if (Math.max(box.width, box.height) * scale < TAP_SLOP_PX) {
				return { type: "select", point: start, kind: "spotlight" };
			}
			const placement = shapeFromDrag(
				tool.style.shape === "ellipse" ? "ellipse" : "rectangle",
				start,
				end,
				modifiers,
			);
			if (Math.min(placement.width, placement.height) * scale < TAP_SLOP_PX) {
				return { type: "none" };
			}
			return {
				type: "finish",
				stroke: {
					...tool,
					rect: {
						x: placement.x - placement.width / 2,
						y: placement.y - placement.height / 2,
						width: placement.width,
						height: placement.height,
					},
				},
			};
		},
	},

	drawLoupe: {
		dragsSelectedLayer: true,
		restylesLayerType: "loupe",
		previewsNewLayer: () => true,
		resolveGestureEnd: (
			tool,
			{ start, end, scale, documentSize, modifiers },
		) => {
			const box = rectFromCorners(start, end);
			if (Math.max(box.width, box.height) * scale < TAP_SLOP_PX) {
				return {
					type: "select",
					point: start,
					kind: "loupe",
					fallbackStroke: {
						...tool,
						rect: loupeTapRect(start, documentSize, tool.style.shape),
					},
				};
			}
			const isCircle = tool.style.shape === "circle";
			const placement = shapeFromDrag(
				isCircle ? "ellipse" : "rectangle",
				start,
				end,
				isCircle ? { shift: true, alt: modifiers?.alt ?? false } : modifiers,
			);
			if (Math.min(placement.width, placement.height) * scale < TAP_SLOP_PX) {
				return { type: "none" };
			}
			return {
				type: "finish",
				stroke: {
					...tool,
					rect: {
						x: placement.x - placement.width / 2,
						y: placement.y - placement.height / 2,
						width: placement.width,
						height: placement.height,
					},
				},
			};
		},
	},

	cutBrush: {
		previewsInLayer: (tool, layer) => layer.id === tool.layerId,
		cutImageId: (tool) => tool.layerId,
		outlinedLayer: (tool, { layers }) => outlinedImage(layers, tool.layerId),
		resolveGestureEnd: (tool, { points }) => ({
			type: "finish",
			stroke: { ...tool, points },
		}),
	},

	pickSubject: {
		previewsNewLayer: () => true,
		cutImageId: (tool) => tool.layerId,
		outlinedLayer: (tool, { layers }) => outlinedImage(layers, tool.layerId),
		resolveGestureEnd: (tool, { points, start, end, scale }) => {
			if (staysWithin(points, TAP_SLOP_PX / scale)) {
				return { type: "finish", stroke: { ...tool, point: start } };
			}
			const box = rectFromCorners(start, end);
			return Math.min(box.width, box.height) * scale >= SUBJECT_BOX_MIN_PX
				? { type: "finish", stroke: { ...tool, rect: box } }
				: { type: "none" };
		},
	},

	fillBrush: {
		previewsNewLayer: () => true,
		resolveGestureEnd: (tool, { points }) => ({
			type: "finish",
			stroke: { ...tool, points },
		}),
	},

	pickColor: {
		allowsTapAway: false,
		resolveGestureEnd: (tool, { end }) => ({
			type: "finish",
			stroke: { ...tool, point: end },
		}),
	},
};

export function strokeBehaviorOf<T extends CanvasTool>(
	tool: T,
): StrokeBehavior<T> {
	return STROKE_BEHAVIORS[tool.type] as unknown as StrokeBehavior<T>;
}

// Whether `tool`'s settings show and change `layer`'s style.
export function restyles(
	tool: CanvasTool,
	layer: Layer | undefined,
): layer is Layer {
	const type = strokeBehaviorOf(tool).restylesLayerType;
	return type !== undefined && layer?.type === type;
}

// Whether a drag on the selected `layer` moves it rather than drawing another.
export function drags(tool: CanvasTool, layer: Layer | undefined): boolean {
	return (
		!layer?.locked &&
		Boolean(strokeBehaviorOf(tool).dragsSelectedLayer) &&
		restyles(tool, layer)
	);
}

export function canAddTo(tool: CanvasTool, layer: Layer): boolean {
	if (layer.locked) return false;
	return strokeBehaviorOf(tool).canAddTo?.(tool, layer) ?? false;
}

export function strokeReaches(tool: CanvasTool, layer: Layer): boolean {
	if (layer.locked) return false;
	const behavior = strokeBehaviorOf(tool);
	if (behavior.reachesLayer) return behavior.reachesLayer(tool, layer);
	return behavior.canAddTo?.(tool, layer) ?? false;
}

export function cutImageId(tool: CanvasTool | null): string | null {
	return tool ? (strokeBehaviorOf(tool).cutImageId?.(tool) ?? null) : null;
}

export function dimExceptId(tool: CanvasTool | null): string | null {
	return tool ? (strokeBehaviorOf(tool).dimExceptId?.(tool) ?? null) : null;
}

// Outline an image only when multiple images exist so it stays unambiguous.
export function outlinedImage(
	layers: readonly Layer[],
	id: string,
): Layer | null {
	const images = layers.filter((layer) => layer.type === "image");
	return images.length > 1
		? (images.find((layer) => layer.id === id) ?? null)
		: null;
}

export function outlinedToolLayer(
	tool: CanvasTool,
	context: OutlinedLayerContext,
): Layer | null {
	const behavior = strokeBehaviorOf(tool);
	if (behavior.outlinedLayer) return behavior.outlinedLayer(tool, context);
	const { selectedLayer } = context;
	return restyles(tool, selectedLayer) && !drags(tool, selectedLayer)
		? selectedLayer
		: null;
}

// `points` are flat [x, y, ...] pairs in document space.
export function strokeIntent(
	tool: CanvasTool,
	points: number[],
	scale: number,
	documentSize: Size,
	times: { startedAt: number; endedAt: number } = { startedAt: 0, endedAt: 0 },
	shares: number[] = [],
	modifiers?: ShapeDragModifiers,
): StrokeIntent {
	const start = { x: points[0], y: points[1] };
	const end = { x: points[points.length - 2], y: points[points.length - 1] };
	const behavior = strokeBehaviorOf(tool);
	if (
		behavior.allowsTapAway !== false &&
		!insideDocument(documentSize, start) &&
		staysWithin(points, TAP_SLOP_PX / scale)
	) {
		return { type: "tapAway", point: start };
	}
	return behavior.resolveGestureEnd(tool, {
		points,
		start,
		end,
		scale,
		documentSize,
		shares,
		times,
		modifiers,
	});
}

export function insideDocument(size: Size, point: Point): boolean {
	return (
		point.x >= 0 &&
		point.y >= 0 &&
		point.x <= size.width &&
		point.y <= size.height
	);
}

function staysWithin(points: number[], slop: number): boolean {
	for (let i = 2; i < points.length; i += 2) {
		if (Math.hypot(points[i] - points[0], points[i + 1] - points[1]) > slop) {
			return false;
		}
	}
	return true;
}
