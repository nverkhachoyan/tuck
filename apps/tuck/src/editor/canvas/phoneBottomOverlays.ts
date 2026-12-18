// Plain TypeScript so phone bottom overlay placement can be unit-tested in Node.

// Narrowest available stage width where Fit (left), the selection strip (center),
// and Original (right) sit cleanly on one row even at `MAX_TEXT_SCALE = 1.35`.
export const WIDE_OVERLAY_ROW_MIN_WIDTH = 520;

export type PhoneBottomOverlayLayout = {
	fitPlacement: "none" | "above" | "inline";
	rowMode: "ends" | "centered" | "split" | "three-slot";
};

/**
 * Resolves how the phone canvas's bottom overlay controls (`FitButton`,
 * dock-anchored `SelectionBar`, and `OriginalCompareButton`) share the row
 * above `Dock` without overlapping or clipping on 375 pt phones at 1.35× text
 * scale.
 */
export function phoneBottomOverlayLayout({
	availableWidth,
	hasSelectionBar,
	hasFit,
	hasOriginal,
}: {
	availableWidth: number;
	hasSelectionBar: boolean;
	hasFit: boolean;
	hasOriginal: boolean;
}): PhoneBottomOverlayLayout {
	if (!hasSelectionBar) {
		return {
			fitPlacement: hasFit ? "inline" : "none",
			rowMode: "ends",
		};
	}
	if (availableWidth >= WIDE_OVERLAY_ROW_MIN_WIDTH) {
		return {
			fitPlacement: hasFit ? "inline" : "none",
			rowMode: "three-slot",
		};
	}
	return {
		fitPlacement: hasFit ? "above" : "none",
		rowMode: hasOriginal ? "split" : "centered",
	};
}
