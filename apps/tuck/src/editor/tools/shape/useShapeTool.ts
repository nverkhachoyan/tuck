import { useEffect, useMemo } from "react";
import { readPreference, writePreference } from "@/platform/preferenceStore";
import { usePreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import type { Size } from "../../document/geometry";
import type { ShapeLayer } from "../../layers/shape/shape";
import { useStore } from "../../store";
import { selectSelectedShape } from "../../store/selectors";
import type { ToolEnv } from "../toolEnv";
import {
	parseShapeSettings,
	type ShapeSettings,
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

export function useShapeSettings() {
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
	return [shapeSettings, setShapeSettings] as const;
}

/** Restyles a selected shape layer directly (used in Properties and phone dock). */
export function useSelectedShapeStyle(layer: ShapeLayer, documentSize: Size) {
	const { setShapeStyle } = useStore((state) => state.actions);
	const [shapeSettings, setShapeSettings] = useShapeSettings();
	const settings = useMemo(
		() => withSelectedShape(shapeSettings, layer, documentSize),
		[shapeSettings, layer, documentSize],
	);
	const restyle = (next: ShapeSettings) => {
		setShapeSettings(next);
		setShapeStyle(
			layer.id,
			shapePatch(settings, next, documentSize, layer.transform.scaleX),
		);
	};
	return { settings, restyle };
}

// While the tool is open, a new kind lets go of the shape just drawn and waits
// for the next drag. Color and size still restyle it.
export function useShapeTool({ documentSize }: Pick<ToolEnv, "documentSize">) {
	const selectedShape = useStore(selectSelectedShape);
	const { setShapeStyle, addShape, selectLayer } = useStore(
		(state) => state.actions,
	);
	const [shapeSettings, setShapeSettings] = useShapeSettings();

	const settings = useMemo(
		() =>
			selectedShape
				? withSelectedShape(shapeSettings, selectedShape, documentSize)
				: shapeSettings,
		[shapeSettings, selectedShape, documentSize],
	);

	const change = (next: ShapeSettings) => {
		if (selectedShape && next.shape !== settings.shape) {
			setShapeSettings(next);
			selectLayer(null);
			return;
		}
		setShapeSettings(next);
		if (!selectedShape) return;
		const edit = shapePatch(
			settings,
			next,
			documentSize,
			selectedShape.transform.scaleX,
		);
		setShapeStyle(selectedShape.id, edit);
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
	};
}
