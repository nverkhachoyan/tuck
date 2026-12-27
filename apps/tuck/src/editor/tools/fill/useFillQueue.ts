import { useCallback, useRef, useState } from "react";
import type { SkImage } from "react-native-skia";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import {
	closeHoleFiller,
	findBoxedObject,
	prepareObjectSelection,
	releaseObjectSelection,
	settleObjectSelection,
	withHoleFiller,
} from "../../detection/subjectDetection";
import { visibleImageLayer } from "../../document/framing";
import type { EditorHost } from "../../editorHost";
import type { ImageLayer } from "../../layers/image/image";
import { isCutOut } from "../../layers/image/mask";
import { decodedImages, decodeImage } from "../../render/decodedImages";
import { useStore } from "../../store";
import { selectAppDocument } from "../../store/selectors";
import type { ToolBusy } from "../toolEnv";
import {
	brushedBox,
	brushedSelection,
	brushesObject,
	type FillMark,
	nextMarks,
	stillFits,
	strokesOf,
} from "./fillBrush";
import {
	drawCutPixels,
	drawPixels,
	type FillFiles,
	fillFiles,
	NothingToFillFrom,
	stretched,
} from "./fillSelection";

const HEALED = "Healed";

// Long enough for the canvas to take its own hold on a new fill's image.
const HOLD_MS = 1000;

// Enough to compare two shapes.
const COMPARED_SIDE = 256;
// An object is looked for only inside a box, and the brush rarely reaches all of
// it, so the box gets this much room. With less, the second try finds some that
// the first mixes up with what's behind them.
const ROOMS = [0.3, 0.15];

/** The image layer `id` as it is by now, or undefined once deleted or hidden. */
export function latestImage(id: string): ImageLayer | undefined {
	const { document } = useStore.getState();
	return document ? visibleImageLayer(document, id) : undefined;
}

// Like `latestImage`, but without the selection Cut previews as the image's mask.
function latestSavedImage(id: string): ImageLayer | undefined {
	const document = selectAppDocument(useStore.getState());
	return document ? visibleImageLayer(document, id) : undefined;
}

export type FillQueue = ReturnType<typeof useFillQueue>;

/**
 * Always-mounted background queue for Fill strokes: a stroke still filling
 * when Fill closes lands afterwards, keeps Fill's busy spinner and banner
 * visible, and cleans up the object/hole-filler models once idle.
 */
export function useFillQueue(addImage: EditorHost["addImage"]) {
	const { applyBackgroundFill } = useStore((state) => state.actions);
	const [marks, setMarks] = useState<readonly FillMark[]>([]);
	const queueRef = useRef<readonly FillMark[]>(marks);
	const runningRef = useRef(false);
	const detectingRef = useRef(false);
	const openImageUriRef = useRef<string | null>(null);
	const [announcement, setAnnouncement] = useState<string | null>(null);
	const addImageRef = useRef(addImage);
	addImageRef.current = addImage;

	const updateQueue = (next: readonly FillMark[]) => {
		queueRef.current = next;
		setMarks(next);
	};

	const fillNext = async () => {
		const batch = nextMarks(queueRef.current);
		const imageId = batch[0].imageId;
		const dequeueBatch = () =>
			updateQueue(queueRef.current.filter((mark) => !batch.includes(mark)));
		const initialImage = latestSavedImage(imageId);
		if (!initialImage) return dequeueBatch();
		const brushedImage = brushedSelection(initialImage, batch);
		// Brushed over more of the same thing meanwhile, it's filled as one.
		const hasNewerBatchMarks = () =>
			nextMarks(queueRef.current).length > batch.length;
		detectingRef.current = true;
		const detectedMaskUri = await brushedObject(brushedImage, batch).finally(
			() => {
				detectingRef.current = false;
			},
		);
		if (hasNewerBatchMarks()) {
			if (detectedMaskUri) deleteTemporaryFile(detectedMaskUri);
			return;
		}
		let fillResult: FillFiles;
		try {
			fillResult = await withHoleFiller(
				(paint) =>
					fillFiles(
						isCutOut(initialImage) ? initialImage : null,
						detectedMaskUri
							? {
									...brushedImage,
									mask: detectedMaskUri,
									maskStrokes: strokesOf(batch),
								}
							: brushedImage,
						paint,
						(uri) => addImageRef.current(uri, false),
					),
				{ stayReady: openImageUriRef.current !== null },
			);
		} finally {
			if (detectedMaskUri) deleteTemporaryFile(detectedMaskUri);
		}
		if (hasNewerBatchMarks()) return;
		const { fill, mask } = fillResult;
		// Decoded first, so what it covers doesn't show again for a moment.
		const decodedHold = decodedImages.acquire(fill.uri);
		try {
			await decodedHold.decoded;
			const currentImage = latestSavedImage(imageId);
			if (currentImage && stillFits(initialImage, currentImage)) {
				applyBackgroundFill(imageId, fill, mask);
				// Only changed text is read out, so a repeat gets a trailing space.
				setAnnouncement((last) =>
					last === HEALED ? `${HEALED}\u00a0` : HEALED,
				);
			}
			dequeueBatch();
		} finally {
			setTimeout(decodedHold.release, HOLD_MS);
		}
	};

	const fillAll = async () => {
		if (runningRef.current) return;
		runningRef.current = true;
		try {
			while (queueRef.current.length > 0) await fillNext();
		} catch (error) {
			const gone = !latestSavedImage(queueRef.current[0]?.imageId ?? "");
			updateQueue([]);
			if (gone) return;
			if (error instanceof NothingToFillFrom) {
				showAlert(
					"Nothing to heal from",
					"Leave more of the photo around the brush area.",
				);
			} else {
				showAlert("Couldn't heal that", errorMessage(error));
			}
		} finally {
			runningRef.current = false;
			if (openImageUriRef.current) {
				prepareObjectSelection(openImageUriRef.current);
			} else {
				settleObjectSelection();
				closeHoleFiller();
			}
		}
	};

	// Called by the mounted Fill session to prime object selection while open
	// and release models cleanly when Fill unmounts (or switches image).
	const attachOpenImage = useCallback((uri: string | null) => {
		openImageUriRef.current = uri;
		if (uri === null) return undefined;
		if (!runningRef.current) prepareObjectSelection(uri);
		return () => {
			openImageUriRef.current = null;
			releaseObjectSelection({ inUse: detectingRef.current });
			if (!runningRef.current) closeHoleFiller();
		};
	}, []);

	const enqueue = (mark: FillMark) => {
		updateQueue([...queueRef.current, mark]);
		void fillAll();
	};

	const filling = marks.length > 0;
	const busyNotice: ToolBusy | null = filling
		? {
				message: "Healing…",
				detail: "First run may take a moment.",
				delayMs: 200,
			}
		: null;

	return {
		marks,
		filling,
		busyNotice,
		announcement,
		enqueue,
		attachOpenImage,
	};
}

/**
 * The object `marks` were brushed over, as a mask's file the caller deletes, or
 * null when there's none to be sure of. `brushed` is the image with a cut that
 * shows only the marks.
 */
async function brushedObject(
	brushed: ImageLayer,
	marks: readonly FillMark[],
): Promise<string | null> {
	const scale = COMPARED_SIDE / Math.max(brushed.width, brushed.height);
	const width = Math.max(1, Math.round(brushed.width * scale));
	const height = Math.max(1, Math.round(brushed.height * scale));
	const pixelsOf = async (image: SkImage) => {
		try {
			const small = stretched(image, { width, height });
			return await drawPixels(small, width, height);
		} finally {
			image.dispose();
		}
	};
	const brush = await drawCutPixels(brushed, { width, height });
	for (const room of ROOMS) {
		const box = brushedBox(brushed, marks, room);
		const found = await findBoxedObject(brushed.uri, box);
		if (!found) return null;
		let fits = false;
		try {
			fits = brushesObject(brush, await pixelsOf(await decodeImage(found)));
			if (fits) return found;
		} finally {
			if (!fits) deleteTemporaryFile(found);
		}
	}
	return null;
}
