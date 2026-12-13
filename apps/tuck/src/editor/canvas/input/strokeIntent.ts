import {
	type Point,
	rectFromCorners,
	type Size,
} from "../../document/geometry.ts";
import { isLineShape } from "../../layers/shape/shape.ts";
import { HIT_PADDING_PX } from "../selection/hitTest.ts";
import { shapeFromDrag } from "../selection/shapeDrag.ts";
import type { CanvasTool, ToolStroke } from "./canvasTool.ts";

// Screen-pixel thresholds: drags under TAP_SLOP_PX count as taps; subject
// boxes smaller than BOX_MIN_PX on either side are dropped as slipped taps.
export const TAP_SLOP_PX = 6;
const BOX_MIN_PX = 24;

type StrokeIntent =
	| { type: "finish"; stroke: ToolStroke }
	| { type: "tapAway"; point: Point }
	| { type: "select"; point: Point; kind: "redaction" | "shape" }
	// A box too thin to show, dropped rather than taken for a tap.
	| { type: "none" };

// `points` are flat [x, y, ...] pairs in document space.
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
		return { type: "finish", stroke: { ...tool, points, ...times, scale } };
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

function staysWithin(points: number[], slop: number): boolean {
	for (let i = 2; i < points.length; i += 2) {
		if (Math.hypot(points[i] - points[0], points[i + 1] - points[1]) > slop) {
			return false;
		}
	}
	return true;
}
