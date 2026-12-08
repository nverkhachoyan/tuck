import { toLayerSpace } from "../../document/geometry.ts";
import { hitTestDrawing } from "../strokes.ts";
import {
	type Brush,
	type DrawingLayer,
	type Stroke,
	sameLook,
} from "./drawing.ts";

// A stroke joins the last mark after a short pause within `MARK_GAP` of its ink,
// or a longer one within `MARK_NEAR_GAP`. Gaps are in the new stroke's widths.
export const MARK_PAUSE_MS = 1000;
export const MARK_NEAR_PAUSE_MS = 2000;
export const MARK_GAP = 6;
export const MARK_NEAR_GAP = 1.5;

export type LastStroke = { markId: string; endedAt: number };

export function sameStyle(a: Brush, b: Brush): boolean {
	if (a.type !== "pen" || b.type !== "pen") return false;
	return sameLook(a, b);
}

function lastPen(mark: DrawingLayer): Stroke | undefined {
	for (let i = mark.strokes.length - 1; i >= 0; i--) {
		if (mark.strokes[i].type === "pen") return mark.strokes[i];
	}
	return undefined;
}

export function markGap(
	mark: DrawingLayer,
	last: LastStroke,
	stroke: Stroke & { type: "pen" },
	startedAt: number,
): { pause: number; gap: number } {
	const pause = startedAt - last.endedAt;
	const point = toLayerSpace(mark.transform, {
		x: stroke.points[0],
		y: stroke.points[1],
	});
	const width = stroke.width / mark.transform.scaleX;
	for (const gap of [0, MARK_NEAR_GAP, 3, MARK_GAP]) {
		if (hitTestDrawing(mark, point, gap * width)) return { pause, gap };
	}
	return { pause, gap: Number.POSITIVE_INFINITY };
}

export function continuesMark(
	mark: DrawingLayer,
	last: LastStroke | null,
	stroke: Stroke & { type: "pen" },
	startedAt: number,
): boolean {
	if (!last || last.markId !== mark.id || mark.locked) return false;
	const pen = lastPen(mark);
	if (!pen || !sameStyle(pen, stroke)) return false;
	const { pause, gap } = markGap(mark, last, stroke, startedAt);
	if (pause < 0) return false;
	return (
		(pause <= MARK_PAUSE_MS && gap <= MARK_GAP) ||
		(pause <= MARK_NEAR_PAUSE_MS && gap <= MARK_NEAR_GAP)
	);
}
