import { useCallback, useRef, useState } from "react";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import {
	closeHoleFiller,
	prepareObjectSelection,
	releaseObjectSelection,
	settleObjectSelection,
	withHoleFiller,
} from "../../detection/subjectDetection";
import { visibleImageLayer } from "../../document/framing";
import type { EditorHost } from "../../editorHost";
import { isCutOut } from "../../layers/image/mask";
import { decodedImages } from "../../render/decodedImages";
import { useStore } from "../../store";
import type { ToolBusy } from "../toolEnv";
import { brushedObject } from "./brushedObject";
import {
	brushedSelection,
	type FillMark,
	nextMarks,
	stillFits,
	strokesOf,
} from "./fillBrush";
import { type FillFiles, fillFiles, NothingToFillFrom } from "./fillSelection";

const FILLED = "Filled";

// Long enough for the canvas to take its own hold on a new fill's image.
const HOLD_MS = 1000;

const latestImage = (id: string) => {
	const { document } = useStore.getState();
	return document ? visibleImageLayer(document, id) : undefined;
};

export type FillQueue = ReturnType<typeof useFillQueue>;

/**
 * Always-mounted background queue for Fill strokes: a stroke still filling
 * when Fill closes lands afterwards, keeps Fill's busy spinner and banner
 * visible, and cleans up the object/hole-filler models once idle.
 */
export function useFillQueue(addImage: EditorHost["addImage"]) {
	const { addFill } = useStore((state) => state.actions);
	const [marks, setMarks] = useState<readonly FillMark[]>([]);
	const queue = useRef<readonly FillMark[]>(marks);
	const running = useRef(false);
	const finding = useRef(false);
	const openOn = useRef<string | null>(null);
	const [news, setNews] = useState<string | null>(null);
	const addImageRef = useRef(addImage);
	addImageRef.current = addImage;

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
						(uri) => addImageRef.current(uri, false),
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
			else {
				settleObjectSelection();
				closeHoleFiller();
			}
		}
	};

	// Called by the mounted Fill session to prime object selection while open
	// and release models cleanly when Fill unmounts (or switches image).
	const attachOpenImage = useCallback((uri: string | null) => {
		openOn.current = uri;
		if (uri === null) return undefined;
		if (!running.current) prepareObjectSelection(uri);
		return () => {
			openOn.current = null;
			releaseObjectSelection({ inUse: finding.current });
			if (!running.current) closeHoleFiller();
		};
	}, []);

	const enqueue = (mark: FillMark) => {
		change([...queue.current, mark]);
		void fillAll();
	};

	const filling = marks.length > 0;
	const busyNotice: ToolBusy | null = filling
		? {
				message: "Filling…",
				detail: "This can take a moment the first time.",
				delayMs: 200,
			}
		: null;

	return {
		marks,
		filling,
		busyNotice,
		news,
		enqueue,
		attachOpenImage,
	};
}
