const POPOVER_GAP = 8;
const POPOVER_MARGIN = 8;

export type PopoverRect = {
	x: number;
	y: number;
	width: number;
	height: number;
};

export type PopoverPlacement = "below" | "above" | "beside";

// Places a card beside, below, or above `anchor`, flipping on overflow and clamping to viewport margins.
export function placePopover(
	anchor: PopoverRect,
	card: { width: number; height: number },
	viewport: { width: number; height: number },
	placement: PopoverPlacement = "below",
): { left: number; top: number } {
	if (placement === "beside") {
		return {
			left: clamp(
				anchor.x + anchor.width + POPOVER_GAP,
				card.width,
				viewport.width,
			),
			top: clamp(anchor.y, card.height, viewport.height),
		};
	}
	if (placement === "above") {
		const above = anchor.y - POPOVER_GAP - card.height;
		const below = anchor.y + anchor.height + POPOVER_GAP;
		const fitsAbove = above >= POPOVER_MARGIN;
		const fitsBelow = below + card.height <= viewport.height - POPOVER_MARGIN;
		const rawTop = !fitsAbove && fitsBelow ? below : above;
		return {
			left: clamp(
				anchor.x + (anchor.width - card.width) / 2,
				card.width,
				viewport.width,
			),
			top: clamp(rawTop, card.height, viewport.height),
		};
	}
	const below = anchor.y + anchor.height + POPOVER_GAP;
	const fitsBelow = below + card.height <= viewport.height - POPOVER_MARGIN;
	const rawTop = fitsBelow ? below : anchor.y - POPOVER_GAP - card.height;
	return {
		left: clamp(anchor.x, card.width, viewport.width),
		top: clamp(rawTop, card.height, viewport.height),
	};
}

function clamp(start: number, size: number, viewport: number) {
	const max = Math.max(POPOVER_MARGIN, viewport - POPOVER_MARGIN - size);
	return Math.min(Math.max(POPOVER_MARGIN, start), max);
}
