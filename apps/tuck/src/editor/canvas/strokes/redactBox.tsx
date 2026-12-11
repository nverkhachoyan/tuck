import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { Group, Rect, rect } from "react-native-skia";
import { colors } from "@/ui/theme";
import { rectFromCorners } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import { FilteredBox } from "../../layers/redaction/RedactionLayerView";
import type { RedactionEffect } from "../../layers/redaction/redaction";
import type { CanvasTool } from "../input/canvasTool";
import {
	SELECTION_STROKE_PX,
	useScreenPixels,
} from "../selection/SelectionOverlay";
import {
	dragEnds,
	type LiveStroke,
	type StrokeKind,
	unlanded,
} from "./strokeTypes";

type RedactBoxTool = Extract<CanvasTool, { type: "redactBox" }>;

function LiveBox({
	stroke,
	effect,
	viewScale,
}: {
	stroke: LiveStroke;
	effect: RedactionEffect;
	viewScale: DerivedValue<number>;
}) {
	const outline = useScreenPixels(viewScale, SELECTION_STROKE_PX);
	const box = useDerivedValue(() => {
		const points = unlanded(stroke);
		if (points.length === 0) return rect(0, 0, 0, 0);
		const [from, to] = dragEnds(points);
		return rectFromCorners(from, to);
	});
	return (
		<Group>
			{effect.type === "solid" ? (
				<Rect rect={box} color={effect.color} />
			) : (
				<FilteredBox box={box} effect={effect} transform={identityTransform} />
			)}
			<Rect
				rect={box}
				color={colors.selection}
				style="stroke"
				strokeWidth={outline}
			/>
		</Group>
	);
}

export const redactBoxStrokeKind: StrokeKind<RedactBoxTool> = {
	reaches: () => false,
	startsLayer: () => true,
	renderNewLayer: (stroke, tool, viewScale) => (
		<LiveBox stroke={stroke} effect={tool.effect} viewScale={viewScale} />
	),
};
