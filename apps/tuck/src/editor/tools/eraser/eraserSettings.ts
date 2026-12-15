import type { Size } from "../../document/geometry.ts";
import type { Brush } from "../../layers/drawing/drawing.ts";

/**
 * What the Eraser does: clear ink where it passes ("eraser"), or take each
 * stroke it touches whole ("stroke").
 */
export type EraserMode = "eraser" | "stroke";

export type EraserSettings = {
	mode: EraserMode;
	// Width as a share of the canvas's shorter side.
	size: number;
};

export const ERASER_SIZES = [0.005, 0.01, 0.02, 0.035, 0.06];

// The size slider's ends, past the quick picks both ways.
export const ERASER_SIZE_RANGE: readonly [number, number] = [0.0015, 0.18];

export const MIN_ERASER_SHARE = 1e-4;
export const MAX_ERASER_SHARE = 0.99999;

const SIZE_STEP = 1.15;

export const defaultEraserSettings: EraserSettings = {
	mode: "eraser",
	size: ERASER_SIZES[3],
};

const shortSide = (size: Size) => Math.min(size.width, size.height);
const roundShare = (share: number) => Math.round(share * 1e5) / 1e5;

function clampSize(share: number): number {
	return roundShare(
		Math.min(MAX_ERASER_SHARE, Math.max(MIN_ERASER_SHARE, share)),
	);
}

export function eraserSizeToSlider(share: number): number {
	const [min, max] = ERASER_SIZE_RANGE;
	const along =
		Math.log(Math.max(share, MIN_ERASER_SHARE) / min) / Math.log(max / min);
	return Math.min(1, Math.max(0, along));
}

export function sliderToEraserSize(along: number): number {
	const [min, max] = ERASER_SIZE_RANGE;
	const clamped = Math.min(1, Math.max(0, along));
	return roundShare(Math.min(max, Math.max(min, min * (max / min) ** clamped)));
}

export function eraserPresetIndex(share: number): number {
	return ERASER_SIZES.findIndex(
		(preset) => Math.abs(preset - share) <= preset * 0.01,
	);
}

function presetShare(index: unknown): number | null {
	if (
		typeof index === "number" &&
		Number.isInteger(index) &&
		index >= 0 &&
		index < ERASER_SIZES.length
	) {
		return ERASER_SIZES[index];
	}
	return null;
}

/**
 * Parses saved eraser preferences, migrating earlier index-based sizes.
 */
export function parseEraserSettings(saved: unknown): EraserSettings {
	if (typeof saved !== "object" || saved === null) return defaultEraserSettings;
	const { mode, size, sizeIndex, sizes } = saved as Record<string, unknown>;
	const savedSizes = (
		typeof sizes === "object" && sizes !== null ? sizes : {}
	) as Record<string, unknown>;
	const parsedSize =
		typeof size === "number" && Number.isFinite(size) && size > 0
			? clampSize(size)
			: (presetShare(sizeIndex) ??
				presetShare(savedSizes.eraser) ??
				defaultEraserSettings.size);
	return {
		mode: mode === "stroke" ? "stroke" : "eraser",
		size: parsedSize,
	};
}

export function withEraserSize(
	settings: EraserSettings,
	share: number,
): EraserSettings {
	if (!Number.isFinite(share)) return settings;
	const next = clampSize(share);
	if (next === settings.size) return settings;
	return { ...settings, size: next };
}

export function eraserSizePx(share: number, side: number): number {
	return Math.max(1, Math.round(share * side));
}

export function withEraserSizePx(
	settings: EraserSettings,
	px: number,
	side: number,
): EraserSettings {
	if (!Number.isFinite(px) || side <= 0) return settings;
	return withEraserSize(settings, Math.max(1, Math.round(px)) / side);
}

export function stepEraserSize(
	settings: EraserSettings,
	step: 1 | -1,
): EraserSettings {
	const next = clampSize(
		step === 1 ? settings.size * SIZE_STEP : settings.size / SIZE_STEP,
	);
	if (next === settings.size) return settings;
	return { ...settings, size: next };
}

export function eraserBrushFor(settings: EraserSettings, size: Size): Brush {
	return {
		type: "eraser",
		width: settings.size * shortSide(size),
	};
}
