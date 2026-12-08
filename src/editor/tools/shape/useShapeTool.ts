import { useEffect, useMemo } from "react";
import { readPreference, writePreference } from "@/platform/preferenceStore";
import { usePreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import { useStore } from "../../store";
import { selectSelectedShape } from "../../store/selectors";
import type { ToolEnv } from "../defineTool";
import {
	parseShapeSettings,
	shapePatch,
	shapeStyleFor,
	stepShapeSize,
	withSelectedShape,
} from "./shapeSettings";

export type ShapeController = ReturnType<typeof useShapeTool>;

const KEY = "shapeSettings";
const EARLIER_KEY = "brushSettings";

const parseSavedShapeSettings = (saved: unknown) =>
	parseShapeSettings(saved === undefined ? readPreference(EARLIER_KEY) : saved);

/**
 * Controller for vector geometric shapes.
 * - Manages shape kind, stroke width, and outline color.
 * - Restyles the selected shape on change. While the tool is open, a new
 *   kind lets go of the shape just drawn and is kept for the next drag;
 *   color and size still restyle it.
 * - Drags out new shapes via canvasInput.
 */
export function useShapeTool({
	open,
	documentSize,
}: Pick<ToolEnv, "open" | "documentSize">) {
	const selectedShape = useStore(selectSelectedShape);
	const { setShapeStyle, addShape, selectLayer } = useStore(
		(state) => state.actions,
	);
	const [shapeSettings, setShapeSettings] = usePreference(
		KEY,
		parseSavedShapeSettings,
	);
	useEffect(() => {
		if (
			readPreference(KEY) === undefined &&
			readPreference(EARLIER_KEY) !== undefined
		) {
			writePreference(KEY, shapeSettings);
		}
	}, [shapeSettings]);

	const isStylingSelected = !open && selectedShape !== undefined;
	const restyledShape = open || isStylingSelected ? selectedShape : undefined;
	const settings = useMemo(
		() =>
			restyledShape
				? withSelectedShape(shapeSettings, restyledShape, documentSize)
				: shapeSettings,
		[shapeSettings, restyledShape, documentSize],
	);

	const change = (next: typeof settings) => {
		setShapeSettings(next);
		if (!restyledShape) return;
		if (open && next.shape !== settings.shape) {
			selectLayer(null);
			return;
		}
		const edit = shapePatch(
			settings,
			next,
			documentSize,
			restyledShape.transform.scaleX,
		);
		setShapeStyle(restyledShape.id, edit);
	};

	const stepSize = (step: 1 | -1) => {
		const next = stepShapeSize(settings, step);
		if (next !== settings) change(next);
	};

	const canvasInput = useMemo(
		(): CanvasInput => ({
			type: "tool",
			tool: {
				type: "drawShape",
				shape: settings.shape,
				style: shapeStyleFor(settings, documentSize),
			},
		}),
		[settings, documentSize],
	);

	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type === "drawShape") {
			addShape(stroke.shape, stroke.placement, stroke.style);
		}
	};

	return {
		settings,
		change,
		stepSize,
		canvasInput,
		finishStroke,
		isStylingSelected,
		selectedShape,
	};
}
