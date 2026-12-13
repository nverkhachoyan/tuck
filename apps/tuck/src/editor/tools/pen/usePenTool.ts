import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readPreference, writePreference } from "@/platform/preferenceStore";
import { usePreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import type { DrawingLayer } from "../../layers/drawing/drawing";
import {
	type MarkPatch,
	restyleDrawing as restyledDocument,
} from "../../layers/drawing/drawingEdits";
import {
	continuesMark,
	type LastStroke,
	markGap,
	sameStyle,
} from "../../layers/drawing/marks";
import { useStore } from "../../store";
import {
	selectSelectedDrawing,
	selectSelectedLayerId,
} from "../../store/selectors";
import type { ToolEnv } from "../defineTool";
import {
	markPatch,
	type PenSettings,
	parsePenSettings,
	penBrushFor,
	SMOOTHING_PX,
	stepPenSize,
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

export function usePenTool({
	document,
	documentSize,
	open,
	on,
}: Pick<ToolEnv, "document" | "documentSize" | "open" | "on">) {
	const { drawStroke, restyleDrawing } = useStore((state) => state.actions);
	const [penSettings, setPenSettings] = usePreference(
		KEY,
		parseSavedPenSettings,
	);
	// The mark whose actions opened Pen: the settings show and restyle it, and
	// strokes in its style join it.
	const mark = on?.type === "drawing" ? on : null;
	const settings = useMemo(
		() =>
			mark ? withSelectedMark(penSettings, mark, documentSize) : penSettings,
		[penSettings, mark, documentSize],
	);
	const setSettings = (next: PenSettings) => {
		setPenSettings(next);
		if (mark) restyleDrawing(mark.id, markPatch(settings, next, documentSize));
	};
	const selected = useStore(selectSelectedDrawing);
	const selectedSettings = useMemo(
		() => selected && withSelectedMark(penSettings, selected, documentSize),
		[penSettings, selected, documentSize],
	);
	const restyleSelected = (next: PenSettings) => {
		setPenSettings(next);
		if (!selected || !selectedSettings) return;
		restyleDrawing(
			selected.id,
			markPatch(selectedSettings, next, documentSize),
		);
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
	const previewSelected = (next: PenSettings) => {
		if (!selected || !selectedSettings) return;
		const patch = markPatch(selectedSettings, next, documentSize);
		setUnsaved({ markId: selected.id, patch });
	};
	const endPreview = useCallback(() => setUnsaved(null), []);
	useEffect(() => {
		if (
			readPreference(KEY) === undefined &&
			readPreference(EARLIER_KEY) !== undefined
		) {
			writePreference(KEY, penSettings);
		}
	}, [penSettings]);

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
				on: mark?.id,
			},
		}),
		[settings, documentSize, mark?.id],
	);

	// The mark the last stroke went to, forgotten when Pen closes.
	const last = useRef<LastStroke | null>(null);
	useEffect(() => {
		if (!open) last.current = null;
	}, [open]);

	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type !== "draw") return;
		const pen = { ...stroke.brush, points: stroke.points };
		const lastMark = useStore
			.getState()
			.document?.layers.find((layer) => layer.id === last.current?.markId);
		const openedPen = mark && lastPenOf(mark);
		let joinId: string | null = null;
		if (mark && openedPen && sameStyle(openedPen, pen)) {
			joinId = mark.id;
		} else if (
			lastMark?.type === "drawing" &&
			continuesMark(lastMark, last.current, pen, stroke.startedAt)
		) {
			joinId = lastMark.id;
		}
		if (__DEV__ && lastMark?.type === "drawing" && last.current) {
			const { pause, gap } = markGap(
				lastMark,
				last.current,
				pen,
				stroke.startedAt,
			);
			console.log(
				`[marks] pause ${Math.round(pause)} ms, gap ${gap} widths: ${joinId ? "joins" : "new mark"}`,
			);
		}
		drawStroke(pen, joinId);
		const markId = selectSelectedLayerId(useStore.getState());
		last.current = markId ? { markId, endedAt: stroke.endedAt } : null;
	};

	return {
		settings,
		change: setSettings,
		selectedSettings,
		restyleSelected,
		restyling,
		preview,
		previewSelected,
		endPreview,
		shortSide: Math.min(documentSize.width, documentSize.height),
		stepSize,
		canvasInput,
		finishStroke,
	};
}
