import {
	type Point,
	rectFromCorners,
	type Size,
} from "../../document/geometry.ts";
import { isLineShape } from "../../layers/shape/shape.ts";
import { HIT_PADDING_PX } from "../selection/hitTest.ts";
import { shapeFromDrag } from "../selection/shapeDrag.ts";
import type { CanvasTool, ToolStroke } from "./canvasTool.ts";

// A box or a line dragged no further than this either way, in screen
// pixels, was a tap; a box this thin in only one way is dropped.
export const TAP_SLOP_PX = 6;

// A box dragged around an object must be at least this big each way, in
// screen pixels: smaller, it was a tap that slipped, and selects nothing.
export const BOX_MIN_PX = 24;

/** What a finished stroke with a tool asks for. */
export type StrokeIntent =
	// What the stroke made with its tool, for the editor: a brush's points, a
	// box, a shape, the color under the stroke's end, or the object under a
	// tap or inside a dragged box.
	| { type: "finish"; stroke: ToolStroke }
	// A tap off the document, which puts the tool down.
	| { type: "tapAway"; point: Point }
	// A tap on the document, which selects the layer of `kind` under it, a
	// box to restyle, or else nothing.
	| { type: "select"; point: Point; kind: "redaction" | "shape" }
	// A box too thin to show, which is dropped rather than taken for a tap.
	| { type: "none" };

/**
 * What a stroke of at least one point pair means for `tool`: its `points`
 * are flat pairs in document space, measured against the tap slop at the
 * view's `scale`; `times` are when it began and ended, which a pen's keeps.
 */
export function strokeIntent(
	tool: CanvasTool,
	points: number[],
	scale: number,
	documentSize: Size,
	times: { startedAt: number; endedAt: number } = { startedAt: 0, endedAt: 0 },
): StrokeIntent {
	const end = { x: points[points.length - 2], y: points[points.length - 1] };
	if (tool.type === "pickColor") {
		return { type: "finish", stroke: { ...tool, point: end } };
	}
	const start = { x: points[0], y: points[1] };
	if (
		!insideDocument(documentSize, start) &&
		staysWithin(points, TAP_SLOP_PX / scale)
	) {
		return { type: "tapAway", point: start };
	}
	if (tool.type === "pickSubject") {
		if (staysWithin(points, TAP_SLOP_PX / scale)) {
			return { type: "finish", stroke: { ...tool, point: start } };
		}
		const box = rectFromCorners(start, end);
		return Math.min(box.width, box.height) * scale >= BOX_MIN_PX
			? { type: "finish", stroke: { ...tool, rect: box } }
			: { type: "none" };
	}
	if (tool.type === "draw") {
		return { type: "finish", stroke: { ...tool, points, ...times } };
	}
	if (tool.type === "erase") {
		const reach = HIT_PADDING_PX / scale;
		return { type: "finish", stroke: { ...tool, points, reach } };
	}
	if (tool.type !== "redactBox" && tool.type !== "drawShape") {
		return { type: "finish", stroke: { ...tool, points } };
	}
	const line = tool.type === "drawShape" && isLineShape(tool.shape);
	const box = rectFromCorners(start, end);
	if (Math.max(box.width, box.height) * scale < TAP_SLOP_PX) {
		const kind = tool.type === "redactBox" ? "redaction" : "shape";
		return { type: "select", point: start, kind };
	}
	if (!line && Math.min(box.width, box.height) * scale < TAP_SLOP_PX) {
		return { type: "none" };
	}
	const stroke: ToolStroke =
		tool.type === "redactBox"
			? { ...tool, rect: box }
			: { ...tool, placement: shapeFromDrag(tool.shape, start, end) };
	return { type: "finish", stroke };
}

export function insideDocument(size: Size, point: Point): boolean {
	return (
		point.x >= 0 &&
		point.y >= 0 &&
		point.x <= size.width &&
		point.y <= size.height
	);
}

/** Whether a stroke's points, flat pairs, all stay within `slop` of its first. */
function staysWithin(points: number[], slop: number): boolean {
	for (let i = 2; i < points.length; i += 2) {
		if (Math.hypot(points[i] - points[0], points[i + 1] - points[1]) > slop) {
			return false;
		}
	}
	return true;
}
