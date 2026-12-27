import { useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { ImageFormat } from "react-native-skia";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import { usePreference } from "@/platform/usePreference";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import { layerBounds } from "../../canvas/selection/layerBounds";
import { useRedactLook } from "../../controls/redactLook";
import {
	canFillHoles,
	type ImageBox,
	type ImagePoint,
	prepareObjectSelection,
	withHoleFiller,
} from "../../detection/subjectDetection";
import { findLayer } from "../../document/document";
import type { ImageLayer } from "../../layers/image/image";
import {
	imagePointAt,
	imageRectAt,
	isCutOut,
	removalOf,
	selectsNothing,
} from "../../layers/image/mask";
import { boxFeatureSize } from "../../layers/redaction/redaction";
import { renderCutShape } from "../../render/renderDocument";
import { drawSticker, saveSticker } from "../../savedStickers/saveSticker";
import { useStore } from "../../store";
import { selectSelectedLayer } from "../../store/selectors";
import { fillFiles, NothingToFillFrom } from "../fill/fillSelection";
import { latestImage } from "../fill/useFillQueue";
import type { ToolBusy, ToolEnv } from "../toolEnv";
import { removedMask } from "./cutMask";
import {
	type CutTapMode,
	cutCanvasTool,
	cutToolInUse,
	parseCutSettings,
	stepCutSize,
} from "./cutSettings";
import { REMOVING_BACKGROUND, removeBackground } from "./subjectMask";
import { useCutOut } from "./useCutOut";

export type CutController = ReturnType<typeof useCutTool>;

export type CutTray = "brush" | "apply";

// The apply actions that take a while, one at a time.
type CutAction = "remove" | "fill" | "redact" | "saveSticker" | "removeBg";

const DETECTING_NOTICES: Record<"all" | "one", ToolBusy> = {
	all: {
		message: "Finding subjects…",
		detail: "First run may take a moment.",
	},
	one: {
		message: "Finding object…",
		detail: "First run may take a moment.",
		delayMs: 200,
	},
};

const APPLYING_NOTICES: Record<Exclude<CutAction, "removeBg">, ToolBusy> = {
	remove: { message: "Removing selection…", delayMs: 200 },
	fill: {
		message: "Healing selection…",
		detail: "First run may take a moment.",
		delayMs: 200,
	},
	redact: { message: "Redacting selection…", delayMs: 200 },
	saveSticker: { message: "Saving sticker…", delayMs: 200 },
};

// A redaction's mask is stretched over what it covers, so it needn't have
// every pixel of a large photo: soft edges hide the difference.
const REDACTION_MASK_MAX_SIDE = 2048;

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
	const [applyingAction, setApplyingAction] = useState<CutAction | null>(null);
	const isApplyingRef = useRef(false);
	const [savedSticker, setSavedSticker] = useState<ImageLayer | null>(null);
	// A ref, so a mask found after Cut unmounts or moves to another image is
	// dropped.
	const activeLayerIdRef = useRef<string | null>(targetImage?.id ?? null);
	activeLayerIdRef.current = targetImage?.id ?? null;
	const keptRef = useRef(false);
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
	const cutOut = useCutOut({
		key,
		image: targetImage,
		picking: settings.tool === "tap",
		getCurrentImage: latestImage,
		storeImage,
		onMask: (id, mask, keepStrokes) => {
			if (activeLayerIdRef.current === id) setMask(id, mask, { keepStrokes });
		},
		onInvert: (id, mask) => {
			if (activeLayerIdRef.current === id) invertMask(id, mask);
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

	// An uncut photo starts with nothing selected, where Undo stops. This runs
	// after `useToolSession`, which `ToolSession` calls first, so Cancel can take
	// the cleared mask back.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once when this Cut session mounts.
	useEffect(() => {
		if (!targetImage || isCutOut(targetImage)) return;
		const id = targetImage.id;
		void cutOut.clear(targetImage, false).then((cleared) => {
			if (cleared && activeLayerIdRef.current === id) startToolSessionHere();
		});
	}, []);

	const runAction = async (
		action: CutAction,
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
		keptRef.current = true;
		const { document, toolSession } = useStore.getState();
		const changed = document !== toolSession?.opened;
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
		runAction("fill", "Couldn't heal the selection", async () => {
			try {
				const { fill, mask } = await withHoleFiller((paint) =>
					fillFiles(baseCutout, selectionImage, paint, storeImage),
				);
				if (activeLayerIdRef.current !== selectionImage.id) return;
				cancelToolSession();
				addFill(selectionImage.id, fill, mask);
				notify("Selection healed");
				close();
			} catch (error) {
				// Healing let go of what Tap read.
				if (
					activeLayerIdRef.current === selectionImage.id &&
					settings.tool === "tap"
				) {
					prepareObjectSelection(selectionImage.uri);
				}
				if (!(error instanceof NothingToFillFrom)) throw error;
				showAlert(
					"Nothing to heal from",
					"Leave more of the photo unselected to sample from.",
				);
			}
		});
	const redact = (selectionImage: ImageLayer) =>
		runAction("redact", "Couldn't redact the selection", async () => {
			const { image: shape, rect } = await renderCutShape(
				selectionImage,
				REDACTION_MASK_MAX_SIDE,
			);
			let bytes: Uint8Array;
			try {
				bytes = await shape.encodeToBytes(ImageFormat.PNG);
			} finally {
				shape.dispose();
			}
			const mask = await storeImage(writeTemporaryPng(bytes));
			if (activeLayerIdRef.current !== selectionImage.id) return;
			cancelToolSession();
			addMaskedRedaction(
				selectionImage.id,
				mask,
				rect,
				effectFor(
					documentSize,
					boxFeatureSize(rect.width, rect.height, selectionImage.transform),
				),
			);
			notify("Selection redacted");
			close();
		});
	const removeLayerFills = (id: string) => {
		cancelToolSession();
		removeFills(id);
		notify("Heals removed");
		close();
	};
	const saveAsSticker = (selectionImage: ImageLayer) =>
		runAction("saveSticker", "Couldn't add to stickers", async () => {
			await saveSticker(await drawSticker([selectionImage], layerBounds));
			setSavedSticker(selectionImage);
			cutOut.announce("Added to your stickers");
		});
	const removeBg = (target: ImageLayer) =>
		runAction("removeBg", "Couldn't remove the background", () =>
			removeBackground(target, {
				addImage,
				notify,
				startToolOnImage,
				readyForMask: () => {
					if (activeLayerIdRef.current !== target.id) return false;
					cancelToolSession();
					close();
					return true;
				},
			}),
		);
	const { pickSize, detecting } = cutOut;
	const busyNotice: ToolBusy | null =
		applyingAction === "removeBg"
			? REMOVING_BACKGROUND
			: detecting
				? DETECTING_NOTICES[detecting]
				: applyingAction && APPLYING_NOTICES[applyingAction];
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
				? () => void redact(imageWithSelection)
				: undefined,
			saveSticker: imageWithSelection
				? () => void saveAsSticker(imageWithSelection)
				: undefined,
			removeBg:
				targetImage && cutOut.canFind
					? () => void removeBg(targetImage)
					: undefined,
			removeFills: targetImage?.fills
				? () => removeLayerFills(targetImage.id)
				: undefined,
		},
		canAdjust,
		canFill,
		applying: applyingAction,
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
			// One that lands after Cut's preview was dropped would cut the photo itself.
			if (activeLayerIdRef.current === null && !keptRef.current) return;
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

// On web, taps add while Shift is held and subtract while Alt is. Null otherwise,
// and once the window loses focus.
function useHeldTapMode() {
	const held = useRef<CutTapMode | null>(null);
	useEffect(() => {
		// Native has a `window`, but no events on it.
		if (Platform.OS !== "web") return;
		const read = (event: KeyboardEvent) => {
			held.current = event.altKey ? "subtract" : event.shiftKey ? "add" : null;
		};
		const forget = () => {
			held.current = null;
		};
		window.addEventListener("keydown", read);
		window.addEventListener("keyup", read);
		window.addEventListener("blur", forget);
		return () => {
			window.removeEventListener("keydown", read);
			window.removeEventListener("keyup", read);
			window.removeEventListener("blur", forget);
		};
	}, []);
	return held;
}
