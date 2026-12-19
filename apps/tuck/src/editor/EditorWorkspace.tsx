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
import { hapticTick } from "@/platform/haptics";
import { usePreference } from "@/platform/usePreference";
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
import { layerBounds } from "./canvas/selection/layerBounds";
import { useLiveTransform } from "./canvas/selection/liveTransform";
import { restyles } from "./canvas/strokes/strokeBehaviors";
import { parseRulers, RULERS_KEY } from "./canvas/viewport/rulerTicks";
import { EditorOverlays } from "./chrome/EditorOverlays";
import type { EditorStageContent } from "./chrome/EditorStage";
import { toolbarEntries } from "./chrome/editorChrome";
import { useInert } from "./chrome/InertArea";
import {
	INSPECTOR_SPLIT_KEY,
	INSPECTOR_TAB_KEY,
	inspectorTabForRightPanel,
	parseInspectorSplitRatio,
	parseInspectorTab,
	wideInspectorForLayersKey,
} from "./chrome/inspectorLayout";
import { LayerSelectionBar } from "./chrome/LayerSelectionBar";
import { layerListProps } from "./chrome/layersPanel/LayersPanel";
import { PhoneEditorLayout } from "./chrome/PhoneEditorLayout";
import { useEditorChrome } from "./chrome/useEditorChrome";
import {
	INSPECTOR_OPEN_KEY,
	parseInspectorOpen,
	useEditorLayout,
} from "./chrome/useEditorLayout";
import { WideEditorLayout } from "./chrome/WideEditorLayout";
import { ColorPaletteContext, isCustomColor } from "./controls/ColorControls";
import {
	CUSTOM_COLOR_KEY,
	parseCustomColor,
	parseRecentColors,
	RECENT_COLORS_KEY,
	recordRecentColor,
	resolveRecentColors,
} from "./controls/recentColors";
import { TrayHeight, TrayKeyboardOverlap } from "./controls/ToolTray";
import {
	type EditorDocument,
	findLayer,
	originalCompareDocument,
} from "./document/document";
import {
	documentColors as extractDocumentColors,
	isBuiltInSwatchColor,
	normalizeHexColor,
} from "./document/documentColors";
import { framingAnchor } from "./document/framing";
import type { Point, Size } from "./document/geometry";
import type { EditorHost } from "./editorHost";
import {
	type EditorModeAction,
	type EditorModeState,
	openTray,
	takesKeys,
	toolIn,
} from "./editorMode";
import { useLayerClipboard } from "./layerClipboard";
import { isFlippableLayer, type Layer } from "./layers/layer";
import { groupOfLayers } from "./layers/layerEdits";
import { supportsShapeLabel } from "./layers/shape/shape";
import type { FlipAxis } from "./layers/strokes";
import { useRedrawn } from "./render/fonts";
import { sampleColor } from "./render/renderDocument";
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
import type { useEditNotice } from "./useEditNotice";
import {
	offersShortcutsHelp,
	useEditorShortcuts,
	useOriginalCompareKey,
	useToolKeys,
} from "./useEditorShortcuts";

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
	const canUndo = useStore(selectCanUndo);
	const canRedo = useStore(selectCanRedo);
	const actions = useStore((state) => state.actions);

	const [staticToolbox] = useState(buildStaticToolbox);
	const liveTransform = useLiveTransform();
	// Out of the tab order and accessibility tree under the export sheet.
	const rootRef = useInert(!focused);
	const stickerAnchor = useRef<ViewInstance>(null);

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
		supportsShapeLabel(selectedLayer.shape)
			? selectedLayer
			: null;
	const editSelected = (point?: Point) => {
		if (editableText) tools.editTextLayer(editableText, point);
		else if (editableShape) tools.editShapeLabel(editableShape, point);
	};
	const handleDoubleTapLayer = (id: string, point: Point) => {
		const layer = findLayer(document, id);
		if (
			layer?.type === "shape" &&
			!layer.locked &&
			supportsShapeLabel(layer.shape)
		) {
			tools.editShapeLabel(layer, point);
		}
	};
	const deleteSelected = () => {
		const ids = selectedLayers.flatMap(({ id, locked }) => (locked ? [] : id));
		if (ids.length > 0) editNotice.deleteLayers(ids);
	};
	const flipSelected = (axis: FlipAxis) => {
		if (selectedLayers.length !== 1 || !selectedLayer) return;
		if (!isFlippableLayer(selectedLayer)) return;
		const anchorId = framingAnchor(document).layer?.id;
		if (selectedLayer.locked && selectedLayer.id !== anchorId) return;
		actions.flipLayer(selectedLayer.id, axis, layerBounds);
	};

	const [zen, setZen] = useState(false);
	const [dockedInspectorOpen, setDockedInspectorOpen] = usePreference(
		INSPECTOR_OPEN_KEY,
		parseInspectorOpen,
	);
	const [floatingInspectorOpen, setFloatingInspectorOpen] = useState(false);
	const [inspectorTab, setInspectorTab] = usePreference(
		INSPECTOR_TAB_KEY,
		parseInspectorTab,
	);
	const [inspectorSplitRatio, setInspectorSplitRatio] = usePreference(
		INSPECTOR_SPLIT_KEY,
		parseInspectorSplitRatio,
	);
	const layout = useEditorLayout({
		typing,
		dockedInspectorOpen,
		floatingInspectorOpen,
		zen,
	});
	const { wide, inspectorDocked, inspectorOpen, dockInset } = layout;
	const inspectorVisible = wide && !zen && inspectorOpen;
	const floatingInspectorVisible =
		wide && !zen && !inspectorDocked && floatingInspectorOpen;

	// Reveal the right inspector (and leave Zen / Layers-only) when opening a
	// tool whose controls live in the inspector's right panel (Crop, Cut, Find,
	// Adjust), or leave Zen when opening Stickers so its rail anchor is mounted.
	const toolSessionKey =
		mode.type === "tool" ? `${mode.tool}-${mode.sessionId}` : null;
	const prevToolSessionRef = useRef<string | null>(toolSessionKey);
	useEffect(() => {
		if (toolSessionKey === prevToolSessionRef.current) return;
		prevToolSessionRef.current = toolSessionKey;
		if (!wide || tool === null) return;
		if (tool === "sticker") {
			setZen(false);
			return;
		}
		if (BUILT_IN_SPECS[tool].rightPanel !== true) return;
		setZen(false);
		if (inspectorDocked) setDockedInspectorOpen(true);
		else setFloatingInspectorOpen(true);
		setInspectorTab(inspectorTabForRightPanel);
	}, [
		toolSessionKey,
		wide,
		tool,
		inspectorDocked,
		setDockedInspectorOpen,
		setInspectorTab,
	]);

	// Wide Adjust opens in PropertiesPanel rather than a tool mode; ensure the
	// inspector is visible and not parked on Layers-only.
	const prevAdjustRevealRef = useRef(tools.adjustReveal);
	useEffect(() => {
		if (tools.adjustReveal === prevAdjustRevealRef.current) return;
		prevAdjustRevealRef.current = tools.adjustReveal;
		if (!wide) return;
		setZen(false);
		if (inspectorDocked) setDockedInspectorOpen(true);
		else setFloatingInspectorOpen(true);
		setInspectorTab(inspectorTabForRightPanel);
	}, [
		tools.adjustReveal,
		wide,
		inspectorDocked,
		setDockedInspectorOpen,
		setInspectorTab,
	]);

	const toggleZen = () => setZen((active) => !active);
	const toggleInspector = () => {
		if (zen) {
			setZen(false);
			if (inspectorDocked) setDockedInspectorOpen(true);
			else setFloatingInspectorOpen(true);
			return;
		}
		if (inspectorDocked) setDockedInspectorOpen((open) => !open);
		else setFloatingInspectorOpen((open) => !open);
	};
	const toggleWideLayers = () => {
		const next = wideInspectorForLayersKey({
			zen,
			inspectorOpen,
			tab: inspectorTab,
		});
		setZen(next.zen);
		if (inspectorDocked) setDockedInspectorOpen(next.inspectorOpen);
		else setFloatingInspectorOpen(next.inspectorOpen);
		setInspectorTab(next.tab);
	};
	const closeFloatingInspector = () => setFloatingInspectorOpen(false);

	const [canvasZoom, setCanvasZoom] = useState<CanvasZoomState>({
		percent: 0,
		zoomed: false,
	});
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
	// Persisted MRU custom/eyedropper swatches, keeping legacy `customColor`
	// intact so earlier saved preferences carry over seamlessly.
	const [legacyCustomColor, setLegacyCustomColor] = usePreference(
		CUSTOM_COLOR_KEY,
		parseCustomColor,
	);
	const [savedRecentColors, setSavedRecentColors] = usePreference(
		RECENT_COLORS_KEY,
		parseRecentColors,
	);
	const recentColors = useMemo(
		() => resolveRecentColors(savedRecentColors, legacyCustomColor),
		[savedRecentColors, legacyCustomColor],
	);
	const customColor = recentColors[0] ?? legacyCustomColor;
	const projectColors = useMemo(
		() => extractDocumentColors(document),
		[document],
	);
	const colorPalette = useMemo(
		() => ({ documentColors: projectColors, recentColors }),
		[projectColors, recentColors],
	);
	const recordCustomColor = useCallback(
		(color: string) => {
			const normalized = normalizeHexColor(color);
			if (!normalized || isBuiltInSwatchColor(normalized)) return;
			setSavedRecentColors((prev) =>
				recordRecentColor(
					resolveRecentColors(prev, legacyCustomColor),
					normalized,
				),
			);
			setLegacyCustomColor(normalized);
		},
		[legacyCustomColor, setLegacyCustomColor, setSavedRecentColors],
	);
	const [rulersShown, setRulersShown] = usePreference(RULERS_KEY, parseRulers);
	const effectiveRulers = wide && !zen && rulersShown;
	const toggleRulers = () => {
		if (zen) {
			setZen(false);
			setRulersShown(true);
			return;
		}
		setRulersShown((shown) => !shown);
	};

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

	// Back puts the open tool down, applying what it picked.
	const leave = () => {
		tools.leaveTool();
		host.leave();
	};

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
		deleteDrawn: drawnSelected
			? () => editNotice.deleteLayer(selectedLayer.id)
			: undefined,
		onRestylePreview: setInspectorRestyling,
	});

	useEditorShortcuts({
		toolsByKey: staticToolbox.toolsByKey,
		// The shortcuts list takes the keys over any tool.
		enabled: focused && (!draftOpen || modeState.shortcutsOpen),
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
		toggleRulers,
		toggleInspector,
		toggleWideLayers,
		closeInspector: closeFloatingInspector,
		toggleZen,
		editSelected,
		deleteSelected,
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
		cancel: tools.cancel,
		previewUri,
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

	// In the options bar on a wide window, or anchored above the dock on phone.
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
				onCopy={clipboard.copy}
				onCopyStyle={styleClipboard.copyStyle}
				onPasteStyle={
					styleClipboard.canPasteStyle ? styleClipboard.pasteStyle : undefined
				}
				onDelete={deleteSelected}
				onRestylePreview={setInspectorRestyling}
			/>
		);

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
	const contextMenuEligible =
		Platform.OS === "web" &&
		!draftOpen &&
		!showingOriginal &&
		eyedropper === null &&
		tool !== "cut" &&
		tool !== "fill" &&
		tool !== "crop" &&
		tool !== "find";
	const stickerAction = contextMenuEligible
		? tools.addToStickers(selectedLayers)
		: null;
	const selectedGroup = groupOfLayers(document, selectedLayerIds);
	const lockSelected = () => {
		if (selectedLayers.length === 1 && selectedLayer) {
			actions.setLayerLocked(selectedLayer.id, true);
		} else if (selectedGroup) {
			actions.setLayerGroupLocked(selectedGroup.id, true);
		} else if (selectedLayers.length > 0) {
			actions.lockSelectedLayers();
		}
	};
	const hideSelected = () => {
		if (selectedLayers.length === 1 && selectedLayer) {
			actions.setLayerHidden(selectedLayer.id, true);
		} else if (selectedGroup) {
			actions.setLayerGroupHidden(selectedGroup.id, true);
		} else if (selectedLayers.length > 0) {
			actions.hideSelectedLayers();
		}
	};
	const stage: EditorStageContent = {
		canvas: {
			ref: canvasRef,
			document: showingOriginal ? compareDocument : shownDocument,
			live: liveTransform,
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
			contextMenu: contextMenuEligible
				? {
						wide,
						rulersShown: effectiveRulers,
						zen,
						actions: {
							onEditText: editableText
								? () => tools.editTextLayer(editableText)
								: undefined,
							onEditShapeLabel: editableShape
								? () => tools.editShapeLabel(editableShape)
								: undefined,
							onEditDrawing:
								selectedLayer?.type === "drawing" && !selectedLayer.locked
									? tools.layerStarters.pen
									: undefined,
							onCopy: clipboard.copy,
							onCut: clipboard.cut,
							onPaste: clipboard.paste ? () => void clipboard.paste?.() : null,
							onDuplicate: actions.duplicateSelectedLayers,
							onCopyStyle: styleClipboard.copyStyle,
							onPasteStyle: styleClipboard.canPasteStyle
								? styleClipboard.pasteStyle
								: null,
							onArrange: actions.arrangeSelectedLayers,
							onFlip: flipSelected,
							onGroup: actions.groupSelectedLayers,
							onUngroup: actions.ungroupSelection,
							addToStickers: stickerAction
								? {
										label: stickerAction.label,
										disabled: stickerAction.disabled,
										onPress: stickerAction.onPress,
									}
								: null,
							onLock: lockSelected,
							onHide: hideSelected,
							onDelete: deleteSelected,
							onSelectAll: actions.selectAll,
							onZoom: (target) => canvasRef.current?.zoom(target),
							onToggleRulers: toggleRulers,
							onToggleZen: toggleZen,
						},
					}
				: undefined,
			onSelectLayer: actions.selectLayer,
			onSelectLayers: actions.selectLayers,
			onToggleSelectLayers: actions.toggleLayersSelected,
			onTapSelectedLayer: editableText ? editSelected : undefined,
			onDoubleTapLayer: handleDoubleTapLayer,
			onCommitTransform: actions.transformLayer,
			onCommitGroupTransform: actions.transformSelectedLayers,
			onDuplicateLayersAt: actions.duplicateLayersAt,
			onResizeBox: actions.resizeBox,
			onCommitControl: actions.setControlPoint,
			onNudgeSelection: actions.nudgeSelectedLayers,
			onToolStroke: finishStroke,
			onToolInteractionEnd: () => dispatchMode({ type: "closeToolOptions" }),
			// A tap away mustn't drop unapplied tool work.
			onTapAway: hasUnappliedWork ? undefined : tools.putDownTool,
			// Typing in place, text takes the undo, as it takes the keys.
			onUndo: draftOpen
				? undefined
				: () => {
						if (!canUndo) return;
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
										onBack: leave,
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
										},
										onExport: headerActions.onExport,
										onZoom: (target) => canvasRef.current?.zoom(target),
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
										zoomPercent: canvasZoom.percent,
										zoomed: canvasZoom.zoomed,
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
										canvasZoom.zoomed && canvasZoom.percent > 0
											? canvasZoom.percent
											: null
									}
									layerCount={document.layers.length}
									onBack={leave}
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
