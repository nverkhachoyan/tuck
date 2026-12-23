import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	DashPathEffect,
	Path,
	Picture,
	rect,
	type SkImageFilter,
	type SkPath,
	type SkPicture,
	type SkRect,
} from "react-native-skia";
import type { NonNormalBlendMode } from "../../layers/base";
import {
	hasLayerShadow,
	type LayerShadow,
	shadowOpacity,
	shadowReach,
} from "../../layers/shadow";
import type { LineFrame } from "../../layers/shape/elbowRoute";
import { lineBounds } from "../../layers/shape/lineGeometry";
import { roughStrokeWidth } from "../../layers/shape/roughPath";
import {
	type BoxShapeKind,
	type CalloutTail,
	isLineShape,
	type LineParams,
	type LineShapeKind,
	type ShapeFillMode,
	type ShapeKind,
	type ShapeParams,
	type ShapeStrokeStyle,
	TINT_FILL_OPACITY,
} from "../../layers/shape/shape";
import { calloutVisualBounds } from "../../layers/shape/shapeGeometry";
import { getBadgeFallbackTypeface, getBadgeTypeface } from "../../render/fonts";
import { makeDropShadowFilterRaw } from "../../render/shadowFilter";
import {
	shapeNeedsFilledTips,
	shapeNeedsStroke,
	shapeNeedsStrokedTips,
	shapeStrokeIsFilled,
	shapeStyledFillPath,
} from "../../render/shapePaths";
import { strokePath } from "../../render/strokePaths";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";

export type LiveShapeStyle = {
	fillMode: ShapeFillMode;
	fillColor: string | null;
	fillOpacity: number;
	strokeStyle: ShapeStrokeStyle;
	filledStroke: boolean;
	roughSeed: number;
	cornerRadius: number;
	needsFill: boolean;
	needsStroke: boolean;
	needsFilledTips: boolean;
	needsStrokedTips: boolean;
	needsBadgeLabel: boolean;
	needsTextLabel: boolean;
	hasShadow: boolean;
};

export function buildLiveBoxFillPath(
	shape: BoxShapeKind,
	halfW: number,
	halfH: number,
	strokeWidth: number,
	cornerRadius: number,
	strokeStyle: ShapeStrokeStyle,
	roughSeed: number,
	needsStroke: boolean,
	params?: ShapeParams | null,
): SkPath {
	"worklet";
	const inset = needsStroke ? Math.min(strokeWidth, halfW, halfH) : 0;
	if (needsStroke && (halfW <= inset || halfH <= inset)) {
		return strokePath([]);
	}
	return shapeStyledFillPath(
		shape,
		halfW,
		halfH,
		cornerRadius,
		needsStroke ? inset / 2 : 0,
		strokeWidth,
		strokeStyle,
		roughSeed,
		params,
	);
}

export function paintedShapeStrokeWidth(
	line: boolean,
	strokeWidth: number,
	strokeStyle: ShapeStrokeStyle,
	width: number,
	height: number,
): number {
	"worklet";
	const thickness = line ? strokeWidth : Math.min(strokeWidth, width, height);
	return strokeStyle === "rough" ? roughStrokeWidth(thickness) : thickness;
}

export function liveShapeBounds(
	shape: ShapeKind,
	line: boolean,
	halfW: number,
	halfH: number,
	strokeWidth: number,
	lineParams: LineParams | null,
	frame: LineFrame,
	tail: CalloutTail | null,
): { minX: number; minY: number; maxX: number; maxY: number } {
	"worklet";
	if (line) {
		const bounds = lineBounds(
			shape as LineShapeKind,
			halfW,
			strokeWidth,
			lineParams,
			frame,
		);
		return {
			minX: -bounds.halfWidth,
			minY: -bounds.halfHeight,
			maxX: bounds.halfWidth,
			maxY: bounds.halfHeight,
		};
	}
	if (shape === "callout" && tail) {
		return calloutVisualBounds(halfW, halfH, strokeWidth, tail);
	}
	return { minX: -halfW, minY: -halfH, maxX: halfW, maxY: halfH };
}

export function expandBoundsWithShadow(
	minX: number,
	minY: number,
	maxX: number,
	maxY: number,
	clipPad: number,
	hasShadow: boolean,
	shadowColor: string,
	shadowBlur: number,
	shadowOffsetX: number,
	shadowOffsetY: number,
	shadowAlpha: number,
	shadowScale: number,
): SkRect {
	"worklet";
	let padL = clipPad;
	let padT = clipPad;
	let padR = clipPad;
	let padB = clipPad;
	if (hasShadow) {
		const reach = shadowReach(
			{
				color: shadowColor,
				blur: shadowBlur,
				offsetX: shadowOffsetX,
				offsetY: shadowOffsetY,
				opacity: shadowAlpha,
			},
			shadowScale,
		);
		padL += reach.left;
		padT += reach.top;
		padR += reach.right;
		padB += reach.bottom;
	}
	return rect(
		minX - padL,
		minY - padT,
		maxX - minX + padL + padR,
		maxY - minY + padT + padB,
	);
}

export function resolveLiveShapeStyle({
	shape,
	color,
	fillMode,
	fillColor,
	strokeStyle,
	roughSeed,
	cornerRadius,
	lineParams,
	shadow,
	needsTextLabel = false,
	splitLineStroke = false,
}: {
	shape: ShapeKind;
	color: string;
	fillMode: ShapeFillMode;
	fillColor: string | null;
	strokeStyle: ShapeStrokeStyle;
	roughSeed: number;
	cornerRadius: number;
	lineParams: LineParams | null;
	shadow: LayerShadow | null | undefined;
	needsTextLabel?: boolean;
	splitLineStroke?: boolean;
}): LiveShapeStyle {
	const line = isLineShape(shape);
	const needsFill = !line && fillColor !== null;
	const needsStroke = shapeNeedsStroke(
		shape,
		fillMode,
		fillColor,
		color,
		strokeStyle,
	);
	// Existing live lines keep stroked shaft + separate tips so dragging a
	// straight line's midpoint handle bends at 60fps on the UI thread without
	// switching Skia path modes mid-gesture.
	const filledStroke =
		splitLineStroke && line
			? false
			: shapeStrokeIsFilled(shape, strokeStyle, line ? lineParams : null);
	const needsFilledTips = splitLineStroke
		? shapeNeedsFilledTips(shape, strokeStyle, line ? lineParams : null, false)
		: shapeNeedsFilledTips(shape, strokeStyle, line ? lineParams : null);
	const needsStrokedTips = shapeNeedsStrokedTips(
		shape,
		strokeStyle,
		line ? lineParams : null,
	);
	const needsBadgeLabel =
		!line &&
		shape === "badge" &&
		(getBadgeTypeface() !== null || getBadgeFallbackTypeface() !== null);
	return {
		fillMode,
		fillColor,
		fillOpacity: fillMode === "tinted" ? TINT_FILL_OPACITY : 1,
		strokeStyle,
		filledStroke,
		roughSeed,
		cornerRadius,
		needsFill,
		needsStroke,
		needsFilledTips,
		needsStrokedTips,
		needsBadgeLabel,
		needsTextLabel,
		hasShadow: hasLayerShadow(shadow),
	};
}

export function liveShapeStyleKey(style: LiveShapeStyle): string {
	return `${style.strokeStyle}-${style.filledStroke ? 1 : 0}-${style.needsFill ? 1 : 0}-${style.needsStroke ? 1 : 0}-${style.needsFilledTips ? 1 : 0}-${style.needsStrokedTips ? 1 : 0}-${style.needsBadgeLabel ? 1 : 0}-${style.needsTextLabel ? 1 : 0}-${style.hasShadow ? 1 : 0}`;
}

export function useLiveShapeShadowFilter(
	shadow: LayerShadow | null | undefined,
	hasShadow: boolean,
	shadowScaleVal: DerivedValue<number>,
) {
	const active = hasShadow ? (shadow ?? null) : null;
	const shadowColor = active?.color ?? "";
	const shadowBlur = active?.blur ?? 0;
	const shadowOffsetX = active?.offsetX ?? 0;
	const shadowOffsetY = active?.offsetY ?? 0;
	const shadowAlpha = active ? shadowOpacity(active) : 0;
	const shadowBuilt = useBuilt();
	const shadowFilterVal = useDerivedValue<SkImageFilter | null>(() => {
		if (!hasShadow) return null;
		return noted(
			shadowBuilt,
			makeDropShadowFilterRaw(
				shadowColor,
				shadowBlur,
				shadowOffsetX,
				shadowOffsetY,
				shadowAlpha,
				shadowScaleVal.value,
			),
		);
	}, [
		hasShadow,
		shadowBuilt,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
		shadowScaleVal,
	]);
	useFreeReplaced(shadowBuilt, shadowFilterVal);
	return {
		shadowFilterVal,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
	};
}

export function LiveShapeStroke({
	filledStroke,
	strokePathVal,
	color,
	paintedStrokeWidth,
	dashIntervals,
	opacity,
	blendMode,
}: {
	filledStroke: boolean;
	strokePathVal: DerivedValue<SkPath | null>;
	color: string;
	paintedStrokeWidth: DerivedValue<number>;
	dashIntervals: number[] | null;
	opacity?: number;
	blendMode?: NonNormalBlendMode;
}) {
	if (filledStroke) {
		return (
			<Path
				path={strokePathVal as DerivedValue<SkPath>}
				color={color}
				opacity={opacity}
				blendMode={blendMode}
			/>
		);
	}
	return (
		<Path
			path={strokePathVal as DerivedValue<SkPath>}
			color={color}
			opacity={opacity}
			blendMode={blendMode}
			style="stroke"
			strokeWidth={paintedStrokeWidth}
			strokeCap="round"
			strokeJoin="round"
		>
			{dashIntervals && <DashPathEffect intervals={dashIntervals} phase={0} />}
		</Path>
	);
}

export function LiveShapeStrokedTips({
	strokedTipsPathVal,
	color,
	strokeWidth,
	opacity,
	blendMode,
}: {
	strokedTipsPathVal: DerivedValue<SkPath | null>;
	color: string;
	strokeWidth: number;
	opacity?: number;
	blendMode?: NonNormalBlendMode;
}) {
	return (
		<Path
			path={strokedTipsPathVal as DerivedValue<SkPath>}
			color={color}
			opacity={opacity}
			blendMode={blendMode}
			style="stroke"
			strokeWidth={strokeWidth}
			strokeCap="round"
			strokeJoin="round"
		/>
	);
}

export function LiveShapeParts({
	appearance,
	color,
	strokeWidth,
	strokePathVal,
	secondaryPathVal,
	strokedTipsPathVal,
	labelPictureVal,
	paintedStrokeWidth,
	dashIntervals,
}: {
	appearance: LiveShapeStyle;
	color: string;
	strokeWidth: number;
	strokePathVal: DerivedValue<SkPath | null>;
	secondaryPathVal: DerivedValue<SkPath | null>;
	strokedTipsPathVal: DerivedValue<SkPath | null>;
	labelPictureVal: DerivedValue<SkPicture | null>;
	paintedStrokeWidth: DerivedValue<number>;
	dashIntervals: number[] | null;
}) {
	const {
		fillColor,
		fillOpacity,
		filledStroke,
		needsFill,
		needsStroke,
		needsFilledTips,
		needsStrokedTips,
		needsBadgeLabel,
		needsTextLabel,
	} = appearance;
	const hasLabel = needsBadgeLabel || needsTextLabel;
	return (
		<>
			{needsFill && fillColor && (
				<Path
					path={secondaryPathVal as DerivedValue<SkPath>}
					color={fillColor}
					opacity={fillOpacity}
				/>
			)}
			{needsStroke && (
				<LiveShapeStroke
					filledStroke={filledStroke}
					strokePathVal={strokePathVal}
					color={color}
					paintedStrokeWidth={paintedStrokeWidth}
					dashIntervals={dashIntervals}
				/>
			)}
			{needsFilledTips && (
				<Path path={secondaryPathVal as DerivedValue<SkPath>} color={color} />
			)}
			{needsStrokedTips && (
				<LiveShapeStrokedTips
					strokedTipsPathVal={strokedTipsPathVal}
					color={color}
					strokeWidth={strokeWidth}
				/>
			)}
			{hasLabel && (
				<Picture picture={labelPictureVal as DerivedValue<SkPicture>} />
			)}
		</>
	);
}
