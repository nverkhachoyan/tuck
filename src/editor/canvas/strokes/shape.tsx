import { useDerivedValue } from "react-native-reanimated";
import { Group, Path } from "react-native-skia";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import { shapePath } from "../../layers/shape/ShapeLayerView";
import { isLineShape } from "../../layers/shape/shape";
import { lineReach } from "../../layers/shape/shapeGeometry";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { shapeFromDrag } from "../selection/shapeDrag";
import { noted, useFreeReplaced, usePathsBuilt } from "../useFreeReplaced";
import {
	dragEnds,
	type LiveStroke,
	type StrokeKind,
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
	const placement = useDerivedValue(() => {
		const points = unlanded(stroke);
		if (points.length === 0) return null;
		const [from, to] = dragEnds(points);
		return shapeFromDrag(shape, from, to);
	});
	const transform = useDerivedValue(() => {
		const { x = 0, y = 0, rotation = 0 } = placement.value ?? {};
		return toTransformList({ ...identityTransform, x, y, rotation });
	});
	const built = usePathsBuilt();
	const path = useDerivedValue(() => {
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
			),
		);
	});
	useFreeReplaced(built, path);
	return (
		<Group transform={transform}>
			<Path path={path} color={style.color} />
		</Group>
	);
}

export const shapeStrokeKind: StrokeKind<DrawShapeTool> = {
	reaches: () => false,
	startsLayer: () => true,
	renderNewLayer: (stroke, tool) => (
		<LiveNewShape stroke={stroke} tool={tool} />
	),
};
