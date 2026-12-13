import type { Point, Rect } from "../../document/geometry.ts";
import {
	layerBlend,
	type PenBrush,
	strokeBlend,
} from "../../layers/drawing/drawing.ts";
import type { CutStroke } from "../../layers/image/image.ts";
import type { Layer } from "../../layers/layer.ts";
import type { RedactionEffect } from "../../layers/redaction/redaction.ts";
import type {
	ShapeKind,
	ShapePlacement,
	ShapeStyle,
} from "../../layers/shape/shape.ts";
import type { MaskStroke } from "../../layers/strokes.ts";
import type { Handle } from "../selection/handleGeometry.ts";

// `smoothing` is in screen points, and `on` is the mark Pen was opened on. An
// eraser's `stroke` mode takes whole strokes; `scope` keeps it to one drawing.
export type CanvasTool =
	| { type: "draw"; brush: PenBrush; smoothing?: number; on?: string }
	| {
			type: "erase";
			mode: "eraser" | "stroke";
			width: number;
			scope: string | null;
	  }
	| { type: "drawShape"; shape: ShapeKind; style: ShapeStyle }
	| { type: "pickColor" }
	| { type: "redactBox"; effect: RedactionEffect }
	| {
			type: "redactBrush";
			brush: Omit<MaskStroke, "points">;
			effect: RedactionEffect;
	  }
	| { type: "cutBrush"; layerId: string; brush: Omit<CutStroke, "points"> }
	| { type: "pickSubject"; layerId: string }
	// `filling` are its strokes still being filled.
	| { type: "fillBrush"; width: number; filling: readonly MaskStroke[] };

// All in document space. A pen's times, and its scale in screen points per
// canvas pixel, decide which mark its stroke joins.
export type ToolStroke =
	| (Extract<CanvasTool, { type: "draw" }> & {
			points: number[];
			startedAt: number;
			endedAt: number;
			scale: number;
	  })
	| (Extract<CanvasTool, { type: "redactBrush" | "cutBrush" | "fillBrush" }> & {
			points: number[];
	  })
	| (Extract<CanvasTool, { type: "erase" }> & {
			points: number[];
			reach: number;
	  })
	| (Extract<CanvasTool, { type: "redactBox" }> & { rect: Rect })
	| (Extract<CanvasTool, { type: "drawShape" }> & {
			placement: ShapePlacement;
	  })
	| (Extract<CanvasTool, { type: "pickColor" | "pickSubject" }> & {
			point: Point;
	  })
	| (Extract<CanvasTool, { type: "pickSubject" }> & { rect: Rect });

export type CanvasLookups = {
	handleAt: (screenX: number, screenY: number) => Handle | null;
	layerAt: (screenX: number, screenY: number) => string | null;
	toDocument: (screenX: number, screenY: number) => Point;
	tapAway: (point: Point) => void;
};

const CANVAS_TOOLS: Record<
	CanvasTool["type"],
	{ dragsOut: boolean; restyles: "drawing" | "redaction" | "shape" | null }
> = {
	draw: { dragsOut: false, restyles: "drawing" },
	erase: { dragsOut: false, restyles: null },
	drawShape: { dragsOut: true, restyles: "shape" },
	pickColor: { dragsOut: false, restyles: null },
	redactBox: { dragsOut: true, restyles: "redaction" },
	redactBrush: { dragsOut: false, restyles: "redaction" },
	cutBrush: { dragsOut: false, restyles: null },
	pickSubject: { dragsOut: false, restyles: null },
	fillBrush: { dragsOut: false, restyles: null },
};

// Whether a drag on the selected `layer` moves it rather than drawing another.
export function drags(tool: CanvasTool, layer: Layer | undefined): boolean {
	return (
		!layer?.locked && CANVAS_TOOLS[tool.type].dragsOut && restyles(tool, layer)
	);
}

// Whether `tool`'s settings show and change `layer`'s style.
export function restyles(
	tool: CanvasTool,
	layer: Layer | undefined,
): layer is Layer {
	return layer?.type === CANVAS_TOOLS[tool.type].restyles;
}

export function canAddTo(tool: CanvasTool, layer: Layer): boolean {
	if (layer.locked) return false;
	switch (tool.type) {
		case "draw":
			return (
				layer.type === "drawing" &&
				strokeBlend(tool.brush) === layerBlend(layer)
			);
		case "redactBrush":
			return layer.type === "redaction" && layer.shape === "strokes";
		case "erase":
		case "redactBox":
		case "drawShape":
		case "pickColor":
		case "cutBrush":
		case "pickSubject":
		case "fillBrush":
			return false;
	}
}

export function strokeReaches(tool: CanvasTool, layer: Layer): boolean {
	if (tool.type !== "erase") return canAddTo(tool, layer);
	return (
		layer.type === "drawing" &&
		!layer.locked &&
		(tool.scope === null || layer.id === tool.scope)
	);
}

export function cutImageId(tool: CanvasTool | null): string | null {
	return tool && "layerId" in tool ? tool.layerId : null;
}
