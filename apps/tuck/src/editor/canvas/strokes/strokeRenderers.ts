import type { CanvasTool } from "../input/canvasTool";
import { cutBrushStrokeRenderer } from "./cutBrush";
import { drawStrokeRenderer } from "./draw";
import { drawLoupeStrokeRenderer } from "./drawLoupe";
import { drawShapeStrokeRenderer } from "./drawShape";
import { drawSpotlightStrokeRenderer } from "./drawSpotlight";
import { eraseStrokeRenderer } from "./erase";
import { fillBrushStrokeRenderer } from "./fillBrush";
import { pickSubjectStrokeRenderer } from "./pickSubject";
import { redactBoxStrokeRenderer } from "./redactBox";
import { redactBrushStrokeRenderer } from "./redactBrush";
import type { StrokeRenderer } from "./strokeTypes";

const STROKE_RENDERERS: {
	[K in CanvasTool["type"]]: StrokeRenderer<Extract<CanvasTool, { type: K }>>;
} = {
	draw: drawStrokeRenderer,
	erase: eraseStrokeRenderer,
	redactBrush: redactBrushStrokeRenderer,
	redactBox: redactBoxStrokeRenderer,
	drawShape: drawShapeStrokeRenderer,
	drawSpotlight: drawSpotlightStrokeRenderer,
	drawLoupe: drawLoupeStrokeRenderer,
	cutBrush: cutBrushStrokeRenderer,
	pickColor: {},
	pickSubject: pickSubjectStrokeRenderer,
	fillBrush: fillBrushStrokeRenderer,
};

export function strokeRendererOf<T extends CanvasTool>(
	tool: T,
): StrokeRenderer<T> {
	return STROKE_RENDERERS[tool.type] as unknown as StrokeRenderer<T>;
}
