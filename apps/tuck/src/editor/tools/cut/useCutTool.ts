import { useEffect, useMemo, useRef, useState } from "react";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import { usePreference } from "@/platform/usePreference";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import { layerBounds } from "../../canvas/selection/layerBounds";
import {
	canFillHoles,
	type ImageBox,
	type ImagePoint,
	isSubjectModelDownloading,
	prepareObjectSelection,
	withHoleFiller,
} from "../../detection/subjectDetection";
import { findLayer } from "../../document/document";
import { visibleImageLayer } from "../../document/framing";
import type { ImageLayer } from "../../layers/image/image";
import {
	imagePointAt,
	imageRectAt,
	isCutOut,
	removalOf,
	selectsNothing,
} from "../../layers/image/mask";
import { drawSticker, saveSticker } from "../../savedStickers/saveSticker";
import { useRedactLook } from "../../shell/useRedactLook";
import { useStore } from "../../store";
import { selectSelectedLayer } from "../../store/selectors";
import type { ToolBusy, ToolEnv } from "../toolEnv";
import { removedMask } from "./cutMask";
import { subjectMaskOf } from "./cutMaskOps";
import {
	type CutTapMode,
	cutCanvasTool,
	cutToolInUse,
	parseCutSettings,
	stepCutSize,
} from "./cutSettings";
import { fillFiles, NothingToFillFrom } from "./fillSelection";
import { useCutOut } from "./useCutOut";
import { useCutRedaction } from "./useCutRedaction";
import { useHeldTapMode } from "./useHeldTapMode";

export type CutController = ReturnType<typeof useCutTool>;

export type CutTray = "brush" | "apply";

// Nothing happens to a selection until an action is chosen, so closing Cut
// any other way leaves the image as it was.
export function useCutTool({
	image,
	documentSize,
	addImage,
	close,
	notify,
	startToolOnImage,
}: Pick<
	ToolEnv,
	| "image"
	| "documentSize"
	| "addImage"
	| "close"
	| "notify"
	| "startToolOnImage"
>) {
	const targetImage = image ?? undefined;
	const key = useStore((state) => state.key);
	// The image as it was when Cut opened.
	const initialImage = useStore((state) => {
		const found =
			targetImage &&
			state.toolSession &&
			findLayer(state.toolSession.document, targetImage.id);
		return found?.type === "image" ? found : undefined;
	});
	const {
		setMask,
		invertMask,
		cancelToolSession,
		commitToolSession,
		startToolSessionHere,
		addMaskedRedaction,
		addCutCopy,
		addFill,
		removeFills,
		paintMask,
	} = useStore((state) => state.actions);
	const [tray, showInTray] = useState<CutTray>("brush");
	const [applyingAction, setApplyingAction] = useState<
		"remove" | "fill" | "saveSticker" | "removeBg" | null
	>(null);
	const isApplyingRef = useRef(false);
	const [savedSticker, setSavedSticker] = useState<ImageLayer | null>(null);
	// A ref, so a mask found after Cut unmounts or moves to another image is
	// dropped.
	const activeLayerIdRef = useRef<string | null>(targetImage?.id ?? null);
	activeLayerIdRef.current = targetImage?.id ?? null;
	useEffect(
		() => () => {
			activeLayerIdRef.current = null;
		},
		[],
	);
	// Saved under Cut out's key, so its settings carry over.
	const [settings, change] = usePreference("cutOut", parseCutSettings);
	const heldMode = useHeldTapMode();
	const { effectFor } = useRedactLook();
	const storeImage = (uri: string) => addImage(uri, false);
	const getCurrentImage = (id: string) => {
		const current = useStore.getState().document;
		return current ? visibleImageLayer(current, id) : undefined;
	};
	const cutOut = useCutOut({
		key,
		image: targetImage,
		picking: settings.tool === "tap",
		getCurrentImage,
		storeImage,
		onMask: (id, mask, keepStrokes) => {
			if (activeLayerIdRef.current === id) setMask(id, mask, { keepStrokes });
		},
		onInvert: (id, mask) => {
			if (activeLayerIdRef.current === id) invertMask(id, mask);
		},
	});
	const redaction = useCutRedaction({
		storeImage,
		onRedact: (id, mask, rect) => {
			if (activeLayerIdRef.current !== id) return;
			cancelToolSession();
			addMaskedRedaction(id, mask, rect, effectFor(documentSize));
			notify("Selection redacted");
			close();
		},
	});
	const cutoutImage =
		targetImage && isCutOut(targetImage) ? targetImage : undefined;
	const imageWithSelection =
		targetImage && !selectsNothing(targetImage, cutOut.emptyMask)
			? targetImage
			: undefined;
	const removalTarget =
		initialImage && imageWithSelection
			? removalOf(initialImage, imageWithSelection, cutOut.emptyMask)
			: null;
	const openedOnCutout = initialImage !== undefined && isCutOut(initialImage);

	// An uncut photo starts with nothing selected, where Undo stops. Runs after
	// `useToolSession` (called before `useCutTool` in `CutToolSession`) so Cancel
	// can take the cleared mask back.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once when this Cut session mounts.
	useEffect(() => {
		if (!targetImage || isCutOut(targetImage)) return;
		const id = targetImage.id;
		void cutOut.clear(targetImage, false).then((cleared) => {
			if (cleared && activeLayerIdRef.current === id) startToolSessionHere();
		});
	}, []);

	const runAction = async (
		action: "remove" | "fill" | "saveSticker" | "removeBg",
		failed: string,
		task: () => Promise<void>,
	) => {
		if (isApplyingRef.current) return;
		isApplyingRef.current = true;
		setApplyingAction(action);
		try {
			await task();
		} catch (error) {
			showAlert(failed, errorMessage(error));
		} finally {
			isApplyingRef.current = false;
			setApplyingAction(null);
		}
	};
	const copySelectionToNewLayer = (selectionImage: ImageLayer) => {
		const { mask, maskStrokes } = selectionImage;
		cancelToolSession();
		addCutCopy(selectionImage.id, { mask, maskStrokes });
		notify("Selection copied to a new layer");
		close();
	};
	const canAdjust = true;
	const adjustSelection = (selectionImage: ImageLayer) => {
		const { mask, maskStrokes } = selectionImage;
		cancelToolSession();
		addCutCopy(selectionImage.id, { mask, maskStrokes });
		const copy = selectSelectedLayer(useStore.getState());
		if (copy?.type !== "image" || copy.id === selectionImage.id) {
			close();
			return;
		}
		// Adjust's session takes the copy in, so its Cancel takes both back.
		startToolOnImage("adjust", copy, { absorbsLastStep: true });
	};
	// What's behind a sticker or a cut-out is the canvas, not more of it.
	const canFill = targetImage?.opaque === true && canFillHoles();
	const restorePhoto = () => {
		if (targetImage) setMask(targetImage.id, null);
		commitToolSession();
		close();
		notify("Cutout restored to whole photo");
	};
	const keepOnly = () => {
		const { document, toolSession } = useStore.getState();
		const changed = document !== toolSession?.document;
		commitToolSession();
		close();
		if (changed && targetImage) {
			notify(openedOnCutout ? "Cut updated" : "Kept only the selection", {
				label: "Refine",
				onPress: () => startToolOnImage("cut", targetImage),
			});
		}
	};
	const canCommit =
		imageWithSelection !== undefined || (openedOnCutout && !imageWithSelection);
	const doneLabel = imageWithSelection
		? "Keep only"
		: openedOnCutout && !imageWithSelection
			? "Restore photo"
			: null;
	const doneVariant: "primary" = "primary";
	const commit = () => {
		if (imageWithSelection) {
			keepOnly();
		} else if (openedOnCutout && !imageWithSelection) {
			restorePhoto();
		} else {
			cancelToolSession();
			close();
		}
	};
	const remove = (baseCutout: ImageLayer | null, selectionImage: ImageLayer) =>
		runAction("remove", "Couldn't remove the selection", async () => {
			const bytes = await removedMask(baseCutout, selectionImage);
			const mask = await storeImage(writeTemporaryPng(bytes));
			if (activeLayerIdRef.current !== selectionImage.id) return;
			cancelToolSession();
			setMask(selectionImage.id, mask);
			notify("Selection removed");
			close();
		});
	const fill = (baseCutout: ImageLayer | null, selectionImage: ImageLayer) =>
		runAction("fill", "Couldn't fill the selection", async () => {
			try {
				const { fill, mask } = await withHoleFiller((paint) =>
					fillFiles(baseCutout, selectionImage, paint, storeImage),
				);
				if (activeLayerIdRef.current !== selectionImage.id) return;
				cancelToolSession();
				addFill(selectionImage.id, fill, mask);
				notify("Selection filled");
				close();
			} catch (error) {
				// Filling let go of what Tap read.
				if (
					activeLayerIdRef.current === selectionImage.id &&
					settings.tool === "tap"
				) {
					prepareObjectSelection(selectionImage.uri);
				}
				if (!(error instanceof NothingToFillFrom)) throw error;
				showAlert(
					"Nothing to fill from",
					"Leave more of the photo unselected, so there's something to fill from.",
				);
			}
		});
	const removeLayerFills = (id: string) => {
		cancelToolSession();
		removeFills(id);
		notify("Fills removed");
		close();
	};
	const saveAsSticker = (selectionImage: ImageLayer) =>
		runAction("saveSticker", "Couldn't add to stickers", async () => {
			await saveSticker(await drawSticker([selectionImage], layerBounds));
			setSavedSticker(selectionImage);
			cutOut.announce("Added to your stickers");
		});
	const removeBackground = (target: ImageLayer) =>
		runAction("removeBg", "Couldn't remove the background", async () => {
			let mask: string | null;
			try {
				mask = await subjectMaskOf(key, target.uri, storeImage);
			} catch (error) {
				if (!isSubjectModelDownloading(error)) throw error;
				showAlert(
					"Couldn't remove the background",
					"Remove BG is still downloading. Try again in a moment.",
				);
				return;
			}
			if (mask === null) {
				showAlert(
					"Nothing to remove",
					"There's no clear subject in front of the background.",
				);
				return;
			}
			if (activeLayerIdRef.current !== target.id) return;
			cancelToolSession();
			const documentBeforeSetMask = useStore.getState().document;
			setMask(target.id, mask);
			close();
			// Already cut this way, there's nothing for Undo to take back.
			if (useStore.getState().document === documentBeforeSetMask) return;
			notify("Background removed", {
				label: "Refine",
				onPress: () => {
					const current = getCurrentImage(target.id);
					if (current) startToolOnImage("cut", current);
				},
			});
		});
	const { pickSize } = cutOut;
	const activeAction = redaction.busy ? ("redact" as const) : applyingAction;
	const busyNotice: ToolBusy | null =
		activeAction === "removeBg"
			? {
					message: "Removing background…",
					detail: "This can take a moment the first time.",
				}
			: cutOut.detecting === "all"
				? {
						message: "Finding subjects…",
						detail: "This can take a moment the first time.",
					}
				: cutOut.detecting === "one"
					? {
							message: "Finding object…",
							detail: "This can take a moment the first time.",
							delayMs: 200,
						}
					: activeAction === "remove"
						? { message: "Removing selection…", delayMs: 200 }
						: activeAction === "fill"
							? {
									message: "Filling selection…",
									detail: "This can take a moment the first time.",
									delayMs: 200,
								}
							: activeAction === "redact"
								? { message: "Redacting selection…", delayMs: 200 }
								: activeAction === "saveSticker"
									? { message: "Saving sticker…", delayMs: 200 }
									: null;
	const tool = cutToolInUse(settings, cutOut.canFind);
	const targetImageId = targetImage?.id;
	const canvasInput = useMemo(
		(): CanvasInput | null =>
			targetImageId === undefined
				? null
				: {
						type: "tool",
						tool: cutCanvasTool(targetImageId, settings, tool, documentSize),
					},
		[targetImageId, settings, tool, documentSize],
	);

	return {
		settings,
		change,
		tool,
		canvasInput,
		// A sub-tool with no size, like Tap, leaves the settings alone.
		stepSize: (step: 1 | -1) => {
			const next = stepCutSize(settings, tool, step);
			if (next !== settings) change(next);
		},
		setTapMode: (tapMode: CutTapMode) => change({ ...settings, tapMode }),
		announcement: cutOut.announcement,
		finding: cutOut.finding,
		inverting: cutOut.inverting,
		findAll:
			cutOut.canFind && targetImage
				? () => void cutOut.findAll(targetImage)
				: undefined,
		resize:
			targetImage && pickSize && targetImage.mask === pickSize.mask
				? {
						index: pickSize.index,
						count: pickSize.count,
						step: (step: 1 | -1) => void cutOut.resize(targetImage, step),
					}
				: undefined,
		invert: cutoutImage ? () => void cutOut.invert(cutoutImage) : undefined,
		// Each is undefined where it can't be done. Only Remove BG and Remove fills
		// need no selection.
		apply: {
			newLayer: imageWithSelection
				? () => copySelectionToNewLayer(imageWithSelection)
				: undefined,
			adjust:
				imageWithSelection && canAdjust
					? () => adjustSelection(imageWithSelection)
					: undefined,
			remove: removalTarget
				? () => void remove(removalTarget.from, removalTarget.selection)
				: undefined,
			fill:
				removalTarget && canFill
					? () => void fill(removalTarget.from, removalTarget.selection)
					: undefined,
			redact: imageWithSelection
				? () => void redaction.redact(imageWithSelection)
				: undefined,
			saveSticker: imageWithSelection
				? () => void saveAsSticker(imageWithSelection)
				: undefined,
			removeBg:
				targetImage && cutOut.canFind
					? () => void removeBackground(targetImage)
					: undefined,
			removeFills: targetImage?.fills
				? () => removeLayerFills(targetImage.id)
				: undefined,
		},
		canAdjust,
		canFill,
		applying: activeAction,
		busyNotice,
		stickerSaved:
			imageWithSelection !== undefined &&
			savedSticker?.id === imageWithSelection.id &&
			savedSticker.mask === imageWithSelection.mask &&
			savedSticker.maskStrokes === imageWithSelection.maskStrokes,
		tray,
		showInTray,
		reset: imageWithSelection
			? () => void cutOut.clear(imageWithSelection, true)
			: undefined,
		canCommit,
		doneLabel,
		doneVariant,
		commit,
		finishStroke: (stroke: ToolStroke) => {
			switch (stroke.type) {
				case "cutBrush": {
					// Undone back past the empty selection, an image paints one
					// first, since a pen adds only to a cut.
					const empty = cutOut.emptyMask;
					if (
						stroke.brush.type === "pen" &&
						targetImage &&
						!cutoutImage &&
						empty
					) {
						setMask(targetImage.id, empty);
					}
					paintMask(stroke.layerId, { ...stroke.brush, points: stroke.points });
					break;
				}
				case "pickSubject": {
					if (!targetImage) break;
					const prompt =
						"rect" in stroke
							? box(imageRectAt(targetImage, stroke.rect))
							: point(imagePointAt(targetImage, stroke.point));
					const mode = heldMode.current ?? settings.tapMode;
					if (prompt) void cutOut.pick(targetImage, prompt, mode === "add");
					break;
				}
			}
		},
	};
}

const point = (at: ImagePoint | null) => at && { point: at };
const box = (rect: ImageBox | null) => rect && { box: rect };
