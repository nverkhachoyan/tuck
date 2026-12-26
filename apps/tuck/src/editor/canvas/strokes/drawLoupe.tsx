import { useCallback } from "react";
import type { DerivedValue } from "react-native-reanimated";
import { PaintStyle, type SkCanvas, Skia } from "react-native-skia";
import { colors } from "@/ui/theme";
import {
	LOUPE_INNER_HAIRLINE_COLOR,
	loupeInnerHairlineRRect,
	loupeLensRRect,
} from "../../layers/loupe/LoupeLayerView";
import type { CanvasTool } from "../input/canvasTool";
import { SELECTION_STROKE_PX } from "../selection/SelectionOverlay";
import { shapeFromDrag } from "../selection/shapeDrag";
import { dragEnds, type LiveStroke, type StrokeRenderer } from "./strokeTypes";
import { UnlandedStrokes } from "./UnlandedStrokes";

type DrawLoupeTool = Extract<CanvasTool, { type: "drawLoupe" }>;

const PREVIEW_TINT = "rgba(255, 255, 255, 0.08)";

function LiveNewLoupes({
	stroke,
	tool,
	viewScale,
}: {
	stroke: LiveStroke;
	tool: DrawLoupeTool;
	viewScale: DerivedValue<number>;
}) {
	const { shape, borderColor, borderWidth, cornerRadius } = tool.style;
	const { shiftHeld, altHeld } = stroke;
	const draw = useCallback(
		(canvas: SkCanvas, points: number[]) => {
			"worklet";
			if (points.length === 0) return;
			const [from, to] = dragEnds(points);
			const circle = shape === "circle";
			const { x, y, width, height } = shapeFromDrag(
				circle ? "ellipse" : "rectangle",
				from,
				to,
				{
					shift: circle || (shiftHeld?.value ?? false),
					alt: altHeld?.value ?? false,
				},
			);
			if (width <= 0 || height <= 0) return;
			const radius = circle ? 0 : (cornerRadius ?? 0);
			const lens = loupeLensRRect(shape, width / 2, height / 2, radius);
			const inner = loupeInnerHairlineRRect(
				shape,
				width / 2,
				height / 2,
				radius,
				borderWidth,
			);
			canvas.save();
			canvas.translate(x, y);
			const paint = Skia.Paint();
			paint.setAntiAlias(true);
			paint.setColor(Skia.Color(PREVIEW_TINT));
			canvas.drawRRect(lens, paint);
			paint.setStyle(PaintStyle.Stroke);
			paint.setStrokeWidth(1);
			paint.setColor(Skia.Color(LOUPE_INNER_HAIRLINE_COLOR));
			canvas.drawRRect(inner, paint);
			paint.setStrokeWidth(borderWidth);
			paint.setColor(Skia.Color(borderColor));
			canvas.drawRRect(lens, paint);
			paint.setStrokeWidth(SELECTION_STROKE_PX / viewScale.value);
			paint.setColor(Skia.Color(colors.selection));
			canvas.drawRRect(lens, paint);
			paint.dispose();
			canvas.restore();
		},
		[
			shape,
			borderColor,
			borderWidth,
			cornerRadius,
			shiftHeld,
			altHeld,
			viewScale,
		],
	);
	return <UnlandedStrokes stroke={stroke} draw={draw} />;
}

export const drawLoupeStrokeRenderer: StrokeRenderer<DrawLoupeTool> = {
	renderNewLayer: (stroke, tool, viewScale) => (
		<LiveNewLoupes stroke={stroke} tool={tool} viewScale={viewScale} />
	),
};
