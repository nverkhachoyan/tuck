import { EditMenu, type EditMenuTheme } from "@tuck/skia-text-input";
import {
	type ReactNode,
	type Ref,
	useCallback,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type AccessibilityRole,
	type LayoutChangeEvent,
	PixelRatio,
	Platform,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import {
	GestureDetector,
	useSimultaneousGestures,
} from "react-native-gesture-handler";
import { useDerivedValue, useSharedValue } from "react-native-reanimated";
import { Canvas, Group } from "react-native-skia";
import { Surface } from "@/ui/controls/Surface";
import { compactControls } from "@/ui/density";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography } from "@/ui/theme";
import type { EditorDocument } from "../document/document";
import {
	type GroupTransformChange,
	type Point,
	type Rect,
	type Transform,
	toDocumentSpace,
} from "../document/geometry";
import type { Layer } from "../layers/layer";
import { maxCanvasTextureSize } from "../render/canvasPhotos";
import { BrushSizeReadout, BrushSizeSlider } from "./BrushSizeSlider";
import { EditorScene, type SceneDraft } from "./EditorScene";
import { FitButton } from "./FitButton";
import { fullImageLayerIds } from "./imageResolution";
import { type BrushSizing, placeBrushSlider } from "./input/brushSizing";
import { cursorStyle } from "./input/canvasCursor";
import {
	type CanvasInput,
	inputRules,
	type LiveAdjustment,
	outlinedLayerFor,
	spacePanRules,
} from "./input/canvasInput";
import type { ToolStroke } from "./input/canvasTool";
import { useBrushScrub, useLiveBrushSize } from "./input/useBrushSizing";
import {
	useBrushRing,
	useBrushSizeCursor,
	useCanvasCursor,
} from "./input/useCanvasCursor";
import { useCanvasDragRouter } from "./input/useCanvasDragRouter";
import {
	useCanvasTap,
	useLoneFinger,
	useTwoFingerTap,
} from "./input/useCanvasTap";
import { useDialDrag } from "./input/useDialDrag";
import {
	useEditTextGesture,
	useKeepTextFocus,
} from "./input/useEditTextGesture";
import { useModifierKeys } from "./input/useModifierKeys";
import { useRegionTap } from "./input/useRegionTap";
import { useToolStroke } from "./input/useToolStroke";
import { MatGrid } from "./MatGrid";
import type { CanvasRegion } from "./RegionOutline";
import {
	type GroupFrame,
	groupAt,
	idsToToggle,
} from "./selection/groupSelection";
import { handleUnder } from "./selection/handleMetrics";
import {
	findLayerAt,
	insidePaddedBox,
	type LayerTarget,
} from "./selection/hitTest";
import { layerTargets } from "./selection/layerTargets";
import {
	type LiveTransform,
	SELECTION_GROUP_ID,
} from "./selection/liveTransform";
import { SelectionBarFrame } from "./selection/SelectionBarFrame";
import { CaughtOutlines, MarqueeBox } from "./selection/SelectionOverlay";
import { useLayerTransformGesture } from "./selection/useLayerTransformGesture";
import { useMarqueeGesture } from "./selection/useMarqueeGesture";
import { useSelectionFrame } from "./selection/useSelectionFrame";
import { cutImageId, dimExceptId } from "./strokes/strokeBehaviors";
import { strokeRendererOf } from "./strokes/strokeRenderers";
import { Rulers } from "./viewport/Rulers";
import { RULER_DEPTH } from "./viewport/rulerTicks";
import { useCanvasZoom } from "./viewport/useCanvasZoom";
import { useSpacePan } from "./viewport/useSpacePan";
import { useViewGesture } from "./viewport/useViewGesture";
import {
	type DocumentViewport,
	documentPointToView,
	PHOTO_INSET,
	type ViewFrame,
	viewPointToDocument,
	visibleDocumentArea,
	visibleFrameArea,
	type ZoomTarget,
} from "./viewport/viewport";
import { ZoomPill } from "./viewport/ZoomPill";

const SELECT: CanvasInput = { type: "select" };
// Fit's height and its margin under it.
const FIT_CLEARANCE = 34 + space.sm;
const NO_LAYERS: readonly Layer[] = [];
const NO_IDS: readonly string[] = [];
const NO_REGIONS: readonly CanvasRegion[] = [];
const NO_FULL_IMAGES: ReadonlySet<string> = new Set();

// Hands VoiceOver's touches on the canvas to its gestures. React Native passes
// this iOS trait through, but its types leave it out.
const DIRECT_TOUCH = "allowsDirectInteraction" as AccessibilityRole;

type EditorCanvasProps = {
	ref?: Ref<EditorCanvasHandle>;
	document: EditorDocument;
	// What a drag of the selection writes each frame (`useLiveTransform`),
	// which the panel's Properties read too.
	live: LiveTransform;
	// Locked ones are outlined and otherwise left alone.
	selectedLayers?: readonly Layer[];
	input?: CanvasInput;
	// Lets a drag on the canvas change the open tool's brush.
	brushSizing?: BrushSizing | null;
	draft?: SceneDraft | null;
	adjusting?: LiveAdjustment | null;
	keepFocus?: boolean;
	// On web, holding Space makes a drag pan the view.
	spacePans?: boolean;
	previewUri?: (uri: string) => string | null;
	previewLongSide?: number;
	onSelectLayer?: (id: string | null) => void;
	onSelectLayers?: (ids: readonly string[]) => void;
	onToggleSelectLayers?: (ids: readonly string[]) => void;
	// Point is in document space.
	onTapSelectedLayer?: (point: Point) => void;
	onCommitTransform?: (id: string, transform: Transform) => void;
	onCommitGroupTransform?: (change: GroupTransformChange) => void;
	onResizeBox?: (
		id: string,
		transform: Transform,
		width: number,
		height: number,
	) => void;
	// Offset is in document space.
	onNudgeSelection?: (dx: number, dy: number) => void;
	onToolStroke?: (stroke: ToolStroke) => void;
	onToolInteractionEnd?: () => void;
	// Puts the tool down; the tap then selects what's under it.
	onTapAway?: () => void;
	onUndo?: () => void;
	// Insets covered by floating chrome; `trayInset` is excluded from the fit so
	// opening a tray holds the document still while zoom can still rise clear.
	bottomInset?: number;
	trayInset?: number;
	leftInset?: number;
	rightInset?: number;
	selectionBar?: ReactNode;
	// VoiceOver goes by position, so a canvas left under a panel comes up between
	// the panel's rows.
	behindPanel?: boolean;
	// Set on a wide window, whose pill has the zoom and the rulers' toggle in place
	// of the phone's Fit.
	onToggleRulers?: () => void;
	// Rulers along the top and left, and the grid on the mat.
	rulers?: boolean;
};

export type EditorCanvasHandle = {
	// Distance is in screen pixels.
	nudgeSelection: (dx: number, dy: number) => void;
	zoom: (to: ZoomTarget) => void;
	zoomToArea: (rect: Rect) => void;
	// Visible portion of the document in document space, or undefined before layout.
	visibleArea: () => Rect | undefined;
};

export function EditorCanvas({
	ref,
	document,
	live,
	selectedLayers: chosenLayers = NO_LAYERS,
	input = SELECT,
	brushSizing = null,
	draft = null,
	adjusting = null,
	keepFocus = false,
	spacePans = false,
	previewUri,
	previewLongSide,
	onSelectLayer,
	onSelectLayers,
	onToggleSelectLayers,
	onTapSelectedLayer,
	onCommitTransform,
	onCommitGroupTransform,
	onResizeBox,
	onNudgeSelection,
	onToolStroke,
	onToolInteractionEnd,
	onTapAway,
	onUndo,
	bottomInset = 0,
	trayInset = 0,
	leftInset = 0,
	rightInset = 0,
	selectionBar,
	behindPanel = false,
	onToggleRulers,
	rulers = false,
}: EditorCanvasProps) {
	const [size, setSize] = useState({ width: 0, height: 0 });
	const [imageFailed, setImageFailed] = useState(false);
	const containerRef = useRef<ViewInstance>(null);
	const {
		shift: aspectLocked,
		alt: altHeld,
		mod: singleHeld,
	} = useModifierKeys();
	useKeepTextFocus(containerRef, keepFocus);

	const handleImageError = useCallback((error: unknown) => {
		console.warn("Couldn't load an image layer", error);
		setImageFailed(true);
	}, []);

	const handleLayout = (event: LayoutChangeEvent) => {
		const { width, height } = event.nativeEvent.layout;
		setSize({ width, height });
	};

	const rulerDepth = rulers ? RULER_DEPTH : 0;
	// Stable between renders: the gesture captures these, and rebuilds when
	// they change.
	const documentSize = useMemo(
		() => ({ width: document.width, height: document.height }),
		[document.width, document.height],
	);
	const frame = useMemo<ViewFrame>(
		() => ({
			documentSize,
			area: {
				x: leftInset + rulerDepth,
				y: rulerDepth,
				width: size.width - leftInset - rightInset - rulerDepth,
				height: size.height - bottomInset + trayInset - rulerDepth,
			},
			inset: PHOTO_INSET,
			covered: trayInset,
		}),
		[
			documentSize,
			size,
			bottomInset,
			trayInset,
			leftInset,
			rightInset,
			rulerDepth,
		],
	);
	const {
		zoom,
		viewport,
		shownViewport,
		commitViewport,
		tapOnNothing,
		zoomView,
		zoomToArea,
		visibleArea,
	} = useCanvasZoom(frame, containerRef);
	const { scale } = viewport;
	const [fullImageIds, setFullImageIds] =
		useState<ReadonlySet<string>>(NO_FULL_IMAGES);
	const pixelRatio =
		Platform.OS === "web" ? window.devicePixelRatio || 1 : PixelRatio.get();
	const nextFullImageIds =
		previewUri && previewLongSide && scale > 0
			? fullImageLayerIds(document.layers, fullImageIds, {
					viewScale: scale,
					pixelRatio,
					visibleDocument: visibleDocumentArea(frame, viewport),
					visibleFrame: visibleFrameArea(frame, viewport),
					previewLongSide,
					maxTextureSize: maxCanvasTextureSize(),
				})
			: NO_FULL_IMAGES;
	if (nextFullImageIds !== fullImageIds) {
		setFullImageIds(nextFullImageIds);
	}
	const shownTransform = useDerivedValue(() => [
		{ translateX: shownViewport.offsetX.value },
		{ translateY: shownViewport.offsetY.value },
		{ scale: shownViewport.scale.value },
	]);

	const targets = useMemo(
		() => (scale > 0 ? layerTargets(document, scale) : []),
		[document, scale],
	);
	const sharedTargets = useSharedValue<readonly LayerTarget[]>([]);
	useLayoutEffect(() => {
		sharedTargets.value = targets;
	}, [sharedTargets, targets]);

	const selectedLayers = useMemo(
		() =>
			chosenLayers.some((layer) => layer.locked)
				? chosenLayers.filter((layer) => !layer.locked)
				: chosenLayers,
		[chosenLayers],
	);
	const selectedLayer =
		selectedLayers.length === 1 ? selectedLayers[0] : undefined;
	const selectedLayerId = selectedLayer?.id ?? null;
	const selectedLayerIds = useMemo(
		() =>
			selectedLayers.length === 0
				? NO_IDS
				: selectedLayers.map((layer) => layer.id),
		[selectedLayers],
	);
	const panning = useSpacePan(spacePans);
	const inputRulesNow = inputRules(
		input,
		zoom !== null,
		selectedLayer,
		selectedLayers.length > 0,
	);
	const rules = panning ? spacePanRules(inputRulesNow) : inputRulesNow;
	const tool = input.type === "tool" ? input.tool : null;
	const isSelect = input.type === "select" && !panning;
	const isMarquee = isSelect && input.marquee === true;
	const isBox = isSelect && input.box === true;
	const dragsSelection = rules.selection === "drags" && !panning;

	const {
		movableLayers,
		selectionFrame,
		groups,
		handleCommitGroup,
		handleResize,
	} = useSelectionFrame({
		document,
		selectionRule: rules.selection,
		selectedLayer,
		selectedLayers,
		live,
		onCommitGroupTransform,
		onResizeBox,
	});
	const sharedGroups = useSharedValue<readonly GroupFrame[]>([]);
	useLayoutEffect(() => {
		sharedGroups.value = groups;
	}, [sharedGroups, groups]);

	const toDocument = useCallback(
		(screenX: number, screenY: number) =>
			viewPointToDocument(viewport, { x: screenX, y: screenY }),
		[viewport],
	);

	const handleAt = useCallback(
		(screenX: number, screenY: number) =>
			selectionFrame.state
				? handleUnder(
						selectionFrame.state.transform,
						selectionFrame.state.box,
						selectionFrame.state.resizeMode,
						toDocument(screenX, screenY),
						scale,
					)
				: null,
		[selectionFrame.state, toDocument, scale],
	);

	const layerAt = useCallback(
		(screenX: number, screenY: number) =>
			findLayerAt(targets, toDocument(screenX, screenY))?.id ?? null,
		[targets, toDocument],
	);

	const selectAt = useCallback(
		(id: string | null) => {
			const group =
				id === null || singleHeld.value || !onSelectLayers
					? null
					: groupAt(groups, id, selectedLayerIds);
			if (group) onSelectLayers?.(group.ids);
			else onSelectLayer?.(id);
		},
		[groups, onSelectLayer, onSelectLayers, selectedLayerIds, singleHeld],
	);

	const tapAway = useCallback(
		(point: Point) => {
			if (!onTapAway) return;
			onTapAway();
			selectAt(findLayerAt(targets, point)?.id ?? null);
		},
		[onTapAway, selectAt, targets],
	);
	const lookups = useMemo(
		() => ({ handleAt, layerAt, toDocument, tapAway }),
		[handleAt, layerAt, toDocument, tapAway],
	);

	const handleTap = useCallback(
		(screenX: number, screenY: number, byMouse: boolean) => {
			// A click on a handle that did not become a drag keeps the selection.
			if (scale === 0 || lookups.handleAt(screenX, screenY)) return;
			const id = lookups.layerAt(screenX, screenY);
			const toggle = (layerId: string) =>
				onToggleSelectLayers?.(
					singleHeld.value
						? [layerId]
						: idsToToggle(groups, layerId, selectedLayerIds),
				);
			if (aspectLocked.value && onToggleSelectLayers) {
				if (id !== null) toggle(id);
				return;
			}
			tapOnNothing(id === null ? { x: screenX, y: screenY } : null);
			if (id !== null && isMarquee && !byMouse) {
				toggle(id);
			} else if (id !== null && !isMarquee && id === selectedLayerId) {
				onTapSelectedLayer?.(lookups.toDocument(screenX, screenY));
			} else {
				selectAt(id);
			}
		},
		[
			aspectLocked,
			groups,
			isMarquee,
			lookups,
			onTapSelectedLayer,
			onToggleSelectLayers,
			scale,
			selectAt,
			selectedLayerId,
			selectedLayerIds,
			singleHeld,
			tapOnNothing,
		],
	);

	const handleMarquee = useCallback(
		(caught: readonly string[], replace: boolean) => {
			if (replace) onSelectLayers?.(caught);
			else if (caught.length > 0) {
				onSelectLayers?.([...selectedLayerIds, ...caught]);
			}
		},
		[onSelectLayers, selectedLayerIds],
	);

	const {
		showsBox,
		shouldTakeTransform,
		shouldTakeMarquee,
		shouldTakeOneFingerPan,
		shouldTakeStroke,
		shouldTakeBrushSize,
	} = useCanvasDragRouter({
		input,
		rules,
		panning,
		sizesBrush: brushSizing !== null,
		live,
		viewport,
		sharedTargets,
		altHeld,
		shiftHeld: aspectLocked,
	});

	const movesSelectionAt = useCallback(
		(screenX: number, screenY: number) =>
			selectionFrame.state !== undefined &&
			!altHeld.value &&
			insidePaddedBox(
				selectionFrame.state.transform,
				selectionFrame.state.box,
				toDocument(screenX, screenY),
				scale,
			),
		[altHeld, scale, selectionFrame.state, toDocument],
	);

	const { cursor, setCursor, handleHover, handleHoverEnd } = useCanvasCursor({
		scale,
		lookups,
		selectionRotation: selectionFrame.state?.transform.rotation ?? null,
		selectedLayerIds,
		dragsSelection: dragsSelection || isMarquee,
		movesSelectionAt: isSelect ? movesSelectionAt : null,
		targets,
		zoom,
	});

	const handleCommit = useCallback(
		(id: string, transform: Transform) => onCommitTransform?.(id, transform),
		[onCommitTransform],
	);

	const isTool = input.type === "tool" && !panning;
	const isEditText = input.type === "editText" && !panning;
	const isRegions = input.type === "regions" && !panning;
	const isDial = input.type === "dial" && !panning;

	// Only for tools used on the canvas: while it's on, a VoiceOver swipe that
	// starts here draws instead of moving to the next control.
	const directTouch = isTool || isRegions || isMarquee || isBox;

	const loneFinger = useLoneFinger();
	const gesture = useLayerTransformGesture({
		live,
		aspectLocked,
		layers: sharedTargets,
		groups: sharedGroups,
		singleHeld,
		viewport,
		documentSize,
		alone: loneFinger.alone,
		onTap: handleTap,
		onSelect: isMarquee ? undefined : onSelectLayer,
		onSelectGroup: onSelectLayers,
		onCommit: handleCommit,
		onCommitGroup: handleCommitGroup,
		onResize: handleResize,
		onHover: handleHover,
		onHoverEnd: handleHoverEnd,
		shouldTakeDrag: shouldTakeTransform,
		dragOnly: dragsSelection,
		enabled: isSelect || dragsSelection,
	});
	const { marqueeGesture, marqueeBox } = useMarqueeGesture({
		viewport,
		layers: sharedTargets,
		altHeld,
		shiftHeld: aspectLocked,
		touchReplaces: isBox,
		shouldTakeDrag: shouldTakeMarquee,
		onFinish: handleMarquee,
		enabled: showsBox,
	});
	const viewGesture = useViewGesture({
		shown: shownViewport,
		frame,
		live,
		twoFingers: rules.twoFingers === "view",
		shouldTakeOneFingerDrag: shouldTakeOneFingerPan,
		onCommit: commitViewport,
	});
	const nudgeSelection = useCallback(
		(dx: number, dy: number) => {
			if (selectedLayers.length === 0 || scale === 0) return;
			onNudgeSelection?.(dx / scale, dy / scale);
		},
		[selectedLayers.length, scale, onNudgeSelection],
	);

	const textGesture = useEditTextGesture({
		edit: isEditText ? input : null,
		viewport,
		onCursor: setCursor,
		enabled: isEditText,
	});

	const ring = useBrushRing();
	const { paintGesture, liveStroke } = useToolStroke({
		tool,
		viewport,
		scale,
		documentSize,
		document,
		targets,
		selectedLayer,
		lookups,
		shouldTakeDrag: shouldTakeStroke,
		onToolStroke,
		onSelectLayer,
		onToolInteractionEnd,
		hover: ring,
		enabled: isTool,
	});
	const liveBrushSize = useLiveBrushSize(brushSizing);
	const sizesByAltDrag =
		Platform.OS === "web" && isTool && brushSizing !== null;
	const brushScrub = useBrushScrub({
		sizing: brushSizing,
		live: liveBrushSize,
		shouldTakeDrag: shouldTakeBrushSize,
		enabled: sizesByAltDrag,
	});
	const sizingCursor = useBrushSizeCursor(
		altHeld,
		liveBrushSize.active,
		sizesByAltDrag,
	);
	// What the dock or a panel leaves clear of the canvas.
	const clearArea = {
		width: size.width - rightInset,
		height: size.height - bottomInset,
	};
	const edgeSlider =
		brushSizing && isTool && !compactControls && trayInset === 0 && scale > 0
			? placeBrushSlider(rulerDepth, clearArea.height, {
					margin: space.sm,
					clearBelow: FIT_CLEARANCE,
				})
			: null;
	const cuttingOutId = cutImageId(tool);
	const outlinedLayer = outlinedLayerFor(input, {
		layers: document.layers,
		selectedLayer: chosenLayers.length === 1 ? chosenLayers[0] : undefined,
	});
	const handleIdleTap = useCallback(
		(screenX: number, screenY: number) => {
			if (scale === 0) return;
			lookups.tapAway(lookups.toDocument(screenX, screenY));
		},
		[lookups, scale],
	);
	const idleGesture = useCanvasTap(handleIdleTap, loneFinger.alone, {
		enabled: isDial,
	});
	const dialGesture = useDialDrag(
		isDial ? input.drag : null,
		idleGesture,
		isDial,
	);
	const regionGesture = useRegionTap({
		input: isRegions ? input : null,
		scale,
		lookups,
		targets,
		document,
		documentSize,
		tapOnNothing,
		alone: loneFinger.alone,
		enabled: isRegions,
	});

	const undoGesture = useTwoFingerTap(
		useCallback(() => onUndo?.(), [onUndo]),
		onUndo !== undefined,
	);

	// Keep the gesture list constant so RNGH v3 does not warn about changing
	// memo dependency counts on web; inactive gestures stay disabled.
	const canvasGesture = useSimultaneousGestures(
		loneFinger.gesture,
		gesture,
		marqueeGesture,
		paintGesture,
		brushScrub,
		ring.hover,
		textGesture,
		regionGesture,
		dialGesture,
		viewGesture,
		undoGesture,
	);

	useImperativeHandle(
		ref,
		() => ({ nudgeSelection, zoom: zoomView, zoomToArea, visibleArea }),
		[nudgeSelection, zoomView, zoomToArea, visibleArea],
	);

	return (
		<View style={styles.container}>
			<GestureDetector gesture={canvasGesture}>
				<View
					ref={containerRef}
					style={[
						styles.container,
						cursorStyle(
							sizingCursor ??
								(rules.cursor === "hover" ? cursor : rules.cursor),
						),
					]}
					onLayout={handleLayout}
				>
					{/* sRGB, like export's offscreen surface: filters and adjustments
				    work in the canvas's color space, so a P3 one would look stronger. */}
					<Canvas style={styles.canvas} colorSpace="srgb">
						{rulers && scale > 0 && (
							<MatGrid
								shown={shownViewport}
								view={size}
								documentSize={documentSize}
							/>
						)}
						{scale > 0 && (
							<Group transform={shownTransform}>
								<EditorScene
									document={document}
									selectedLayerId={selectionFrame.id}
									draft={draft}
									viewScale={shownViewport.scale}
									settledScale={scale}
									live={live}
									stroke={liveStroke}
									outlinedLayer={outlinedLayer}
									groupMembers={
										selectionFrame.groupIds.length > 0
											? movableLayers
											: NO_LAYERS
									}
									marquee={marqueeBox}
									adjusting={adjusting}
									cuttingOutId={cuttingOutId}
									dimExcept={dimExceptId(tool)}
									regions={
										input.type === "regions" ? input.regions : NO_REGIONS
									}
									onImageError={handleImageError}
									previewUri={previewUri}
									fullImageIds={nextFullImageIds}
								/>
								{showsBox && (
									<CaughtOutlines
										box={marqueeBox}
										layers={sharedTargets}
										viewScale={shownViewport.scale}
									/>
								)}
							</Group>
						)}
						{tool &&
							strokeRendererOf(tool).renderOverlay?.({
								tool,
								ring,
								scale: shownViewport.scale,
								stroke: liveStroke,
								selectionColor: colors.selection,
								sizing: brushSizing
									? { live: liveBrushSize, shortSide: brushSizing.shortSide }
									: undefined,
							})}
						{showsBox && <MarqueeBox box={marqueeBox} />}
						{rulers && scale > 0 && (
							<Rulers
								shown={shownViewport}
								view={size}
								documentSize={documentSize}
								live={live}
								selected={
									selectedLayers.length > 0 &&
									(input.type === "select" || outlinedLayer !== null)
								}
								zoomed={zoom !== null}
							/>
						)}
					</Canvas>
					{/* At the bottom, clear of new text at the center and the editor's
					    save banner at the top. Touches pass through to the canvas. */}
					{imageFailed && (
						<View
							style={[styles.failure, { bottom: bottomInset + PHOTO_INSET }]}
						>
							<Surface
								style={styles.failurePill}
								contentStyle={styles.failurePillContent}
							>
								<Text style={styles.failureText}>
									A photo couldn't be loaded.
								</Text>
							</Surface>
						</View>
					)}
					{/* What VoiceOver lands on: the canvas's own view runs on under the
					    dock. A child of it, so touches here still reach its gestures. */}
					{Platform.OS === "ios" && !behindPanel && (
						<View
							accessible
							accessibilityLabel={`Canvas, ${document.width} by ${document.height}`}
							// "none", since React Native keeps the last role when it's unset.
							accessibilityRole={directTouch ? DIRECT_TOUCH : "none"}
							style={[
								styles.voiceOver,
								{ left: leftInset, right: rightInset, bottom: bottomInset },
							]}
						/>
					)}
				</View>
			</GestureDetector>
			{/* Outside the gesture's view, so a press on the bar is the bar's. */}
			{isEditText &&
				input.editMenu &&
				scale > 0 &&
				(() => {
					const { anchor, belowAnchor } = editMenuAnchors(
						viewport,
						input.layer.transform,
						input.editMenu.localBounds,
					);
					return (
						<EditMenu
							actions={input.editMenu.actions}
							anchor={anchor}
							belowAnchor={belowAnchor}
							containerSize={
								size.width > 0 && size.height > 0
									? {
											width: size.width - rightInset,
											height: size.height - bottomInset,
										}
									: undefined
							}
							topInset={rulerDepth + space.xs}
							leftInset={leftInset + rulerDepth + space.xs}
							theme={EDIT_MENU_THEME}
							labelStyle={typography.labelStrong}
						/>
					);
				})()}
			{selectionBar &&
				rules.selection === "transforms" &&
				selectionFrame.id !== null &&
				scale > 0 && (
					<SelectionBarFrame
						key={
							selectionFrame.id === SELECTION_GROUP_ID
								? selectedLayerIds.join(",")
								: selectionFrame.id
						}
						live={live}
						shown={shownViewport}
						documentSize={document}
						width={size.width - rightInset}
						height={size.height - bottomInset}
					>
						{selectionBar}
					</SelectionBarFrame>
				)}
			{brushSizing && edgeSlider && (
				<BrushSizeSlider
					sizing={brushSizing}
					live={liveBrushSize}
					stroke={liveStroke}
					thumbColor={tool?.type === "draw" ? tool.brush.color : colors.surface}
					brushAt={{
						x: (leftInset + rulerDepth + clearArea.width) / 2,
						y: (rulerDepth + clearArea.height) / 2,
					}}
					left={leftInset + rulerDepth + space.sm}
					{...edgeSlider}
				/>
			)}
			{brushSizing && isTool && (
				<BrushSizeReadout
					live={liveBrushSize}
					shortSide={brushSizing.shortSide}
					shown={shownViewport}
					area={clearArea}
				/>
			)}
			{onToggleRulers ? (
				<View
					style={[
						styles.fit,
						{ right: rightInset + space.sm, bottom: bottomInset + space.sm },
					]}
				>
					<ZoomPill
						scale={scale}
						zoomed={zoom !== null}
						onZoom={zoomView}
						rulers={rulers}
						onToggleRulers={onToggleRulers}
					/>
				</View>
			) : (
				// The text being edited sits right above the panel, where Fit is.
				zoom &&
				!isEditText && (
					<View
						style={[
							styles.fit,
							{ left: leftInset + space.sm, bottom: bottomInset + space.sm },
						]}
					>
						<FitButton onPress={() => zoomView("fit")} />
					</View>
				)
			)}
		</View>
	);
}

const EDIT_MENU_THEME: EditMenuTheme = {
	backgroundColor: colors.surface,
	borderColor: colors.borderStrong,
	textColor: colors.textPrimary,
	pressedColor: colors.surfacePressed,
	dividerColor: colors.border,
	radius: radii.medium,
};

// Computes screen-top and screen-bottom anchors from all four rotated corners
// so rotated text layers never place the EditMenu over the selected text.
function editMenuAnchors(
	viewport: DocumentViewport,
	transform: Transform,
	bounds: Rect,
): { anchor: Point; belowAnchor: Point } {
	const corners: Point[] = [
		{ x: bounds.x, y: bounds.y },
		{ x: bounds.x + bounds.width, y: bounds.y },
		{ x: bounds.x + bounds.width, y: bounds.y + bounds.height },
		{ x: bounds.x, y: bounds.y + bounds.height },
	];
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const corner of corners) {
		const view = documentPointToView(
			viewport,
			toDocumentSpace(transform, corner),
		);
		minX = Math.min(minX, view.x);
		maxX = Math.max(maxX, view.x);
		minY = Math.min(minY, view.y);
		maxY = Math.max(maxY, view.y);
	}
	const midX = (minX + maxX) / 2;
	return {
		anchor: { x: midX, y: minY },
		belowAnchor: { x: midX, y: maxY },
	};
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
	canvas: {
		flex: 1,
	},
	voiceOver: {
		position: "absolute",
		top: 0,
	},
	failure: {
		position: "absolute",
		left: PHOTO_INSET,
		right: PHOTO_INSET,
		alignItems: "center",
		pointerEvents: "none",
	},
	fit: {
		position: "absolute",
	},
	failurePill: {
		borderRadius: 18,
	},
	failurePillContent: {
		paddingHorizontal: 14,
		paddingVertical: 8,
	},
	failureText: {
		...typography.label,
		color: colors.textPrimary,
	},
});
