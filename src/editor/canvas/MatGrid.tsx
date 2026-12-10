import { PixelRatio } from "react-native";
import { useDerivedValue } from "react-native-reanimated";
import {
	PaintStyle,
	Picture,
	type SkCanvas,
	Skia,
	type SkPaint,
	type SkPicture,
} from "react-native-skia";
import { colors } from "@/ui/theme";
import type { Size } from "../document/geometry";
import { noted, useBuilt, useFreeReplaced } from "./useFreeReplaced";
import { rulerSpacing, stepsBetween } from "./viewport/rulerTicks";
import {
	readShownViewport,
	type ShownViewport,
} from "./viewport/shownViewport";
import type { DocumentViewport } from "./viewport/viewport";

const GUIDE_DASH = 6;
const GUIDE_ANGLES = [45, 60];

function drawBuilt(
	canvas: SkCanvas,
	builder: ReturnType<typeof Skia.PathBuilder.Make>,
	paint: SkPaint,
) {
	"worklet";
	const path = builder.build();
	builder.dispose();
	canvas.drawPath(path, paint);
	path.dispose();
}

function drawGuides(
	canvas: SkCanvas,
	paint: SkPaint,
	view: Size,
	viewport: DocumentViewport,
	documentSize: Size,
) {
	"worklet";
	const x = viewport.offsetX;
	const y = viewport.offsetY + documentSize.height * viewport.scale;
	const reach = view.width + view.height;
	paint.setColor(Skia.Color(colors.grid));
	for (const degrees of GUIDE_ANGLES) {
		const radians = (degrees * Math.PI) / 180;
		const dx = Math.cos(radians) * reach;
		const dy = Math.sin(radians) * reach;
		const builder = Skia.PathBuilder.Make();
		builder.moveTo(x - dx, y + dy);
		builder.lineTo(x + dx, y - dy);
		const dash =
			degrees === 60
				? Skia.PathEffect.MakeDash([GUIDE_DASH, GUIDE_DASH], 0)
				: null;
		paint.setPathEffect(dash);
		drawBuilt(canvas, builder, paint);
		dash?.dispose();
	}
	paint.setPathEffect(null);
}

function drawGrid(
	view: Size,
	viewport: DocumentViewport,
	documentSize: Size,
	pixel: number,
): SkPicture {
	"worklet";
	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(0, 0, view.width, view.height),
	);
	const { scale, offsetX, offsetY } = viewport;
	if (scale > 0) {
		const left = -offsetX / scale;
		const right = (view.width - offsetX) / scale;
		const top = -offsetY / scale;
		const bottom = (view.height - offsetY) / scale;
		const spacing = rulerSpacing(
			scale,
			Math.min(left, top),
			Math.max(right, bottom),
		);
		// Centered on a device pixel, so a hairline covers one.
		const snap = (at: number) => (Math.round(at / pixel - 0.5) + 0.5) * pixel;
		const paint = Skia.Paint();
		paint.setStyle(PaintStyle.Stroke);
		paint.setStrokeWidth(0);
		const lines = (step: number, skip: number, color: string) => {
			if (step <= 0) return;
			const builder = Skia.PathBuilder.Make();
			for (const x of stepsBetween(left, right, step)) {
				if (skip > 0 && x % skip === 0) continue;
				const at = snap(offsetX + x * scale);
				builder.moveTo(at, 0);
				builder.lineTo(at, view.height);
			}
			for (const y of stepsBetween(top, bottom, step)) {
				if (skip > 0 && y % skip === 0) continue;
				const at = snap(offsetY + y * scale);
				builder.moveTo(0, at);
				builder.lineTo(view.width, at);
			}
			paint.setColor(Skia.Color(color));
			drawBuilt(canvas, builder, paint);
		};
		lines(spacing.half, spacing.label, colors.gridMinor);
		lines(spacing.label, 0, colors.grid);
		drawGuides(canvas, paint, view, viewport, documentSize);
		paint.dispose();
	}
	const picture = recorder.finishRecordingAsPicture();
	recorder.dispose();
	return picture;
}

/**
 * The mat ruled in document pixels, with 45° and 60° guides from the
 * document's bottom-left corner. Drawn under the document, whose own
 * background hides it there.
 */
export function MatGrid({
	shown,
	view,
	documentSize,
}: {
	shown: ShownViewport;
	view: Size;
	documentSize: Size;
}) {
	const pixel = 1 / PixelRatio.get();
	const built = useBuilt();
	const picture = useDerivedValue(() =>
		noted(built, drawGrid(view, readShownViewport(shown), documentSize, pixel)),
	);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}
