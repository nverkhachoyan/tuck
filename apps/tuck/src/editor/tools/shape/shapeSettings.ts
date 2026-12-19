import { isHexColor } from "../../../ui/color/color";
import { alongOfSize, sizeAlong } from "../../canvas/input/brushSizing";
import { type Size, shortSide } from "../../document/geometry";
import {
	type LayerShadow,
	normalizeLayerShadow,
	shadowsEqual,
} from "../../layers/shadow";
import {
	type BadgeSequence,
	badgeSequences,
	clampPolygonSides,
	clampStarInnerRatio,
	clampStarPoints,
	DEFAULT_BADGE_SEQUENCE,
	DEFAULT_CALLOUT_CORNER_RADIUS,
	DEFAULT_POLYGON_SIDES,
	DEFAULT_STAR_INNER_RATIO,
	DEFAULT_STAR_POINTS,
	defaultBadgeText,
	defaultBendForLength,
	defaultEndTip,
	formatBadgeSequenceValue,
	isLine,
	isLineShape,
	type LineRouting,
	type LineTip,
	lineBend,
	lineEndTip,
	lineRouting,
	lineRoutings,
	lineStartTip,
	lineTips,
	parseBadgeSequenceValue,
	SHAPE_SIZES,
	type ShapeEdit,
	type ShapeFillMode,
	type ShapeKind,
	type ShapeLayer,
	type ShapeStrokeStyle,
	type ShapeStyle,
	shapeBadgeSequence,
	shapeBadgeText,
	shapeFillMode,
	shapeFillModes,
	shapeInnerRatio,
	shapeKinds,
	shapePoints,
	shapeSides,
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
	// Polygon side count (3–12, default 6).
	sides: number;
	// Star point count (3–12, default 5).
	points: number;
	// Star inner-to-outer radius ratio (0.15–0.85, default 0.45).
	innerRatio: number;
	// Line/arrow path routing ("straight" | "curved" | "elbow").
	lineRouting: LineRouting;
	// Independent line/arrow start and end tips.
	startTip: LineTip;
	endTip: LineTip;
	// Step badge sequence mode ("numbers" | "letters").
	badgeSequence: BadgeSequence;
	// Optional drop shadow behind the shape, or null when off.
	shadow: LayerShadow | null;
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
	sides: DEFAULT_POLYGON_SIDES,
	points: DEFAULT_STAR_POINTS,
	innerRatio: DEFAULT_STAR_INNER_RATIO,
	lineRouting: "straight",
	startTip: "none",
	endTip: "arrow",
	badgeSequence: DEFAULT_BADGE_SEQUENCE,
	shadow: null,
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

export function withPolygonSides(
	settings: ShapeSettings,
	sides: number,
): ShapeSettings {
	const next = clampPolygonSides(sides);
	if (next === settings.sides) return settings;
	return { ...settings, sides: next };
}

export function withStarPoints(
	settings: ShapeSettings,
	points: number,
): ShapeSettings {
	const next = clampStarPoints(points);
	if (next === settings.points) return settings;
	return { ...settings, points: next };
}

export function withStarInnerRatio(
	settings: ShapeSettings,
	ratio: number,
): ShapeSettings {
	const next = clampStarInnerRatio(ratio);
	if (next === settings.innerRatio) return settings;
	return { ...settings, innerRatio: next };
}

/**
 * Switches shape kind while applying sensible defaults:
 * - `"line"` / `"arrow"`: keeps default tips intuitive while preserving custom combos.
 * - `"callout"`: gives sharp bubbles a default rounded corner radius.
 * - `"badge"`: defaults hollow outline to crisp filled badge with auto-contrast numeral.
 */
export function withShapeKind(
	settings: ShapeSettings,
	shape: ShapeKind,
): ShapeSettings {
	if (shape === settings.shape) return settings;
	if (shape === "callout") {
		return {
			...settings,
			shape,
			...(settings.cornerRadius === 0
				? { cornerRadius: DEFAULT_CALLOUT_CORNER_RADIUS }
				: {}),
		};
	}
	if (shape === "badge") {
		return {
			...settings,
			shape,
			...(settings.fillMode === "outline" ? { fillMode: "filled" } : {}),
		};
	}
	if (!isLineShape(shape)) return { ...settings, shape };
	const hasDefaultTips =
		settings.startTip === "none" &&
		(settings.endTip === "none" || settings.endTip === "arrow");
	return {
		...settings,
		shape,
		...(hasDefaultTips ? { endTip: defaultEndTip(shape) } : {}),
	};
}

export function withSwappedLineTips(settings: ShapeSettings): ShapeSettings {
	if (settings.startTip === settings.endTip) return settings;
	return {
		...settings,
		startTip: settings.endTip,
		endTip: settings.startTip,
	};
}

export function withBothLineTips(settings: ShapeSettings): ShapeSettings {
	if (settings.startTip !== "none" && settings.startTip === settings.endTip) {
		return { ...settings, startTip: "none" };
	}
	const tip: LineTip =
		settings.endTip !== "none"
			? settings.endTip
			: settings.startTip !== "none"
				? settings.startTip
				: "arrow";
	return { ...settings, startTip: tip, endTip: tip };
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
		sides,
		points,
		innerRatio,
		lineRouting: savedRouting,
		startTip,
		endTip,
		badgeSequence,
		shadow: savedShadow,
	} = saved as Record<string, unknown>;
	const savedSizes = (
		typeof sizes === "object" && sizes !== null ? sizes : {}
	) as Record<string, unknown>;
	const parsedShape =
		shapeKinds.find((kind) => kind === shape) ?? defaultShapeSettings.shape;
	const fallbackEndTip: LineTip =
		parsedShape === "line" ? "none" : defaultShapeSettings.endTip;
	const parsedShadow = normalizeLayerShadow(
		savedShadow as LayerShadow | null | undefined,
	);
	return {
		shape: parsedShape,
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
		sides:
			typeof sides === "number" && Number.isFinite(sides)
				? clampPolygonSides(sides)
				: defaultShapeSettings.sides,
		points:
			typeof points === "number" && Number.isFinite(points)
				? clampStarPoints(points)
				: defaultShapeSettings.points,
		innerRatio:
			typeof innerRatio === "number" && Number.isFinite(innerRatio)
				? clampStarInnerRatio(innerRatio)
				: defaultShapeSettings.innerRatio,
		lineRouting:
			lineRoutings.find((route) => route === savedRouting) ??
			defaultShapeSettings.lineRouting,
		startTip:
			lineTips.find((tip) => tip === startTip) ?? defaultShapeSettings.startTip,
		endTip: lineTips.find((tip) => tip === endTip) ?? fallbackEndTip,
		badgeSequence:
			badgeSequences.find((seq) => seq === badgeSequence) ??
			defaultShapeSettings.badgeSequence,
		shadow:
			parsedShadow && isHexColor(parsedShadow.color) ? parsedShadow : null,
	};
}

export function shapeStyleFor(
	settings: ShapeSettings,
	size: Size,
	roughSeed?: number,
	badgeText?: string,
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
		...(settings.shadow ? { shadow: { ...settings.shadow } } : {}),
	};
	if (isLineShape(settings.shape)) {
		return {
			...base,
			...(settings.lineRouting !== "straight"
				? { routing: settings.lineRouting }
				: {}),
			...(settings.startTip !== "none" ? { startTip: settings.startTip } : {}),
			...(settings.endTip !== defaultEndTip(settings.shape)
				? { endTip: settings.endTip }
				: {}),
		};
	}
	return {
		...base,
		...(settings.fillMode !== "outline" ? { fillMode: settings.fillMode } : {}),
		...(settings.fillMode !== "outline" && settings.fillColor !== null
			? { fill: settings.fillColor }
			: {}),
		...(supportsCornerRadius(settings.shape) && settings.cornerRadius > 0
			? { cornerRadius: settings.cornerRadius }
			: {}),
		...(settings.shape === "polygon" && settings.sides !== DEFAULT_POLYGON_SIDES
			? { sides: settings.sides }
			: {}),
		...(settings.shape === "star" && settings.points !== DEFAULT_STAR_POINTS
			? { points: settings.points }
			: {}),
		...(settings.shape === "star" &&
		settings.innerRatio !== DEFAULT_STAR_INNER_RATIO
			? { innerRatio: settings.innerRatio }
			: {}),
		...(settings.shape === "badge" &&
		settings.badgeSequence !== DEFAULT_BADGE_SEQUENCE
			? { badgeSequence: settings.badgeSequence }
			: {}),
		...(settings.shape === "badge" && badgeText !== undefined
			? { badgeText }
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
			shadow: layer.shadow ? { ...layer.shadow } : null,
		},
		share,
	);
	if (isLine(layer)) {
		return {
			...sized,
			lineRouting: lineRouting(layer),
			startTip: lineStartTip(layer),
			endTip: lineEndTip(layer.shape, layer),
		};
	}
	const mode = shapeFillMode(layer);
	return {
		...sized,
		fillMode: mode,
		fillColor: layer.fill ?? null,
		cornerRadius: supportsCornerRadius(layer.shape)
			? Math.round((layer.cornerRadius ?? 0) * layer.transform.scaleX)
			: settings.cornerRadius,
		sides: layer.shape === "polygon" ? shapeSides(layer) : settings.sides,
		points: layer.shape === "star" ? shapePoints(layer) : settings.points,
		innerRatio:
			layer.shape === "star" ? shapeInnerRatio(layer) : settings.innerRatio,
		badgeSequence:
			layer.shape === "badge"
				? shapeBadgeSequence(layer)
				: settings.badgeSequence,
	};
}

export function shapePatch(
	before: ShapeSettings,
	after: ShapeSettings,
	size: Size,
	layerScale: number,
	selectedLayer?: ShapeLayer | null,
): ShapeEdit {
	const edit: ShapeEdit = {};
	if (after.shape !== before.shape) {
		edit.shape = after.shape;
		if (after.shape === "polygon") {
			edit.sides = after.sides;
		} else if (after.shape === "star") {
			edit.points = after.points;
			edit.innerRatio = after.innerRatio;
		} else if (after.shape === "callout" && after.cornerRadius > 0) {
			edit.cornerRadius = after.cornerRadius / layerScale;
		} else if (after.shape === "badge") {
			edit.badgeSequence = after.badgeSequence;
			edit.badgeText = defaultBadgeText(after.badgeSequence);
		} else if (isLineShape(after.shape)) {
			edit.routing = after.lineRouting;
			edit.startTip = after.startTip;
			edit.endTip = after.endTip;
		}
	}
	if (after.color !== before.color) edit.color = after.color;
	if (after.size !== before.size) {
		edit.strokeWidth = (after.size * shortSide(size)) / layerScale;
	}
	if (after.strokeStyle !== before.strokeStyle) {
		edit.strokeStyle = after.strokeStyle;
	}
	if (!shadowsEqual(after.shadow, before.shadow)) {
		edit.shadow = after.shadow ? { ...after.shadow } : null;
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
	if (after.sides !== before.sides) {
		edit.sides = after.sides;
	}
	if (after.points !== before.points) {
		edit.points = after.points;
	}
	if (after.innerRatio !== before.innerRatio) {
		edit.innerRatio = after.innerRatio;
	}
	if (after.lineRouting !== before.lineRouting) {
		edit.routing = after.lineRouting;
		if (after.lineRouting === "straight") {
			edit.bend = 0;
		} else if (
			selectedLayer &&
			isLine(selectedLayer) &&
			Math.abs(lineBend(selectedLayer)) < 0.01
		) {
			edit.bend = defaultBendForLength(after.lineRouting, selectedLayer.length);
		}
	}
	if (after.startTip !== before.startTip) {
		edit.startTip = after.startTip;
	}
	if (after.endTip !== before.endTip) {
		edit.endTip = after.endTip;
	}
	if (after.badgeSequence !== before.badgeSequence) {
		edit.badgeSequence = after.badgeSequence;
		if (
			selectedLayer &&
			!isLine(selectedLayer) &&
			selectedLayer.shape === "badge"
		) {
			const currentText = shapeBadgeText(selectedLayer);
			const parsed = parseBadgeSequenceValue(currentText, before.badgeSequence);
			edit.badgeText =
				parsed !== null
					? formatBadgeSequenceValue(parsed, after.badgeSequence)
					: defaultBadgeText(after.badgeSequence);
		}
	}
	return edit;
}
