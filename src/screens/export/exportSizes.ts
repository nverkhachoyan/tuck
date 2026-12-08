import type { Size } from "../../editor/core.ts";

// Matches the photo picker's limit so full-size photos are not resampled and
// expanded canvases stay within mobile memory limits.
const MAX_PIXELS = 25_000_000;
const MAX_SIDE = 8192;

// Offer a smaller preset only when it is meaningfully smaller than full size.
const PRESETS = [2048, 1080];
const SMALLER_AT_MOST = 0.75;

export type ExportSize = Size & {
	scale: number;
};

export function exportSizes(document: Size): ExportSize[] {
	const longSide = Math.max(document.width, document.height);
	const full = Math.min(
		1,
		Math.sqrt(MAX_PIXELS / (document.width * document.height)),
		MAX_SIDE / longSide,
	);
	const scales = [
		full,
		...PRESETS.map((side) => side / longSide).filter(
			(scale) => scale <= full * SMALLER_AT_MOST,
		),
	];
	return scales.map((scale) => ({
		scale,
		width: Math.max(1, Math.round(document.width * scale)),
		height: Math.max(1, Math.round(document.height * scale)),
	}));
}
