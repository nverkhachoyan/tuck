import { space } from "@/ui/theme";

// The wide dialog's styles read these, so the arithmetic can't drift from them.
export const DIALOG_LAYOUT = {
	// Kept between the dialog and the window's top and bottom.
	margin: space.lg,
	padding: space.md,
	// Between the header, the controls and the buttons.
	gap: space.md,
	rowGap: space.sm,
	fieldGap: 6,
	actionGap: space.xs,
	minHeight: 380,
} as const;

export type DialogParts = {
	header: number;
	controls: number;
	actions: number;
	// The Format field, its label line, and one row of buttons: the rows that
	// come and go are built like these.
	formatField: number;
	fieldHeader: number;
	buttonRow: number;
};

export type OptionalRows = {
	quality: boolean;
	size: boolean;
	back: boolean;
};

export function dialogHeights(
	parts: DialogParts,
	shown: OptionalRows,
	sliderHeight: number,
	border: number,
) {
	const { padding, gap, rowGap, fieldGap, actionGap, minHeight } =
		DIALOG_LAYOUT;
	const height =
		2 * (border + padding + gap) +
		parts.header +
		parts.controls +
		parts.actions;
	const missing =
		(shown.quality ? 0 : parts.fieldHeader + fieldGap + sliderHeight + rowGap) +
		(shown.size ? 0 : parts.formatField + rowGap) +
		(shown.back ? 0 : parts.buttonRow + actionGap);
	return {
		height: Math.max(minHeight, height),
		tallestHeight: Math.max(minHeight, height + missing),
	};
}

// Centered for its current height, but high enough that it can grow downward to
// its tallest without its top moving.
export function dialogPosition({
	windowHeight,
	height,
	tallestHeight,
}: {
	windowHeight: number;
	height: number;
	tallestHeight: number;
}) {
	const { margin } = DIALOG_LAYOUT;
	const centered = Math.floor(
		(windowHeight - Math.min(height, windowHeight - 2 * margin)) / 2,
	);
	const top = Math.max(
		margin,
		Math.min(centered, Math.floor(windowHeight - margin - tallestHeight)),
	);
	return { top, maxHeight: windowHeight - margin - top };
}
