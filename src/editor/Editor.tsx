import {
	createRef,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Platform, StyleSheet, View, type ViewInstance } from "react-native";
import { hapticTick } from "@/platform/haptics";
import { usePreference } from "@/platform/usePreference";
import { isHexColor } from "@/ui/color/color";
import { BusyBanner } from "@/ui/controls/BusyBanner";
import { CanvasStage } from "@/ui/controls/CanvasStage";
import { Announcement } from "@/ui/overlays/Announcement";
import { DropOverlay } from "@/ui/overlays/DropOverlay";
import { Toast } from "@/ui/overlays/Toast";
import { space } from "@/ui/theme";
import { EditorCanvas, type EditorCanvasHandle } from "./canvas/EditorCanvas";
import type { SceneDraft } from "./canvas/EditorScene";
import { restyles } from "./canvas/input/canvasTool";
import { DevHud } from "./chrome/DevHud";
import { Dock, DockFooter } from "./chrome/Dock";
import { EditorHeader } from "./chrome/EditorHeader";
import { EditorInspector } from "./chrome/EditorInspector";
import { EditorRail } from "./chrome/EditorRail";
import { toolbarEntries } from "./chrome/editorChrome";
import { HeaderActions } from "./chrome/HeaderActions";
import {
	LayerSelectionBar,
	useArrangeSelected,
} from "./chrome/LayerSelectionBar";
import {
	LAYERS_SIDEBAR_INSET,
	LayersPanel,
	layerListProps,
} from "./chrome/layersPanel/LayersPanel";
import {
	ContextBarContent,
	DockContent,
	type PanelContext,
	ToolCard,
	ToolSheet,
	ToolStage,
	ToolTrays,
} from "./chrome/PanelViews";
import { SaveErrorBanner } from "./chrome/SaveErrorBanner";
import { ShortcutsOverlay } from "./chrome/ShortcutsOverlay";
import { ToolsPanel } from "./chrome/ToolsPanel";
import { useEditorChrome } from "./chrome/useEditorChrome";
import { useEditorLayout } from "./chrome/useEditorLayout";
import type { EditorDocument } from "./document/document";
import { targetImageLayer, visibleImageLayer } from "./document/framing";
import type { Point } from "./document/geometry";
import type { EditorHost } from "./editorHost";
import { openTray, takesKeys } from "./editorMode";
import { maxNewImageShortSide } from "./layers/image/image";
import { decodedImages } from "./render/decodedImages";
import { EyedropperHint } from "./shell/ColorOptions";
import { TrayHeight } from "./shell/ToolOptions";
import { shortcutGroups, toolsByKey } from "./shortcuts";
import { useStore } from "./store";
import {
	selectCanRedo,
	selectCanUndo,
	selectSelectedLayer,
	selectSelectedLayers,
} from "./store/selectors";
import { BUILT_IN_TOOLBAR } from "./tools/builtInSpecs";
import { BUILT_IN_TOOLS } from "./tools/builtInTools";
import { definitionOf, type ToolList } from "./tools/defineTool";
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

const parseCustomColor = (saved: unknown) => (isHexColor(saved) ? saved : null);

/**
 * The editor for the session's document, in the app that `host` gives it.
 * - `document`: the session's document as the app sees it. The editor draws
 *   the store's own, which differs while a tool previews its changes (see
 *   `Session`).
 * - `host`: the app's side; its save problem shows in the header and over
 *   the canvas.
 * - `tools`: the tools it offers, by id, the built-in ones unless given
 *   others (see `editorTools`). Read once: the list must not change while
 *   it's mounted, since each tool's hook runs every render.
 * - `toolbar`: the order of the dock's and the rail's buttons, mixing tool
 *   ids and the editor's own entries.
 */
export function Editor({
	document: opened,
	host,
	tools = BUILT_IN_TOOLS,
	toolbar = BUILT_IN_TOOLBAR,
}: {
	document: EditorDocument;
	host: EditorHost;
	tools?: ToolList;
	toolbar?: readonly string[];
}) {
	const { focused, saveProblem } = host;
	const document = useStore((state) => state.document) ?? opened;
	const [toolbox] = useState(() => {
		const specs = Object.fromEntries(
			Object.entries(tools).map(([id, tool]) => [id, tool.spec]),
		);
		const isAvailable = (id: string) => {
			const tool = tools[id];
			return tool ? (definitionOf(tool).available?.() ?? true) : true;
		};
		const entries = toolbarEntries(specs, toolbar, isAvailable);
		// Where each tool with a sheet opens it on a wide window: beside its
		// rail button.
		const sheetAnchors = Object.fromEntries(
			Object.entries(tools)
				.filter(([, tool]) => definitionOf(tool).views.Sheet)
				.map(([id]) => [id, createRef<ViewInstance>()]),
		);
		return {
			tools,
			specs,
			toolbar,
			entries,
			sheetAnchors,
			toolsByKey: toolsByKey(entries, specs, isAvailable),
			shortcutGroups: shortcutGroups(entries, specs, isAvailable),
		};
	});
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
		transformLayer,
		transformSelectedLayers,
		resizeBox,
		nudgeSelectedLayers,
		setLayerResizable,
		selectLayer,
		selectLayers,
		selectAll,
		toggleLayerSelected,
		undo,
		redo,
	} = actions;

	const canvasRef = useRef<EditorCanvasHandle>(null);
	const rootRef = useRef<ViewInstance>(null);

	// What the editor is doing, and what's open over it. A tool puts itself
	// down if its image goes away, or its photo does.
	const targetImage = targetImageLayer(document, selectedLayer);
	const [modeState, dispatchMode] = useEditorMode(
		{
			isAdjustable: (id) => visibleImageLayer(document, id) !== undefined,
			hasPhoto: targetImage !== null,
		},
		specs,
	);
	const { mode, eyedropper } = modeState;
	// The tool in the dock. While drawing, strokes on the canvas go into the
	// selected drawing, or a new one; while redacting, into the selected
	// brushed redaction, or a new one. While finding, taps on the canvas pick
	// what's found. While adjusting, the canvas holds still. While cutting
	// out, taps pick a subject, or strokes paint the cut. A tap away from what
	// the tool works on puts it down, as Escape does, keeping its work, but
	// leaves Cut's changed preview or Find's picks open for Done or Cancel.
	const tool = mode.type === "tool" ? mode.tool : null;
	// A tool that keeps a draft until Done takes the keys: Export would leave
	// the draft out, and an edit to the layers would change the document
	// under it.
	const draftOpen = takesKeys(mode, specs);
	const layersOpen = modeState.sheet === "layers";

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
		// On web, an image pasted or dropped onto the editor joins the canvas,
		// unless another screen or tool is in front of it.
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

	// Stable, so the sheets' swipes aren't rebuilt on every render.
	const closeLayers = useCallback(
		() => dispatchMode({ type: "closeLayers" }),
		[dispatchMode],
	);

	const {
		controllers,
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

	const openTool = tool ? controllers[tool] : undefined;
	// The tool that edits the selected layer in place, or styles it while
	// nothing is open.
	const selectedStyler = (selectedLayer && stylerOf(selectedLayer)) ?? null;
	const selectedEditor = (selectedLayer && editorOf(selectedLayer)) ?? null;
	const ToolInput = openTool?.definition.views.Input;
	const typing = tool !== null && specs[tool]?.takesKeys === "typing";
	const layout = useEditorLayout({
		typing,
		layersOpen,
		cardOpen: openTool?.definition.views.Card !== undefined,
		documentSize,
	});
	const { wide, layersBeside, dockInset, inspector, inspectorPinned } = layout;
	const toolOptionsOpen = openTray(mode) !== null;
	// The last color picked from a color picker, which every custom swatch
	// keeps while a preset is in use. Null until there's one. Like the tools'
	// settings, it's kept between sessions.
	const [customColor, setCustomColor] = usePreference(
		"customColor",
		parseCustomColor,
	);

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

	// A shape in Shape, a mark in Pen: what the open tool draws, and keeps
	// selected, so Delete takes it without putting the tool down. Pen outlines
	// a mark only when it was opened on it.
	const drawnSelected =
		canvasInput.input.type === "tool" &&
		restyles(canvasInput.input.tool, selectedLayer);
	const {
		panel,
		inBar,
		modeActions,
		toolEntries,
		busy,
		toolStarters,
		layerActions,
	} = useEditorChrome({
		specs,
		tool,
		controllers,
		selectedLayer,
		selectedCount: selectedLayers.length,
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
		done,
		putDown: putDownTool,
		startTool,
		selectAll,
		editSelected: () => {
			if (selectedLayer) editLayer(selectedLayer);
		},
		deleteSelected: () => {
			if (selectedLayerIds.length > 0) {
				editNotice.deleteLayers(selectedLayerIds);
			}
		},
		deselect: () => selectLayer(null),
		duplicate: duplicateSelectedLayers,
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
	// The sidebar stops above the dock, which stays usable.
	const layersPanel = (
		<LayersPanel
			{...layerList}
			layout={layersBeside ? "sidebar" : "sheet"}
			open={layersOpen}
			inert={draftOpen}
		/>
	);

	const hasImage = targetImage !== null;

	// What every tool's views read from the editor around them, and what the
	// dock, the bar, the trays, and the inspector read besides.
	const rightInset =
		layersBeside && !wide && layersOpen ? LAYERS_SIDEBAR_INSET : 0;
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
		cancel,
		previewUri: host.previewUri,
	};
	const panels: PanelContext = {
		controllers,
		layerActions,
	};

	// A tap on a selected layer a tool edits in place edits it there, from
	// where the tap landed.
	const editable = selectedEditor !== null && selectedLayer;
	const editSelectedAt =
		editable && ((point: Point) => editLayer(editable, point));

	// The layer the open tool edits in place, drawn by its `Draft` view.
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

	// The actions every selected layer shares, while the canvas selects: in
	// the header on a wide window, where they cover nothing, or else
	// floating by the selection.
	const selectionActions = selectedLayers.length > 0 &&
		canvasInput.input.type === "select" && (
			<LayerSelectionBar
				layers={selectedLayers}
				inBar={wide}
				canMoveForward={selectedPlace.canMoveForward}
				canMoveBackward={selectedPlace.canMoveBackward}
				onEdit={editable ? () => editLayer(editable) : undefined}
				onSetResizable={setLayerResizable}
				onArrange={selectedPlace.arrange}
				onDuplicate={duplicateSelectedLayers}
				onDelete={() => editNotice.deleteLayers(selectedLayerIds)}
			/>
		);

	return (
		<TrayHeight.Provider value={layout.setTrayHeight}>
			<EditorContext.Provider value={editorContext}>
				<View ref={rootRef} style={styles.container}>
					<EditorHeader
						wide={wide}
						title={host.title}
						saved={!saveProblem}
						onBack={leave}
						bar={
							inBar && modeActions ? (
								<ContextBarContent
									context={panels}
									panel={panel}
									chrome={modeActions}
									keepFocus={typing}
									after={wide ? selectionActions : undefined}
								/>
							) : undefined
						}
					>
						<HeaderActions
							// A tall window's inspector already shows the layers.
							layers={
								!inspectorPinned && (!tool || layersBeside)
									? {
											open: layersOpen,
											onToggle: () => dispatchMode({ type: "toggleLayers" }),
										}
									: undefined
							}
							canUndo={canUndo}
							canRedo={canRedo}
							onUndo={undo}
							onRedo={redo}
							onShortcuts={
								offersShortcutsHelp
									? () => dispatchMode({ type: "openShortcuts" })
									: undefined
							}
							onExport={draftOpen ? undefined : host.openExport}
						/>
					</EditorHeader>
					{/* The dock covers the stage's bottom, which runs under it. On a
					    wide screen the rail and inspector rest on it as cards. */}
					<CanvasStage
						ref={layout.stageRef}
						toBottom
						frameless={wide}
						onLayout={(event) => {
							const { width, height } = event.nativeEvent.layout;
							layout.setStage({ width, height });
						}}
					>
						<EditorCanvas
							ref={canvasRef}
							document={document}
							selectedLayers={selectedLayers}
							draft={draft}
							keepFocus={typing}
							previewUri={host.previewUri}
							onSelectLayer={selectLayer}
							onSelectLayers={selectLayers}
							onToggleSelectLayer={toggleLayerSelected}
							onTapSelectedLayer={editSelectedAt || undefined}
							onCommitTransform={transformLayer}
							onCommitGroupTransform={transformSelectedLayers}
							onResizeBox={resizeBox}
							onNudgeSelection={nudgeSelectedLayers}
							{...canvasInput}
							onToolInteractionEnd={() =>
								dispatchMode({ type: "closeToolOptions" })
							}
							onTapAway={tapAway}
							// Typing in place, text takes the undo, as it takes the keys.
							onUndo={
								draftOpen
									? undefined
									: () => {
											if (!canUndo) return;
											undo();
											hapticTick();
										}
							}
							bottomInset={layout.canvasInset.bottom}
							trayInset={layout.trayInset}
							leftInset={layout.canvasInset.left}
							rightInset={layout.canvasInset.right}
							selectionBar={wide ? undefined : selectionActions}
						/>
						{openTool?.definition.views.Stage && (
							<ToolStage tool={openTool} inset={layout.canvasInset} />
						)}
						{!wide && (
							<ToolTrays context={panels} modeState={modeState} panel={panel} />
						)}
						{wide && openTool?.definition.views.Card && (
							<ToolCard
								tool={openTool}
								inset={layout.canvasInset}
								left={layout.cardLeft}
							/>
						)}
						{eyedropper && (
							<EyedropperHint
								onCancel={() => dispatchMode({ type: "stopEyedropper" })}
							/>
						)}
						{announcements.map(([id, message]) => (
							<Announcement key={id} message={message} />
						))}
						{saveProblem && (
							<SaveErrorBanner
								message={saveProblem}
								onRetry={host.retrySave}
								rightInset={layout.coveredRight}
							/>
						)}
						{layersBeside && !wide && layersPanel}
						{wide && (
							<EditorRail
								tools={toolEntries}
								chosen={tool}
								busy={busy}
								hasImage={hasImage}
								startTool={toolStarters}
								tool={tool}
								putDownTool={putDownTool}
								sheetAnchors={toolbox.sheetAnchors}
							/>
						)}

						{/* Rendered after ToolTrays so taps on the dock reach it rather
						    than dismissing an open tray. */}
						{inspector ? (
							<EditorInspector layerList={layerList} layersInert={draftOpen} />
						) : !wide ? (
							<Dock
								panel={panel}
								footer={
									modeActions ? <DockFooter {...modeActions} /> : undefined
								}
								keyboardOverlap={layout.keyboardOverlap}
								rightInset={rightInset}
								keepFocus={typing}
							>
								<DockContent
									context={panels}
									panel={panel}
									idle={
										<ToolsPanel
											tools={toolEntries}
											busy={busy}
											hasImage={hasImage}
											startTool={toolStarters}
										/>
									}
								/>
							</Dock>
						) : null}
					</CanvasStage>
					{!layersBeside && layersPanel}
					{busyNotice && (
						<BusyBanner
							message={busyNotice.message}
							detail={busyNotice.detail}
							delayMs={busyNotice.delayMs}
							inset={{
								left: layout.canvasInset.left,
								right: layout.coveredRight ?? 0,
								bottom: layout.coveredBottom + space.md,
							}}
						/>
					)}
					{!busyNotice && editNotice.message && (
						<Toast
							message={editNotice.message}
							action="Undo"
							onAction={editNotice.undo}
							secondAction={editNotice.action}
							onDismiss={editNotice.dismiss}
							inset={{
								left: layout.canvasInset.left,
								right: layout.coveredRight ?? 0,
								bottom: layout.coveredBottom + space.md,
							}}
						/>
					)}
					{Object.entries(toolbox.sheetAnchors).map(([id, anchor]) => (
						<ToolSheet
							key={id}
							tool={controllers[id]}
							open={tool === id}
							anchor={wide ? anchor : undefined}
							onClose={putDownTool}
						/>
					))}

					{dragging && <DropOverlay label="Drop to add to the canvas" />}
					{typing && openTool && ToolInput && (
						<ToolInput controller={openTool.controller} />
					)}
					{modeState.shortcutsOpen && (
						<ShortcutsOverlay
							groups={toolbox.shortcutGroups}
							onClose={() => dispatchMode({ type: "closeShortcuts" })}
						/>
					)}
					{__DEV__ && <DevHud getSnapshot={decodedImages.snapshot} />}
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
