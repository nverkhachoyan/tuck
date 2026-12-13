import { toLayerSpace } from "../../document/geometry.ts";
import { hitTestDrawing } from "../strokes.ts";
import {
	type Brush,
	type DrawingLayer,
	type Stroke,
	sameLook,
} from "./drawing.ts";

// A stroke joins the last mark right after it, as a word's letters do, or a
// little later from closer by. Letters keep their size on screen whatever the
// pen's width or the zoom, so that reach is in screen points.
export const MARK_QUICK_MS = 600;
export const MARK_QUICK_PX = 70;
export const MARK_PAUSE_MS = 1000;
// In the new stroke's widths.
export const MARK_GAP = 6;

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

// `scale` is screen points per canvas pixel.
export function continuesMark(
	mark: DrawingLayer,
	last: LastStroke | null,
	stroke: Stroke & { type: "pen" },
	startedAt: number,
	scale: number,
): boolean {
	if (!last || last.markId !== mark.id || mark.locked) return false;
	const pen = lastPen(mark);
	if (!pen || !sameStyle(pen, stroke)) return false;
	const pause = startedAt - last.endedAt;
	if (pause < 0 || pause > MARK_PAUSE_MS) return false;
	const near = MARK_GAP * stroke.width;
	const reach =
		pause <= MARK_QUICK_MS ? Math.max(near, MARK_QUICK_PX / scale) : near;
	const start = toLayerSpace(mark.transform, {
		x: stroke.points[0],
		y: stroke.points[1],
	});
	return hitTestDrawing(mark, start, reach / mark.transform.scaleX);
}
