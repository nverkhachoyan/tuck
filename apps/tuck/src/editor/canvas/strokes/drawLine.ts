import {
	BlurStyle,
	PaintStyle,
	type SkCanvas,
	Skia,
	StrokeCap,
	StrokeJoin,
} from "react-native-skia";
import { strokePath } from "../../render/strokePaths";

type LinePaint = {
	width: number;
	color: string;
	opacity?: number;
	blur?: number;
};

export function drawLine(
	canvas: SkCanvas,
	points: number[],
	{ width, color, opacity = 1, blur }: LinePaint,
) {
	"worklet";
	const path = strokePath(points);
	const paint = Skia.Paint();
	const soft =
		blur === undefined
			? null
			: Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur, true);
	paint.setAntiAlias(true);
	paint.setStyle(PaintStyle.Stroke);
	paint.setStrokeCap(StrokeCap.Round);
	paint.setStrokeJoin(StrokeJoin.Round);
	paint.setStrokeWidth(width);
	paint.setColor(Skia.Color(color));
	paint.setAlphaf(paint.getAlphaf() * opacity);
	paint.setMaskFilter(soft);
	canvas.drawPath(path, paint);
	paint.dispose();
	soft?.dispose();
	path.dispose();
}
