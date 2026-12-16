import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readPreference, writePreference } from "@/platform/preferenceStore";
import { usePreference } from "@/platform/usePreference";
import type { BrushSizing } from "../../canvas/input/brushSizing";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import { type DrawingLayer, MIN_OPACITY } from "../../layers/drawing/drawing";
import {
	type MarkPatch,
	restyleDrawing as restyledDocument,
} from "../../layers/drawing/drawingEdits";
import {
	continuesMark,
	type LastStroke,
	sameStyle,
} from "../../layers/drawing/marks";
import { useStore } from "../../store";
import { selectSelectedLayerId } from "../../store/selectors";
import type { ToolEnv } from "../toolEnv";
import {
	markPatch,
	PEN_SIZE_RANGE,
	type PenSettings,
	parsePenSettings,
	penBrushFor,
	penLineOf,
	penOpacity,
	SMOOTHING_PX,
	stepPenSize,
	withBrushSize,
	withSelectedMark,
} from "./penSettings";

export type PenController = ReturnType<typeof usePenTool>;

// A mark's last pen stroke, whose style a stroke joining it must match.
function lastPenOf(mark: DrawingLayer) {
	for (let i = mark.strokes.length - 1; i >= 0; i--) {
		if (mark.strokes[i].type === "pen") return mark.strokes[i];
	}
	return undefined;
}

const KEY = "penSettings";
const EARLIER_KEY = "brushSettings";

const parseSavedPenSettings = (saved: unknown) =>
	parsePenSettings(saved === undefined ? readPreference(EARLIER_KEY) : saved);

export function usePenSettings() {
	const [penSettings, setPenSettings] = usePreference(
		KEY,
		parseSavedPenSettings,
	);
	useEffect(() => {
		if (
			readPreference(KEY) === undefined &&
			readPreference(EARLIER_KEY) !== undefined
		) {
			writePreference(KEY, penSettings);
		}
	}, [penSettings]);
	return [penSettings, setPenSettings] as const;
}

export function usePenTool({
	document,
	documentSize,
	openedFromLayer,
}: Pick<ToolEnv, "document" | "documentSize" | "openedFromLayer">) {
	const { drawStroke, restyleDrawing } = useStore((state) => state.actions);
	const [penSettings, setPenSettings] = usePenSettings();
	// The mark whose actions opened Pen: the settings show and restyle it, and
	// strokes in its style join it.
	const mark = openedFromLayer?.type === "drawing" ? openedFromLayer : null;
	const settings = useMemo(
		() =>
			mark ? withSelectedMark(penSettings, mark, documentSize) : penSettings,
		[penSettings, mark, documentSize],
	);
	const setSettings = (next: PenSettings) => {
		setPenSettings(next);
		if (mark) restyleDrawing(mark.id, markPatch(settings, next, documentSize));
	};
	// Drawn but not saved until a slider's drag ends, so a drag is one undo step.
	const [unsaved, setUnsaved] = useState<{
		markId: string;
		patch: MarkPatch;
	} | null>(null);
	const restyling = useMemo(
		() => unsaved && restyledDocument(document, unsaved.markId, unsaved.patch),
		[document, unsaved],
	);
	const preview = (next: PenSettings) => {
		if (!mark) return;
		const patch = markPatch(settings, next, documentSize);
		setUnsaved({ markId: mark.id, patch });
	};
	const endPreview = useCallback(() => setUnsaved(null), []);

	const stepSize = (step: 1 | -1) => {
		const next = stepPenSize(settings, step);
		if (next !== settings) setSettings(next);
	};

	const canvasInput = useMemo(
		(): CanvasInput => ({
			type: "tool",
			tool: {
				type: "draw",
				brush: penBrushFor(settings, documentSize),
				smoothing: SMOOTHING_PX[settings.smoothing],
				tapered: penLineOf(settings) === "tapered",
				openedFromLayerId: mark?.id,
			},
		}),
		[settings, documentSize, mark?.id],
	);

	const shortSide = Math.min(documentSize.width, documentSize.height);
	const brushSizing: BrushSizing = {
		share: settings.sizes[settings.tip],
		opacity: penOpacity(settings),
		range: PEN_SIZE_RANGE[settings.tip],
		minOpacity: MIN_OPACITY,
		shortSide,
		onPreview: mark
			? (size) => preview(withBrushSize(settings, size))
			: undefined,
		onEnd: (size) => {
			const next = size ? withBrushSize(settings, size) : settings;
			if (next !== settings) setSettings(next);
			endPreview();
		},
	};

	// The mark the last stroke went to, reset automatically when Pen unmounts.
	const last = useRef<LastStroke | null>(null);

	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type !== "draw") return;
		const { brush, points, widths } = stroke;
		const pen = { ...brush, points, ...(widths ? { widths } : {}) };
		const lastMark = useStore
			.getState()
			.document?.layers.find((layer) => layer.id === last.current?.markId);
		const openedPen = mark && lastPenOf(mark);
		let joinId: string | null = null;
		if (mark && openedPen && sameStyle(openedPen, pen)) {
			joinId = mark.id;
		} else if (
			lastMark?.type === "drawing" &&
			continuesMark(lastMark, last.current, pen, stroke.startedAt, stroke.scale)
		) {
			joinId = lastMark.id;
		}
		drawStroke(pen, joinId);
		const markId = selectSelectedLayerId(useStore.getState());
		last.current = markId ? { markId, endedAt: stroke.endedAt } : null;
	};

	return {
		settings,
		change: setSettings,
		restyling,
		preview,
		endPreview,
		shortSide,
		stepSize,
		brushSizing,
		canvasInput,
		finishStroke,
	};
}
