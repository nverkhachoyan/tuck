/// <reference types="node" />
import type { Transform } from "../../../document/geometry.ts";
import type { DrawingLayer } from "../../../layers/drawing/drawing.ts";
import type { RedactionStrokes } from "../../../layers/redaction/redaction.ts";
import type { LayerTarget } from "../hitTest.ts";

export const at = (x: number, y: number): Transform => ({
	x,
	y,
	scaleX: 1,
	scaleY: 1,
	rotation: 0,
});

export function target(
	id: string,
	x: number,
	y: number,
	options: {
		halfSize?: number;
		locked?: boolean;
		strokes?: DrawingLayer["strokes"] | RedactionStrokes["strokes"];
	} = {},
): LayerTarget {
	const half = options.halfSize ?? 50;
	const box = { halfWidth: half, halfHeight: half };
	return {
		id,
		transform: at(x, y),
		box,
		hitBox: options.locked ? null : box,
		hitPadding: 0,
		strokes: options.strokes ? { value: options.strokes } : null,
		clipped: false,
		resizeMode: "none",
		anchored: false,
	};
}
