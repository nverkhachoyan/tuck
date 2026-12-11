import { useDerivedValue } from "react-native-reanimated";
import { Picture } from "react-native-skia";
import { identityTransform } from "../../layers/base";
import type { RedactionStrokes } from "../../layers/redaction/redaction";
import {
	maskMarks,
	recordRedactionStrokes,
} from "../../render/redactionPictures";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { type LiveStroke, type StrokeKind, unlanded } from "./strokeTypes";

type RedactBrushTool = Extract<CanvasTool, { type: "redactBrush" }>;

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
	const { brush } = tool;
	const effect = layer?.effect ?? tool.effect;
	const transform = layer?.transform ?? null;
	const marks = layer ? maskMarks(layer.strokes) : [];
	const built = useBuilt();
	const picture = useDerivedValue(() => {
		const points = unlanded(stroke);
		const path = points.length === 0 ? null : strokePath(points);
		const recorded = recordRedactionStrokes(
			effect,
			transform ?? identityTransform,
			marks,
			path && {
				mark: {
					path,
					width: brush.width,
					eraser: brush.type === "eraser",
				},
				layerTransform: transform,
			},
			null,
		);
		path?.dispose();
		return noted(built, recorded);
	}, [effect, transform, marks, brush, stroke]);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}

export const redactBrushStrokeKind: StrokeKind<RedactBrushTool> = {
	reaches: (_tool, layer, selectedId) => layer.id === selectedId,
	startsLayer: (selectedId) => selectedId === null,
	renderInLayer: ({ layer, stroke, tool }) =>
		layer.type === "redaction" && layer.shape === "strokes" ? (
			<LiveRedactionStrokes layer={layer} stroke={stroke} tool={tool} />
		) : null,
	renderNewLayer: (stroke, tool) =>
		tool.brush.type === "pen" ? (
			<LiveRedactionStrokes layer={null} stroke={stroke} tool={tool} />
		) : null,
};
