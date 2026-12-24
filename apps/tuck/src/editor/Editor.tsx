import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import type { EditorCanvasHandle } from "./canvas/EditorCanvas";
import { emptySlotAtPoint } from "./canvas/PhotoSlotHints";
import { layerBounds } from "./canvas/selection/layerBounds";
import { useWideWindow } from "./chrome/useEditorLayout";
import type { EditorDocument } from "./document/document";
import { targetImageLayer, visibleImageLayer } from "./document/framing";
import { EditorWorkspace } from "./EditorWorkspace";
import type { EditorHost } from "./editorHost";
import {
	editorModeReducer,
	initialEditorMode,
	type ModeTargets,
	settle,
	takesKeys,
	toolIn,
} from "./editorMode";
import {
	canCropImage,
	maxNewImageShortSide,
	type PickedImageRef,
} from "./layers/image/image";
import { useStore } from "./store";
import { selectSelectedLayer, selectSelectedLayers } from "./store/selectors";
import { ActiveToolSession, createActiveToolStore } from "./tools/activeTool";
import type { ToolId } from "./tools/toolSpecs";
import { useEditorTools } from "./tools/useEditorTools";
import { useAddImage } from "./useAddImage";
import { useEditNotice } from "./useEditNotice";

/**
 * Owns the mode and the tools' session, above `EditorWorkspace`, which draws
 * them. The open tool's own state must never re-render this component: that
 * would hand the session a new `env`, so a new controller, without end.
 */
export function Editor({
	document: opened,
	host,
}: {
	document: EditorDocument;
	host: EditorHost;
}) {
	// The store's document differs from `opened` while a tool previews.
	const document = useStore((state) => state.document) ?? opened;
	const selectedLayer = useStore(selectSelectedLayer);
	const selectedLayers = useStore(selectSelectedLayers);
	const { addImageLayers, addStickerLayer, fillPhotoSlots, replaceImageLayer } =
		useStore((state) => state.actions);

	const canvasRef = useRef<EditorCanvasHandle>(null);
	const [activeToolStore] = useState(createActiveToolStore);
	const [kitsOpen, setKitsOpen] = useState(false);

	const targetImage = targetImageLayer(document, selectedLayer);
	const wideWindow = useWideWindow();
	const [modeState, dispatchMode] = useEditorMode(
		{
			isAdjustable: (id) => visibleImageLayer(document, id) !== undefined,
			isCroppable: (id) => {
				const layer = visibleImageLayer(document, id);
				return layer !== undefined && canCropImage(layer);
			},
			hasPhoto: targetImage !== null,
		},
		wideWindow ? "select" : null,
	);
	const { mode } = modeState;
	const currentTool = toolIn(mode);
	useEffect(() => {
		if (currentTool !== null && currentTool !== "select") {
			setKitsOpen(false);
		}
	}, [currentTool]);
	// The dock's own panel gives way to a tool's or a selected layer's.
	if (
		modeState.sheet === "tools" &&
		(toolIn(mode) !== null || selectedLayers.length > 0)
	) {
		dispatchMode({ type: "closeTools" });
	}

	const documentSize = useMemo(
		() => ({ width: document.width, height: document.height }),
		[document.width, document.height],
	);

	const addImage = useAddImage({
		host,
		enabled: host.focused && !takesKeys(mode),
		maxShortSide: maxNewImageShortSide(document),
		resolveDropSlot: (point) => {
			const docPoint = canvasRef.current?.clientPointToDocument(
				point.clientX,
				point.clientY,
			);
			if (!docPoint) return null;
			const current = useStore.getState().document ?? document;
			return emptySlotAtPoint(current, docPoint);
		},
		onImages: async (images, kind, target) => {
			if (kind === "sticker") {
				const [image] = images;
				if (!image) return;
				const url = await host.addImage(image.uri, image.opaque, image.preview);
				const area = canvasRef.current?.visibleArea();
				addStickerLayer(url, image.width, image.height, image.opaque, area);
				return;
			}
			const stored: PickedImageRef[] = [];
			for (const image of images) {
				try {
					const uri = await host.addImage(
						image.uri,
						image.opaque,
						image.preview,
					);
					stored.push({
						uri,
						width: image.width,
						height: image.height,
						opaque: image.opaque,
					});
				} catch (error) {
					showAlert("Couldn't add photo", errorMessage(error));
				}
			}
			if (stored.length > 0) {
				const area = canvasRef.current?.visibleArea();
				if (target?.slotId)
					fillPhotoSlots(target.slotId, stored, layerBounds, area);
				else addImageLayers(stored, area);
			}
		},
		onReplaceImage: async (layerId, image) => {
			const uri = await host.addImage(image.uri, image.opaque, image.preview);
			replaceImageLayer(
				layerId,
				{
					uri,
					width: image.width,
					height: image.height,
					opaque: image.opaque,
				},
				layerBounds,
			);
		},
	});

	const editNotice = useEditNotice(document);
	const tools = useEditorTools({
		wide: wideWindow,
		document,
		mode,
		dispatchMode,
		targetImage,
		documentSize,
		host,
		addLayerImage: addImage.addLayerImage,
		addPhoto: () => addImage.pick(),
		openKits: () => setKitsOpen((open) => !open),
		view: {
			zoomToArea: (area) => canvasRef.current?.zoomToArea(area),
			fit: () => canvasRef.current?.zoom("fit"),
			visibleArea: () => canvasRef.current?.visibleArea(),
		},
		notify: editNotice.notify,
		inform: editNotice.inform,
		activeToolStore,
	});

	return (
		<>
			<ActiveToolSession
				mode={mode}
				env={tools.toolEnv}
				fillQueue={tools.fillQueue}
				store={activeToolStore}
			/>
			<EditorWorkspace
				document={document}
				documentSize={documentSize}
				host={host}
				modeState={modeState}
				dispatchMode={dispatchMode}
				addImage={addImage}
				editNotice={editNotice}
				tools={tools}
				kitsOpen={kitsOpen}
				onCloseKits={() => setKitsOpen(false)}
				canvasRef={canvasRef}
				activeToolStore={activeToolStore}
			/>
		</>
	);
}

// The mode, settled against `targets` and armed with `defaultTool` as it renders.
// What's settled is kept, not only shown: a tool or picker whose target went away
// stays closed if the target comes back.
function useEditorMode(targets: ModeTargets, defaultTool: ToolId | null) {
	const [state, dispatch] = useReducer(editorModeReducer, initialEditorMode);
	const synced =
		state.defaultTool === defaultTool
			? state
			: editorModeReducer(state, {
					type: "setDefaultTool",
					tool: defaultTool,
				});
	if (synced !== state) dispatch({ type: "setDefaultTool", tool: defaultTool });
	const settled = settle(synced, targets);
	if (settled !== synced) dispatch({ type: "settle", targets });
	return [settled, dispatch] as const;
}
