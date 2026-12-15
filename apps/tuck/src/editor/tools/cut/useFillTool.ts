import { useEffect, useMemo, useRef, useState } from "react";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { usePreference } from "@/platform/usePreference";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import {
	closeHoleFiller,
	prepareObjectSelection,
	releaseObjectSelection,
	withHoleFiller,
} from "../../detection/subjectDetection";
import { visibleImageLayer } from "../../document/framing";
import { isCutOut } from "../../layers/image/mask";
import { decodedImages } from "../../render/decodedImages";
import { useStore } from "../../store";
import type { ToolEnv } from "../defineTool";
import { brushedObject } from "./brushedObject";
import {
	brushedSelection,
	FILL_SIZES,
	type FillMark,
	fillMark,
	nextMarks,
	parseFillSettings,
	stepFillSize,
	stillFits,
	strokesOf,
} from "./fillBrush";
import { type FillFiles, fillFiles, NothingToFillFrom } from "./fillSelection";

export type FillController = ReturnType<typeof useFillTool>;

const FILLED = "Filled";

// Long enough for the canvas to take its own hold on a new fill's image.
const HOLD_MS = 1000;

const latestImage = (id: string) => {
	const { document } = useStore.getState();
	return document ? visibleImageLayer(document, id) : undefined;
};

// A stroke fills as soon as it lifts. Those made meanwhile wait their turn, and
// one still filling when the tool closes lands afterwards.
export function useFillTool({
	image,
	documentSize,
	addImage,
}: Pick<ToolEnv, "image" | "documentSize" | "addImage">) {
	const { addFill } = useStore((state) => state.actions);
	const [settings, setSettings] = usePreference("fill", parseFillSettings);
	const [marks, setMarks] = useState<readonly FillMark[]>([]);
	const queue = useRef<readonly FillMark[]>(marks);
	const running = useRef(false);
	const finding = useRef(false);
	const [news, setNews] = useState<string | null>(null);
	const change = (next: readonly FillMark[]) => {
		queue.current = next;
		setMarks(next);
	};

	const fillNext = async () => {
		const next = nextMarks(queue.current);
		const id = next[0].imageId;
		const done = () =>
			change(queue.current.filter((mark) => !next.includes(mark)));
		const before = latestImage(id);
		if (!before) return done();
		const brushed = brushedSelection(before, next);
		// Brushed over more of the same thing meanwhile, it's filled as one.
		const joined = () => nextMarks(queue.current).length > next.length;
		finding.current = true;
		const object = await brushedObject(brushed, next).finally(() => {
			finding.current = false;
		});
		if (joined()) {
			if (object) deleteTemporaryFile(object);
			return;
		}
		let filled: FillFiles;
		try {
			filled = await withHoleFiller(
				(paint) =>
					fillFiles(
						isCutOut(before) ? before : null,
						object
							? { ...brushed, mask: object, maskStrokes: strokesOf(next) }
							: brushed,
						paint,
						(uri) => addImage(uri, false),
					),
				{ stayReady: openOn.current !== null },
			);
		} finally {
			if (object) deleteTemporaryFile(object);
		}
		if (joined()) return;
		const { fill, mask } = filled;
		// Decoded first, so what it covers doesn't show again for a moment.
		const hold = decodedImages.acquire(fill.uri);
		try {
			await hold.decoded;
			const now = latestImage(id);
			if (now && stillFits(before, now)) {
				addFill(id, fill, mask);
				// Only changed text is read out, so a repeat gets a trailing space.
				setNews((last) => (last === FILLED ? `${FILLED}\u00a0` : FILLED));
			}
			done();
		} finally {
			setTimeout(hold.release, HOLD_MS);
		}
	};

	const fillAll = async () => {
		if (running.current) return;
		running.current = true;
		try {
			while (queue.current.length > 0) await fillNext();
		} catch (error) {
			const gone = !latestImage(queue.current[0]?.imageId ?? "");
			change([]);
			if (gone) return;
			if (error instanceof NothingToFillFrom) {
				showAlert(
					"Nothing to fill from",
					"Leave more of the photo around what you brush over.",
				);
			} else {
				showAlert("Couldn't fill that", errorMessage(error));
			}
		} finally {
			running.current = false;
			if (openOn.current) prepareObjectSelection(openOn.current);
			else closeHoleFiller();
		}
	};

	// Read ahead of each stroke, which has the object under it looked for.
	const uri = image?.opaque ? image.uri : null;
	const openOn = useRef(uri);
	useEffect(() => {
		openOn.current = uri;
		if (uri === null) return;
		if (!running.current) prepareObjectSelection(uri);
		return () => {
			openOn.current = null;
			// The search still needs it, and the fill after that lets go of it.
			if (!finding.current) releaseObjectSelection();
			if (!running.current) closeHoleFiller();
		};
	}, [uri]);

	const imageId = image?.opaque ? image.id : undefined;
	const canvasInput = useMemo(
		(): CanvasInput | null =>
			imageId === undefined
				? null
				: {
						type: "tool",
						tool: {
							type: "fillBrush",
							width:
								FILL_SIZES[settings.sizeIndex] *
								Math.min(documentSize.width, documentSize.height),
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
		filling: marks.length > 0,
		news,
		finishStroke: (stroke: ToolStroke) => {
			if (stroke.type !== "fillBrush" || !image) return;
			const { width, points } = stroke;
			const mark = fillMark(image, { type: "pen", width, points });
			if (!mark) return;
			change([...queue.current, mark]);
			void fillAll();
		},
	};
}
