import { useEffect, useMemo } from "react";
import { usePreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import type { Size } from "../../document/geometry";
import type { RedactionLayer } from "../../layers/redaction/redaction";
import {
	type RedactLook,
	redactionEffect,
	sameEffect,
	withEffect,
} from "../../controls/redactLook";
import { useRedactLook } from "../../controls/useRedactLook";
import { useStore } from "../../store";
import { selectSelectedRedaction } from "../../store/selectors";
import type { ToolEnv } from "../toolEnv";
import {
	parseRedactSettings,
	type RedactChoices,
	redactCanvasTool,
	stepRedactSize,
} from "./redactSettings";

export type RedactController = ReturnType<typeof useRedactTool>;

/** Restyles a selected redaction layer directly (used in Properties and phone dock). */
export function useSelectedRedactionStyle(
	layer: RedactionLayer,
	documentSize: Size,
) {
	const { look, changeLook } = useRedactLook();
	const { setRedactionEffect } = useStore((state) => state.actions);
	const settings = useMemo(
		() => withEffect(look, layer.effect, documentSize),
		[look, layer.effect, documentSize],
	);
	const change = (next: RedactLook) => {
		changeLook(next);
		if (!sameEffect(settings, next)) {
			setRedactionEffect(layer.id, redactionEffect(next, documentSize));
		}
	};
	return { settings, change };
}

export function useRedactTool({ documentSize }: Pick<ToolEnv, "documentSize">) {
	const [chosen, setChosen] = usePreference(
		"redactSettings",
		parseRedactSettings,
	);
	const { look, changeLook } = useRedactLook();
	const selectedRedaction = useStore(selectSelectedRedaction);
	const { setRedactionEffect, paintRedaction, addRedactionBox } = useStore(
		(state) => state.actions,
	);
	// On open, start with the tool that adds to the selected redaction, or else
	// the last one used, never the eraser so the first drag shows.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once on session mount.
	useEffect(() => {
		const initial = selectSelectedRedaction(useStore.getState());
		setChosen((current) => {
			const nextTool = initial
				? initial.shape === "strokes"
					? "brush"
					: "box"
				: current.tool === "eraser"
					? "brush"
					: current.tool;
			return nextTool === current.tool
				? current
				: { ...current, tool: nextTool };
		});
	}, []);
	// They show the selected redaction's style, which new ones then share, so a
	// redaction can be picked to match.
	const settings = useMemo(() => {
		const choices: RedactChoices = { ...look, ...chosen };
		return selectedRedaction
			? withEffect(choices, selectedRedaction.effect, documentSize)
			: choices;
	}, [look, chosen, selectedRedaction, documentSize]);
	const change = (next: RedactChoices) => {
		const { effect, color, strength, tool, brushSize, eraserSize } = next;
		changeLook({ effect, color, strength });
		setChosen({ tool, brushSize, eraserSize });
		if (selectedRedaction && !sameEffect(settings, next)) {
			setRedactionEffect(
				selectedRedaction.id,
				redactionEffect(next, documentSize),
			);
		}
	};

	const stepSize = (step: 1 | -1) => {
		const next = stepRedactSize(settings, step);
		if (next !== settings) change(next);
	};

	const canvasInput = useMemo(
		(): CanvasInput => ({
			type: "tool",
			tool: redactCanvasTool(settings, documentSize),
		}),
		[settings, documentSize],
	);

	const finishStroke = (stroke: ToolStroke) => {
		switch (stroke.type) {
			case "redactBrush":
				paintRedaction(
					{ ...stroke.brush, points: stroke.points },
					stroke.effect,
				);
				break;
			case "redactBox":
				addRedactionBox(stroke.rect, stroke.effect);
				break;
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
