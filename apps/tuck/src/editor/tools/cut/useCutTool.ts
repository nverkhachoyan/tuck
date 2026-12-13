import { useMemo, useRef, useState } from "react";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import { usePreference } from "@/platform/usePreference";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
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
import { cutOutSticker, saveSticker } from "../../savedStickers/saveSticker";
import { useRedactLook } from "../../shell/useRedactLook";
import { useStore } from "../../store";
import { selectSelectedLayer } from "../../store/selectors";
import type { ToolBusy, ToolEnv } from "../defineTool";
import { removedMask } from "./cutMask";
import { subjectMaskOf } from "./cutMaskOps";
import {
	type CutTapMode,
	cutCanvasTool,
	cutToolInUse,
	parseCutSettings,
	stepCutSize,
} from "./cutSettings";
import { fillSelection, NothingToFillFrom } from "./fillSelection";
import { useCutOut } from "./useCutOut";
import { useCutRedaction } from "./useCutRedaction";
import { useHeldTapMode } from "./useHeldTapMode";

export type CutController = ReturnType<typeof useCutTool>;

export type CutTray = "brush" | "apply";

// Nothing happens to a selection until an action is chosen, so closing Cut
// any other way leaves the image as it was.
export function useCutTool({
	open,
	image,
	documentSize,
	addImage,
	close,
	notify,
	startTool,
	hasTool,
}: Pick<
	ToolEnv,
	| "open"
	| "image"
	| "documentSize"
	| "addImage"
	| "close"
	| "notify"
	| "startTool"
	| "hasTool"
>) {
	const layer = image ?? undefined;
	const key = useStore((state) => state.key);
	// The image as it was when Cut opened.
	const before = useStore((state) => {
		const found =
			layer &&
			state.toolSession &&
			findLayer(state.toolSession.document, layer.id);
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
	const [applying, setApplying] = useState<
		"remove" | "fill" | "saveSticker" | "removeBg" | null
	>(null);
	const applyingNow = useRef(false);
	const [savedSticker, setSavedSticker] = useState<ImageLayer | null>(null);
	// A ref, so a mask found after Cut closes or moves to another image is
	// dropped.
	const layerId = useRef<string | null>(null);
	layerId.current = layer?.id ?? null;
	// Saved under Cut out's key, so its settings carry over.
	const [settings, change] = usePreference("cutOut", parseCutSettings);
	const heldMode = useHeldTapMode();
	const { effectFor } = useRedactLook();
	const keep = (uri: string) => addImage(uri, false);
	const latest = (id: string) => {
		const current = useStore.getState().document;
		return current ? visibleImageLayer(current, id) : undefined;
	};
	const cutOut = useCutOut({
		key,
		image: layer,
		picking: settings.tool === "tap",
		latest,
		keep,
		onMask: (id, mask, keepStrokes) => {
			if (layerId.current === id) setMask(id, mask, { keepStrokes });
		},
		onInvert: (id, mask) => {
			if (layerId.current === id) invertMask(id, mask);
		},
	});
	const redaction = useCutRedaction({
		keep,
		onRedact: (id, mask, rect) => {
			if (layerId.current !== id) return;
			cancelToolSession();
			addMaskedRedaction(id, mask, rect, effectFor(documentSize));
			notify("Selection redacted");
			close();
		},
	});
	const cut = layer && isCutOut(layer) ? layer : undefined;
	const selected =
		layer && !selectsNothing(layer, cutOut.emptyMask) ? layer : undefined;
	const selectedLayer = useStore(selectSelectedLayer);
	const shown =
		selectedLayer?.type === "image" && !selectedLayer.hidden
			? selectedLayer
			: undefined;
	const removal =
		before && selected ? removalOf(before, selected, cutOut.emptyMask) : null;
	const openedOnCut = before !== undefined && isCutOut(before);

	const runAction = async (
		action: "remove" | "fill" | "saveSticker" | "removeBg",
		failed: string,
		task: () => Promise<void>,
	) => {
		if (applyingNow.current) return;
		applyingNow.current = true;
		setApplying(action);
		try {
			await task();
		} catch (error) {
			showAlert(failed, errorMessage(error));
		} finally {
			applyingNow.current = false;
			setApplying(null);
		}
	};
	const newLayer = (selection: ImageLayer) => {
		const { mask, maskStrokes } = selection;
		cancelToolSession();
		addCutCopy(selection.id, { mask, maskStrokes });
		notify("Selection copied to a new layer");
		close();
	};
	// Adjust is named, not imported: tools don't import each other.
	const canAdjust = hasTool("adjust");
	const adjustSelection = (selection: ImageLayer) => {
		const { mask, maskStrokes } = selection;
		cancelToolSession();
		addCutCopy(selection.id, { mask, maskStrokes });
		const copy = selectSelectedLayer(useStore.getState());
		if (copy?.type !== "image" || copy.id === selection.id) {
			close();
			return;
		}
		// Adjust's session takes the copy in, so its Cancel takes both back.
		startTool("adjust", copy, { absorbsLastStep: true });
	};
	// What's behind a sticker or a cut-out is the canvas, not more of it.
	const canFill = layer?.opaque === true && canFillHoles();
	const restorePhoto = () => {
		if (layer) setMask(layer.id, null);
		commitToolSession();
		close();
		notify("Cutout restored to whole photo");
	};
	const keepOnly = () => {
		const { document, toolSession } = useStore.getState();
		const changed = document !== toolSession?.document;
		commitToolSession();
		close();
		if (changed && layer) {
			notify(openedOnCut ? "Cut updated" : "Kept only the selection", {
				label: "Refine",
				onPress: () => startTool("cut", layer),
			});
		}
	};
	const canCommit = selected !== undefined || (openedOnCut && !selected);
	const doneLabel = selected
		? "Keep only"
		: openedOnCut && !selected
			? "Restore photo"
			: null;
	const doneVariant: "primary" = "primary";
	const commit = () => {
		if (selected) {
			keepOnly();
		} else if (openedOnCut && !selected) {
			restorePhoto();
		} else {
			cancelToolSession();
			close();
		}
	};
	const remove = (from: ImageLayer | null, selection: ImageLayer) =>
		runAction("remove", "Couldn't remove the selection", async () => {
			const bytes = await removedMask(from, selection);
			const mask = await keep(writeTemporaryPng(bytes));
			if (layerId.current !== selection.id) return;
			cancelToolSession();
			setMask(selection.id, mask);
			notify("Selection removed");
			close();
		});
	const fill = (from: ImageLayer | null, selection: ImageLayer) =>
		runAction("fill", "Couldn't fill the selection", async () => {
			try {
				const { patch, box, mask } = await withHoleFiller((paint) =>
					fillSelection(from, selection, paint),
				);
				const uri = await keep(writeTemporaryPng(patch));
				const shown = mask && (await keep(writeTemporaryPng(mask)));
				if (layerId.current !== selection.id) return;
				cancelToolSession();
				addFill(selection.id, { uri, ...box }, shown);
				notify("Selection filled");
				close();
			} catch (error) {
				// Filling let go of what Tap read.
				if (layerId.current === selection.id && settings.tool === "tap") {
					prepareObjectSelection(selection.uri);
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
	const saveAsSticker = (selection: ImageLayer) =>
		runAction("saveSticker", "Couldn't save sticker", async () => {
			await saveSticker(await cutOutSticker(selection));
			setSavedSticker(selection);
			cutOut.announce("Saved as a sticker");
		});
	const removeBackground = (image: ImageLayer) =>
		runAction("removeBg", "Couldn't remove the background", async () => {
			let mask: string | null;
			try {
				mask = await subjectMaskOf(key, image.uri, keep);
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
			if (layerId.current !== image.id) return;
			cancelToolSession();
			const unchanged = useStore.getState().document;
			setMask(image.id, mask);
			close();
			// Already cut this way, there's nothing for Undo to take back.
			if (useStore.getState().document === unchanged) return;
			notify("Background removed", {
				label: "Refine",
				onPress: () => {
					const current = latest(image.id);
					if (current) startTool("cut", current);
				},
			});
		});
	const { pickSize } = cutOut;
	const activeApply = redaction.busy ? ("redact" as const) : applying;
	const busyNotice: ToolBusy | null =
		activeApply === "removeBg"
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
					: activeApply === "remove"
						? { message: "Removing selection…", delayMs: 200 }
						: activeApply === "fill"
							? {
									message: "Filling selection…",
									detail: "This can take a moment the first time.",
									delayMs: 200,
								}
							: activeApply === "redact"
								? { message: "Redacting selection…", delayMs: 200 }
								: activeApply === "saveSticker"
									? { message: "Saving sticker…", delayMs: 200 }
									: null;
	const tool = cutToolInUse(settings, cutOut.canFind);
	const cutLayerId = layer?.id;
	const canvasInput = useMemo(
		(): CanvasInput | null =>
			cutLayerId === undefined
				? null
				: {
						type: "tool",
						tool: cutCanvasTool(cutLayerId, settings, tool, documentSize),
					},
		[cutLayerId, settings, tool, documentSize],
	);

	return {
		open,
		layer,
		settings,
		change,
		tool,
		canvasInput,
		selected: {
			cutOut: selectedLayer?.type === "image" && isCutOut(selectedLayer),
			edit: shown && (() => startTool("cut", shown)),
			restore: selectedLayer && (() => setMask(selectedLayer.id, null)),
			removeFills: shown?.fills && (() => removeFills(shown.id)),
			removeBackground:
				shown && cutOut.canFind && hasTool("removeBg")
					? () => startTool("removeBg", shown)
					: undefined,
		},
		// A sub-tool with no size, like Tap, leaves the settings alone.
		stepSize: (step: 1 | -1) => {
			const next = stepCutSize(settings, tool, step);
			if (next !== settings) change(next);
		},
		setTapMode: (tapMode: CutTapMode) => change({ ...settings, tapMode }),
		news: cutOut.news,
		finding: cutOut.finding,
		inverting: cutOut.inverting,
		findAll:
			cutOut.canFind && layer ? () => void cutOut.findAll(layer) : undefined,
		resize:
			layer && pickSize && layer.mask === pickSize.mask
				? {
						index: pickSize.index,
						count: pickSize.count,
						step: (step: 1 | -1) => void cutOut.resize(layer, step),
					}
				: undefined,
		invert: cut ? () => void cutOut.invert(cut) : undefined,
		// Each is undefined where it can't be done. Only Remove BG and Remove fills
		// need no selection.
		apply: {
			newLayer: selected ? () => newLayer(selected) : undefined,
			adjust:
				selected && canAdjust ? () => adjustSelection(selected) : undefined,
			remove: removal
				? () => void remove(removal.from, removal.selection)
				: undefined,
			fill:
				removal && canFill
					? () => void fill(removal.from, removal.selection)
					: undefined,
			redact: selected ? () => void redaction.redact(selected) : undefined,
			saveSticker: selected ? () => void saveAsSticker(selected) : undefined,
			removeBg:
				layer && cutOut.canFind
					? () => void removeBackground(layer)
					: undefined,
			removeFills: layer?.fills ? () => removeLayerFills(layer.id) : undefined,
		},
		canAdjust,
		canFill,
		applying: activeApply,
		busyNotice,
		stickerSaved:
			selected !== undefined &&
			savedSticker?.id === selected.id &&
			savedSticker.mask === selected.mask &&
			savedSticker.maskStrokes === selected.maskStrokes,
		tray,
		showInTray,
		reset: selected ? () => void cutOut.clear(selected, true) : undefined,
		// This render doesn't show `image` yet. One that isn't cut starts with
		// nothing selected, where Undo stops.
		start: (image: ImageLayer) => {
			if (isCutOut(image)) return;
			layerId.current = image.id;
			void cutOut.clear(image, false).then((cleared) => {
				if (cleared && layerId.current === image.id) startToolSessionHere();
			});
		},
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
					if (stroke.brush.type === "pen" && layer && !cut && empty) {
						setMask(layer.id, empty);
					}
					paintMask(stroke.layerId, { ...stroke.brush, points: stroke.points });
					break;
				}
				case "pickSubject": {
					if (!layer) break;
					const prompt =
						"rect" in stroke
							? box(imageRectAt(layer, stroke.rect))
							: point(imagePointAt(layer, stroke.point));
					const mode = heldMode.current ?? settings.tapMode;
					if (prompt) void cutOut.pick(layer, prompt, mode === "add");
					break;
				}
			}
		},
	};
}

const point = (at: ImagePoint | null) => at && { point: at };
const box = (rect: ImageBox | null) => rect && { box: rect };
