import { fitDocumentToView, PHOTO_INSET } from "../canvas/viewport/viewport.ts";
import type { Size } from "../document/geometry.ts";

// Layers sit in a sidebar instead of a bottom sheet at this width.
const SIDEBAR_MIN_WIDTH = 900;
// The palette, options bar, and docked panel replace the bottom dock at
// this width.
const WIDE_MIN_WIDTH = 1024;

export function editorFrame(windowWidth: number) {
	return {
		layersBeside: windowWidth >= SIDEBAR_MIN_WIDTH,
		wide: windowWidth >= WIDE_MIN_WIDTH,
	};
}

// The left edge for a tool's card beside a tall photo, which a card along the
// bottom would shrink, or null when there's no room for it whole.
export function cardBeside({
	documentSize,
	stage,
	inset,
	cardWidth,
	gap,
}: {
	documentSize: Size;
	stage: Size;
	// What covers the stage with no card open.
	inset: { left: number; right: number; bottom: number };
	cardWidth: number;
	gap: number;
}): number | null {
	const area = {
		width: stage.width - inset.left - inset.right,
		height: stage.height - inset.bottom,
	};
	const fit = fitDocumentToView(documentSize, area, PHOTO_INSET);
	if (fit.scale <= 0) return null;
	const photoRight = inset.left + fit.offsetX + documentSize.width * fit.scale;
	const free = inset.left + area.width - photoRight;
	return free >= cardWidth + 2 * gap ? photoRight + gap : null;
}
