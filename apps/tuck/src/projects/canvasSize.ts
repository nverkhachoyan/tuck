import {
	type DocumentBackground,
	isLinearGradientBackground,
	MAX_CANVAS_PIXELS,
	MAX_CANVAS_SIDE,
	MIN_CANVAS_SIDE,
	normalizeDocumentBackground,
	type Size,
} from "@/editor/core";

export const DEFAULT_CUSTOM_SIZE: Size = { width: 1200, height: 800 };
export const CUSTOM_SIZE_PREFERENCE = "customCanvasSize";

export const PRESETS = [
	{ name: "Square", ratio: "1:1", width: 1080, height: 1080 },
	{ name: "Portrait", ratio: "4:5", width: 1080, height: 1350 },
	{ name: "Story", ratio: "9:16", width: 1080, height: 1920 },
	{ name: "Landscape", ratio: "16:9", width: 1920, height: 1080 },
] as const;

type CanvasSizeCheck =
	| { size: Size; problem: null }
	// The problem is null while a field is empty: nothing to fix yet.
	| { size: null; problem: string | null };

export function checkCanvasSize(
	width: string,
	height: string,
): CanvasSizeCheck {
	if (width === "" || height === "") return { size: null, problem: null };
	const size = { width: Number(width), height: Number(height) };
	if (!isSide(size.width) || !isSide(size.height)) {
		return {
			size: null,
			problem: `Each side must be ${MIN_CANVAS_SIDE} to ${MAX_CANVAS_SIDE.toLocaleString("en-US")} pixels.`,
		};
	}
	const pixels = size.width * size.height;
	if (pixels > MAX_CANVAS_PIXELS) {
		const megapixels = Math.ceil(pixels / 100_000) / 10;
		return {
			size: null,
			problem: `That's ${megapixels} megapixels. The most is ${MAX_CANVAS_PIXELS / 1_000_000}.`,
		};
	}
	return { size, problem: null };
}

export function parseCustomSize(saved: unknown): Size {
	if (typeof saved !== "object" || saved === null) return DEFAULT_CUSTOM_SIZE;
	const { width, height } = saved as Partial<Size>;
	const check = checkCanvasSize(String(width), String(height));
	return check.size ?? DEFAULT_CUSTOM_SIZE;
}

function isSide(value: number) {
	return (
		Number.isInteger(value) &&
		value >= MIN_CANVAS_SIDE &&
		value <= MAX_CANVAS_SIDE
	);
}

const HEX_FILL = /^#[0-9a-f]{6}$/i;

// A blank canvas's background: solid hex color, linear gradient, or null for transparent.
export type CanvasFill = DocumentBackground;

export const CANVAS_FILL_PREFERENCE = "canvasFill";

export function parseCanvasFill(saved: unknown): CanvasFill {
	if (saved === null) return null;
	if (typeof saved === "string" && HEX_FILL.test(saved)) {
		return saved.toUpperCase();
	}
	if (isLinearGradientBackground(saved)) {
		return normalizeDocumentBackground(saved);
	}
	return "#FFFFFF";
}

/**
 * What the New canvas settings open with: the size and fill last created, if
 * they were saved and are still valid, or else the preset that opened them
 * (Square if none) on white.
 */
export function newCanvasStart(
	saved: { size: unknown; fill: unknown },
	chosen: Size | null,
): { size: Size; fill: CanvasFill } {
	const { width, height } = (saved.size ?? {}) as Partial<Size>;
	const size = checkCanvasSize(String(width), String(height)).size ??
		(chosen ? { width: chosen.width, height: chosen.height } : null) ?? {
			width: PRESETS[0].width,
			height: PRESETS[0].height,
		};
	const fill = parseCanvasFill(saved.fill);
	return { size, fill };
}
