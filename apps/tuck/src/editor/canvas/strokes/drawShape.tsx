import { useMemo } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	Group,
	ImageFilter,
	Paint,
	rect,
	type SkImageFilter,
	type SkPath,
	type SkPicture,
	type SkRect,
} from "react-native-skia";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import { lineReach } from "../../layers/shape/lineGeometry";
import { roughClipMargin } from "../../layers/shape/roughPath";
import {
	type BoxShapeKind,
	calloutTail,
	defaultBendForLength,
	isLineShape,
	type LineShapeKind,
	lineRouting,
	shapeBadgeText,
	shapeShadowScaleForBox,
	shapeShadowScaleForLine,
	supportsCornerRadius,
} from "../../layers/shape/shape";
import { strokeDashIntervals } from "../../layers/shape/shapeGeometry";
import { getBadgeFallbackTypeface, getBadgeTypeface } from "../../render/fonts";
import {
	badgeLabelPicture,
	shapeFilledTipsPath,
	shapeStrokedTipsPath,
	shapeStrokePath,
} from "../../render/shapePaths";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import {
	buildLiveBoxFillPath,
	expandBoundsWithShadow,
	LiveShapeParts,
	type LiveShapeStyle,
	liveShapeBounds,
	liveShapeStyleKey,
	paintedShapeStrokeWidth,
	resolveLiveShapeStyle,
	useLiveShapeShadowFilter,
} from "../live/LiveShapeParts";
import { shapeFromDrag } from "../selection/shapeDrag";
import {
	emptyPicture,
	noted,
	useBuilt,
	useFreeReplaced,
} from "../useFreeReplaced";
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
	const appearance = resolveLiveShapeStyle({
		shape,
		color: style.color,
		fillMode,
		fillColor: fillMode === "outline" ? null : (style.fill ?? style.color),
		strokeStyle: style.strokeStyle ?? "solid",
		roughSeed: style.roughSeed ?? 1,
		cornerRadius: supportsCornerRadius(shape) ? (style.cornerRadius ?? 0) : 0,
		lineParams: line ? style : null,
		shadow: style.shadow,
	});

	return (
		<LiveNewShapePaths
			key={liveShapeStyleKey(appearance)}
			stroke={stroke}
			tool={tool}
			appearance={appearance}
		/>
	);
}

function LiveNewShapePaths({
	stroke,
	tool,
	appearance,
}: {
	stroke: LiveStroke;
	tool: DrawShapeTool;
	appearance: LiveShapeStyle;
}) {
	const {
		fillMode,
		fillColor,
		strokeStyle,
		roughSeed,
		cornerRadius,
		needsFill,
		needsStroke,
		needsFilledTips,
		needsStrokedTips,
		needsBadgeLabel,
		hasShadow,
	} = appearance;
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
		return noted(
			built,
			buildLiveBoxFillPath(
				shape as BoxShapeKind,
				shown.width / 2,
				shown.height / 2,
				style.strokeWidth,
				cornerRadius,
				strokeStyle,
				roughSeed,
				needsStroke,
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
		return paintedShapeStrokeWidth(
			line || !shown,
			style.strokeWidth,
			strokeStyle,
			shown ? shown.width : 0,
			shown ? shown.height : 0,
		);
	});
	const dashIntervals = useMemo(
		() => strokeDashIntervals(strokeStyle, style.strokeWidth),
		[strokeStyle, style.strokeWidth],
	);

	const shadowScaleVal = useDerivedValue(() => {
		if (!hasShadow) return 0;
		const shown = placement.value;
		if (!shown || shown.width === 0) return shapeShadowScaleForBox(0, 0);
		return line
			? shapeShadowScaleForLine(shown.width, style.strokeWidth)
			: shapeShadowScaleForBox(shown.width, shown.height);
	}, [hasShadow, line, style.strokeWidth, placement]);
	const {
		shadowFilterVal,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
	} = useLiveShapeShadowFilter(style.shadow, hasShadow, shadowScaleVal);

	const clipPad =
		strokeStyle === "rough" ? roughClipMargin(style.strokeWidth) : 1;
	const clipRect = useDerivedValue<SkRect>(() => {
		const shown = placement.value;
		if (!hasShadow || !shown || shown.width === 0) return rect(0, 0, 1, 1);
		const hw = shown.width / 2;
		const hh = shown.height / 2;
		const bounds = liveShapeBounds(
			shape,
			line,
			hw,
			hh,
			style.strokeWidth,
			line
				? {
						...style,
						bend: style.bend ?? defaultBendForLength(routing, shown.width),
					}
				: null,
			shape === "callout" ? calloutTail(hw, hh, style) : null,
		);
		return expandBoundsWithShadow(
			bounds.minX,
			bounds.minY,
			bounds.maxX,
			bounds.maxY,
			clipPad,
			true,
			shadowColor,
			shadowBlur,
			shadowOffsetX,
			shadowOffsetY,
			shadowAlpha,
			shadowScaleVal.value,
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
		<LiveShapeParts
			appearance={appearance}
			color={style.color}
			strokeWidth={style.strokeWidth}
			strokePathVal={strokePathVal}
			secondaryPathVal={secondaryPathVal}
			strokedTipsPathVal={strokedTipsPathVal}
			labelPictureVal={badgePictureVal}
			paintedStrokeWidth={paintedStrokeWidth}
			dashIntervals={dashIntervals}
		/>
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
