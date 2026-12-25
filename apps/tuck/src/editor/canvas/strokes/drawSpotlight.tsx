import { useCallback } from "react";
import type { DerivedValue } from "react-native-reanimated";
import {
	ClipOp,
	PaintStyle,
	rect,
	rrect,
	type SkCanvas,
	Skia,
} from "react-native-skia";
import { colors } from "@/ui/theme";
import type { Size } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import { spotlightVeilPath } from "../../layers/spotlight/SpotlightLayerView";
import {
	clampSpotlightCornerRadius,
	spotlightBorderWidth,
} from "../../layers/spotlight/spotlight";
import type { CanvasTool } from "../input/canvasTool";
import { SELECTION_STROKE_PX } from "../selection/SelectionOverlay";
import { shapeFromDrag } from "../selection/shapeDrag";
import { dragEnds, type LiveStroke, type StrokeRenderer } from "./strokeTypes";
import { UnlandedStrokes } from "./UnlandedStrokes";

type DrawSpotlightTool = Extract<CanvasTool, { type: "drawSpotlight" }>;

function LiveNewSpotlights({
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
	const { width: canvasWidth, height: canvasHeight } = documentSize;
	const { shiftHeld, altHeld } = stroke;
	const draw = useCallback(
		(canvas: SkCanvas, points: number[]) => {
			"worklet";
			if (points.length === 0) return;
			const [from, to] = dragEnds(points);
			const { x, y, width, height } = shapeFromDrag(
				shape === "ellipse" ? "ellipse" : "rectangle",
				from,
				to,
				{ shift: shiftHeld?.value ?? false, alt: altHeld?.value ?? false },
			);
			if (width <= 0 || height <= 0) return;
			const halfWidth = width / 2;
			const halfHeight = height / 2;
			const veil = spotlightVeilPath(
				shape,
				halfWidth,
				halfHeight,
				rawCornerRadius,
				{ ...identityTransform, x, y },
				canvasWidth,
				canvasHeight,
			);
			const cutout = rect(-halfWidth, -halfHeight, width, height);
			const radius = clampSpotlightCornerRadius(
				halfWidth,
				halfHeight,
				rawCornerRadius,
			);
			const paint = Skia.Paint();
			const outline = (color: string, strokeWidth: number) => {
				paint.setStyle(PaintStyle.Stroke);
				paint.setStrokeWidth(strokeWidth);
				paint.setColor(Skia.Color(color));
				if (shape === "ellipse") canvas.drawOval(cutout, paint);
				else canvas.drawRRect(rrect(cutout, radius, radius), paint);
			};
			canvas.save();
			canvas.clipRect(
				rect(0, 0, canvasWidth, canvasHeight),
				ClipOp.Intersect,
				true,
			);
			canvas.translate(x, y);
			paint.setAntiAlias(true);
			paint.setColor(Skia.Color(dimColor));
			paint.setAlphaf(paint.getAlphaf() * dimOpacity);
			canvas.drawPath(veil, paint);
			if (borderColor !== null) outline(borderColor, borderWidth);
			outline(colors.selection, SELECTION_STROKE_PX / viewScale.value);
			canvas.restore();
			paint.dispose();
			veil.dispose();
		},
		[
			shape,
			dimColor,
			dimOpacity,
			rawCornerRadius,
			borderWidth,
			borderColor,
			canvasWidth,
			canvasHeight,
			shiftHeld,
			altHeld,
			viewScale,
		],
	);
	return <UnlandedStrokes stroke={stroke} draw={draw} />;
}

export const drawSpotlightStrokeRenderer: StrokeRenderer<DrawSpotlightTool> = {
	renderNewLayer: (stroke, tool, viewScale, documentSize) =>
		documentSize ? (
			<LiveNewSpotlights
				stroke={stroke}
				tool={tool}
				viewScale={viewScale}
				documentSize={documentSize}
			/>
		) : null,
};
