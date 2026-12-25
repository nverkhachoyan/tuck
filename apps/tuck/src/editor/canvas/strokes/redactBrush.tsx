import { useMemo } from "react";
import { useDerivedValue } from "react-native-reanimated";
import { Picture } from "react-native-skia";
import { identityTransform } from "../../layers/base";
import type { RedactionStrokes } from "../../layers/redaction/redaction";
import {
	maskMarks,
	recordRedactionStrokes,
	strokesPicture,
} from "../../render/redactionPictures";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { useResting } from "../live/useResting";
import {
	emptyPicture,
	noted,
	useBuilt,
	useFreeReplaced,
} from "../useFreeReplaced";
import { type LiveStroke, type StrokeRenderer, unlanded } from "./strokeTypes";

type RedactBrushTool = Extract<CanvasTool, { type: "redactBrush" }>;

const EMPTY_MARKS: ReturnType<typeof maskMarks> = [];

// `layer === null` records a standalone stroke in document space for a new layer.
function LiveRedactionStrokes({
	layer,
	stroke,
	tool,
}: {
	layer: RedactionStrokes | null;
	stroke: LiveStroke;
	tool: RedactBrushTool;
}) {
	const { brush, effect: toolEffect } = tool;
	const built = useBuilt();
	const resting = useResting(
		useMemo(
			() => ({
				effect: layer?.effect ?? toolEffect,
				transform: layer?.transform ?? null,
				marks: layer ? maskMarks(layer.strokes) : EMPTY_MARKS,
				idle: layer ? strokesPicture(layer) : null,
			}),
			[layer, toolEffect],
		),
	);
	const picture = useDerivedValue(() => {
		const { effect, transform, marks, idle } = resting.value;
		const points = unlanded(stroke);
		if (points.length === 0) return idle ?? noted(built, emptyPicture());
		const path = strokePath(points);
		const recorded = recordRedactionStrokes(
			effect,
			transform ?? identityTransform,
			marks,
			{
				mark: {
					path,
					width: brush.width,
					eraser: brush.type === "eraser",
				},
				layerTransform: transform,
			},
			null,
		);
		path.dispose();
		return noted(built, recorded);
	}, [resting, brush, stroke]);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}

export const redactBrushStrokeRenderer: StrokeRenderer<RedactBrushTool> = {
	renderInLayer: ({ layer, stroke, tool }) =>
		layer.type === "redaction" && layer.shape === "strokes" ? (
			<LiveRedactionStrokes
				key={stroke.landedId}
				layer={layer}
				stroke={stroke}
				tool={tool}
			/>
		) : null,
	renderNewLayer: (stroke, tool) =>
		tool.brush.type === "pen" ? (
			<LiveRedactionStrokes layer={null} stroke={stroke} tool={tool} />
		) : null,
};
