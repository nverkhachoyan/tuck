import { useEffect, useMemo, useState } from "react";
import { readPreference, writePreference } from "@/platform/preferenceStore";
import { usePreference } from "@/platform/usePreference";
import type { BrushSizing } from "../../canvas/input/brushSizing";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import { removedLayers } from "../../layers/drawing/drawingEdits";
import type { Layer } from "../../layers/layer";
import { SHAPE_NAMES } from "../../shell/shapeIcons";
import { useStore } from "../../store";
import type { ToolEnv } from "../toolEnv";
import {
	ERASER_SIZE_RANGE,
	type EraserMode,
	eraserBrushFor,
	parseEraserSettings,
	stepEraserSize,
	withEraserSize,
} from "./eraserSettings";

const PARTLY_ERASED = "Drawing partly erased";

export type EraserController = ReturnType<typeof useEraserTool>;

const KEY = "eraserSettings";
const EARLIER_KEY = "brushSettings";

const parseSavedEraserSettings = (saved: unknown) =>
	parseEraserSettings(
		saved === undefined ? readPreference(EARLIER_KEY) : saved,
	);

export function useEraserSettings() {
	const [settings, setSettings] = usePreference(KEY, parseSavedEraserSettings);
	useEffect(() => {
		if (
			readPreference(KEY) === undefined &&
			readPreference(EARLIER_KEY) !== undefined
		) {
			writePreference(KEY, settings);
		}
	}, [settings]);
	return [settings, setSettings] as const;
}

// What the notice calls a layer the Eraser removed: a drawing or a shape,
// named as the Layers panel names them.
const erasedName = (layer: Layer) =>
	layer.type === "shape" ? SHAPE_NAMES[layer.shape] : "Drawing";

export function useEraserTool({
	documentSize,
	notify,
	openedFromLayer,
	close,
}: Pick<ToolEnv, "documentSize" | "notify" | "openedFromLayer" | "close">) {
	const { eraseStroke, eraseWholeStrokes } = useStore((state) => state.actions);
	const [settings, setSettings] = useEraserSettings();
	const [announcement, setAnnouncement] = useState<string | null>(null);

	// The Stroke eraser has no size.
	const stepSize = (step: 1 | -1) => {
		if (settings.mode === "stroke") return;
		const next = stepEraserSize(settings, step);
		if (next !== settings) setSettings(next);
	};

	const shortSide = Math.min(documentSize.width, documentSize.height);
	const brushSizing: BrushSizing | null =
		settings.mode === "stroke"
			? null
			: {
					share: settings.size,
					opacity: null,
					range: ERASER_SIZE_RANGE,
					minOpacity: 0,
					shortSide,
					onEnd: (size) => {
						if (size) setSettings(withEraserSize(settings, size.share));
					},
					onStep: stepSize,
				};

	// The drawing whose actions opened the tool, or null to erase every unlocked
	// drawing and shape the swipe crosses.
	const scope = openedFromLayer?.id ?? null;
	const canvasInput = useMemo(
		(): CanvasInput => ({
			type: "tool",
			tool: {
				type: "erase",
				mode: settings.mode,
				width: eraserBrushFor(settings, documentSize).width,
				scope,
			},
		}),
		[settings, documentSize, scope],
	);

	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type !== "erase") return;
		const before = useStore.getState().document;
		if (stroke.mode === "stroke") {
			eraseWholeStrokes(stroke.points, stroke.reach, stroke.scope);
		} else {
			eraseStroke(
				{ type: "eraser", width: stroke.width, points: stroke.points },
				stroke.scope,
			);
		}
		const after = useStore.getState().document;
		const gone = before && after ? removedLayers(before, after) : [];
		const removed = gone.at(-1);
		if (!removed) {
			// Only changed text is read out, so a repeat gets a trailing space.
			setAnnouncement((last) => {
				if (after === before) return null;
				return last === PARTLY_ERASED
					? `${PARTLY_ERASED}\u00a0`
					: PARTLY_ERASED;
			});
			return;
		}
		setAnnouncement(null);
		notify(`${erasedName(removed)} erased`);
		// Erased away, the drawing it kept to leaves nothing to erase. The
		// notice is the editor's, so it outlives the tool.
		if (stroke.scope !== null && gone.some(({ id }) => id === stroke.scope)) {
			close();
		}
	};

	const setMode = (mode: EraserMode) => {
		if (mode !== settings.mode) setSettings({ ...settings, mode });
	};

	return {
		settings,
		change: setSettings,
		setMode,
		shortSide,
		stepSize,
		brushSizing,
		canvasInput,
		finishStroke,
		announcement,
	};
}
