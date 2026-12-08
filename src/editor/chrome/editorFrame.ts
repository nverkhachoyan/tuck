import { fitDocumentToView, PHOTO_INSET } from "../canvas/viewport/viewport.ts";
import type { Size } from "../document/geometry.ts";

// Layers sit in a sidebar instead of a bottom sheet at this width.
const SIDEBAR_MIN_WIDTH = 900;
// Tool rail and header context bar replace the bottom dock at this width.
const WIDE_MIN_WIDTH = 1024;
// Keeps the inspector pinned on tall screens (such as landscape iPad) while
// leaving 13-inch laptop browsers full width for the photo.
const INSPECTOR_PIN_MIN_HEIGHT = 960;

export function editorFrame(windowWidth: number, windowHeight: number) {
	const wide = windowWidth >= WIDE_MIN_WIDTH;
	return {
		layersBeside: windowWidth >= SIDEBAR_MIN_WIDTH,
		wide,
		inspectorPinned: wide && windowHeight >= INSPECTOR_PIN_MIN_HEIGHT,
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
	// The whole canvas, under the rail and inspector too.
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
