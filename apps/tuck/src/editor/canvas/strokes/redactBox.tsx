import { useCallback } from "react";
import type { DerivedValue } from "react-native-reanimated";
import { ClipOp, PaintStyle, type SkCanvas, Skia } from "react-native-skia";
import { colors } from "@/ui/theme";
import { rectFromCorners } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import {
	flooredEffectSize,
	type RedactionEffect,
} from "../../layers/redaction/redaction";
import {
	type FilterEffect,
	redactionFilter,
} from "../../render/redactionFilters";
import type { CanvasTool } from "../input/canvasTool";
import { SELECTION_STROKE_PX } from "../selection/SelectionOverlay";
import { dragEnds, type LiveStroke, type StrokeRenderer } from "./strokeTypes";
import { UnlandedStrokes } from "./UnlandedStrokes";

type RedactBoxTool = Extract<CanvasTool, { type: "redactBox" }>;

function LiveBoxes({
	stroke,
	effect,
	strength,
	viewScale,
}: {
	stroke: LiveStroke;
	effect: RedactionEffect;
	strength: number;
	viewScale: DerivedValue<number>;
}) {
	const draw = useCallback(
		(canvas: SkCanvas, points: number[]) => {
			"worklet";
			if (points.length === 0) return;
			const [from, to] = dragEnds(points);
			const box = rectFromCorners(from, to);
			const paint = Skia.Paint();
			paint.setAntiAlias(true);
			if (effect.type === "solid") {
				paint.setColor(Skia.Color(effect.color));
				canvas.drawRect(box, paint);
			} else {
				const featureSize = Math.min(box.width, box.height);
				const liveEffect: FilterEffect =
					effect.type === "blur"
						? {
								type: "blur",
								radius: flooredEffectSize(
									"blur",
									effect.radius,
									strength,
									featureSize,
								),
							}
						: {
								type: "pixelate",
								size: flooredEffectSize(
									"pixelate",
									effect.size,
									strength,
									featureSize,
								),
							};
				const filter = redactionFilter(liveEffect, identityTransform);
				canvas.save();
				canvas.clipRect(box, ClipOp.Intersect, true);
				canvas.saveLayer(undefined, null, filter);
				canvas.restore();
				canvas.restore();
				filter.dispose();
			}
			paint.setStyle(PaintStyle.Stroke);
			paint.setStrokeWidth(SELECTION_STROKE_PX / viewScale.value);
			paint.setColor(Skia.Color(colors.selection));
			canvas.drawRect(box, paint);
			paint.dispose();
		},
		[effect, strength, viewScale],
	);
	return <UnlandedStrokes stroke={stroke} draw={draw} />;
}

export const redactBoxStrokeRenderer: StrokeRenderer<RedactBoxTool> = {
	renderNewLayer: (stroke, tool, viewScale) => (
		<LiveBoxes
			stroke={stroke}
			effect={tool.effect}
			strength={tool.strength ?? 1}
			viewScale={viewScale}
		/>
	),
};
