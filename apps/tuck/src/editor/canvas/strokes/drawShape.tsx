import { useMemo } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	DashPathEffect,
	Group,
	ImageFilter,
	Paint,
	Path,
	Picture,
	rect,
	type SkImageFilter,
	Skia,
	type SkPath,
	type SkPicture,
	type SkRect,
} from "react-native-skia";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import {
	hasLayerShadow,
	shadowOpacity,
	shadowReach,
} from "../../layers/shadow";
import {
	roughClipMargin,
	roughStrokeWidth,
} from "../../layers/shape/roughPath";
import {
	badgeLabelPicture,
	shapeFilledTipsPath,
	shapeNeedsFilledTips,
	shapeNeedsStroke,
	shapeNeedsStrokedTips,
	shapeStrokedTipsPath,
	shapeStrokeIsFilled,
	shapeStrokePath,
	shapeStyledFillPath,
} from "../../layers/shape/ShapeLayerView";
import {
	type BoxShapeKind,
	calloutTail,
	defaultBendForLength,
	isLineShape,
	type LineShapeKind,
	lineRouting,
	type ShapeFillMode,
	type ShapeStrokeStyle,
	shapeBadgeText,
	shapeShadowScaleForBox,
	shapeShadowScaleForLine,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "../../layers/shape/shape";
import {
	calloutVisualBounds,
	lineBounds,
	lineReach,
	strokeDashIntervals,
} from "../../layers/shape/shapeGeometry";
import { getBadgeFallbackTypeface, getBadgeTypeface } from "../../render/fonts";
import { makeDropShadowFilterRaw } from "../../render/shadowFilter";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { shapeFromDrag } from "../selection/shapeDrag";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import {
	dragEnds,
	type LiveStroke,
	type StrokeRenderer,
	unlanded,
} from "./strokeTypes";

type DrawShapeTool = Extract<CanvasTool, { type: "drawShape" }>;

function LiveNewShape({
	stroke,
	tool,
}: {
	stroke: LiveStroke;
	tool: DrawShapeTool;
}) {
	const { shape, style } = tool;
	const line = isLineShape(shape);
	const fillMode = line ? "outline" : (style.fillMode ?? "outline");
	const fillColor = fillMode === "outline" ? null : (style.fill ?? style.color);
	const strokeStyle: ShapeStrokeStyle = style.strokeStyle ?? "solid";
	const cornerRadius = supportsCornerRadius(shape)
		? (style.cornerRadius ?? 0)
		: 0;
	const needsFill = !line && fillColor !== null;
	const needsStroke = shapeNeedsStroke(
		shape,
		fillMode,
		fillColor,
		style.color,
		strokeStyle,
	);
	const filledStroke = shapeStrokeIsFilled(
		shape,
		strokeStyle,
		line ? style : null,
	);
	const needsFilledTips = shapeNeedsFilledTips(
		shape,
		strokeStyle,
		line ? style : null,
	);
	const needsStrokedTips = shapeNeedsStrokedTips(
		shape,
		strokeStyle,
		line ? style : null,
	);
	const needsBadgeLabel =
		!line &&
		shape === "badge" &&
		(getBadgeTypeface() !== null || getBadgeFallbackTypeface() !== null);
	const hasShadow = hasLayerShadow(style.shadow);

	return (
		<LiveNewShapePaths
			key={`${strokeStyle}-${filledStroke ? 1 : 0}-${needsFill ? 1 : 0}-${needsStroke ? 1 : 0}-${needsFilledTips ? 1 : 0}-${needsStrokedTips ? 1 : 0}-${needsBadgeLabel ? 1 : 0}-${hasShadow ? 1 : 0}`}
			stroke={stroke}
			tool={tool}
			fillMode={fillMode}
			fillColor={fillColor}
			fillOpacity={fillMode === "tinted" ? TINT_FILL_OPACITY : 1}
			strokeStyle={strokeStyle}
			filledStroke={filledStroke}
			roughSeed={style.roughSeed ?? 1}
			cornerRadius={cornerRadius}
			needsFill={needsFill}
			needsStroke={needsStroke}
			needsFilledTips={needsFilledTips}
			needsStrokedTips={needsStrokedTips}
			needsBadgeLabel={needsBadgeLabel}
			hasShadow={hasShadow}
		/>
	);
}

function emptyPicture(): SkPicture {
	"worklet";
	const recorder = Skia.PictureRecorder();
	recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
	const picture = recorder.finishRecordingAsPicture();
	recorder.dispose();
	return picture;
}

function LiveNewShapePaths({
	stroke,
	tool,
	fillMode,
	fillColor,
	fillOpacity,
	strokeStyle,
	filledStroke,
	roughSeed,
	cornerRadius,
	needsFill,
	needsStroke,
	needsFilledTips,
	needsStrokedTips,
	needsBadgeLabel,
	hasShadow,
}: {
	stroke: LiveStroke;
	tool: DrawShapeTool;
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
	hasShadow: boolean;
}) {
	const { shape, style } = tool;
	const line = isLineShape(shape);
	const routing = line ? lineRouting(style) : "straight";
	const badgeLabel = shape === "badge" ? shapeBadgeText(style) : "";
	const badgeFace = needsBadgeLabel ? getBadgeTypeface() : null;
	const badgeFallback = needsBadgeLabel ? getBadgeFallbackTypeface() : null;
	const placement = useDerivedValue(() => {
		const points = unlanded(stroke);
		if (points.length === 0) return null;
		const [from, to] = dragEnds(points);
		return shapeFromDrag(shape, from, to, {
			shift: stroke.shiftHeld?.value ?? false,
			alt: stroke.altHeld?.value ?? false,
		});
	});
	const transform = useDerivedValue(() => {
		const { x = 0, y = 0, rotation = 0 } = placement.value ?? {};
		return toTransformList({ ...identityTransform, x, y, rotation });
	});
	const built = useBuilt();
	const strokePathVal = useDerivedValue<SkPath | null>(() => {
		if (!needsStroke) return null;
		const shown = placement.value;
		if (!shown || shown.width === 0) return noted(built, strokePath([]));
		const params = line
			? {
					...style,
					bend: style.bend ?? defaultBendForLength(routing, shown.width),
				}
			: style;
		return noted(
			built,
			shapeStrokePath(
				shape,
				shown.width / 2,
				line ? lineReach(shape, style.strokeWidth) : shown.height / 2,
				style.strokeWidth,
				cornerRadius,
				strokeStyle,
				roughSeed,
				params,
			),
		);
	});
	// `needsFill` (boxes) and `needsFilledTips` (lines) are mutually exclusive.
	const secondaryPathVal = useDerivedValue<SkPath | null>(() => {
		if (needsFilledTips && line) {
			const shown = placement.value;
			if (!shown || shown.width === 0) return noted(built, strokePath([]));
			const params = {
				...style,
				bend: style.bend ?? defaultBendForLength(routing, shown.width),
			};
			return noted(
				built,
				shapeFilledTipsPath(
					shape as LineShapeKind,
					shown.width / 2,
					style.strokeWidth,
					params,
				),
			);
		}
		if (!needsFill) return null;
		const shown = placement.value;
		if (!shown || shown.width === 0 || shown.height === 0) {
			return noted(built, strokePath([]));
		}
		const halfW = shown.width / 2;
		const halfH = shown.height / 2;
		const inset = needsStroke ? Math.min(style.strokeWidth, halfW, halfH) : 0;
		if (needsStroke && (halfW <= inset || halfH <= inset)) {
			return noted(built, strokePath([]));
		}
		return noted(
			built,
			shapeStyledFillPath(
				shape as BoxShapeKind,
				halfW,
				halfH,
				cornerRadius,
				needsStroke ? inset / 2 : 0,
				strokeStyle,
				roughSeed,
				style,
			),
		);
	});
	const strokedTipsPathVal = useDerivedValue<SkPath | null>(() => {
		if (!needsStrokedTips || !line) return null;
		const shown = placement.value;
		if (!shown || shown.width === 0) return noted(built, strokePath([]));
		const params = {
			...style,
			bend: style.bend ?? defaultBendForLength(routing, shown.width),
		};
		return noted(
			built,
			shapeStrokedTipsPath(
				shape as LineShapeKind,
				shown.width / 2,
				style.strokeWidth,
				params,
			),
		);
	});
	const badgePictureVal = useDerivedValue<SkPicture | null>(() => {
		if (!needsBadgeLabel) return null;
		const shown = placement.value;
		if (!shown || shown.width === 0 || shown.height === 0) {
			return noted(built, emptyPicture());
		}
		const pic = badgeLabelPicture(
			badgeLabel,
			shown.width / 2,
			shown.height / 2,
			style.strokeWidth,
			fillMode,
			style.color,
			fillColor,
			badgeFace,
			badgeFallback,
		);
		return noted(built, pic ?? emptyPicture());
	});
	useFreeReplaced(
		built,
		strokePathVal,
		secondaryPathVal,
		strokedTipsPathVal,
		badgePictureVal,
	);

	const paintedStrokeWidth = useDerivedValue(() => {
		const shown = placement.value;
		const thickness =
			line || !shown
				? style.strokeWidth
				: Math.min(style.strokeWidth, shown.width, shown.height);
		return strokeStyle === "rough" ? roughStrokeWidth(thickness) : thickness;
	});
	const dashIntervals = useMemo(
		() => strokeDashIntervals(strokeStyle, style.strokeWidth),
		[strokeStyle, style.strokeWidth],
	);

	const shadow = hasShadow ? (style.shadow ?? null) : null;
	const shadowColor = shadow?.color ?? "";
	const shadowBlur = shadow?.blur ?? 0;
	const shadowOffsetX = shadow?.offsetX ?? 0;
	const shadowOffsetY = shadow?.offsetY ?? 0;
	const shadowAlpha = shadow ? shadowOpacity(shadow) : 0;
	const shadowBuilt = useBuilt();
	const shadowScaleVal = useDerivedValue(() => {
		if (!hasShadow) return 0;
		const shown = placement.value;
		if (!shown || shown.width === 0) return shapeShadowScaleForBox(0, 0);
		return line
			? shapeShadowScaleForLine(shown.width, style.strokeWidth)
			: shapeShadowScaleForBox(shown.width, shown.height);
	}, [hasShadow, line, style.strokeWidth, placement]);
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
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
		shadowScaleVal,
	]);
	useFreeReplaced(shadowBuilt, shadowFilterVal);
	const clipPad =
		strokeStyle === "rough" ? roughClipMargin(style.strokeWidth) : 1;
	const clipRect = useDerivedValue<SkRect>(() => {
		const shown = placement.value;
		if (!hasShadow || !shown || shown.width === 0) return rect(0, 0, 1, 1);
		let minX: number;
		let minY: number;
		let maxX: number;
		let maxY: number;
		if (line) {
			const params = {
				...style,
				bend: style.bend ?? defaultBendForLength(routing, shown.width),
			};
			const bounds = lineBounds(
				shape as LineShapeKind,
				shown.width / 2,
				style.strokeWidth,
				params,
			);
			minX = -bounds.halfWidth;
			minY = -bounds.halfHeight;
			maxX = bounds.halfWidth;
			maxY = bounds.halfHeight;
		} else {
			const hw = shown.width / 2;
			const hh = shown.height / 2;
			if (shape === "callout") {
				const bounds = calloutVisualBounds(
					hw,
					hh,
					style.strokeWidth,
					calloutTail(hw, hh, style),
				);
				minX = bounds.minX;
				minY = bounds.minY;
				maxX = bounds.maxX;
				maxY = bounds.maxY;
			} else {
				minX = -hw;
				minY = -hh;
				maxX = hw;
				maxY = hh;
			}
		}
		const reach = shadowReach(
			{
				color: shadowColor,
				blur: shadowBlur,
				offsetX: shadowOffsetX,
				offsetY: shadowOffsetY,
				opacity: shadowAlpha,
			},
			shadowScaleVal.value,
		);
		return rect(
			minX - clipPad - reach.left,
			minY - clipPad - reach.top,
			maxX - minX + clipPad * 2 + reach.left + reach.right,
			maxY - minY + clipPad * 2 + reach.top + reach.bottom,
		);
	}, [
		hasShadow,
		line,
		shape,
		routing,
		style,
		clipPad,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
		shadowScaleVal,
		placement,
	]);

	const content = (
		<>
			{needsFill && fillColor && (
				<Path
					path={secondaryPathVal as DerivedValue<SkPath>}
					color={fillColor}
					opacity={fillOpacity}
				/>
			)}
			{needsStroke &&
				(filledStroke ? (
					<Path
						path={strokePathVal as DerivedValue<SkPath>}
						color={style.color}
					/>
				) : (
					<Path
						path={strokePathVal as DerivedValue<SkPath>}
						color={style.color}
						style="stroke"
						strokeWidth={paintedStrokeWidth}
						strokeCap="round"
						strokeJoin="round"
					>
						{dashIntervals && (
							<DashPathEffect intervals={dashIntervals} phase={0} />
						)}
					</Path>
				))}
			{needsFilledTips && (
				<Path
					path={secondaryPathVal as DerivedValue<SkPath>}
					color={style.color}
				/>
			)}
			{needsStrokedTips && (
				<Path
					path={strokedTipsPathVal as DerivedValue<SkPath>}
					color={style.color}
					style="stroke"
					strokeWidth={style.strokeWidth}
					strokeCap="round"
					strokeJoin="round"
				/>
			)}
			{needsBadgeLabel && (
				<Picture picture={badgePictureVal as DerivedValue<SkPicture>} />
			)}
		</>
	);

	return (
		<Group transform={transform}>
			{hasShadow ? (
				<Group clip={clipRect}>
					<Group
						layer={
							<Paint>
								<ImageFilter
									filter={shadowFilterVal as DerivedValue<SkImageFilter>}
								/>
							</Paint>
						}
					>
						{content}
					</Group>
				</Group>
			) : (
				content
			)}
		</Group>
	);
}

export const drawShapeStrokeRenderer: StrokeRenderer<DrawShapeTool> = {
	renderNewLayer: (stroke, tool) => (
		<LiveNewShape stroke={stroke} tool={tool} />
	),
};
