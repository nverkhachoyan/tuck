import type { Point } from "./geometry";
import { isFields } from "./values";

type LinearGradientColors =
	| readonly [string, string]
	| readonly [string, string, string];

export type LinearGradientBackground = {
	type: "linear";
	/** Degrees, normalized `[0, 360)`, matching CSS `linear-gradient` (0 = bottom-to-top, 90 = left-to-right, 135 = top-left-to-bottom-right). */
	angle: number;
	colors: LinearGradientColors;
};

export type DocumentBackground = string | LinearGradientBackground | null;

export type GradientPreset = {
	id: string;
	name: string;
	background: LinearGradientBackground;
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Curated linear gradient backdrops spanning calm light-table/studio neutrals
 * and vibrant CleanShot/Canva-style screenshot frames.
 */
export const GRADIENT_PRESETS: readonly GradientPreset[] = [
	{
		id: "studio",
		name: "Studio",
		background: {
			type: "linear",
			angle: 135,
			colors: ["#E6EBF2", "#C7D2E2"],
		},
	},
	{
		id: "slate",
		name: "Slate",
		background: {
			type: "linear",
			angle: 135,
			colors: ["#333942", "#171A20"],
		},
	},
	{
		id: "sand",
		name: "Sand",
		background: {
			type: "linear",
			angle: 135,
			colors: ["#F4EAE0", "#DBC6B0"],
		},
	},
	{
		id: "ocean",
		name: "Ocean",
		background: {
			type: "linear",
			angle: 135,
			colors: ["#2F6BFF", "#38C6F4"],
		},
	},
	{
		id: "sunset",
		name: "Sunset",
		background: {
			type: "linear",
			angle: 135,
			colors: ["#FF6B6B", "#FF9F43", "#FFD166"],
		},
	},
	{
		id: "iris",
		name: "Iris",
		background: {
			type: "linear",
			angle: 135,
			colors: ["#5B4BFF", "#A855F7", "#EC4899"],
		},
	},
	{
		id: "mint",
		name: "Mint",
		background: {
			type: "linear",
			angle: 135,
			colors: ["#10B981", "#06B6D4"],
		},
	},
	{
		id: "aurora",
		name: "Aurora",
		background: {
			type: "linear",
			angle: 135,
			colors: ["#0F2027", "#203A43", "#2C5364"],
		},
	},
];

export const DEFAULT_FRAME_BACKGROUND: LinearGradientBackground =
	GRADIENT_PRESETS[0].background;

/** Normalizes any finite angle in degrees into `[0, 360)`. */
export function normalizeGradientAngle(angle: number): number {
	"worklet";
	if (!Number.isFinite(angle)) return 0;
	const wrapped = ((angle % 360) + 360) % 360;
	return wrapped === 360 ? 0 : wrapped + 0;
}

/**
 * Computes the start and end points of a CSS-convention linear gradient across
 * a box of `width` × `height` (in box-local coordinates, origin at top-left).
 * Shared by Skia `<LinearGradient>` and `apps/docs` SVG `<linearGradient>`.
 */
export function gradientEndpoints(
	angle: number,
	width: number,
	height: number,
): { start: Point; end: Point } {
	"worklet";
	const rad = (normalizeGradientAngle(angle) * Math.PI) / 180;
	const dx = Math.sin(rad);
	const dy = -Math.cos(rad);
	const halfLength = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
	const cx = width / 2;
	const cy = height / 2;
	return {
		start: { x: cx - dx * halfLength, y: cy - dy * halfLength },
		end: { x: cx + dx * halfLength, y: cy + dy * halfLength },
	};
}

function isHexStop(value: unknown): value is string {
	return typeof value === "string" && HEX_COLOR.test(value);
}

export function isLinearGradientBackground(
	value: unknown,
): value is LinearGradientBackground {
	return (
		isFields(value) &&
		value.type === "linear" &&
		typeof value.angle === "number" &&
		Number.isFinite(value.angle) &&
		Array.isArray(value.colors) &&
		(value.colors.length === 2 || value.colors.length === 3) &&
		value.colors.every(isHexStop)
	);
}

export function isDocumentBackground(
	value: unknown,
): value is DocumentBackground {
	return (
		value === null ||
		(typeof value === "string" && value.length > 0) ||
		isLinearGradientBackground(value)
	);
}

export function normalizeDocumentBackground(
	background: DocumentBackground,
): DocumentBackground {
	if (background === null || typeof background === "string") return background;
	const colors = background.colors.map((stop) => stop.toUpperCase()) as
		| [string, string]
		| [string, string, string];
	return {
		type: "linear",
		angle: normalizeGradientAngle(background.angle),
		colors,
	};
}

export function backgroundsEqual(
	left: DocumentBackground,
	right: DocumentBackground,
): boolean {
	if (left === right) return true;
	if (left === null || right === null) return false;
	if (typeof left === "string" || typeof right === "string") {
		return (
			typeof left === "string" &&
			typeof right === "string" &&
			left.toUpperCase() === right.toUpperCase()
		);
	}
	return (
		left.type === right.type &&
		normalizeGradientAngle(left.angle) ===
			normalizeGradientAngle(right.angle) &&
		left.colors.length === right.colors.length &&
		left.colors.every(
			(stop, index) => stop.toUpperCase() === right.colors[index].toUpperCase(),
		)
	);
}

export function gradientCss(background: LinearGradientBackground): string {
	return `linear-gradient(${normalizeGradientAngle(background.angle)}deg, ${background.colors.join(", ")})`;
}

export function matchingGradientPreset(
	background: DocumentBackground,
): GradientPreset | null {
	if (!isLinearGradientBackground(background)) return null;
	return (
		GRADIENT_PRESETS.find((preset) =>
			backgroundsEqual(preset.background, background),
		) ?? null
	);
}

export function backgroundLabel(background: DocumentBackground): string {
	if (background === null) return "Transparent";
	if (typeof background === "string") {
		const upper = background.toUpperCase();
		if (upper === "#FFFFFF") return "White";
		if (upper === "#000000") return "Black";
		return upper;
	}
	const preset = matchingGradientPreset(background);
	return preset
		? preset.name
		: `Gradient ${Math.round(normalizeGradientAngle(background.angle))}°`;
}
