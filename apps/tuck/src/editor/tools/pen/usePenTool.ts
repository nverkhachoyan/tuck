import { useCallback, useMemo, useRef, useState } from "react";
import { useMigratedPreference } from "@/platform/usePreference";
import type { BrushSizing } from "../../canvas/input/brushSizing";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import { type Size, shortSide } from "../../document/geometry";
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
import { newestLayer } from "../newestLayer";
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

// Takes the newest settings, as those last rendered can be behind.
export type PenSettingsEdit = (current: PenSettings) => PenSettings;

export type PenController = ReturnType<typeof usePenTool>;

// A mark's last pen stroke, whose style a stroke joining it must match.
function lastPenOf(mark: DrawingLayer) {
	for (let i = mark.strokes.length - 1; i >= 0; i--) {
		if (mark.strokes[i].type === "pen") return mark.strokes[i];
	}
	return undefined;
}

export const usePenSettings = () =>
	useMigratedPreference("penSettings", "brushSettings", parsePenSettings);

/**
 * `edit` made to the settings as `mark` shows them, or to the saved ones when
 * there's no mark, and what it changes on the mark.
 */
export function editedMark(
	saved: PenSettings,
	mark: DrawingLayer | undefined,
	documentSize: Size,
	edit: PenSettingsEdit,
) {
	const before = mark ? withSelectedMark(saved, mark, documentSize) : saved;
	const next = edit(before);
	return { next, patch: markPatch(before, next, documentSize) };
}

export function usePenTool({
	document,
	documentSize,
	openedFromLayer,
}: Pick<ToolEnv, "document" | "documentSize" | "openedFromLayer">) {
	const { drawStroke, restyleDrawing } = useStore((state) => state.actions);
	const [penSettings, setPenSettings, readPenSettings] = usePenSettings();
	// The mark whose actions opened Pen: the settings show and restyle it, and
	// strokes in its style join it.
	const mark = openedFromLayer?.type === "drawing" ? openedFromLayer : null;
	const settings = useMemo(
		() =>
			mark ? withSelectedMark(penSettings, mark, documentSize) : penSettings,
		[penSettings, mark, documentSize],
	);
	const applyEdit = (edit: PenSettingsEdit) =>
		editedMark(
			readPenSettings(),
			newestLayer(mark?.id, "drawing"),
			documentSize,
			edit,
		);
	const change = (edit: PenSettingsEdit) => {
		const { next, patch } = applyEdit(edit);
		setPenSettings(next);
		if (mark) restyleDrawing(mark.id, patch);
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
	const preview = (edit: PenSettingsEdit) => {
		if (!mark) return;
		setUnsaved({ markId: mark.id, patch: applyEdit(edit).patch });
	};
	const endPreview = useCallback(() => setUnsaved(null), []);

	const stepSize = (step: 1 | -1) =>
		change((current) => stepPenSize(current, step));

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

	const canvasShortSide = shortSide(documentSize);
	const brushSizing: BrushSizing = {
		share: settings.sizes[settings.tip],
		opacity: penOpacity(settings),
		range: PEN_SIZE_RANGE[settings.tip],
		minOpacity: MIN_OPACITY,
		shortSide: canvasShortSide,
		onPreview: mark
			? (size) => preview((current) => withBrushSize(current, size))
			: undefined,
		onEnd: (size) => {
			if (size) change((current) => withBrushSize(current, size));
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
		change,
		restyling,
		preview,
		endPreview,
		shortSide: canvasShortSide,
		stepSize,
		brushSizing,
		canvasInput,
		finishStroke,
	};
}
