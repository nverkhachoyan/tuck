import { useEffect, useMemo } from "react";
import { usePreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import {
	changeEffect,
	type RedactLook,
	useRedactLook,
	withEffect,
} from "../../controls/redactLook";
import type { Size } from "../../document/geometry";
import {
	flooredRedactionEffect,
	type RedactionLayer,
	redactionFeatureSize,
} from "../../layers/redaction/redaction";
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
	const featureSize = redactionFeatureSize(layer);
	const settings = useMemo(
		() => withEffect(look, layer.effect, documentSize, featureSize),
		[look, layer.effect, documentSize, featureSize],
	);
	const change = (next: RedactLook) => {
		changeLook(next);
		setRedactionEffect(
			layer.id,
			changeEffect(layer.effect, settings, next, documentSize, featureSize),
		);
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
	const selectedFeatureSize = selectedRedaction
		? redactionFeatureSize(selectedRedaction)
		: 0;
	const settings = useMemo(() => {
		const choices: RedactChoices = { ...look, ...chosen };
		return selectedRedaction
			? withEffect(
					choices,
					selectedRedaction.effect,
					documentSize,
					selectedFeatureSize,
				)
			: choices;
	}, [look, chosen, selectedRedaction, documentSize, selectedFeatureSize]);
	const change = (next: RedactChoices) => {
		const { effect, color, strength, tool, brushSize, eraserSize } = next;
		changeLook({ effect, color, strength });
		setChosen({ tool, brushSize, eraserSize });
		if (selectedRedaction) {
			setRedactionEffect(
				selectedRedaction.id,
				changeEffect(
					selectedRedaction.effect,
					settings,
					next,
					documentSize,
					selectedFeatureSize,
				),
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
				addRedactionBox(
					stroke.rect,
					flooredRedactionEffect(
						stroke.effect,
						stroke.strength ?? 1,
						Math.min(stroke.rect.width, stroke.rect.height),
					),
				);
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
