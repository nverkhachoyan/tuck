import type { Point, Rect } from "../../document/geometry";
import type { PenBrush } from "../../layers/drawing/drawing";
import type { CutStroke } from "../../layers/image/image";
import type { LoupeStyle } from "../../layers/loupe/loupe";
import type { RedactionEffect } from "../../layers/redaction/redaction";
import type {
	ShapeKind,
	ShapePlacement,
	ShapeStyle,
} from "../../layers/shape/shape";
import type { SpotlightStyle } from "../../layers/spotlight/spotlight";
import type { MaskStroke } from "../../layers/strokes";
import type { Handle } from "../selection/handleGeometry";

// `smoothing` is in screen points, and `openedFromLayerId` is the mark Pen was
// opened on. An eraser's `stroke` mode takes whole strokes; `scope` keeps it to one drawing.
export type CanvasTool =
	| {
			type: "draw";
			brush: PenBrush;
			smoothing?: number;
			tapered?: boolean;
			openedFromLayerId?: string;
	  }
	| {
			type: "erase";
			mode: "eraser" | "stroke";
			width: number;
			scope: string | null;
	  }
	| { type: "drawShape"; shape: ShapeKind; style: ShapeStyle }
	| { type: "drawSpotlight"; style: SpotlightStyle }
	| { type: "drawLoupe"; style: LoupeStyle }
	| { type: "pickColor" }
	| { type: "redactBox"; effect: RedactionEffect; strength?: number }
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
			widths?: number[];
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
	| (Extract<CanvasTool, { type: "drawSpotlight" }> & { rect: Rect })
	| (Extract<CanvasTool, { type: "drawLoupe" }> & { rect: Rect })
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
