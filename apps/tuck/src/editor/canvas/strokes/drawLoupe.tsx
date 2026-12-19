import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	Group,
	RoundedRect,
	rect,
	rrect,
	type SkRRect,
} from "react-native-skia";
import { colors } from "@/ui/theme";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import {
	LOUPE_INNER_HAIRLINE_COLOR,
	loupeInnerHairlineRRect,
	loupeLensRRect,
} from "../../layers/loupe/LoupeLayerView";
import type { CanvasTool } from "../input/canvasTool";
import {
	SELECTION_STROKE_PX,
	useScreenPixels,
} from "../selection/SelectionOverlay";
import { shapeFromDrag } from "../selection/shapeDrag";
import {
	dragEnds,
	type LiveStroke,
	type StrokeRenderer,
	unlanded,
} from "./strokeTypes";

type DrawLoupeTool = Extract<CanvasTool, { type: "drawLoupe" }>;

const PREVIEW_TINT = "rgba(255, 255, 255, 0.08)";

function LiveNewLoupe({
	stroke,
	tool,
	viewScale,
}: {
	stroke: LiveStroke;
	tool: DrawLoupeTool;
	viewScale: DerivedValue<number>;
}) {
	const { style } = tool;
	const { shape, borderColor, borderWidth } = style;
	const rawCornerRadius = shape === "rect" ? (style.cornerRadius ?? 0) : 0;
	const isCircle = shape === "circle";
	const outline = useScreenPixels(viewScale, SELECTION_STROKE_PX);

	const placement = useDerivedValue(() => {
		const points = unlanded(stroke);
		if (points.length === 0) return null;
		const [from, to] = dragEnds(points);
		return shapeFromDrag(isCircle ? "ellipse" : "rectangle", from, to, {
			shift: isCircle ? true : (stroke.shiftHeld?.value ?? false),
			alt: stroke.altHeld?.value ?? false,
		});
	});

	const transform = useDerivedValue(() => {
		const { x = 0, y = 0 } = placement.value ?? {};
		return toTransformList({ ...identityTransform, x, y });
	});

	const opacity = useDerivedValue(() => {
		const shown = placement.value;
		return shown && shown.width > 0 && shown.height > 0 ? 1 : 0;
	});

	const lensRRect = useDerivedValue<SkRRect>(() => {
		const shown = placement.value;
		if (!shown || shown.width <= 0 || shown.height <= 0) {
			return rrect(rect(0, 0, 0, 0), 0, 0);
		}
		return loupeLensRRect(
			shape,
			shown.width / 2,
			shown.height / 2,
			rawCornerRadius,
		);
	}, [placement, shape, rawCornerRadius]);

	const innerRRect = useDerivedValue<SkRRect>(() => {
		const shown = placement.value;
		if (!shown || shown.width <= 0 || shown.height <= 0) {
			return rrect(rect(0, 0, 0, 0), 0, 0);
		}
		return loupeInnerHairlineRRect(
			shape,
			shown.width / 2,
			shown.height / 2,
			rawCornerRadius,
			borderWidth,
		);
	}, [placement, shape, rawCornerRadius, borderWidth]);

	return (
		<Group transform={transform} opacity={opacity}>
			<RoundedRect rect={lensRRect} color={PREVIEW_TINT} />
			<RoundedRect
				rect={innerRRect}
				style="stroke"
				strokeWidth={1}
				color={LOUPE_INNER_HAIRLINE_COLOR}
			/>
			<RoundedRect
				rect={lensRRect}
				style="stroke"
				strokeWidth={borderWidth}
				color={borderColor}
			/>
			<RoundedRect
				rect={lensRRect}
				style="stroke"
				strokeWidth={outline}
				color={colors.selection}
			/>
		</Group>
	);
}

export const drawLoupeStrokeRenderer: StrokeRenderer<DrawLoupeTool> = {
	renderNewLayer: (stroke, tool, viewScale) => (
		<LiveNewLoupe stroke={stroke} tool={tool} viewScale={viewScale} />
	),
};
