import {
	PaintStyle,
	type SkCanvas,
	Skia,
	type SkPath,
	type SkPicture,
	StrokeCap,
	StrokeJoin,
} from "react-native-skia";
import { colorWithOpacity } from "./shadowFilter";

export type ShapeParts = {
	fill: SkPath | null;
	stroke: SkPath | null;
	filledTips: SkPath | null;
	strokedTips: SkPath | null;
	badgeLabel: SkPicture | null;
};

type ShapeLook = {
	color: string;
	fillColor: string | null;
	fillOpacity: number;
	filledStroke: boolean;
	paintedStrokeWidth: number;
	tipStrokeWidth: number;
	dashIntervals: [number, number] | null;
};

export function drawShapeParts(
	canvas: SkCanvas,
	parts: ShapeParts,
	{
		color,
		fillColor,
		fillOpacity,
		filledStroke,
		paintedStrokeWidth,
		tipStrokeWidth,
		dashIntervals,
	}: ShapeLook,
) {
	"worklet";
	if (parts.fill && fillColor) {
		const fillPaint = Skia.Paint();
		fillPaint.setAntiAlias(true);
		fillPaint.setStyle(PaintStyle.Fill);
		fillPaint.setColor(colorWithOpacity(fillColor, fillOpacity));
		canvas.drawPath(parts.fill, fillPaint);
		fillPaint.dispose();
	}
	if (parts.stroke) {
		const strokePaint = Skia.Paint();
		strokePaint.setAntiAlias(true);
		strokePaint.setColor(Skia.Color(color));
		let dashEffect: ReturnType<typeof Skia.PathEffect.MakeDash> | null = null;
		if (filledStroke) {
			strokePaint.setStyle(PaintStyle.Fill);
		} else {
			strokePaint.setStyle(PaintStyle.Stroke);
			strokePaint.setStrokeWidth(paintedStrokeWidth);
			strokePaint.setStrokeCap(StrokeCap.Round);
			strokePaint.setStrokeJoin(StrokeJoin.Round);
			if (dashIntervals) {
				dashEffect = Skia.PathEffect.MakeDash(dashIntervals, 0);
				strokePaint.setPathEffect(dashEffect);
			}
		}
		canvas.drawPath(parts.stroke, strokePaint);
		dashEffect?.dispose();
		strokePaint.dispose();
	}
	if (parts.filledTips) {
		const tipPaint = Skia.Paint();
		tipPaint.setAntiAlias(true);
		tipPaint.setStyle(PaintStyle.Fill);
		tipPaint.setColor(Skia.Color(color));
		canvas.drawPath(parts.filledTips, tipPaint);
		tipPaint.dispose();
	}
	if (parts.strokedTips) {
		const tipPaint = Skia.Paint();
		tipPaint.setAntiAlias(true);
		tipPaint.setStyle(PaintStyle.Stroke);
		tipPaint.setStrokeWidth(tipStrokeWidth);
		tipPaint.setStrokeCap(StrokeCap.Round);
		tipPaint.setStrokeJoin(StrokeJoin.Round);
		tipPaint.setColor(Skia.Color(color));
		canvas.drawPath(parts.strokedTips, tipPaint);
		tipPaint.dispose();
	}
	if (parts.badgeLabel) {
		canvas.drawPicture(parts.badgeLabel);
	}
}
