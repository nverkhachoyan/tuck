import { useEffect, useMemo } from "react";
import { usePreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import { shortSide } from "../../document/geometry";
import type { ToolEnv } from "../toolEnv";
import {
	FILL_SIZES,
	fillMark,
	parseFillSettings,
	stepFillSize,
} from "./fillBrush";
import type { FillQueue } from "./useFillQueue";

export type FillController = ReturnType<typeof useFillTool>;

export function useFillTool({
	image,
	documentSize,
	fillQueue,
}: Pick<ToolEnv, "image" | "documentSize"> & { fillQueue: FillQueue }) {
	const [settings, setSettings] = usePreference("fill", parseFillSettings);
	const { marks, enqueue, attachOpenImage } = fillQueue;

	// Read ahead of each stroke, which has the object under it looked for.
	const uri = image?.opaque ? image.uri : null;
	useEffect(() => attachOpenImage(uri), [attachOpenImage, uri]);

	const imageId = image?.opaque ? image.id : undefined;
	const canvasInput = useMemo(
		(): CanvasInput | null =>
			imageId === undefined
				? null
				: {
						type: "tool",
						tool: {
							type: "fillBrush",
							width: FILL_SIZES[settings.sizeIndex] * shortSide(documentSize),
							filling: marks.map(({ painted }) => painted),
						},
					},
		[imageId, settings, documentSize, marks],
	);

	return {
		settings,
		pickSize: (sizeIndex: number) => setSettings({ sizeIndex }),
		stepSize: (step: 1 | -1) => {
			const next = stepFillSize(settings, step);
			if (next !== settings) setSettings(next);
		},
		canvasInput,
		canFill: image?.opaque !== false,
		finishStroke: (stroke: ToolStroke) => {
			if (stroke.type !== "fillBrush" || !image) return;
			const { width, points } = stroke;
			const mark = fillMark(image, { type: "pen", width, points });
			if (!mark) return;
			enqueue(mark);
		},
	};
}
