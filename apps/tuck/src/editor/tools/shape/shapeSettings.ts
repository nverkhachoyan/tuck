import { isHexColor } from "../../../ui/color/color";
import { alongOfSize, sizeAlong } from "../../canvas/input/brushSizing";
import { type Size, shortSide } from "../../document/geometry";
import {
	isLine,
	isLineShape,
	SHAPE_SIZES,
	type ShapeEdit,
	type ShapeFillMode,
	type ShapeKind,
	type ShapeLayer,
	type ShapeStrokeStyle,
	type ShapeStyle,
	shapeFillMode,
	shapeFillModes,
	shapeKinds,
	shapeStrokeStyle,
	shapeStrokeStyles,
	supportsCornerRadius,
} from "../../layers/shape/shape";

export type ShapeSettings = {
	shape: ShapeKind;
	color: string;
	// Stroke width as a share of the canvas's shorter side.
	size: number;
	fillMode: ShapeFillMode;
	// Explicit fill color override, or null to match stroke `color`.
	fillColor: string | null;
	// Box corner radius in document pixels (0 = sharp corners).
	cornerRadius: number;
	strokeStyle: ShapeStrokeStyle;
};

// The size slider's ends, past the quick picks both ways.
const SHAPE_SIZE_RANGE: readonly [number, number] = [0.0015, 0.08];

// Strictly < 1 so persisted shares are never mistaken for legacy integer indices.
const MIN_SIZE_SHARE = 1e-4;
const MAX_SIZE_SHARE = 0.99999;
const SIZE_STEP = 1.15;

const roundShare = (share: number) => Math.round(share * 1e5) / 1e5;

function clampSize(share: number): number {
	return roundShare(Math.min(MAX_SIZE_SHARE, Math.max(MIN_SIZE_SHARE, share)));
}

function clampCornerRadius(radius: number): number {
	return Number.isFinite(radius) ? Math.max(0, Math.round(radius)) : 0;
}

export const defaultShapeSettings: ShapeSettings = {
	shape: "rectangle",
	color: "#FF3B30",
	size: SHAPE_SIZES[2],
	fillMode: "outline",
	fillColor: null,
	cornerRadius: 0,
	strokeStyle: "solid",
};

export function shapeSizeToSlider(share: number): number {
	return alongOfSize(SHAPE_SIZE_RANGE, share);
}

export function sliderToShapeSize(along: number): number {
	return sizeAlong(SHAPE_SIZE_RANGE, along);
}

// The quick pick `share` is, within 1%, or -1 for a size of its own.
export function shapePresetIndex(share: number): number {
	return SHAPE_SIZES.findIndex(
		(preset) => Math.abs(preset - share) <= preset * 0.01,
	);
}

export function shapeSizePx(share: number, side: number): number {
	return Math.max(1, Math.round(share * side));
}

export function withShapeSize(
	settings: ShapeSettings,
	share: number,
): ShapeSettings {
	if (!Number.isFinite(share)) return settings;
	const next = clampSize(share);
	if (next === settings.size) return settings;
	return { ...settings, size: next };
}

export function withShapeSizePx(
	settings: ShapeSettings,
	px: number,
	side: number,
): ShapeSettings {
	if (!Number.isFinite(px) || side <= 0) return settings;
	return withShapeSize(settings, Math.max(1, Math.round(px)) / side);
}

export function withCornerRadius(
	settings: ShapeSettings,
	radius: number,
): ShapeSettings {
	const next = clampCornerRadius(radius);
	if (next === settings.cornerRadius) return settings;
	return { ...settings, cornerRadius: next };
}

function parseSavedSize(
	size: unknown,
	sizeIndex: unknown,
	savedSizes: Record<string, unknown>,
): number {
	if (typeof size === "number" && Number.isFinite(size) && size >= 0) {
		if (Number.isInteger(size)) {
			return size < SHAPE_SIZES.length
				? SHAPE_SIZES[size]
				: defaultShapeSettings.size;
		}
		return clampSize(size);
	}
	if (
		typeof sizeIndex === "number" &&
		Number.isInteger(sizeIndex) &&
		sizeIndex >= 0 &&
		sizeIndex < SHAPE_SIZES.length
	) {
		return SHAPE_SIZES[sizeIndex];
	}
	if (
		typeof savedSizes.shape === "number" &&
		Number.isInteger(savedSizes.shape) &&
		savedSizes.shape >= 0 &&
		savedSizes.shape < SHAPE_SIZES.length
	) {
		return SHAPE_SIZES[savedSizes.shape];
	}
	return defaultShapeSettings.size;
}

/**
 * Parses saved shape preferences, including legacy `sizeIndex` and
 * `brushSettings.sizes.shape` records.
 */
export function parseShapeSettings(saved: unknown): ShapeSettings {
	if (typeof saved !== "object" || saved === null) return defaultShapeSettings;
	const {
		shape,
		color,
		size,
		sizeIndex,
		sizes,
		fillMode,
		fillColor,
		cornerRadius,
		strokeStyle,
	} = saved as Record<string, unknown>;
	const savedSizes = (
		typeof sizes === "object" && sizes !== null ? sizes : {}
	) as Record<string, unknown>;
	return {
		shape:
			shapeKinds.find((kind) => kind === shape) ?? defaultShapeSettings.shape,
		color: isHexColor(color) ? color : defaultShapeSettings.color,
		size: parseSavedSize(size, sizeIndex, savedSizes),
		fillMode:
			shapeFillModes.find((mode) => mode === fillMode) ??
			defaultShapeSettings.fillMode,
		fillColor: isHexColor(fillColor) ? fillColor : null,
		cornerRadius:
			typeof cornerRadius === "number" &&
			Number.isFinite(cornerRadius) &&
			cornerRadius >= 0
				? Math.round(cornerRadius)
				: defaultShapeSettings.cornerRadius,
		strokeStyle:
			shapeStrokeStyles.find((style) => style === strokeStyle) ??
			defaultShapeSettings.strokeStyle,
	};
}

export function shapeStyleFor(
	settings: ShapeSettings,
	size: Size,
	roughSeed?: number,
): ShapeStyle {
	const base: ShapeStyle = {
		color: settings.color,
		strokeWidth: settings.size * shortSide(size),
		...(settings.strokeStyle !== "solid"
			? { strokeStyle: settings.strokeStyle }
			: {}),
		...(settings.strokeStyle === "rough" && roughSeed !== undefined
			? { roughSeed }
			: {}),
	};
	if (isLineShape(settings.shape)) return base;
	return {
		...base,
		...(settings.fillMode !== "outline" ? { fillMode: settings.fillMode } : {}),
		...(settings.fillMode !== "outline" && settings.fillColor !== null
			? { fill: settings.fillColor }
			: {}),
		...(supportsCornerRadius(settings.shape) && settings.cornerRadius > 0
			? { cornerRadius: settings.cornerRadius }
			: {}),
	};
}

export function stepShapeSize(
	settings: ShapeSettings,
	step: 1 | -1,
): ShapeSettings {
	const next = clampSize(
		step === 1 ? settings.size * SIZE_STEP : settings.size / SIZE_STEP,
	);
	if (next === settings.size) return settings;
	return withShapeSize(settings, next);
}

export function withSelectedShape(
	settings: ShapeSettings,
	layer: ShapeLayer,
	size: Size,
): ShapeSettings {
	const share = (layer.strokeWidth * layer.transform.scaleX) / shortSide(size);
	const sized = withShapeSize(
		{
			...settings,
			shape: layer.shape,
			color: layer.color,
			strokeStyle: shapeStrokeStyle(layer),
		},
		share,
	);
	if (isLine(layer)) return sized;
	const mode = shapeFillMode(layer);
	return {
		...sized,
		fillMode: mode,
		fillColor: layer.fill ?? null,
		cornerRadius: supportsCornerRadius(layer.shape)
			? Math.round((layer.cornerRadius ?? 0) * layer.transform.scaleX)
			: settings.cornerRadius,
	};
}

export function shapePatch(
	before: ShapeSettings,
	after: ShapeSettings,
	size: Size,
	layerScale: number,
): ShapeEdit {
	const edit: ShapeEdit = {};
	if (after.shape !== before.shape) edit.shape = after.shape;
	if (after.color !== before.color) edit.color = after.color;
	if (after.size !== before.size) {
		edit.strokeWidth = (after.size * shortSide(size)) / layerScale;
	}
	if (after.strokeStyle !== before.strokeStyle) {
		edit.strokeStyle = after.strokeStyle;
	}
	if (after.fillMode !== before.fillMode) {
		edit.fillMode = after.fillMode;
		if (after.fillMode !== "outline" && after.fillColor !== null) {
			edit.fill = after.fillColor;
		}
	}
	if (after.fillColor !== before.fillColor) {
		edit.fill = after.fillColor;
	}
	if (after.cornerRadius !== before.cornerRadius) {
		edit.cornerRadius = after.cornerRadius / layerScale;
	}
	return edit;
}
