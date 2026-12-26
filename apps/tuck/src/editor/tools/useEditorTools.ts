import {
	useCallback,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
} from "react";
import { BackHandler, Platform } from "react-native";
import { finishTypingNumber } from "@/ui/controls/NumberField";
import type { ToolStarters } from "../controls/toolList";
import { canFillHoles, isCutOutAvailable } from "../detection/subjectDetection";
import type { EditorDocument } from "../document/document";
import { visibleImageLayer } from "../document/framing";
import { type Point, type Size, toLayerSpace } from "../document/geometry";
import type { EditorHost } from "../editorHost";
import { type EditorMode, type EditorModeAction, toolIn } from "../editorMode";
import { canCropImage, type ImageLayer } from "../layers/image/image";
import { imageCrop } from "../layers/image/imageCrop";
import {
	type ShapeLayer,
	shapeHasLabel,
	supportsShapeLabel,
} from "../layers/shape/shape";
import { shapeLabelTransform } from "../layers/shape/shapeGeometry";
import type { TextLayer } from "../layers/text/text";
import { textIndexAt } from "../layers/text/textLayerLayout";
import { onFinishOpenTools } from "../openDocument";
import { shapeLabelIndexAt } from "../render/shapeLabel";
import { useStore } from "../store";
import { selectSelectedLayer, selectSelectedLayers } from "../store/selectors";
import type { ActiveToolStore } from "./activeTool";
import { photoToCrop } from "./crop/cropTarget";
import { useRemoveBg } from "./cut/useRemoveBg";
import { useFillQueue } from "./fill/useFillQueue";
import { useSaveToKit } from "./kits/useSaveToKit";
import { useAddToStickers } from "./stickers/useAddToStickers";
import type { NoticeAction, ToolEnv } from "./toolEnv";
import { BUILT_IN_SPECS, type ToolId } from "./toolSpecs";
import { useToolVariants } from "./useToolVariants";

const TOOL_IDS = Object.keys(BUILT_IN_SPECS) as ToolId[];

export function isToolAvailable(id: ToolId): boolean {
	switch (BUILT_IN_SPECS[id].model) {
		case "cutOut":
			return isCutOutAvailable();
		case "fill":
			return canFillHoles();
		default:
			return true;
	}
}

export type EditorTools = ReturnType<typeof useEditorTools>;

export function useEditorTools({
	wide,
	document,
	mode,
	dispatchMode,
	targetImage,
	documentSize,
	host,
	addLayerImage,
	addPhoto,
	openKits,
	view,
	notify,
	inform,
	activeToolStore,
}: {
	wide: boolean;
	document: EditorDocument;
	mode: EditorMode;
	dispatchMode: (action: EditorModeAction) => void;
	targetImage: ImageLayer | null;
	documentSize: Size;
	host: Pick<EditorHost, "addImage" | "pickPhoto" | "importPhoto">;
	addLayerImage: ToolEnv["addLayerImage"];
	addPhoto: () => void;
	openKits: () => void;
	view: ToolEnv["view"];
	notify: (message: string, action?: NoticeAction) => void;
	// A note with nothing to undo.
	inform: (message: string) => void;
	activeToolStore: ActiveToolStore;
}) {
	const { cancelToolSession, commitToolSession, selectLayer } = useStore(
		(state) => state.actions,
	);
	const selectedLayer = useStore(selectSelectedLayer);
	const selectedLayers = useStore(selectSelectedLayers);
	const tool = toolIn(mode);
	const isDefaultTool = mode.type === "tool" && mode.isDefaultTool;
	const targetImageId = mode.type === "tool" ? mode.layerId : null;
	const openedFromLayerId =
		mode.type === "tool" ? mode.openedFromLayerId : null;
	const openedFromLayer =
		openedFromLayerId === null
			? null
			: (document.layers.find((layer) => layer.id === openedFromLayerId) ??
				null);

	const [adjustReveal, setAdjustReveal] = useState(0);
	const pendingAdjustReveal = useRef(false);
	const revealAdjust = () => {
		pendingAdjustReveal.current = true;
		setAdjustReveal((count) => count + 1);
	};
	const takeAdjustReveal = useCallback(() => {
		const taken = pendingAdjustReveal.current;
		pendingAdjustReveal.current = false;
		return taken;
	}, []);

	const closeTool = () => dispatchMode({ type: "endTool" });

	// A ref so toast actions ("Refine") shown renders ago start the tool from
	// this render's state.
	const latestStartToolOnImageRef = useRef<
		(
			next: ToolId,
			image: ImageLayer,
			options?: { absorbsLastStep?: boolean },
		) => void
	>(() => {});
	const startToolOnImage = useCallback(
		(
			next: ToolId,
			image: ImageLayer,
			options?: { absorbsLastStep?: boolean },
		) => latestStartToolOnImageRef.current(next, image, options),
		[],
	);

	// Always-on background services that survive closing or switching tools.
	const removeBg = useRemoveBg({
		addImage: host.addImage,
		notify,
		startToolOnImage,
	});
	const fillQueue = useFillQueue(host.addImage);
	const addToStickers = useAddToStickers(host.importPhoto, document);
	const saveToKit = useSaveToKit({ document, notify });
	const variants = useToolVariants();

	const finishedSessionId = useRef<number | null>(null);
	// The session ends at once rather than as the tool unmounts, so Back, which
	// saves before leaving, sees its changes.
	const keepWork = () => {
		// Leaving can finish a tool twice before the mode changes, and a second
		// commit would apply its work again.
		if (mode.type !== "tool" || finishedSessionId.current === mode.sessionId) {
			return false;
		}
		finishedSessionId.current = mode.sessionId;
		activeToolStore.getSnapshot()?.commit?.();
		commitToolSession();
		closeTool();
		return true;
	};
	const finishTool = () => {
		if (
			keepWork() &&
			tool &&
			BUILT_IN_SPECS[tool].deselectsOnDone &&
			openedFromLayerId === null
		) {
			selectLayer(null);
		}
	};
	// Find's picks were never in the document, so dropping them keeps other
	// session changes (such as a layer hidden meanwhile).
	const cancelTool = () => {
		if (!tool) return;
		if (tool === "find") commitToolSession();
		else cancelToolSession();
		closeTool();
	};
	// Cut's preview and Find's picks aren't edits until Done, so any other close
	// drops them.
	const putDownTool = () => {
		if (!tool) return;
		if (BUILT_IN_SPECS[tool].dropsWork) cancelTool();
		else finishTool();
	};
	// Leaving the editor applies Find's picks so no chosen face is left unredacted.
	const leaveTool = () => {
		if (tool === "find") finishTool();
		else putDownTool();
	};

	const selectedImage =
		selectedLayer?.type === "image" && !selectedLayer.hidden
			? selectedLayer
			: null;

	const onLeave = useEffectEvent(() => {
		finishTypingNumber();
		// The selection stays: a stroke still on its way may belong to it.
		if (tool && tool !== "find" && BUILT_IN_SPECS[tool].dropsWork) cancelTool();
		else keepWork();
	});
	useEffect(() => {
		const leave = () => onLeave();
		const unregister = onFinishOpenTools(leave);
		// A swipe or the browser's Back only unmounts the editor. This cleanup runs
		// before the open tool's own, and before Home ends the session.
		return () => {
			unregister();
			leave();
		};
	}, []);

	// `openedFromLayerId` is the layer whose actions opened the tool, which stays selected.
	const startTool = (
		next: ToolId,
		image = next === "adjust" && selectedImage ? selectedImage : targetImage,
		nextOpenedFromLayerId: string | null = null,
		absorbsLastStep = false,
	) => {
		const spec = BUILT_IN_SPECS[next];
		if (spec.target !== "none" && !image) return;
		if (
			(next === "cut" || next === "removeBg") &&
			image &&
			imageCrop(image) !== null
		) {
			inform("Reset crop to edit pixels");
			return;
		}
		if (next === "removeBg") {
			if (image) void removeBg.run(image);
			return;
		}
		if (wide && next === "adjust" && image) {
			if (tool && !isDefaultTool) putDownTool();
			selectLayer(image.id);
			revealAdjust();
			return;
		}
		if (
			(spec.startsUnselected && nextOpenedFromLayerId === null) ||
			(next !== "select" && useStore.getState().selectedLayerIds.length > 1)
		) {
			selectLayer(null);
		}
		dispatchMode({
			type: "startTool",
			start: {
				tool: next,
				layerId: image?.id ?? null,
				openedFromLayerId: nextOpenedFromLayerId,
				absorbsLastStep,
			},
		});
	};

	latestStartToolOnImageRef.current = (next, image, options) => {
		if (tool && tool !== next) putDownTool();
		startTool(next, image, null, options?.absorbsLastStep ?? false);
	};

	const switchTool = (
		next: ToolId,
		nextOpenedFromLayerId: string | null = openedFromLayerId,
	) => {
		if (tool === next) return;
		if (tool) {
			activeToolStore.getSnapshot()?.commit?.();
			commitToolSession();
		}
		startTool(next, undefined, nextOpenedFromLayerId);
	};

	const editTextLayer = (layer: TextLayer, point?: Point) => {
		if (tool && tool !== "text") putDownTool();
		const at = point ? toLayerSpace(layer.transform, point) : null;
		const cursorIndex = at ? textIndexAt(layer, at) : undefined;
		dispatchMode({
			type: "startTool",
			start: {
				tool: "text",
				layerId: null,
				initialTextEdit: { layerId: layer.id, cursorIndex },
			},
		});
	};

	const editShapeLabel = (layer: ShapeLayer, point?: Point) => {
		if (!supportsShapeLabel(layer.shape)) return;
		if (tool && tool !== "text") putDownTool();
		selectLayer(layer.id);
		const at =
			point && shapeHasLabel(layer)
				? toLayerSpace(shapeLabelTransform(layer), point)
				: null;
		const cursorIndex = at ? shapeLabelIndexAt(layer, at) : undefined;
		dispatchMode({
			type: "startTool",
			start: {
				tool: "text",
				layerId: null,
				initialTextEdit: { layerId: layer.id, cursorIndex },
			},
		});
	};

	const cropImage = (image: ImageLayer) => {
		if (image.hidden || !canCropImage(image)) return;
		if (tool && tool !== "crop") putDownTool();
		selectLayer(image.id);
		startTool("crop", image, image.id);
	};

	const onBack = useEffectEvent(putDownTool);
	useEffect(() => {
		if (!tool || isDefaultTool || Platform.OS !== "android") return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				onBack();
				return true;
			},
		);
		return () => subscription.remove();
	}, [tool, isDefaultTool]);

	const startCrop = () => {
		// An open crop switches to the canvas crop, though its photo is selected.
		const photo = tool === "crop" ? null : photoToCrop(selectedLayers);
		if (photo) cropImage(photo);
		else startTool("crop");
	};

	const starters: ToolStarters = {
		...Object.fromEntries(
			TOOL_IDS.map((next) => [next, () => startTool(next)]),
		),
		crop: startCrop,
		photo: addPhoto,
		kits: () => {
			if (tool && !isDefaultTool) putDownTool();
			openKits();
		},
	};
	const layerStarters: ToolStarters = {
		...Object.fromEntries(
			TOOL_IDS.map((next) => [
				next,
				() => startTool(next, undefined, selectedLayer?.id ?? null),
			]),
		),
		crop: startCrop,
	};

	const busyTools: ToolId[] = [];
	if (removeBg.busy) busyTools.push("removeBg");
	if (fillQueue.filling) busyTools.push("fill");

	const activeTarget = tool ? BUILT_IN_SPECS[tool].target : "none";
	const activeImage =
		activeTarget === "photo"
			? targetImage
			: activeTarget === "image" && targetImageId !== null
				? (visibleImageLayer(document, targetImageId) ?? null)
				: null;

	const toolEnv: ToolEnv = {
		document,
		documentSize,
		isDefaultTool,
		image: activeImage,
		openedFromLayer,
		close: closeTool,
		notify,
		view,
		addImage: host.addImage,
		addLayerImage,
		pickPhoto: host.pickPhoto,
		importPhoto: host.importPhoto,
		startToolOnImage,
		switchTool,
	};

	const stepToolSize = (step: 1 | -1) =>
		activeToolStore.getSnapshot()?.stepSize?.(step);
	const stepToolVariant = () => activeToolStore.getSnapshot()?.stepVariant?.();

	return {
		toolEnv,
		hasImage: targetImage !== null,
		fillQueue,
		removeBg,
		addToStickers,
		saveToKit,
		variants,
		adjustReveal,
		takeAdjustReveal,
		startTool: starters,
		startToolOnImage,
		layerStarters,
		busyTools,
		editTextLayer,
		editShapeLabel,
		cropImage,
		done: finishTool,
		cancel: cancelTool,
		putDownTool,
		leaveTool,
		stepToolSize,
		stepToolVariant,
	};
}
