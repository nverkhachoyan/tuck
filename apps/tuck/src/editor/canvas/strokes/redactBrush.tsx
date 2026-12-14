import { useDerivedValue } from "react-native-reanimated";
import { Picture, Skia, type SkPicture } from "react-native-skia";
import { identityTransform } from "../../layers/base";
import type { RedactionStrokes } from "../../layers/redaction/redaction";
import {
	maskMarks,
	recordRedactionStrokes,
	strokesPicture,
} from "../../render/redactionPictures";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { type LiveStroke, type StrokeKind, unlanded } from "./strokeTypes";

type RedactBrushTool = Extract<CanvasTool, { type: "redactBrush" }>;

const EMPTY_MARKS: ReturnType<typeof maskMarks> = [];
let empty: SkPicture | null = null;

function emptyPicture(): SkPicture {
	if (!empty) {
		const recorder = Skia.PictureRecorder();
		recorder.beginRecording(Skia.XYWHRect(0, 0, 0, 0));
		empty = recorder.finishRecordingAsPicture();
		recorder.dispose();
	}
	return empty;
}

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
	const marks = layer ? maskMarks(layer.strokes) : EMPTY_MARKS;
	const idle = layer ? strokesPicture(layer) : emptyPicture();
	const built = useBuilt();
	const picture = useDerivedValue(() => {
		const points = unlanded(stroke);
		if (points.length === 0) return idle;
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
	}, [idle, effect, transform, marks, brush, stroke]);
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
