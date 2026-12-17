import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { Group, Path, type SkPath } from "react-native-skia";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import { shapeFillPath, shapePath } from "../../layers/shape/ShapeLayerView";
import {
	type BoxShapeKind,
	isLineShape,
	TINT_FILL_OPACITY,
} from "../../layers/shape/shape";
import { lineReach } from "../../layers/shape/shapeGeometry";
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
	const cornerRadius = shape === "rectangle" ? (style.cornerRadius ?? 0) : 0;
	const needsFill = !isLineShape(shape) && fillColor !== null;
	const needsStroke =
		isLineShape(shape) || fillMode !== "filled" || fillColor !== style.color;

	return (
		<LiveNewShapePaths
			key={`${needsFill ? 1 : 0}-${needsStroke ? 1 : 0}`}
			stroke={stroke}
			tool={tool}
			fillColor={fillColor}
			fillOpacity={fillMode === "tinted" ? TINT_FILL_OPACITY : 1}
			cornerRadius={cornerRadius}
			needsFill={needsFill}
			needsStroke={needsStroke}
		/>
	);
}

function LiveNewShapePaths({
	stroke,
	tool,
	fillColor,
	fillOpacity,
	cornerRadius,
	needsFill,
	needsStroke,
}: {
	stroke: LiveStroke;
	tool: DrawShapeTool;
	fillColor: string | null;
	fillOpacity: number;
	cornerRadius: number;
	needsFill: boolean;
	needsStroke: boolean;
}) {
	const { shape, style } = tool;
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
			shapePath(
				shape,
				shown.width / 2,
				isLineShape(shape)
					? lineReach(shape, style.strokeWidth)
					: shown.height / 2,
				style.strokeWidth,
				cornerRadius,
			),
		);
	});
	const fillPathVal = useDerivedValue<SkPath | null>(() => {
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
			shapeFillPath(
				shape as BoxShapeKind,
				halfW,
				halfH,
				cornerRadius,
				needsStroke ? inset / 2 : 0,
			),
		);
	});
	useFreeReplaced(built, strokePathVal, fillPathVal);
	return (
		<Group transform={transform}>
			{needsFill && fillColor && (
				<Path
					path={fillPathVal as DerivedValue<SkPath>}
					color={fillColor}
					opacity={fillOpacity}
				/>
			)}
			{needsStroke && (
				<Path
					path={strokePathVal as DerivedValue<SkPath>}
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
