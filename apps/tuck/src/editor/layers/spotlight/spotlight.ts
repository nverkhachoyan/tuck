import type { Rect } from "../../document/geometry";
import { isPositive } from "../../document/values";
import { areaTransform, createLayerId, type LayerBase } from "../base";

export type SpotlightShape = "rect" | "ellipse";

export const SPOTLIGHT_SHAPES = [
	"rect",
	"ellipse",
] as const satisfies readonly SpotlightShape[];

export const DEFAULT_SPOTLIGHT_DIM_COLOR = "#000000";
export const DEFAULT_SPOTLIGHT_DIM_OPACITY = 0.55;
export const MIN_SPOTLIGHT_DIM_OPACITY = 0.1;
export const MAX_SPOTLIGHT_DIM_OPACITY = 0.9;
export const DEFAULT_SPOTLIGHT_CORNER_RADIUS = 12;
export const DEFAULT_SPOTLIGHT_BORDER_WIDTH = 3;
export const MAX_SPOTLIGHT_BORDER_WIDTH = 24;

export type SpotlightLayer = LayerBase & {
	type: "spotlight";
	shape: SpotlightShape;
	width: number;
	height: number;
	// For "rect", clamped to min(width, height) / 2.
	cornerRadius?: number;
	dimColor: string;
	// 0.1–0.9, default 0.55.
	dimOpacity: number;
	// Optional highlight stroke around the cutout.
	borderColor?: string | null;
	// Positive in layer units; ignored when `borderColor` is absent.
	borderWidth?: number;
};

export type SpotlightStyle = {
	shape: SpotlightShape;
	cornerRadius?: number;
	dimColor: string;
	dimOpacity: number;
	borderColor?: string | null;
	borderWidth?: number;
};

export type SpotlightEdit = Partial<SpotlightStyle>;

export const defaultSpotlightStyle: SpotlightStyle = {
	shape: "rect",
	cornerRadius: DEFAULT_SPOTLIGHT_CORNER_RADIUS,
	dimColor: DEFAULT_SPOTLIGHT_DIM_COLOR,
	dimOpacity: DEFAULT_SPOTLIGHT_DIM_OPACITY,
	borderColor: null,
	borderWidth: undefined,
};

export function clampSpotlightDimOpacity(value: number): number {
	"worklet";
	if (!Number.isFinite(value)) return DEFAULT_SPOTLIGHT_DIM_OPACITY;
	const clamped = Math.min(
		MAX_SPOTLIGHT_DIM_OPACITY,
		Math.max(MIN_SPOTLIGHT_DIM_OPACITY, value),
	);
	return Math.round(clamped * 100) / 100;
}

export function clampSpotlightCornerRadius(
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
): number {
	"worklet";
	if (!Number.isFinite(cornerRadius) || cornerRadius <= 0) return 0;
	return Math.min(cornerRadius, Math.min(halfWidth, halfHeight));
}

export function spotlightCornerRadius(
	layer: Pick<SpotlightLayer, "shape" | "width" | "height" | "cornerRadius">,
): number {
	"worklet";
	if (layer.shape !== "rect") return 0;
	return clampSpotlightCornerRadius(
		layer.width / 2,
		layer.height / 2,
		layer.cornerRadius ?? 0,
	);
}

export function spotlightBorderWidth(
	layer: Pick<SpotlightLayer, "borderColor" | "borderWidth">,
): number {
	"worklet";
	if (!layer.borderColor) return 0;
	const width = layer.borderWidth;
	return typeof width === "number" && Number.isFinite(width) && width > 0
		? width
		: 0;
}

function normalizeCornerRadius(value: number | undefined): number | undefined {
	if (value === undefined || !Number.isFinite(value) || value <= 0) {
		return undefined;
	}
	return Math.round(value * 100) / 100;
}

function normalizeBorderWidth(value: number | undefined): number | undefined {
	if (value === undefined || !Number.isFinite(value) || value <= 0) {
		return undefined;
	}
	return Math.round(value * 100) / 100;
}

export function createSpotlightLayer(
	area: Rect,
	style: Partial<SpotlightStyle> = {},
): SpotlightLayer {
	const shape: SpotlightShape = style.shape ?? defaultSpotlightStyle.shape;
	const dimColor =
		typeof style.dimColor === "string" && style.dimColor.length > 0
			? style.dimColor
			: DEFAULT_SPOTLIGHT_DIM_COLOR;
	const dimOpacity = clampSpotlightDimOpacity(
		style.dimOpacity ?? DEFAULT_SPOTLIGHT_DIM_OPACITY,
	);
	const cornerRadius =
		shape === "rect" ? normalizeCornerRadius(style.cornerRadius) : undefined;
	const borderColor =
		typeof style.borderColor === "string" && style.borderColor.length > 0
			? style.borderColor
			: null;
	const borderWidth = borderColor
		? normalizeBorderWidth(style.borderWidth ?? DEFAULT_SPOTLIGHT_BORDER_WIDTH)
		: undefined;

	return {
		type: "spotlight",
		id: createLayerId("spotlight"),
		shape,
		width: area.width,
		height: area.height,
		...(cornerRadius !== undefined ? { cornerRadius } : {}),
		dimColor,
		dimOpacity,
		...(borderColor !== null ? { borderColor } : {}),
		...(borderWidth !== undefined ? { borderWidth } : {}),
		transform: areaTransform(area),
		hidden: false,
		locked: false,
	};
}

export function restyleSpotlight(
	layer: SpotlightLayer,
	patch: SpotlightEdit,
): SpotlightLayer {
	const nextShape = patch.shape ?? layer.shape;
	const nextDimColor =
		patch.dimColor !== undefined && patch.dimColor.length > 0
			? patch.dimColor
			: layer.dimColor;
	const nextDimOpacity =
		patch.dimOpacity !== undefined
			? clampSpotlightDimOpacity(patch.dimOpacity)
			: layer.dimOpacity;
	const rawCornerRadius =
		patch.cornerRadius !== undefined ? patch.cornerRadius : layer.cornerRadius;
	const nextCornerRadius =
		nextShape === "rect" ? normalizeCornerRadius(rawCornerRadius) : undefined;
	const nextBorderColor =
		patch.borderColor !== undefined
			? patch.borderColor && patch.borderColor.length > 0
				? patch.borderColor
				: null
			: (layer.borderColor ?? null);
	const rawBorderWidth =
		patch.borderWidth !== undefined ? patch.borderWidth : layer.borderWidth;
	const nextBorderWidth =
		nextBorderColor !== null
			? normalizeBorderWidth(rawBorderWidth ?? DEFAULT_SPOTLIGHT_BORDER_WIDTH)
			: undefined;

	if (
		nextShape === layer.shape &&
		nextDimColor === layer.dimColor &&
		nextDimOpacity === layer.dimOpacity &&
		nextCornerRadius === layer.cornerRadius &&
		nextBorderColor === (layer.borderColor ?? null) &&
		nextBorderWidth === layer.borderWidth
	) {
		return layer;
	}

	const {
		cornerRadius: _cornerRadius,
		borderColor: _borderColor,
		borderWidth: _borderWidth,
		...base
	} = layer;

	return {
		...base,
		shape: nextShape,
		dimColor: nextDimColor,
		dimOpacity: nextDimOpacity,
		...(nextCornerRadius !== undefined
			? { cornerRadius: nextCornerRadius }
			: {}),
		...(nextBorderColor !== null ? { borderColor: nextBorderColor } : {}),
		...(nextBorderWidth !== undefined ? { borderWidth: nextBorderWidth } : {}),
	};
}

function isSpotlightShape(value: unknown): value is SpotlightShape {
	return value === "rect" || value === "ellipse";
}

export function isSpotlightLayer(
	value: Record<string, unknown>,
): value is SpotlightLayer {
	return (
		value.type === "spotlight" &&
		isSpotlightShape(value.shape) &&
		isPositive(value.width) &&
		isPositive(value.height) &&
		(value.cornerRadius === undefined ||
			(typeof value.cornerRadius === "number" &&
				Number.isFinite(value.cornerRadius) &&
				value.cornerRadius >= 0)) &&
		typeof value.dimColor === "string" &&
		value.dimColor.length > 0 &&
		typeof value.dimOpacity === "number" &&
		Number.isFinite(value.dimOpacity) &&
		value.dimOpacity >= MIN_SPOTLIGHT_DIM_OPACITY &&
		value.dimOpacity <= MAX_SPOTLIGHT_DIM_OPACITY &&
		(value.borderColor === undefined ||
			value.borderColor === null ||
			(typeof value.borderColor === "string" &&
				value.borderColor.length > 0)) &&
		(value.borderWidth === undefined || isPositive(value.borderWidth))
	);
}
