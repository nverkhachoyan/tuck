const POPOVER_GAP = 8;
const POPOVER_MARGIN = 8;

export type PopoverRect = {
	x: number;
	y: number;
	width: number;
	height: number;
};

export type PopoverPlacement = "below" | "above" | "beside";

export type PopoverInsets = {
	top?: number;
	bottom?: number;
};

/** Maximum popover height that fits inside the viewport and its insets. */
export function popoverMaxHeight(
	viewportHeight: number,
	insets?: PopoverInsets,
): number {
	return Math.max(
		0,
		viewportHeight -
			(insets?.top ?? 0) -
			(insets?.bottom ?? 0) -
			POPOVER_MARGIN * 2,
	);
}

// `below` and `above` flip where they don't fit, and `beside` slides up.
export function placePopover(
	anchor: PopoverRect,
	card: { width: number; height: number },
	viewport: { width: number; height: number },
	placement: PopoverPlacement = "below",
	insets?: PopoverInsets,
): { left: number; top: number } {
	const minTop = (insets?.top ?? 0) + POPOVER_MARGIN;
	const maxBottom = viewport.height - (insets?.bottom ?? 0) - POPOVER_MARGIN;
	if (placement === "beside") {
		return {
			left: clamp(
				anchor.x + anchor.width + POPOVER_GAP,
				card.width,
				viewport.width,
			),
			top: clampBetween(anchor.y, minTop, maxBottom - card.height),
		};
	}
	if (placement === "above") {
		const above = anchor.y - POPOVER_GAP - card.height;
		const below = anchor.y + anchor.height + POPOVER_GAP;
		const fitsAbove = above >= minTop;
		const fitsBelow = below + card.height <= maxBottom;
		const rawTop = !fitsAbove && fitsBelow ? below : above;
		return {
			left: clamp(
				anchor.x + (anchor.width - card.width) / 2,
				card.width,
				viewport.width,
			),
			top: clampBetween(rawTop, minTop, maxBottom - card.height),
		};
	}
	const below = anchor.y + anchor.height + POPOVER_GAP;
	const fitsBelow = below + card.height <= maxBottom;
	const rawTop = fitsBelow ? below : anchor.y - POPOVER_GAP - card.height;
	return {
		left: clamp(anchor.x, card.width, viewport.width),
		top: clampBetween(rawTop, minTop, maxBottom - card.height),
	};
}

/**
 * Where a submenu goes beside its menu: the side it fits on, or else in place of
 * the menu, and the top that keeps it inside the window.
 */
export function placeSubmenu(
	menu: PopoverRect,
	rowTop: number,
	card: { width: number; height: number },
	viewport: { width: number; height: number },
): { side: "right" | "left" | "inPlace"; top: number } {
	const right = menu.x + menu.width + POPOVER_GAP;
	const left = menu.x - POPOVER_GAP - card.width;
	return {
		side:
			right + card.width <= viewport.width - POPOVER_MARGIN
				? "right"
				: left >= POPOVER_MARGIN
					? "left"
					: "inPlace",
		top: clampBetween(
			rowTop,
			POPOVER_MARGIN,
			viewport.height - POPOVER_MARGIN - card.height,
		),
	};
}

function clamp(start: number, size: number, viewport: number) {
	return clampBetween(start, POPOVER_MARGIN, viewport - POPOVER_MARGIN - size);
}

function clampBetween(start: number, min: number, max: number) {
	return Math.min(Math.max(min, start), Math.max(min, max));
}
