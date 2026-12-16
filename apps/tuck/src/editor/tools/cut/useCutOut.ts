import { useEffect, useRef, useState } from "react";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import {
	findObjectMasks,
	isCutOutAvailable,
	isSubjectModelDownloading,
	type ObjectPrompt,
	prepareObjectSelection,
	promptCenter,
	releaseObjectSelection,
} from "../../detection/subjectDetection";
import type { ImageLayer } from "../../layers/image/image";
import { isCutOut } from "../../layers/image/mask";
import { combineMasks, invertedMask } from "./cutMask";
import {
	type CutPick,
	disposePick,
	keepPickedMask,
	subjectMaskOf,
	withMask,
} from "./cutMaskOps";
import { createPickSlots, nextMask, picksAgain } from "./pickGrowth";

type PickSize = { mask: string; index: number; count: number };

// While Cut is open, the selection is the image's mask. One that selects nothing
// is a black pixel stretched over the image (`emptyMask`).
export function useCutOut({
	key,
	image,
	picking,
	getCurrentImage,
	storeImage,
	onMask,
	onInvert,
}: {
	key: string | null;
	image: ImageLayer | undefined;
	picking: boolean;
	// The image as it is by now, which may have changed while a mask was found.
	getCurrentImage: (layerId: string) => ImageLayer | undefined;
	// Puts a new mask's file where the document can use it.
	storeImage: (uri: string) => Promise<string>;
	onMask: (layerId: string, mask: string, keepStrokes: boolean) => void;
	onInvert: (layerId: string, mask: string) => void;
}) {
	const [finding, setFinding] = useState<"all" | "one" | null>(null);
	// Like `finding`, but only while detection runs: growing the last pick is
	// instant.
	const [detecting, setDetecting] = useState<"all" | "one" | null>(null);
	const [inverting, setInverting] = useState(false);
	const [announcement, setAnnouncement] = useState<string | null>(null);
	const [pickSize, setPickSize] = useState<PickSize | null>(null);
	const [emptyMask, setEmptyMask] = useState<{
		key: string | null;
		uri: string;
	} | null>(null);
	const busy = useRef(false);
	// The mask that selects nothing, made once per session.
	const emptyMaskCacheRef = useRef({
		key,
		empty: null as Promise<string> | null,
	});
	if (emptyMaskCacheRef.current.key !== key) {
		emptyMaskCacheRef.current = { key, empty: null };
	}
	const lastPick = useRef<CutPick | null>(null);
	const forgetPick = () => {
		disposePick(lastPick.current);
		lastPick.current = null;
		setPickSize(null);
	};

	const uri = image?.uri;
	const activeUri = useRef<string | undefined>(uri);
	activeUri.current = uri;
	useEffect(() => {
		if (uri !== undefined && picking) prepareObjectSelection(uri);
	}, [uri, picking]);
	// Put down, or moved to another image, Cut lets go of what it read.
	useEffect(() => {
		if (uri === undefined) return;
		return () => {
			activeUri.current = undefined;
			disposePick(lastPick.current);
			lastPick.current = null;
			releaseObjectSelection();
		};
	}, [uri]);

	const keepEmptyMask = () => {
		const session = emptyMaskCacheRef.current;
		if (!session.empty) {
			const made = invertedMask(undefined)
				.then((bytes) => storeImage(writeTemporaryPng(bytes)))
				.then((uri) => {
					setEmptyMask({ key: session.key, uri });
					return uri;
				});
			// A failed write is tried again next time.
			made.catch(() => {
				if (session.empty === made) session.empty = null;
			});
			session.empty = made;
		}
		return session.empty;
	};

	// Resolves whether `task` ran to the end. Only one runs at a time.
	const runExclusive = async (
		kind: "all" | "one" | null,
		task: () => Promise<void>,
	) => {
		if (busy.current) return false;
		busy.current = true;
		setFinding(kind);
		try {
			await task();
			return true;
		} catch (error) {
			setAnnouncement(null);
			showAlert(
				"Couldn't select that",
				isSubjectModelDownloading(error)
					? "Cut is still downloading. Try again in a moment."
					: errorMessage(error),
			);
			return false;
		} finally {
			busy.current = false;
			setFinding(null);
			setDetecting(null);
		}
	};

	const findAll = (layer: ImageLayer) =>
		runExclusive("all", async () => {
			setAnnouncement(null);
			setDetecting("all");
			const subject = await subjectMaskOf(key, layer.uri, storeImage);
			if (subject === null) {
				setAnnouncement(null);
				showAlert(
					"Nothing to select",
					"There's no clear subject in front of the background.",
				);
				return;
			}
			const current = getCurrentImage(layer.id);
			if (!current) return;
			const empty =
				emptyMaskCacheRef.current.empty &&
				(await emptyMaskCacheRef.current.empty);
			const base = current.mask;
			const storedMaskUri =
				base === undefined || base === empty
					? subject
					: await storeImage(
							writeTemporaryPng(
								await withMask(base, (mask) =>
									withMask(subject, (detected) =>
										combineMasks(mask, detected, "add"),
									),
								),
							),
						);
			// Cut another way meanwhile, the subjects no longer fit.
			if (getCurrentImage(layer.id)?.mask !== base) return;
			forgetPick();
			onMask(layer.id, storedMaskUri, true);
			setAnnouncement("Subjects selected");
		});

	// A pick `grown` from the last one shares its masks, so it never frees them.
	const applyPick = async (
		current: ImageLayer,
		next: CutPick,
		grown: boolean,
	) => {
		const isOvertaken = () =>
			activeUri.current !== current.uri ||
			getCurrentImage(current.id)?.mask !== current.mask;
		let storedMaskUri: string;
		try {
			if (isOvertaken()) throw new PickOvertaken();
			storedMaskUri = await keepPickedMask(next, storeImage);
			// Cut another way meanwhile, the pick no longer fits.
			if (isOvertaken()) {
				throw new PickOvertaken();
			}
		} catch (error) {
			if (!grown) disposePick(next);
			if (error instanceof PickOvertaken) return;
			throw error;
		}
		onMask(current.id, storedMaskUri, true);
		lastPick.current = { ...next, mask: storedMaskUri };
		setPickSize(
			next.masks.length > 1
				? { mask: storedMaskUri, index: next.index, count: next.masks.length }
				: null,
		);
	};

	const pick = (layer: ImageLayer, prompt: ObjectPrompt, add: boolean) =>
		runExclusive("one", async () => {
			const current = getCurrentImage(layer.id);
			if (!current) return;
			const at = promptCenter(prompt);
			const last = lastPick.current;
			if (last && last.masks.length > 1 && picksAgain(last, current, at)) {
				const index = nextMask(last.index, last.masks.length);
				await applyPick(current, { ...last, index }, true);
				setAnnouncement(
					index === 0
						? "Selection back to the smallest part"
						: "Selection grown",
				);
				return;
			}
			forgetPick();
			setAnnouncement(null);
			setDetecting("one");
			const empty =
				emptyMaskCacheRef.current.empty &&
				(await emptyMaskCacheRef.current.empty);
			const replacesEmpty =
				add && (current.mask === undefined || current.mask === empty);
			const next = await newPick(current, prompt, add, replacesEmpty);
			if (!next) {
				setAnnouncement(null);
				showAlert(
					"Nothing to select",
					"point" in prompt
						? "There's no clear subject where you tapped. Try the middle of it, or paint the selection with Paint in and Paint out."
						: "There's no clear subject in that box. Try a box closer around it, or paint the selection with Paint in and Paint out.",
				);
				return;
			}
			await applyPick(current, next, false);
			setAnnouncement(
				add ? "Added to the selection" : "Taken out of the selection",
			);
		});

	const resize = (layer: ImageLayer, step: 1 | -1) =>
		runExclusive("one", async () => {
			const current = getCurrentImage(layer.id);
			const last = lastPick.current;
			if (!current || !last || current.mask !== last.mask) return;
			const index = last.index + step;
			if (index < 0 || index >= last.masks.length) return;
			await applyPick(current, { ...last, index }, true);
			setAnnouncement(step > 0 ? "Selection grown" : "Selection shrunk");
		});

	const clear = (layer: ImageLayer, announce: boolean) =>
		runExclusive(null, async () => {
			const empty = await keepEmptyMask();
			forgetPick();
			onMask(layer.id, empty, false);
			setAnnouncement(announce ? "Selection cleared" : null);
		});

	const invert = async (layer: ImageLayer) => {
		const current = getCurrentImage(layer.id);
		if (!current || !isCutOut(current) || busy.current) return;
		busy.current = true;
		setInverting(true);
		try {
			const bytes =
				current.mask === undefined
					? await invertedMask(undefined)
					: await withMask(current.mask, invertedMask);
			const storedMaskUri = await storeImage(writeTemporaryPng(bytes));
			// Cut another way meanwhile, the inverse no longer fits.
			const now = getCurrentImage(layer.id);
			if (
				now?.mask !== current.mask ||
				now?.maskStrokes !== current.maskStrokes
			) {
				return;
			}
			forgetPick();
			onInvert(layer.id, storedMaskUri);
			setAnnouncement("Selection inverted");
		} catch (error) {
			setAnnouncement(null);
			showAlert("Couldn't invert the selection", errorMessage(error));
		} finally {
			busy.current = false;
			setInverting(false);
		}
	};

	return {
		canFind: isCutOutAvailable(),
		finding,
		detecting,
		inverting,
		announcement,
		announce: setAnnouncement,
		emptyMask: emptyMask?.key === key ? emptyMask.uri : null,
		pickSize,
		keepEmptyMask,
		findAll,
		pick,
		resize,
		clear,
		invert,
	};
}

class PickOvertaken extends Error {}

async function newPick(
	image: ImageLayer,
	prompt: ObjectPrompt,
	add: boolean,
	replacesEmpty: boolean,
): Promise<CutPick | null> {
	const objects = await findObjectMasks(image.uri, prompt);
	if (objects.masks.length === 0) return null;
	return {
		layerId: image.id,
		at: promptCenter(prompt),
		mask: "",
		masks: createPickSlots(objects.masks.map(({ uri }) => uri)),
		index: objects.likeliest,
		base: image.mask,
		add,
		replacesEmpty,
	};
}
