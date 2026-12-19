import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	Group,
	Oval,
	Path,
	RoundedRect,
	rect,
	rrect,
	type SkPath,
	type SkRect,
	type SkRRect,
} from "react-native-skia";
import { colors } from "@/ui/theme";
import type { Size } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import { spotlightVeilPath } from "../../layers/spotlight/SpotlightLayerView";
import {
	clampSpotlightCornerRadius,
	spotlightBorderWidth,
} from "../../layers/spotlight/spotlight";
import type { CanvasTool } from "../input/canvasTool";
import {
	SELECTION_STROKE_PX,
	useScreenPixels,
} from "../selection/SelectionOverlay";
import { shapeFromDrag } from "../selection/shapeDrag";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import {
	dragEnds,
	type LiveStroke,
	type StrokeRenderer,
	unlanded,
} from "./strokeTypes";

type DrawSpotlightTool = Extract<CanvasTool, { type: "drawSpotlight" }>;

function LiveNewSpotlight({
	stroke,
	tool,
	viewScale,
	documentSize,
}: {
	stroke: LiveStroke;
	tool: DrawSpotlightTool;
	viewScale: DerivedValue<number>;
	documentSize: Size;
}) {
	const { style } = tool;
	const { shape, dimColor, dimOpacity } = style;
	const rawCornerRadius = shape === "rect" ? (style.cornerRadius ?? 0) : 0;
	const borderWidth = spotlightBorderWidth(style);
	const borderColor = borderWidth > 0 ? (style.borderColor ?? null) : null;
	const canvasWidth = documentSize.width;
	const canvasHeight = documentSize.height;
	const canvasClip = rect(0, 0, canvasWidth, canvasHeight);
	const outline = useScreenPixels(viewScale, SELECTION_STROKE_PX);

	const placement = useDerivedValue(() => {
		const points = unlanded(stroke);
		if (points.length === 0) return null;
		const [from, to] = dragEnds(points);
		return shapeFromDrag(
			shape === "ellipse" ? "ellipse" : "rectangle",
			from,
			to,
			{
				shift: stroke.shiftHeld?.value ?? false,
				alt: stroke.altHeld?.value ?? false,
			},
		);
	});

	const transform = useDerivedValue(() => {
		const { x = 0, y = 0 } = placement.value ?? {};
		return toTransformList({ ...identityTransform, x, y });
	});

	const built = useBuilt();
	const veilPath = useDerivedValue<SkPath>(() => {
		const shown = placement.value;
		if (!shown || shown.width <= 0 || shown.height <= 0) {
			return noted(
				built,
				spotlightVeilPath(shape, 0, 0, 0, identityTransform, 0, 0),
			);
		}
		return noted(
			built,
			spotlightVeilPath(
				shape,
				shown.width / 2,
				shown.height / 2,
				rawCornerRadius,
				{ ...identityTransform, x: shown.x, y: shown.y },
				canvasWidth,
				canvasHeight,
			),
		);
	}, [built, shape, rawCornerRadius, canvasWidth, canvasHeight, placement]);
	useFreeReplaced(built, veilPath);

	const cutoutRect = useDerivedValue<SkRect>(() => {
		const shown = placement.value;
		if (!shown || shown.width <= 0 || shown.height <= 0) {
			return rect(0, 0, 0, 0);
		}
		return rect(-shown.width / 2, -shown.height / 2, shown.width, shown.height);
	}, [placement]);

	const cutoutRRect = useDerivedValue<SkRRect>(() => {
		const shown = placement.value;
		if (!shown || shown.width <= 0 || shown.height <= 0) {
			return rrect(rect(0, 0, 0, 0), 0, 0);
		}
		const r = clampSpotlightCornerRadius(
			shown.width / 2,
			shown.height / 2,
			rawCornerRadius,
		);
		return rrect(
			rect(-shown.width / 2, -shown.height / 2, shown.width, shown.height),
			r,
			r,
		);
	}, [placement, rawCornerRadius]);

	return (
		<Group clip={canvasClip}>
			<Group transform={transform}>
				<Path path={veilPath} color={dimColor} opacity={dimOpacity} />
				{borderColor !== null &&
					(shape === "ellipse" ? (
						<Oval
							rect={cutoutRect}
							style="stroke"
							strokeWidth={borderWidth}
							color={borderColor}
						/>
					) : (
						<RoundedRect
							rect={cutoutRRect}
							style="stroke"
							strokeWidth={borderWidth}
							color={borderColor}
						/>
					))}
				{shape === "ellipse" ? (
					<Oval
						rect={cutoutRect}
						style="stroke"
						strokeWidth={outline}
						color={colors.selection}
					/>
				) : (
					<RoundedRect
						rect={cutoutRRect}
						style="stroke"
						strokeWidth={outline}
						color={colors.selection}
					/>
				)}
			</Group>
		</Group>
	);
}

export const drawSpotlightStrokeRenderer: StrokeRenderer<DrawSpotlightTool> = {
	renderNewLayer: (stroke, tool, viewScale, documentSize) =>
		documentSize ? (
			<LiveNewSpotlight
				stroke={stroke}
				tool={tool}
				viewScale={viewScale}
				documentSize={documentSize}
			/>
		) : null,
};
