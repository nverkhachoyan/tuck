import { useMemo } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { DashPathEffect, Group, Path, type SkPath } from "react-native-skia";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import { roughStrokeWidth } from "../../layers/shape/roughPath";
import {
	shapeArrowHeadPath,
	shapeNeedsArrowHead,
	shapeNeedsStroke,
	shapeStrokeIsFilled,
	shapeStrokePath,
	shapeStyledFillPath,
} from "../../layers/shape/ShapeLayerView";
import {
	type BoxShapeKind,
	isLineShape,
	type ShapeStrokeStyle,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "../../layers/shape/shape";
import {
	lineReach,
	strokeDashIntervals,
} from "../../layers/shape/shapeGeometry";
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
	const fillMode = isLineShape(shape)
		? "outline"
		: (style.fillMode ?? "outline");
	const fillColor = fillMode === "outline" ? null : (style.fill ?? style.color);
	const strokeStyle: ShapeStrokeStyle = style.strokeStyle ?? "solid";
	const cornerRadius = supportsCornerRadius(shape)
		? (style.cornerRadius ?? 0)
		: 0;
	const needsFill = !isLineShape(shape) && fillColor !== null;
	const needsStroke = shapeNeedsStroke(
		shape,
		fillMode,
		fillColor,
		style.color,
		strokeStyle,
	);
	const needsHead = shapeNeedsArrowHead(shape, strokeStyle);
	const filledStroke = shapeStrokeIsFilled(shape, strokeStyle);

	return (
		<LiveNewShapePaths
			key={`${strokeStyle}-${filledStroke ? 1 : 0}-${needsFill ? 1 : 0}-${needsStroke ? 1 : 0}-${needsHead ? 1 : 0}`}
			stroke={stroke}
			tool={tool}
			fillColor={fillColor}
			fillOpacity={fillMode === "tinted" ? TINT_FILL_OPACITY : 1}
			strokeStyle={strokeStyle}
			filledStroke={filledStroke}
			roughSeed={style.roughSeed ?? 1}
			cornerRadius={cornerRadius}
			needsFill={needsFill}
			needsStroke={needsStroke}
			needsHead={needsHead}
		/>
	);
}

function LiveNewShapePaths({
	stroke,
	tool,
	fillColor,
	fillOpacity,
	strokeStyle,
	filledStroke,
	roughSeed,
	cornerRadius,
	needsFill,
	needsStroke,
	needsHead,
}: {
	stroke: LiveStroke;
	tool: DrawShapeTool;
	fillColor: string | null;
	fillOpacity: number;
	strokeStyle: ShapeStrokeStyle;
	filledStroke: boolean;
	roughSeed: number;
	cornerRadius: number;
	needsFill: boolean;
	needsStroke: boolean;
	needsHead: boolean;
}) {
	const { shape, style } = tool;
	const line = isLineShape(shape);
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
				style,
			),
		);
	});
	// `needsFill` (boxes) and `needsHead` (dashed/dotted arrows) are mutually exclusive.
	const secondaryPathVal = useDerivedValue<SkPath | null>(() => {
		if (needsHead) {
			const shown = placement.value;
			if (!shown || shown.width === 0) return noted(built, strokePath([]));
			return noted(
				built,
				shapeArrowHeadPath(shown.width / 2, style.strokeWidth),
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
	useFreeReplaced(built, strokePathVal, secondaryPathVal);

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

	return (
		<Group transform={transform}>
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
			{needsHead && (
				<Path
					path={secondaryPathVal as DerivedValue<SkPath>}
					color={style.color}
				/>
			)}
		</Group>
	);
}

export const drawShapeStrokeRenderer: StrokeRenderer<DrawShapeTool> = {
	renderNewLayer: (stroke, tool) => (
		<LiveNewShape stroke={stroke} tool={tool} />
	),
};
