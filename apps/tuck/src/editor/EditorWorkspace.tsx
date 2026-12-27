import {
	type RefObject,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Platform, StyleSheet, View, type ViewInstance } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { ImageFormat } from "react-native-skia";
import { hapticTick } from "@/platform/haptics";
import { finishTypingNumber } from "@/ui/controls/NumberField";
import type {
	CanvasZoomState,
	EditorCanvasHandle,
} from "./canvas/EditorCanvas";
import {
	canvasInputFor,
	type LiveAdjustment,
} from "./canvas/input/canvasInput";
import type { ToolStroke } from "./canvas/input/canvasTool";
import { layerBounds, layerVisualBounds } from "./canvas/selection/layerBounds";
import { useLiveTransform } from "./canvas/selection/liveTransform";
import { restyles } from "./canvas/strokes/strokeBehaviors";
import { EditorOverlays } from "./chrome/EditorOverlays";
import type { EditorStageContent } from "./chrome/EditorStage";
import {
	shouldShowPhonePastePill,
	toolbarEntries,
} from "./chrome/editorChrome";
import { useInert } from "./chrome/InertArea";
import { LayerSelectionBar } from "./chrome/LayerSelectionBar";
import { layerListProps } from "./chrome/layersPanel/LayersPanel";
import { PastePill } from "./chrome/PastePill";
import { PhoneEditorLayout } from "./chrome/PhoneEditorLayout";
import { useEditorChrome } from "./chrome/useEditorChrome";
import { WideEditorLayout } from "./chrome/WideEditorLayout";
import { ColorPaletteContext, isCustomColor } from "./controls/ColorControls";
import { TrayHeight, TrayKeyboardOverlap } from "./controls/ToolTray";
import {
	type EditorDocument,
	findLayer,
	originalCompareDocument,
} from "./document/document";
import { framingAnchor } from "./document/framing";
import type { GroupTransformChange, Point, Size } from "./document/geometry";
import { documentFromSelection } from "./document/selectionDocument";
import type { EditorHost } from "./editorHost";
import {
	type EditorModeAction,
	type EditorModeState,
	openTray,
	takesKeys,
	toolIn,
} from "./editorMode";
import { useLayerClipboard } from "./layerClipboard";
import { canCropImage } from "./layers/image/image";
import { isFlippableLayer, type Layer } from "./layers/layer";
import {
	duplicateLayers,
	duplicateLayersAt,
	layersToCopy,
	overlappingRedactionsAbove,
} from "./layers/layerEdits";
import { isPhotoSlot, supportsShapeLabel } from "./layers/shape/shape";
import type { FlipAxis } from "./layers/strokes";
import { useRedrawn } from "./render/fonts";
import { renderDocument, sampleColor } from "./render/renderDocument";
import { shortcutGroups, toolsByKey } from "./shortcuts";
import { useStore } from "./store";
import {
	selectCanRedo,
	selectCanUndo,
	selectSelectedLayer,
	selectSelectedLayers,
} from "./store/selectors";
import { useStyleClipboard } from "./styleClipboard";
import type { ActiveToolStore } from "./tools/activeTool";
import { EditorContext, type EditorContextValue } from "./tools/editorContext";
import {
	BUILT_IN_SPECS,
	BUILT_IN_TOOL_SECTIONS,
	BUILT_IN_TOOLBAR,
} from "./tools/toolSpecs";
import { type EditorTools, isToolAvailable } from "./tools/useEditorTools";
import type { useAddImage } from "./useAddImage";
import { useArrowsFollowFonts } from "./useArrowsFollowFonts";
import { leftOutRedactionsMessage, type useEditNotice } from "./useEditNotice";
import {
	offersShortcutsHelp,
	useEditorShortcuts,
	useOriginalCompareKey,
	useToolKeys,
} from "./useEditorShortcuts";
import { useWorkspaceColors } from "./useWorkspaceColors";
import { useWorkspaceInspector } from "./useWorkspaceInspector";
import { buildWorkspaceContextMenu } from "./workspaceContextMenu";

const NO_LAYERS: readonly Layer[] = [];

// What tools there are never changes while the editor is open.
function buildStaticToolbox() {
	const entries = toolbarEntries(BUILT_IN_TOOLBAR, isToolAvailable);
	return {
		entries,
		sections: BUILT_IN_TOOL_SECTIONS.map((section) => ({
			title: section.title,
			tools: toolbarEntries(section.tools, isToolAvailable),
		})),
		toolsByKey: toolsByKey(entries, isToolAvailable),
		shortcutGroups: shortcutGroups(entries, isToolAvailable),
	};
}

/**
 * Everything on the editor's screen, for either layout. Subscribes to
 * `activeToolStore` as a sibling of `<ActiveToolSession>` so active-tool state
 * updates never re-render `Editor` or remount `EditorCanvas`.
 */
export function EditorWorkspace({
	document,
	documentSize,
	host,
	modeState,
	dispatchMode,
	addImage,
	editNotice,
	tools,
	kitsOpen,
	onCloseKits,
	canvasRef,
	activeToolStore,
}: {
	document: EditorDocument;
	documentSize: Size;
	host: EditorHost;
	modeState: EditorModeState;
	dispatchMode: (action: EditorModeAction) => void;
	addImage: ReturnType<typeof useAddImage>;
	editNotice: ReturnType<typeof useEditNotice>;
	tools: EditorTools;
	kitsOpen: boolean;
	onCloseKits: () => void;
	canvasRef: RefObject<EditorCanvasHandle | null>;
	activeToolStore: ActiveToolStore;
}) {
	const { focused, saveProblem, previewUri } = host;
	const { mode, eyedropper, sheet } = modeState;
	const tool = toolIn(mode);
	const typing = tool === "text";
	// Crop and Text keep an uncommitted draft until Done: Export would leave the
	// draft out, and layer edits would mutate the document underneath it.
	const draftOpen = takesKeys(mode);

	const publishedTool = useSyncExternalStore(
		activeToolStore.subscribe,
		activeToolStore.getSnapshot,
	);
	const activeTool =
		mode.type === "tool" && publishedTool?.sessionId === mode.sessionId
			? publishedTool
			: null;

	const selectedLayer = useStore(selectSelectedLayer);
	const selectedLayerIds = useStore((state) => state.selectedLayerIds);
	const selectedLayers = useStore(selectSelectedLayers);
	const undos = useStore((state) => state.undos);
	const canUndo = useStore(selectCanUndo);
	const canRedo = useStore(selectCanRedo);
	const actions = useStore((state) => state.actions);

	const [staticToolbox] = useState(buildStaticToolbox);
	const liveTransform = useLiveTransform();
	const canvasTouched = useSharedValue(false);
	// Out of the tab order and accessibility tree under the export sheet.
	const rootRef = useInert(!focused);
	const stickerAnchor = useRef<ViewInstance>(null);
	const kitsAnchor = useRef<ViewInstance>(null);

	// Live canvas previews triggered by wide Properties controls while their tool
	// is closed (Adjust sliders, Pen opacity/size slider).
	const [inspectorAdjusting, setInspectorAdjusting] =
		useState<LiveAdjustment | null>(null);
	const [inspectorRestyling, setInspectorRestyling] =
		useState<EditorDocument | null>(null);
	const restyling = activeTool?.restyling ?? inspectorRestyling;
	const drawnSelection = useMemo(
		() =>
			restyling
				? selectedLayers.map((layer) => findLayer(restyling, layer.id) ?? layer)
				: selectedLayers,
		[restyling, selectedLayers],
	);
	useArrowsFollowFonts(document);
	const shownDocument = useRedrawn(restyling ?? document);
	const shownSelection = useRedrawn(drawnSelection);

	const clipboard = useLayerClipboard({
		addImage: host.addImage,
		notify: editNotice.inform,
		deleteLayers: editNotice.deleteLayers,
	});
	const styleClipboard = useStyleClipboard({
		notify: editNotice.inform,
	});
	// Stable, so the sheet's swipes aren't rebuilt on every render.
	const closeLayers = useCallback(
		() => dispatchMode({ type: "closeLayers" }),
		[dispatchMode],
	);

	const previewChanged = useStore(
		(state) =>
			state.toolSession?.previews === true &&
			state.document !== state.toolSession.document,
	);
	const hasUnappliedWork =
		activeTool !== null &&
		(previewChanged || activeTool.hasUnappliedWork === true);

	const editableText =
		selectedLayer?.type === "text" && !selectedLayer.locked
			? selectedLayer
			: null;
	const editableShape =
		selectedLayer?.type === "shape" &&
		!selectedLayer.locked &&
		!isPhotoSlot(selectedLayer) &&
		supportsShapeLabel(selectedLayer.shape)
			? selectedLayer
			: null;
	const copyingPngRef = useRef(false);
	const editSelected = (point?: Point) => {
		if (editableText) tools.editTextLayer(editableText, point);
		else if (editableShape) tools.editShapeLabel(editableShape, point);
	};
	const handleDoubleTapLayer = (id: string, point: Point) => {
		const layer = findLayer(document, id);
		if (layer && isPhotoSlot(layer) && !layer.locked && !layer.hidden) {
			addImage.pick({ slotId: layer.id });
		} else if (
			layer?.type === "shape" &&
			!layer.locked &&
			supportsShapeLabel(layer.shape)
		) {
			tools.editShapeLabel(layer, point);
		} else if (
			layer?.type === "image" &&
			!layer.hidden &&
			canCropImage(layer)
		) {
			tools.cropImage(layer);
		}
	};
	const flipSelected = (axis: FlipAxis) => {
		if (selectedLayers.length !== 1 || !selectedLayer) return;
		if (!isFlippableLayer(selectedLayer)) return;
		const anchorId = framingAnchor(document).layer?.id;
		if (selectedLayer.locked && selectedLayer.id !== anchorId) return;
		actions.flipLayer(selectedLayer.id, axis, layerBounds);
	};
	const duplicateSelected = () => {
		const {
			document: before,
			selectedLayerIds: beforeIds,
			key: beforeKey,
		} = useStore.getState();
		if (!before || beforeIds.length === 0) return;
		const sources = layersToCopy(before, beforeIds);
		if (sources.length === 0) return;
		const leftOut = overlappingRedactionsAbove(
			before,
			sources,
			layerVisualBounds,
		);
		actions.duplicateSelectedLayers();
		const { document: after, selectedLayerIds: copyIds } = useStore.getState();
		if (!after || after === before || leftOut.length === 0) return;
		const reuseCopyIds = new Map(
			sources.flatMap((layer, index) => {
				const copyId = copyIds[index];
				return copyId === undefined ? [] : [[layer.id, copyId] as const];
			}),
		);
		const extraRedactionIds = leftOut.map((layer) => layer.id);
		editNotice.inform(leftOutRedactionsMessage(leftOut.length), {
			label: "Include",
			onPress: () => {
				const { document: next, copyIds: allCopyIds } = duplicateLayers(
					before,
					beforeIds,
					{ extraRedactionIds, reuseCopyIds },
				);
				if (next !== before) {
					actions.replaceLastDocument(
						beforeKey,
						before,
						after,
						next,
						allCopyIds,
					);
				}
			},
		});
	};
	const duplicateAt = (
		ids: readonly string[],
		change: GroupTransformChange,
	) => {
		const beforeState = useStore.getState();
		const { document: before, key: beforeKey } = beforeState;
		if (!before || ids.length === 0) return;
		const locked = selectSelectedLayers(beforeState).filter(
			(layer) => layer.locked,
		);
		const allIds = [...ids, ...locked.map((layer) => layer.id)];
		const sources = layersToCopy(before, allIds);
		const leftOut = overlappingRedactionsAbove(
			before,
			sources,
			layerVisualBounds,
		);
		actions.duplicateLayersAt(ids, change, layerBounds);
		const { document: after, selectedLayerIds: copyIds } = useStore.getState();
		if (!after || after === before || leftOut.length === 0) return;
		const reuseCopyIds = new Map(
			sources.flatMap((layer, index) => {
				const copyId = copyIds[index];
				return copyId === undefined ? [] : [[layer.id, copyId] as const];
			}),
		);
		const extraRedactionIds = leftOut.map((layer) => layer.id);
		editNotice.inform(leftOutRedactionsMessage(leftOut.length), {
			label: "Include",
			onPress: () => {
				const { document: next, copyIds: allCopyIds } = duplicateLayersAt(
					before,
					allIds,
					change,
					layerBounds,
					{ extraRedactionIds, reuseCopyIds },
				);
				if (next !== before) {
					actions.replaceLastDocument(
						beforeKey,
						before,
						after,
						next,
						allCopyIds,
					);
				}
			},
		});
	};
	const copyPng = () => {
		if (Platform.OS !== "web") return;
		if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
			editNotice.inform("Copying images isn't supported in this browser");
			return;
		}
		if (copyingPngRef.current) return;
		copyingPngRef.current = true;
		const selectionDocument = documentFromSelection(
			shownDocument,
			selectedLayerIds,
			layerVisualBounds,
		);
		const targetDocument = selectionDocument ?? shownDocument;
		const copiedSelection = selectionDocument !== null;
		const blobPromise = renderDocument(targetDocument, 1).then(
			async (image) => {
				try {
					const bytes = await image.encodeToBytes(ImageFormat.PNG);
					return new Blob([bytes as Uint8Array<ArrayBuffer>], {
						type: "image/png",
					});
				} finally {
					image.dispose();
				}
			},
		);
		// Safari only accepts the ClipboardItem in the key press's synchronous turn.
		// Silence unhandled rejections if clipboard.write throws synchronously or rejects early.
		blobPromise.catch(() => undefined);
		let written: Promise<void>;
		try {
			const item = new ClipboardItem({ "image/png": blobPromise });
			written = navigator.clipboard.write([item]);
		} catch {
			copyingPngRef.current = false;
			editNotice.inform("Couldn't copy PNG");
			return;
		}
		void written
			.then(() =>
				editNotice.inform(
					copiedSelection ? "Selection copied as PNG" : "PNG copied",
				),
			)
			.catch(() => editNotice.inform("Couldn't copy PNG"))
			.finally(() => {
				copyingPngRef.current = false;
			});
	};

	const {
		layout,
		zen,
		inspectorTab,
		setInspectorTab,
		inspectorSplitRatio,
		setInspectorSplitRatio,
		inspectorVisible,
		floatingInspectorVisible,
		effectiveRulers,
		toggleZen,
		toggleInspector,
		toggleWideLayers,
		closeFloatingInspector,
		toggleRulers,
	} = useWorkspaceInspector({ mode, adjustReveal: tools.adjustReveal });
	const { wide, inspectorDocked, inspectorOpen, dockInset } = layout;

	const [canvasZoom, setCanvasZoom] = useState<CanvasZoomState>({
		percent: 0,
		zoomed: false,
	});
	const stageCoversCanvas = Boolean(activeTool?.renderStage);
	const activeZoom = activeTool?.stageZoom ?? canvasZoom;
	const [comparingOriginal, setComparingOriginal] = useState(false);
	// Cut puts an empty preview mask on an uncut photo as it opens; ignore that
	// opening state so an unedited photo doesn't offer Original compare.
	const compareSource = useStore((state) =>
		state.toolSession?.previews && state.document === state.toolSession.opened
			? state.toolSession.document
			: null,
	);
	const compareDocument = useMemo(
		() => originalCompareDocument(compareSource ?? shownDocument),
		[compareSource, shownDocument],
	);
	const canCompareOriginal =
		!draftOpen && eyedropper === null && compareDocument !== null;
	const showingOriginal = comparingOriginal && canCompareOriginal;
	useEffect(() => {
		if (!canCompareOriginal && comparingOriginal) setComparingOriginal(false);
	}, [canCompareOriginal, comparingOriginal]);
	useOriginalCompareKey(
		focused && canCompareOriginal && !modeState.shortcutsOpen,
		setComparingOriginal,
	);
	const {
		customColor,
		recentColors,
		projectColors,
		colorPalette,
		recordCustomColor,
	} = useWorkspaceColors(document);

	const canvasInput = canvasInputFor({
		eyedropper: eyedropper !== null,
		toolInput: activeTool?.canvasInput ?? null,
	});
	const pickColor = async (point: Point) => {
		if (!eyedropper) return;
		const color = await sampleColor(document, point).catch(() => null);
		// Nothing is drawn there, so the eyedropper keeps waiting for a tap.
		if (!color) return;
		eyedropper.apply(color);
		if (isCustomColor(color)) recordCustomColor(color);
		dispatchMode({ type: "stopEyedropper", eyedropper });
	};
	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type === "pickColor") void pickColor(stroke.point);
		else activeTool?.finishStroke?.(stroke);
	};
	// What the open tool drew stays selected, so Delete takes it without putting
	// the tool down.
	const drawnSelected =
		canvasInput.type === "tool" && restyles(canvasInput.tool, selectedLayer);

	const { panel, toolbox } = useEditorChrome({
		mode,
		activeTool,
		selectedLayer,
		selectedLayers,
		documentSize,
		wide,
		tools,
		entries: staticToolbox.entries,
		sections: staticToolbox.sections,
		addBusy: addImage.busy,
		deleteDrawn: drawnSelected ? editNotice.deleteDrawn : undefined,
		onRestylePreview: setInspectorRestyling,
	});

	useEditorShortcuts({
		toolsByKey: staticToolbox.toolsByKey,
		// The shortcuts list takes the keys over any tool.
		enabled: focused && !kitsOpen && (!draftOpen || modeState.shortcutsOpen),
		modeState,
		wide,
		floatingInspectorOpen: floatingInspectorVisible,
		selection: drawnSelected
			? "drawn"
			: selectedLayers.length > 1
				? "many"
				: editableText || editableShape
					? "editable"
					: selectedLayer
						? "layer"
						: null,
		dispatchMode,
		tools,
		canvasRef,
		clipboard,
		styleClipboard,
		openExport: host.openExport,
		copyPng,
		toggleRulers,
		toggleInspector,
		toggleWideLayers,
		closeInspector: closeFloatingInspector,
		toggleZen,
		editSelected,
		deleteSelected: editNotice.deleteSelected,
		duplicateSelected,
		flipSelected,
	});
	useToolKeys({
		enabled: focused && draftOpen && !modeState.shortcutsOpen,
		typing,
		done: tools.done,
		cancel:
			tool && BUILT_IN_SPECS[tool].escapeCancels ? tools.cancel : tools.done,
	});

	const layerList = layerListProps({
		document,
		selectedLayerIds,
		actions: {
			...actions,
			deleteLayer: editNotice.deleteLayer,
			deleteLayerGroup: editNotice.deleteGroup,
		},
		onClose: closeLayers,
		bottomInset: dockInset,
	});

	const editorContext: EditorContextValue = {
		customColor,
		setCustomColor: recordCustomColor,
		recentColors,
		documentColors: projectColors,
		startEyedropper: (apply) =>
			dispatchMode({ type: "startEyedropper", eyedropper: { apply } }),
		trayOpen: openTray(mode) !== null,
		toggleTray: () => dispatchMode({ type: "toggleToolOptions" }),
		closeTray: () => dispatchMode({ type: "closeToolOptions" }),
		bottomInset: dockInset,
		rightInset: layout.coveredRight,
		wide,
		rulers: effectiveRulers,
		canvasTouched,
		cancel: tools.cancel,
		previewUri,
		previewLongSide: host.previewLongSide,
		paste: clipboard.paste,
		quickPhotoActions: tools.hasImage
			? {
					find: tools.startTool.find,
					removeBg: isToolAvailable("removeBg")
						? tools.startTool.removeBg
						: undefined,
					removeBgBusy: tools.removeBg.busy,
				}
			: null,
	};

	const fillSlot = useCallback(
		(slotId: string) => addImage.pick({ slotId }),
		[addImage.pick],
	);
	const replaceImage = useCallback(
		(layerId: string) => addImage.replace(layerId),
		[addImage.replace],
	);

	const saveToKitAction = tools.saveToKit(selectedLayers);
	const selectionActions = selectedLayers.length > 0 &&
		!draftOpen &&
		canvasInput.type === "select" && (
			<LayerSelectionBar
				document={document}
				layers={selectedLayers}
				inBar={wide}
				onEdit={
					editableText || editableShape ? () => editSelected() : undefined
				}
				onFillSlot={fillSlot}
				onReplaceImage={replaceImage}
				onCopy={clipboard.copy}
				onPaste={
					clipboard.canPaste
						? () => {
								void clipboard.paste?.();
							}
						: undefined
				}
				onDuplicate={duplicateSelected}
				onCopyStyle={styleClipboard.copyStyle}
				onPasteStyle={
					styleClipboard.canPasteStyle ? styleClipboard.pasteStyle : undefined
				}
				onDelete={editNotice.deleteSelected}
				onRestylePreview={setInspectorRestyling}
				saveToKit={saveToKitAction}
			/>
		);

	const showPastePill = shouldShowPhonePastePill({
		wide,
		zen,
		canPaste: clipboard.canPaste,
		hasSelection: selectedLayers.length > 0,
		toolOpen: mode.type !== "idle",
		draftOpen,
		showingOriginal,
		eyedropperOpen: eyedropper !== null,
		sheetOpen: sheet !== null,
		kitsOpen,
		shortcutsOpen: modeState.shortcutsOpen,
	});

	const headerActions = {
		canUndo,
		canRedo,
		onUndo: actions.undo,
		onRedo: actions.redo,
		onExport: draftOpen ? undefined : host.openExport,
	};
	const openShortcuts = offersShortcutsHelp
		? () => dispatchMode({ type: "openShortcuts" })
		: undefined;
	const contextMenu = buildWorkspaceContextMenu({
		document,
		selectedLayer,
		selectedLayers,
		selectedLayerIds,
		editableText,
		editableShape,
		draftOpen,
		showingOriginal,
		eyedropperOpen: eyedropper !== null,
		tool,
		wide,
		rulersShown: effectiveRulers,
		zen,
		actions,
		tools,
		clipboard,
		styleClipboard,
		canvasRef,
		flipSelected,
		deleteSelected: editNotice.deleteSelected,
		duplicateSelected,
		onFillSlot: fillSlot,
		onReplaceImage: replaceImage,
		toggleRulers,
		toggleZen,
	});
	const stage: EditorStageContent = {
		canvas: {
			ref: canvasRef,
			document: showingOriginal ? compareDocument : shownDocument,
			undos,
			live: liveTransform,
			touched: canvasTouched,
			selectedLayers: showingOriginal ? NO_LAYERS : shownSelection,
			input: canvasInput,
			brushSizing: eyedropper ? null : activeTool?.brushSizing,
			draft: activeTool?.draft,
			adjusting: showingOriginal
				? null
				: (activeTool?.adjusting ?? inspectorAdjusting),
			comparingOriginal: showingOriginal,
			keepFocus: typing,
			spacePans: !draftOpen,
			previewUri,
			previewLongSide: host.previewLongSide,
			contextMenu,
			onFillSlot:
				!draftOpen && !showingOriginal && eyedropper === null
					? fillSlot
					: undefined,
			onSelectLayer: actions.selectLayer,
			onSelectLayers: actions.selectLayers,
			onToggleSelectLayers: actions.toggleLayersSelected,
			onTapSelectedLayer: editableText ? editSelected : undefined,
			onDoubleTapLayer: handleDoubleTapLayer,
			onCommitTransform: (id, transform, holdSpotOffset) =>
				actions.transformLayer(id, transform, layerBounds, holdSpotOffset),
			onCommitGroupTransform: (change) =>
				actions.transformSelectedLayers(change, layerBounds),
			onDuplicateLayersAt: duplicateAt,
			onResizeBox: (id, transform, width, height) =>
				actions.resizeBox(id, transform, width, height, layerBounds),
			onCommitLineEndpoints: actions.setLineEndpoints,
			onCommitControl: actions.setControlPoint,
			onNudgeSelection: (dx, dy) =>
				actions.nudgeSelectedLayers(dx, dy, layerBounds),
			onToolStroke: finishStroke,
			onToolInteractionEnd: () => dispatchMode({ type: "closeToolOptions" }),
			onTapAway: hasUnappliedWork ? undefined : tools.putDownTool,
			// Typing in place, text takes the undo, as it takes the keys.
			onUndo: draftOpen
				? undefined
				: () => {
						if (!selectCanUndo(useStore.getState())) return;
						actions.undo();
						hapticTick();
					},
			onZoomChange: setCanvasZoom,
			...(wide
				? { rulers: effectiveRulers }
				: {
						showPhoneControls: true,
						originalCompare: canCompareOriginal
							? { active: showingOriginal, onChange: setComparingOriginal }
							: undefined,
						selectionBar: showingOriginal ? undefined : selectionActions,
						pastePill: showPastePill ? (
							<PastePill
								copiedCount={clipboard.copiedCount}
								onPaste={() => {
									void clipboard.paste?.();
								}}
								onClear={clipboard.clear}
							/>
						) : undefined,
						onPhoneBottomHeight: layout.setBottomOverlayHeight,
						behindPanel: sheet !== null,
					}),
		},
		notices: {
			eyedropper: eyedropper !== null,
			onCancelEyedropper: () => dispatchMode({ type: "stopEyedropper" }),
			announcements: [
				["active", activeTool?.announcement ?? null],
				["fill", tools.fillQueue.announcement],
			],
			saveProblem,
			onRetrySave: host.retrySave,
		},
	};

	return (
		<TrayHeight.Provider value={layout.setTrayHeight}>
			<TrayKeyboardOverlap.Provider value={layout.keyboardOverlap}>
				<ColorPaletteContext.Provider value={colorPalette}>
					<EditorContext.Provider value={editorContext}>
						<View
							ref={rootRef}
							style={styles.container}
							onTouchStart={finishTypingNumber}
						>
							{wide ? (
								<WideEditorLayout
									layout={layout}
									mode={mode}
									zen={zen}
									inspectorOpen={inspectorOpen}
									inspectorTab={inspectorTab}
									onSelectInspectorTab={setInspectorTab}
									inspectorSplitRatio={inspectorSplitRatio}
									onChangeInspectorSplitRatio={setInspectorSplitRatio}
									header={{
										title: host.title,
										documentSize,
										saved: !saveProblem,
										rename: host.rename,
										onBack: host.leave,
										newProject: host.newProject && {
											photo: () => {
												tools.leaveTool();
												host.newProject?.photo();
											},
											clipboard: () => {
												tools.leaveTool();
												host.newProject?.clipboard();
											},
											canvas: () => {
												tools.leaveTool();
												host.newProject?.canvas();
											},
											template: () => {
												tools.leaveTool();
												host.newProject?.template();
											},
											importProject: () => {
												tools.leaveTool();
												host.newProject?.importProject();
											},
										},
										onExport: headerActions.onExport,
										onExportProject:
											!draftOpen && host.exportProject
												? () => {
														tools.leaveTool();
														host.exportProject?.();
													}
												: undefined,
										onZoom: stageCoversCanvas
											? undefined
											: (target) => canvasRef.current?.zoom(target),
										rulers: { shown: effectiveRulers, toggle: toggleRulers },
										inspector: {
											open: inspectorVisible,
											toggle: toggleInspector,
										},
										zen: { active: zen, toggle: toggleZen },
										onShortcuts: openShortcuts,
										onSettings: host.openSettings,
										help: host.help,
									}}
									headerActions={{
										...headerActions,
										inspector: {
											open: inspectorVisible,
											count: document.layers.length,
											showBadge: !inspectorVisible || !inspectorDocked,
											onToggle: toggleInspector,
										},
									}}
									stage={stage}
									statusBar={{
										zoomPercent: activeZoom.percent,
										zoomed: activeZoom.zoomed,
										onZoom: (target) => canvasRef.current?.zoom(target),
										rulers: effectiveRulers,
										onToggleRulers: toggleRulers,
										originalCompare: canCompareOriginal
											? {
													active: showingOriginal,
													onChange: setComparingOriginal,
												}
											: undefined,
									}}
									panel={panel}
									selectionActions={selectionActions}
									rail={{
										toolbox,
										putDownTool: tools.putDownTool,
										stickerAnchor,
										kitsAnchor,
									}}
									properties={{
										layers: selectedLayers,
										live: liveTransform,
										callbacks: {
											documentSize,
											adjustReveal: tools.adjustReveal,
											takeAdjustReveal: tools.takeAdjustReveal,
											onAdjusting: setInspectorAdjusting,
											onRestylePreview: setInspectorRestyling,
											onCropImage: (image) => tools.cropImage(image),
											onEditCut: (image) =>
												tools.startToolOnImage("cut", image),
											onRemoveBg: (image) => void tools.removeBg.run(image),
											onEditShapeLabel: (shape) => tools.editShapeLabel(shape),
										},
									}}
									layerList={layerList}
								/>
							) : (
								<PhoneEditorLayout
									layout={layout}
									modeState={modeState}
									dispatchMode={dispatchMode}
									title={host.title}
									documentSize={documentSize}
									zoomPercent={
										activeZoom.zoomed && activeZoom.percent > 0
											? activeZoom.percent
											: null
									}
									layerCount={document.layers.length}
									onBack={host.leave}
									headerActions={headerActions}
									stage={stage}
									panel={panel}
									toolbox={toolbox}
									layerList={layerList}
								/>
							)}
							<EditorOverlays
								busyNotice={
									activeTool?.busyNotice ??
									tools.removeBg.busyNotice ??
									tools.fillQueue.busyNotice
								}
								editNotice={editNotice}
								bannerInset={layout.windowInset}
								stickerAnchor={stickerAnchor}
								kitsOpen={kitsOpen}
								kitsAnchor={kitsAnchor}
								onCloseKits={onCloseKits}
								addImage={host.addImage}
								visibleArea={() => canvasRef.current?.visibleArea()}
								notify={editNotice.inform}
								tool={tool}
								wide={wide}
								putDownTool={tools.putDownTool}
								addLayerImage={addImage.addLayerImage}
								pickPhoto={host.pickPhoto}
								dragging={addImage.dragging}
								shortcutsOpen={modeState.shortcutsOpen}
								shortcutGroups={staticToolbox.shortcutGroups}
								onCloseShortcuts={() =>
									dispatchMode({ type: "closeShortcuts" })
								}
							>
								{activeTool?.renderOverlay?.()}
							</EditorOverlays>
						</View>
					</EditorContext.Provider>
				</ColorPaletteContext.Provider>
			</TrayKeyboardOverlap.Provider>
		</TrayHeight.Provider>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
});
