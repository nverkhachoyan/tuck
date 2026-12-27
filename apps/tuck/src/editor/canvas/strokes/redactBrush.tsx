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
import {
	type LiveStroke,
	type StrokeRenderer,
	unlandedStrokes,
} from "./strokeTypes";

type RedactBrushTool = Extract<CanvasTool, { type: "redactBrush" }>;

const EMPTY_MARKS: ReturnType<typeof maskMarks> = [];

// One recording for them all: a blur over a blur would hide more until they land.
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
		useMemo(() => {
			const baseEffect = layer?.effect ?? toolEffect;
			const strokeEffect =
				brush.type === "pen" &&
				baseEffect.type === "blur" &&
				toolEffect.type === "blur" &&
				toolEffect.radius > baseEffect.radius
					? { type: "blur" as const, radius: toolEffect.radius }
					: baseEffect;
			return {
				effect: strokeEffect,
				transform: layer?.transform ?? null,
				marks: layer ? maskMarks(layer.strokes) : EMPTY_MARKS,
				idle: layer ? strokesPicture(layer) : null,
			};
		}, [layer, toolEffect, brush.type]),
	);
	const { places, landedId } = stroke;
	const picture = useDerivedValue(() => {
		const { effect, transform, marks, idle } = resting.value;
		const lines = unlandedStrokes(places, landedId);
		if (lines.length === 0) return idle ?? noted(built, emptyPicture());
		const paths = lines.map(strokePath);
		const recorded = recordRedactionStrokes(
			effect,
			transform ?? identityTransform,
			marks,
			{
				marks: paths.map((path) => ({
					path,
					width: brush.width,
					eraser: brush.type === "eraser",
				})),
				layerTransform: transform,
			},
			null,
		);
		for (const path of paths) path.dispose();
		return noted(built, recorded);
	}, [resting, brush, places, landedId]);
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
			<LiveRedactionStrokes
				key={stroke.landedId}
				layer={null}
				stroke={stroke}
				tool={tool}
			/>
		) : null,
};
