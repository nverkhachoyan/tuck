import type { Size } from "../../editor/core.ts";

// Matches the photo picker's limit, so a photo exports at full size. A canvas
// expanded past it can be more than a phone can hold while encoding.
const MAX_PIXELS = 25_000_000;
const MAX_SIDE = 8192;

// Longer sides, each offered at `SMALLER_AT_MOST` of the full size or less: a
// 1280-wide photo isn't offered 1080.
const PRESETS = [2048, 1080];
const SMALLER_AT_MOST = 0.75;

export type ExportSize = Size & {
	// Of the document's own size.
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
