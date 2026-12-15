import { useCallback, useEffect, useMemo, useRef } from "react";
import { Platform, StyleSheet, View, type ViewInstance } from "react-native";
import { hapticTick } from "@/platform/haptics";
import { usePreference } from "@/platform/usePreference";
import { isHexColor } from "@/ui/color/color";
import { finishTypingNumber } from "@/ui/controls/NumberField";
import type { EditorCanvasHandle } from "./canvas/EditorCanvas";
import type { SceneDraft } from "./canvas/EditorScene";
import { useLiveTransform } from "./canvas/selection/liveTransform";
import { restyles } from "./canvas/strokes/strokeBehaviors";
import { parseRulers, RULERS_KEY } from "./canvas/viewport/rulerSettings";
import { EditorOverlays } from "./chrome/EditorOverlays";
import { phoneDockEntries } from "./chrome/editorChrome";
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
import { useEditorChrome } from "./chrome/useEditorChrome";
import { useEditorLayout, useWideWindow } from "./chrome/useEditorLayout";
import { WideEditorLayout } from "./chrome/WideEditorLayout";
import { type EditorDocument, findLayer } from "./document/document";
import { targetImageLayer, visibleImageLayer } from "./document/framing";
import type { Point } from "./document/geometry";
import type { EditorHost } from "./editorHost";
import { openTray, takesKeys } from "./editorMode";
import { useLayerClipboard } from "./layerClipboard";
import { maxNewImageShortSide } from "./layers/image/image";
import { useRedrawn } from "./render/useRedrawn";
import { TrayHeight } from "./shell/Tray";
import { withoutLayersKey } from "./shortcuts";
import { useStore } from "./store";
import {
	selectCanRedo,
	selectCanUndo,
	selectSelectedLayer,
	selectSelectedLayers,
} from "./store/selectors";
import {
	BUILT_IN_TOOL_GROUPS,
	BUILT_IN_TOOL_SECTIONS,
	BUILT_IN_TOOLBAR,
} from "./tools/builtInSpecs";
import { BUILT_IN_TOOLS } from "./tools/builtInTools";
import type { ToolList } from "./tools/defineTool";
import { EditorContext, type EditorContextValue } from "./tools/editorContext";
import { escapeCancels } from "./tools/toolSpec";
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
import { useEditorToolbox } from "./useEditorToolbox";

const parseCustomColor = (saved: unknown) => (isHexColor(saved) ? saved : null);

// Draws the store's document, which differs from `document` while a tool
// previews. `tools` can't change while mounted: each one's hook runs every render.
export function Editor({
	document: opened,
	host,
	tools = BUILT_IN_TOOLS,
	toolbar = BUILT_IN_TOOLBAR,
	toolGroups = toolbar === BUILT_IN_TOOLBAR ? BUILT_IN_TOOL_GROUPS : undefined,
	toolSections = toolbar === BUILT_IN_TOOLBAR
		? BUILT_IN_TOOL_SECTIONS
		: undefined,
}: {
	document: EditorDocument;
	host: EditorHost;
	tools?: ToolList;
	toolbar?: readonly string[];
	// The first tool of each of the rail's groups.
	toolGroups?: readonly string[];
	// Every tool under headings, behind the dock's Tools handle and the rail's
	// All tools. Neither shows without it.
	toolSections?: readonly { title: string; tools: readonly string[] }[];
}) {
	const { focused, saveProblem } = host;
	const document = useStore((state) => state.document) ?? opened;
	const toolbox = useEditorToolbox(tools, toolbar, toolSections);
	const { specs } = toolbox;
	const selectedLayer = useStore(selectSelectedLayer);
	const selectedLayerIds = useStore((state) => state.selectedLayerIds);
	const selectedLayers = useStore(selectSelectedLayers);
	const canUndo = useStore(selectCanUndo);
	const canRedo = useStore(selectCanRedo);
	const actions = useStore((state) => state.actions);
	const {
		addImageLayer,
		addStickerLayer,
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

	const canvasRef = useRef<EditorCanvasHandle>(null);
	const live = useLiveTransform();
	const rootRef = useRef<ViewInstance>(null);

	const targetImage = targetImageLayer(document, selectedLayer);
	const wideWindow = useWideWindow();
	const [modeState, dispatchMode] = useEditorMode(
		{
			isAdjustable: (id) => visibleImageLayer(document, id) !== undefined,
			hasPhoto: targetImage !== null,
		},
		specs,
		wideWindow && "select" in specs ? "select" : null,
	);
	const { mode, eyedropper } = modeState;
	const tool = mode.type === "tool" ? mode.tool : null;
	const isDefaultSelectTool = mode.type === "tool" && mode.resting;
	// A tool that keeps a draft until Done takes the keys: Export would leave the
	// draft out, and a layer edit would change the document under it.
	const draftOpen = takesKeys(mode, specs);
	const layersOpen = modeState.sheet === "layers";
	// The dock's own panel gives way to a tool's or a selected layer's.
	const atRest = tool === null && selectedLayers.length === 0;
	const toolsOpen = modeState.sheet === "tools" && atRest;
	if (modeState.sheet === "tools" && !atRest) {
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

	const {
		controllers,
		adjusting,
		restyling,
		startTool,
		layerStarters,
		busy: busyTools,
		busyNotice,
		editLayer,
		editorOf,
		stylerOf,
		done,
		cancel,
		putDownTool,
		leaveTool,
		tapAway,
		stepToolSize,
		stepToolVariant,
		resetEdit,
		announcements,
	} = useEditorTools({
		tools: toolbox.tools,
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
	});

	const drawnSelection = useMemo(
		() =>
			restyling
				? selectedLayers.map((layer) => findLayer(restyling, layer.id) ?? layer)
				: selectedLayers,
		[restyling, selectedLayers],
	);
	const shownDocument = useRedrawn(restyling ?? document);
	const shownSelection = useRedrawn(drawnSelection);

	const openTool = tool ? controllers[tool] : undefined;
	const selectedStyler = (selectedLayer && stylerOf(selectedLayer)) ?? null;
	const selectedEditor =
		selectedLayer && !selectedLayer.locked
			? (editorOf(selectedLayer) ?? null)
			: null;
	const deleteSelected = () => {
		const ids = selectedLayers.flatMap(({ id, locked }) => (locked ? [] : id));
		if (ids.length > 0) editNotice.deleteLayers(ids);
	};
	const ToolInput = openTool?.definition.views.Input;
	const typing = tool !== null && specs[tool]?.takesKeys === "typing";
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
		tool,
		controllers,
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
		leaveTool();
		host.leave();
	};

	// What the open tool drew stays selected, so Delete takes it without putting
	// the tool down.
	const drawnSelected =
		canvasInput.input.type === "tool" &&
		restyles(canvasInput.input.tool, selectedLayer);
	const {
		panel,
		modeActions,
		toolEntries,
		busy,
		layerActions,
		selectionAction,
	} = useEditorChrome({
		specs,
		tool,
		isDefaultSelectTool,
		controllers,
		selectedLayer,
		selectedLayers,
		stylingTool: selectedStyler,
		wide,
		done,
		cancel,
		onReset: resetEdit,
		toolbox,
		busyTools,
		addBusy,
		putDownTool,
		startTool,
		layerStarters,
		deleteDrawn: drawnSelected
			? () => editNotice.deleteLayer(selectedLayer.id)
			: undefined,
	});

	useEditorShortcuts({
		specs,
		toolsByKey: toolbox.toolsByKey,
		enabled: focused && !draftOpen,
		modeState,
		// A wide window's panel always shows the layers.
		layersToggle: !wide,
		selection: drawnSelected
			? "drawn"
			: selectedLayers.length > 1
				? "many"
				: selectedEditor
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
		done,
		putDown: putDownTool,
		startTool,
		selectAll,
		editSelected: () => {
			if (selectedLayer) editLayer(selectedLayer);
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
		stepBrush: stepToolSize,
		nextVariant: stepToolVariant,
	});
	useToolKeys({
		enabled: focused && draftOpen,
		typing,
		done,
		cancel: tool !== null && escapeCancels(specs[tool]) ? cancel : done,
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

	const hasImage = targetImage !== null;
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
		cancel,
		previewUri: host.previewUri,
		paste: clipboard.paste,
	};
	const panels: PanelContext = {
		controllers,
		layerActions,
		selectionAction,
	};

	const editable = selectedEditor !== null && selectedLayer;
	const editSelectedAt =
		editable && ((point: Point) => editLayer(editable, point));

	const openDraft = openTool?.definition.draft?.(openTool.controller);
	const DraftView = openTool?.definition.views.Draft;
	const draft: SceneDraft | null =
		openTool && openDraft && DraftView
			? {
					...openDraft,
					render: (viewScale) => (
						<DraftView controller={openTool.controller} viewScale={viewScale} />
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
				onEdit={editable ? () => editLayer(editable) : undefined}
				onArrange={selectedPlace.arrange}
				onDuplicate={duplicateSelectedLayers}
				onCopy={clipboard.copy}
				onDelete={deleteSelected}
			/>
		);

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
		live,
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
		openTool,
		tool,
		draftOpen,
		typing,
		panel,
		panels,
		modeActions,
		selectionActions,
		toolSections: toolbox.sections,
		busy,
		hasImage,
		startTool,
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
									leaveTool();
									host.newProject?.();
								})
							}
							onSettings={host.openSettings}
							rulersShown={rulersShown}
							onToggleRulers={toggleRulers}
							toolEntries={toolEntries}
							toolGroups={toolGroups}
							sheetAnchors={toolbox.sheetAnchors}
							putDownTool={putDownTool}
							selectedLayers={selectedLayers}
							live={live}
							controllers={controllers}
						/>
					) : (
						<PhoneEditorLayout
							{...sharedLayout}
							trayInset={layout.trayInset}
							keyboardOverlap={layout.keyboardOverlap}
							rightInset={rightInset}
							modeState={modeState}
							atRest={atRest}
							layersBeside={layersBeside}
							layersOpen={layersOpen}
							onToggleLayers={() => dispatchMode({ type: "toggleLayers" })}
							toolsOpen={toolsOpen}
							onToolsOpenChange={setToolsOpen}
							onToolsRise={layout.setToolsRise}
							selectionAction={selectionAction}
							dockToolEntries={phoneDockEntries(
								toolEntries,
								specs,
								toolbox.sections.length > 0,
							)}
						/>
					)}
					<EditorOverlays
						busyNotice={busyNotice}
						editNotice={editNotice}
						bannerInset={layout.windowInset}
						sheetAnchors={toolbox.sheetAnchors}
						controllers={controllers}
						tool={tool}
						wide={wide}
						putDownTool={putDownTool}
						dragging={dragging}
						shortcutsOpen={modeState.shortcutsOpen}
						shortcutGroups={
							wide
								? withoutLayersKey(toolbox.shortcutGroups)
								: toolbox.shortcutGroups
						}
						onCloseShortcuts={() => dispatchMode({ type: "closeShortcuts" })}
					>
						{typing && openTool && ToolInput && (
							<ToolInput controller={openTool.controller} />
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
