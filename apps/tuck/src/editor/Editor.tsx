import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Platform, StyleSheet, View, type ViewInstance } from "react-native";
import { hapticTick } from "@/platform/haptics";
import { usePreference } from "@/platform/usePreference";
import { isHexColor } from "@/ui/color/color";
import { finishTypingNumber } from "@/ui/controls/NumberField";
import type { EditorCanvasHandle } from "./canvas/EditorCanvas";
import type { SceneDraft } from "./canvas/EditorScene";
import type { LiveAdjustment } from "./canvas/input/canvasInput";
import { useLiveTransform } from "./canvas/selection/liveTransform";
import { restyles } from "./canvas/strokes/strokeBehaviors";
import { parseRulers, RULERS_KEY } from "./canvas/viewport/rulerSettings";
import { EditorOverlays } from "./chrome/EditorOverlays";
import { phoneDockEntries, toolbarEntries } from "./chrome/editorChrome";
import type {
	SharedCanvasProps,
	SharedEditorLayoutProps,
	SharedHeaderActions,
	StageNoticeProps,
} from "./chrome/editorLayoutProps";
import {
	LayerSelectionBar,
	useArrangeSelected,
} from "./chrome/LayerSelectionBar";
import { layerListProps } from "./chrome/layersPanel/LayersPanel";
import type { PanelContext } from "./chrome/PanelViews";
import { PhoneEditorLayout } from "./chrome/PhoneEditorLayout";
import type { PropertiesPanelCallbacks } from "./chrome/PropertiesPanel";
import { useEditorChrome } from "./chrome/useEditorChrome";
import { useEditorLayout, useWideWindow } from "./chrome/useEditorLayout";
import { WideEditorLayout } from "./chrome/WideEditorLayout";
import { type EditorDocument, findLayer } from "./document/document";
import { targetImageLayer, visibleImageLayer } from "./document/framing";
import type { Point, Size } from "./document/geometry";
import type { EditorHost } from "./editorHost";
import {
	type EditorModeAction,
	type EditorModeState,
	openTray,
	takesKeys,
} from "./editorMode";
import { useLayerClipboard } from "./layerClipboard";
import { maxNewImageShortSide } from "./layers/image/image";
import { useRedrawn } from "./render/useRedrawn";
import { TrayHeight } from "./shell/Tray";
import { shortcutGroups, toolsByKey, withoutLayersKey } from "./shortcuts";
import { useStore } from "./store";
import {
	selectCanRedo,
	selectCanUndo,
	selectSelectedLayer,
	selectSelectedLayers,
} from "./store/selectors";
import {
	ActiveToolSession,
	type ActiveToolStore,
	activeToolAnnouncement,
	activeToolBusyNotice,
	activeToolHasUnappliedWork,
	activeToolReset,
	createActiveToolStore,
} from "./tools/activeTool";
import { BUILT_IN_TOOL_SECTIONS, BUILT_IN_TOOLBAR } from "./tools/builtInSpecs";
import { EditorContext, type EditorContextValue } from "./tools/editorContext";
import { TextDraft, TextKeyboardInput } from "./tools/text/TextEditing";
import { isToolAvailable } from "./tools/toolAvailability";
import { escapeCancels, stylingToolFor } from "./tools/toolSpec";
import { useEditorTools } from "./tools/useEditorTools";
import { useAddImage } from "./useAddImage";
import { useCanvasInput } from "./useCanvasInput";
import { useEditNotice } from "./useEditNotice";
import { useEditorMode } from "./useEditorMode";
import {
	offersShortcutsHelp,
	useEditorShortcuts,
	useToolKeys,
} from "./useEditorShortcuts";

const parseCustomColor = (saved: unknown) => (isHexColor(saved) ? saved : null);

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

// Draws the store's document, which differs from `document` while a tool previews.
export function Editor({
	document: opened,
	host,
}: {
	document: EditorDocument;
	host: EditorHost;
}) {
	const { focused } = host;
	const document = useStore((state) => state.document) ?? opened;
	const [staticToolbox] = useState(buildStaticToolbox);
	const selectedLayer = useStore(selectSelectedLayer);
	const selectedLayers = useStore(selectSelectedLayers);
	const { addImageLayer, addStickerLayer } = useStore((state) => state.actions);

	const canvasRef = useRef<EditorCanvasHandle>(null);
	const stickerAnchor = useRef<ViewInstance>(null);
	const activeToolStore = useRef<ActiveToolStore | null>(null);
	if (!activeToolStore.current) {
		activeToolStore.current = createActiveToolStore();
	}

	const targetImage = targetImageLayer(document, selectedLayer);
	const wideWindow = useWideWindow();
	const [modeState, dispatchMode] = useEditorMode(
		{
			isAdjustable: (id) => visibleImageLayer(document, id) !== undefined,
			hasPhoto: targetImage !== null,
		},
		wideWindow ? "select" : null,
	);
	const { mode } = modeState;
	const tool = mode.type === "tool" ? mode.tool : null;
	// Crop and Text keep an uncommitted draft until Done: Export would leave the
	// draft out, and layer edits would mutate the document underneath it.
	const draftOpen = takesKeys(mode);
	// The dock's own panel gives way to a tool's or a selected layer's.
	const idleUnselected = tool === null && selectedLayers.length === 0;
	if (modeState.sheet === "tools" && !idleUnselected) {
		dispatchMode({ type: "closeTools" });
	}

	const documentSize = useMemo(
		() => ({ width: document.width, height: document.height }),
		[document.width, document.height],
	);

	const {
		busy: addBusy,
		dragging,
		pick: addPhoto,
		addLayerImage,
	} = useAddImage({
		host,
		enabled: focused && !draftOpen,
		maxShortSide: maxNewImageShortSide(document),
		onImage: async ({ uri, width, height, opaque, preview }, kind) => {
			const url = await host.addImage(uri, opaque, preview);
			const area = canvasRef.current?.visibleArea();
			const add = kind === "sticker" ? addStickerLayer : addImageLayer;
			add(url, width, height, opaque, area);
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
		addLayerImage,
		addPhoto,
		view: {
			zoomToArea: (area) => canvasRef.current?.zoomToArea(area),
			fit: () => canvasRef.current?.zoom("fit"),
			visibleArea: () => canvasRef.current?.visibleArea(),
		},
		notify: editNotice.notify,
		activeToolStore: activeToolStore.current,
	});

	return (
		<>
			<ActiveToolSession
				mode={mode}
				env={tools.toolEnv}
				fillQueue={tools.fillQueue}
				store={activeToolStore.current}
			/>
			<EditorWorkspace
				document={document}
				documentSize={documentSize}
				host={host}
				staticToolbox={staticToolbox}
				modeState={modeState}
				dispatchMode={dispatchMode}
				draftOpen={draftOpen}
				idleUnselected={idleUnselected}
				hasImage={targetImage !== null}
				addBusy={addBusy}
				dragging={dragging}
				addLayerImage={addLayerImage}
				editNotice={editNotice}
				tools={tools}
				canvasRef={canvasRef}
				stickerAnchor={stickerAnchor}
				activeToolStore={activeToolStore.current}
			/>
		</>
	);
}

// Subscribes to `activeToolStore` as a sibling of `<ActiveToolSession>` so
// active-tool state updates never re-render `Editor` or remount `EditorCanvas`.
function EditorWorkspace({
	document,
	documentSize,
	host,
	staticToolbox,
	modeState,
	dispatchMode,
	draftOpen,
	idleUnselected,
	hasImage,
	addBusy,
	dragging,
	addLayerImage,
	editNotice,
	tools,
	canvasRef,
	stickerAnchor,
	activeToolStore,
}: {
	document: EditorDocument;
	documentSize: Size;
	host: EditorHost;
	staticToolbox: ReturnType<typeof buildStaticToolbox>;
	modeState: EditorModeState;
	dispatchMode: (action: EditorModeAction) => void;
	draftOpen: boolean;
	idleUnselected: boolean;
	hasImage: boolean;
	addBusy: boolean;
	dragging: boolean;
	addLayerImage: ReturnType<typeof useAddImage>["addLayerImage"];
	editNotice: ReturnType<typeof useEditNotice>;
	tools: ReturnType<typeof useEditorTools>;
	canvasRef: React.RefObject<EditorCanvasHandle | null>;
	stickerAnchor: React.RefObject<ViewInstance | null>;
	activeToolStore: ActiveToolStore;
}) {
	const { focused, saveProblem } = host;
	const { mode, eyedropper } = modeState;
	const tool = mode.type === "tool" ? mode.tool : null;
	const isDefaultSelectTool = mode.type === "tool" && mode.isDefaultTool;
	const typing = tool === "text";
	const layersOpen = modeState.sheet === "layers";
	const toolsOpen = modeState.sheet === "tools" && idleUnselected;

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
	const canUndo = useStore(selectCanUndo);
	const canRedo = useStore(selectCanRedo);
	const actions = useStore((state) => state.actions);
	const {
		duplicateSelectedLayers,
		groupSelectedLayers,
		ungroupSelection,
		transformLayer,
		transformSelectedLayers,
		resizeBox,
		nudgeSelectedLayers,
		selectLayer,
		selectLayers,
		selectAll,
		toggleLayersSelected,
		undo,
		redo,
	} = actions;

	const liveTransform = useLiveTransform();
	const rootRef = useRef<ViewInstance>(null);

	// Live canvas previews triggered by wide Properties controls while their tool
	// is closed (Adjust sliders, Pen opacity/size slider).
	const [inspectorAdjusting, setInspectorAdjusting] =
		useState<LiveAdjustment | null>(null);
	const [inspectorRestyling, setInspectorRestyling] =
		useState<EditorDocument | null>(null);

	const adjusting =
		(activeTool?.id === "adjust" ? activeTool.controller.adjusting : null) ??
		inspectorAdjusting;
	const restyling =
		(activeTool?.id === "pen" ? activeTool.controller.restyling : null) ??
		inspectorRestyling;

	const drawnSelection = useMemo(
		() =>
			restyling
				? selectedLayers.map((layer) => findLayer(restyling, layer.id) ?? layer)
				: selectedLayers,
		[restyling, selectedLayers],
	);
	const shownDocument = useRedrawn(restyling ?? document);
	const shownSelection = useRedrawn(drawnSelection);

	const clipboard = useLayerClipboard({
		addImage: host.addImage,
		notify: editNotice.inform,
		deleteLayers: editNotice.deleteLayers,
	});

	// Stable, so the sheets' swipes aren't rebuilt on every render.
	const closeLayers = useCallback(
		() => dispatchMode({ type: "closeLayers" }),
		[dispatchMode],
	);
	const setToolsOpen = useCallback(
		(open: boolean) =>
			dispatchMode({ type: open ? "openTools" : "closeTools" }),
		[dispatchMode],
	);

	const previewChanged = useStore(
		(state) =>
			state.toolSession?.previews === true &&
			state.document !== state.toolSession.document,
	);
	const hasUnappliedWork =
		activeTool !== null &&
		(previewChanged || activeToolHasUnappliedWork(activeTool));
	// A tap away mustn't drop unapplied tool work.
	const tapAway = hasUnappliedWork ? undefined : tools.putDownTool;

	const selectedStyler = stylingToolFor(selectedLayer);
	const editableText =
		selectedLayer?.type === "text" && !selectedLayer.locked
			? selectedLayer
			: null;
	const deleteSelected = () => {
		const ids = selectedLayers.flatMap(({ id, locked }) => (locked ? [] : id));
		if (ids.length > 0) editNotice.deleteLayers(ids);
	};

	const layout = useEditorLayout({
		typing,
		layersOpen,
		toolsOpen,
	});
	const { wide, layersBeside, dockInset, coveredRight: rightInset } = layout;
	const toolOptionsOpen = openTray(mode) !== null;
	// The last color picked from a picker, shared by every custom swatch.
	const [customColor, setCustomColor] = usePreference(
		"customColor",
		parseCustomColor,
	);
	const [rulersShown, setRulersShown] = usePreference(RULERS_KEY, parseRulers);
	const toggleRulers = () => setRulersShown((shown) => !shown);

	const canvasInput = useCanvasInput({
		document,
		activeTool,
		eyedropper,
		dispatchMode,
		onCustomColor: setCustomColor,
	});

	// On web, inert takes the editor out of the tab order and accessibility
	// tree under the export sheet.
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const root = rootRef.current as unknown as HTMLElement | null;
		root?.toggleAttribute("inert", !focused);
	}, [focused]);

	const selectedPlace = useArrangeSelected(document, selectedLayers);

	// Back puts the open tool down, applying what it picked.
	const leave = () => {
		tools.leaveTool();
		host.leave();
	};

	// What the open tool drew stays selected, so Delete takes it without putting
	// the tool down.
	const drawnSelected =
		canvasInput.input.type === "tool" &&
		restyles(canvasInput.input.tool, selectedLayer);

	const {
		activeChromePanel,
		modeActions,
		toolEntries,
		busy,
		layerActions,
		selectionAction,
	} = useEditorChrome({
		tool,
		isDefaultSelectTool,
		activeTool,
		selectedLayer,
		selectedLayers,
		stylingTool: selectedStyler,
		wide,
		done: tools.done,
		cancel: tools.cancel,
		onReset: activeToolReset(activeTool),
		baseEntries: staticToolbox.entries,
		variants: tools.variants,
		addToStickers: tools.addToStickers,
		busyTools: tools.busyTools,
		addBusy,
		putDownTool: tools.putDownTool,
		startTool: tools.startTool,
		layerStarters: tools.layerStarters,
		deleteDrawn: drawnSelected
			? () => editNotice.deleteLayer(selectedLayer.id)
			: undefined,
	});

	useEditorShortcuts({
		toolsByKey: staticToolbox.toolsByKey,
		enabled: focused && !draftOpen,
		modeState,
		// A wide window's panel always shows the layers.
		layersToggle: !wide,
		selection: drawnSelected
			? "drawn"
			: selectedLayers.length > 1
				? "many"
				: editableText
					? "editable"
					: selectedLayer
						? "layer"
						: null,
		dispatchMode,
		undo,
		redo,
		openExport: host.openExport,
		zoom: (to) => canvasRef.current?.zoom(to),
		toggleRulers,
		done: tools.done,
		putDown: tools.putDownTool,
		startTool: tools.startTool,
		selectAll,
		editSelected: () => {
			if (editableText) tools.editTextLayer(editableText);
		},
		deleteSelected,
		deselect: () => selectLayer(null),
		duplicate: duplicateSelectedLayers,
		copy: clipboard.copy,
		cut: clipboard.cut,
		paste: () => void clipboard.paste?.(),
		group: groupSelectedLayers,
		ungroup: ungroupSelection,
		arrange: selectedPlace.arrange,
		nudge: (dx, dy) => canvasRef.current?.nudgeSelection(dx, dy),
		stepBrush: tools.stepToolSize,
		nextVariant: tools.stepToolVariant,
	});
	useToolKeys({
		enabled: focused && draftOpen,
		typing,
		done: tools.done,
		cancel: tool !== null && escapeCancels(tool) ? tools.cancel : tools.done,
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
		setCustomColor,
		startEyedropper: (apply) =>
			dispatchMode({ type: "startEyedropper", eyedropper: { apply } }),
		trayOpen: toolOptionsOpen,
		toggleTray: () => dispatchMode({ type: "toggleToolOptions" }),
		closeTray: () => dispatchMode({ type: "closeToolOptions" }),
		bottomInset: dockInset,
		rightInset,
		wide,
		rulers: wide && rulersShown,
		cancel: tools.cancel,
		previewUri: host.previewUri,
		paste: clipboard.paste,
	};
	const panelContext: PanelContext = {
		activeTool,
		selectedLayer,
		documentSize,
		layerActions,
		selectionAction,
	};

	const editSelectedAt =
		editableText &&
		((point: Point) => tools.editTextLayer(editableText, point));

	const draft: SceneDraft | null =
		activeTool?.id === "text"
			? {
					layer: activeTool.controller.displayLayer,
					isNew: activeTool.controller.edit.isNew,
					render: (viewScale) => (
						<TextDraft
							controller={activeTool.controller}
							viewScale={viewScale}
						/>
					),
				}
			: null;

	// In the options bar on a wide window, or floating beside the selection on phone.
	const selectionActions = selectedLayers.length > 0 &&
		!draftOpen &&
		canvasInput.input.type === "select" && (
			<LayerSelectionBar
				layers={selectedLayers}
				inBar={wide}
				toolStyled={selectedStyler !== null}
				canMoveForward={selectedPlace.canMoveForward}
				canMoveBackward={selectedPlace.canMoveBackward}
				onEdit={
					editableText ? () => tools.editTextLayer(editableText) : undefined
				}
				onArrange={selectedPlace.arrange}
				onDuplicate={duplicateSelectedLayers}
				onCopy={clipboard.copy}
				onDelete={deleteSelected}
			/>
		);

	const busyNotice =
		activeToolBusyNotice(activeTool) ??
		tools.removeBg.busyNotice ??
		tools.fillQueue.busyNotice;

	const announcements: readonly (readonly [string, string | null])[] = [
		["active", activeToolAnnouncement(activeTool)],
		["fill", tools.fillQueue.announcement],
	];

	const propertiesCallbacks: PropertiesPanelCallbacks = {
		documentSize,
		adjustReveal: tools.adjustReveal,
		takeAdjustReveal: tools.takeAdjustReveal,
		onAdjusting: setInspectorAdjusting,
		onRestylePreview: setInspectorRestyling,
		onEditCut: (image) => tools.startToolOnImage("cut", image),
		onRemoveBg: (image) => void tools.removeBg.run(image),
	};

	const openShortcuts = offersShortcutsHelp
		? () => dispatchMode({ type: "openShortcuts" })
		: undefined;
	const headerActions: SharedHeaderActions = {
		canUndo,
		canRedo,
		onUndo: undo,
		onRedo: redo,
		onExport: draftOpen ? undefined : host.openExport,
	};
	const stageNotices: StageNoticeProps = {
		eyedropper: eyedropper !== null,
		onCancelEyedropper: () => dispatchMode({ type: "stopEyedropper" }),
		announcements,
		saveProblem,
		onRetrySave: host.retrySave,
	};
	const canvasProps: SharedCanvasProps = {
		ref: canvasRef,
		document: shownDocument,
		live: liveTransform,
		selectedLayers: shownSelection,
		draft,
		adjusting,
		keepFocus: typing,
		spacePans: !draftOpen,
		previewUri: host.previewUri,
		previewLongSide: host.previewLongSide,
		onSelectLayer: selectLayer,
		onSelectLayers: selectLayers,
		onToggleSelectLayers: toggleLayersSelected,
		onTapSelectedLayer: editSelectedAt || undefined,
		onCommitTransform: transformLayer,
		onCommitGroupTransform: transformSelectedLayers,
		onResizeBox: resizeBox,
		onNudgeSelection: nudgeSelectedLayers,
		...canvasInput,
		onToolInteractionEnd: () => dispatchMode({ type: "closeToolOptions" }),
		onTapAway: tapAway,
		// Typing in place, text takes the undo, as it takes the keys.
		onUndo: draftOpen
			? undefined
			: () => {
					if (!canUndo) return;
					undo();
					hapticTick();
				},
		bottomInset: layout.canvasInset.bottom,
		leftInset: layout.canvasInset.left,
		rightInset: layout.canvasInset.right,
	};

	const sharedLayout: SharedEditorLayoutProps = {
		onBack: leave,
		headerActions,
		onShortcuts: openShortcuts,
		stageRef: layout.stageRef,
		canvasProps,
		canvasInset: layout.canvasInset,
		stageNotices,
		activeTool,
		tool,
		draftOpen,
		typing,
		activeChromePanel,
		panelContext,
		modeActions,
		selectionActions,
		toolSections: staticToolbox.sections,
		busy,
		hasImage,
		startTool: tools.startTool,
		layerList,
	};

	return (
		<TrayHeight.Provider value={layout.setTrayHeight}>
			<EditorContext.Provider value={editorContext}>
				<View
					ref={rootRef}
					style={styles.container}
					onTouchStart={finishTypingNumber}
				>
					{wide ? (
						<WideEditorLayout
							{...sharedLayout}
							title={host.title}
							saved={!saveProblem}
							rename={host.rename}
							onNewProject={
								host.newProject &&
								(() => {
									tools.leaveTool();
									host.newProject?.();
								})
							}
							onSettings={host.openSettings}
							rulersShown={rulersShown}
							onToggleRulers={toggleRulers}
							toolEntries={toolEntries}
							stickerAnchor={stickerAnchor}
							putDownTool={tools.putDownTool}
							selectedLayers={selectedLayers}
							live={liveTransform}
							propertiesCallbacks={propertiesCallbacks}
						/>
					) : (
						<PhoneEditorLayout
							{...sharedLayout}
							trayInset={layout.trayInset}
							keyboardOverlap={layout.keyboardOverlap}
							rightInset={rightInset}
							modeState={modeState}
							idleUnselected={idleUnselected}
							layersBeside={layersBeside}
							layersOpen={layersOpen}
							onToggleLayers={() => dispatchMode({ type: "toggleLayers" })}
							toolsOpen={toolsOpen}
							onToolsOpenChange={setToolsOpen}
							onToolsRise={layout.setToolsRise}
							selectionAction={selectionAction}
							dockToolEntries={phoneDockEntries(
								toolEntries,
								staticToolbox.sections.length > 0,
							)}
						/>
					)}
					<EditorOverlays
						busyNotice={busyNotice}
						editNotice={editNotice}
						bannerInset={layout.windowInset}
						stickerAnchor={stickerAnchor}
						tool={tool}
						wide={wide}
						putDownTool={tools.putDownTool}
						addLayerImage={addLayerImage}
						pickPhoto={host.pickPhoto}
						dragging={dragging}
						shortcutsOpen={modeState.shortcutsOpen}
						shortcutGroups={
							wide
								? withoutLayersKey(staticToolbox.shortcutGroups)
								: staticToolbox.shortcutGroups
						}
						onCloseShortcuts={() => dispatchMode({ type: "closeShortcuts" })}
					>
						{activeTool?.id === "text" && (
							<TextKeyboardInput controller={activeTool.controller} />
						)}
					</EditorOverlays>
				</View>
			</EditorContext.Provider>
		</TrayHeight.Provider>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
});
