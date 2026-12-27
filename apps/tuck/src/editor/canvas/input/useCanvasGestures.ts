import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import { useSimultaneousGestures } from "react-native-gesture-handler";
import {
	type SharedValue,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import type { EditorDocument } from "../../document/document";
import type {
	GroupTransformChange,
	Point,
	Transform,
} from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import {
	type ConnectorPortTarget,
	isConnectableTarget,
} from "../../layers/shape/connectorBindings";
import {
	type GroupFrame,
	groupAt,
	groupSelectedIds,
	idsToToggle,
	isInSelectedGroup,
} from "../selection/groupSelection";
import { handleUnder } from "../selection/handleMetrics";
import {
	findLayerAt,
	insidePaddedBox,
	type LayerTarget,
} from "../selection/hitTest";
import { layerBounds } from "../selection/layerBounds";
import { layerTargets } from "../selection/layerTargets";
import {
	type LiveTransform,
	liveFrame,
	NO_SPACING_GUIDES,
	SELECTION_GROUP_ID,
} from "../selection/liveTransform";
import {
	measureDistances,
	type SpacingGuide,
	snapRectFor,
} from "../selection/snapping";
import {
	type LineBindingPatch,
	useLayerTransformGesture,
} from "../selection/useLayerTransformGesture";
import { useMarqueeGesture } from "../selection/useMarqueeGesture";
import {
	NO_IDS,
	NO_LAYERS,
	useSelectionFrame,
} from "../selection/useSelectionFrame";
import { readShownViewport } from "../viewport/shownViewport";
import type { CanvasView } from "../viewport/useCanvasViewport";
import { useViewGesture } from "../viewport/useViewGesture";
import { documentPointToView, viewPointToDocument } from "../viewport/viewport";
import type { BrushSizing } from "./brushSizing";
import { type CanvasInput, inputRules, spacePanRules } from "./canvasInput";
import type { CanvasLookups, ToolStroke } from "./canvasTool";
import { useModifierKeys, useSpacePan } from "./heldKeys";
import { useBrushScrub, useLiveBrushSize } from "./useBrushSizing";
import {
	applyDuplicateCursor,
	useBrushRing,
	useBrushSizeCursor,
	useCanvasCursor,
	useDuplicateCursor,
} from "./useCanvasCursor";
import { useCanvasDragRouter } from "./useCanvasDragRouter";
import {
	useDialGesture,
	useLoneFinger,
	useRegionTap,
	useTwoFingerTap,
} from "./useCanvasTap";
import { useEditTextGesture } from "./useEditTextGesture";
import { useImageCropGesture } from "./useImageCropGesture";
import { useToolStroke } from "./useToolStroke";

const ignore = () => {};
const DOUBLE_TAP_MS = 400;
const DOUBLE_TAP_DISTANCE_PX = 28;

export type CanvasGestureProps = {
	document: EditorDocument;
	// How many undos and redos the document has had.
	undos: number;
	// What a drag of the selection writes each frame (`useLiveTransform`),
	// which the panel's Properties read too.
	live: LiveTransform;
	// True while a finger is on the canvas.
	touched: SharedValue<boolean>;
	// Locked ones are outlined and otherwise left alone.
	selectedLayers: readonly Layer[];
	input: CanvasInput;
	// Lets a drag on the canvas change the open tool's brush.
	brushSizing?: BrushSizing | null;
	// On web, holding Space makes a drag pan the view.
	spacePans: boolean;
	onSelectLayer: (id: string | null) => void;
	onSelectLayers: (ids: readonly string[]) => void;
	onToggleSelectLayers: (ids: readonly string[]) => void;
	// Point is in document space.
	onTapSelectedLayer?: (point: Point) => void;
	// Double-tap / double-click on a layer (e.g. to edit a shape's label).
	onDoubleTapLayer?: (id: string, point: Point) => void;
	onCommitTransform: (
		id: string,
		transform: Transform,
		holdSpotOffset?: Point,
	) => void;
	onCommitGroupTransform: (change: GroupTransformChange) => void;
	onDuplicateLayersAt?: (
		ids: readonly string[],
		change: GroupTransformChange,
	) => void;
	onResizeBox: (
		id: string,
		transform: Transform,
		width: number,
		height: number,
	) => void;
	onCommitLineEndpoints?: (
		id: string,
		start: Point,
		end: Point,
		bindings: LineBindingPatch,
	) => void;
	// Layer-space point committed when a custom `"control"` handle drag ends.
	onCommitControl?: (id: string, point: Point) => void;
	// Offset is in document space.
	onNudgeSelection: (dx: number, dy: number) => void;
	onToolStroke: (stroke: ToolStroke) => void;
	onToolInteractionEnd: () => void;
	// Puts the tool down; the tap then selects what's under it.
	onTapAway?: () => void;
	onUndo?: () => void;
};

export type CanvasInteraction = ReturnType<typeof useCanvasGestures>;

/**
 * Everything a pointer does on the canvas: which gesture owns a touch
 * (`useCanvasDragRouter`), what it changes, and the live values the scene draws
 * from while it does.
 */
export function useCanvasGestures(
	{
		document,
		undos,
		live,
		touched,
		selectedLayers: chosenLayers,
		input,
		brushSizing = null,
		spacePans,
		onSelectLayer,
		onSelectLayers,
		onToggleSelectLayers,
		onTapSelectedLayer,
		onDoubleTapLayer,
		onCommitTransform,
		onCommitGroupTransform,
		onDuplicateLayersAt,
		onResizeBox,
		onCommitLineEndpoints,
		onCommitControl,
		onNudgeSelection,
		onToolStroke,
		onToolInteractionEnd,
		onTapAway,
		onUndo,
	}: CanvasGestureProps,
	{
		documentSize,
		frame,
		zoom,
		viewport,
		shownViewport,
		commitViewport,
		tapOnNothing,
	}: CanvasView,
) {
	const { scale } = viewport;
	const { shift: shiftHeld, alt: altHeld, mod: singleHeld } = useModifierKeys();
	const panning = useSpacePan(spacePans);

	const targets = useMemo(
		() => (scale > 0 ? layerTargets(document, scale) : []),
		[document, scale],
	);
	const sharedTargets = useSharedValue<readonly LayerTarget[]>([]);
	useLayoutEffect(() => {
		sharedTargets.value = targets;
	}, [sharedTargets, targets]);

	const connectorTargets = useMemo<ConnectorPortTarget[]>(
		() =>
			document.layers.flatMap((layer) =>
				isConnectableTarget(layer)
					? [
							{
								id: layer.id,
								transform: layer.transform,
								box: layerBounds(layer),
							},
						]
					: [],
			),
		[document.layers],
	);
	const sharedConnectorTargets = useSharedValue<readonly ConnectorPortTarget[]>(
		[],
	);
	useLayoutEffect(() => {
		sharedConnectorTargets.value = connectorTargets;
	}, [sharedConnectorTargets, connectorTargets]);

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

	const inputRulesNow = inputRules(
		input,
		zoom !== null,
		selectedLayer,
		selectedLayers.length > 0,
	);
	const rules = panning ? spacePanRules(inputRulesNow) : inputRulesNow;
	const tool = input.type === "tool" ? input.tool : null;
	// Holding Space leaves the input as it is, with its own gestures off.
	const isTool = input.type === "tool" && !panning;
	const isSelect = input.type === "select" && !panning;
	const isMarquee = isSelect && input.marquee === true;
	const isBox = isSelect && input.box === true;
	const editText = input.type === "editText" && !panning ? input : null;
	const regions = input.type === "regions" && !panning ? input : null;
	const view = input.type === "view" && !panning ? input : null;
	const dial = input.type === "dial" && !panning ? input : null;
	const imageCrop = input.type === "imageCrop" && !panning ? input.crop : null;
	const dragsSelection = rules.selection === "drags" && !panning;

	const {
		movableLayers,
		selectionFrame,
		groups,
		poseInDocument,
		reselect,
		handleCommitGroup,
		handleResize,
	} = useSelectionFrame({
		document,
		selectionRule: rules.selection,
		selectedLayer,
		selectedLayers: chosenLayers,
		onSelectLayers,
		onCommitGroupTransform,
		onResizeBox,
	});
	const sharedGroups = useSharedValue<readonly GroupFrame[]>([]);
	useLayoutEffect(() => {
		sharedGroups.value = groups;
	}, [sharedGroups, groups]);

	const selectAt = useCallback(
		(id: string | null) => {
			const group =
				id === null || singleHeld.value
					? null
					: groupAt(groups, id, selectedLayerIds);
			if (group) onSelectLayers(groupSelectedIds(group));
			else onSelectLayer(id);
		},
		[groups, onSelectLayer, onSelectLayers, selectedLayerIds, singleHeld],
	);
	const lookups = useMemo<CanvasLookups>(() => {
		const toDocument = (screenX: number, screenY: number) =>
			viewPointToDocument(viewport, { x: screenX, y: screenY });
		const { state } = selectionFrame;
		return {
			toDocument,
			handleAt: (screenX, screenY) =>
				state
					? handleUnder(
							state.transform,
							state.box,
							state.resizeMode,
							toDocument(screenX, screenY),
							viewport.scale,
							{
								controlMode: state.controlMode,
								control: state.control,
								endpointHalfLength: state.endpointHalfLength,
							},
						)
					: null,
			layerAt: (screenX, screenY) =>
				findLayerAt(targets, toDocument(screenX, screenY))?.id ?? null,
			tapAway: (point) => {
				if (!onTapAway) return;
				onTapAway();
				selectAt(findLayerAt(targets, point)?.id ?? null);
			},
		};
	}, [viewport, selectionFrame, targets, onTapAway, selectAt]);

	const lastTapRef = useRef<{
		id: string;
		x: number;
		y: number;
		time: number;
	} | null>(null);

	const checkDoubleTap = useCallback(
		(id: string, screenX: number, screenY: number): boolean => {
			const now = Date.now();
			const prev = lastTapRef.current;
			if (
				prev &&
				prev.id === id &&
				now - prev.time <= DOUBLE_TAP_MS &&
				Math.hypot(screenX - prev.x, screenY - prev.y) <= DOUBLE_TAP_DISTANCE_PX
			) {
				lastTapRef.current = null;
				return true;
			}
			lastTapRef.current = { id, x: screenX, y: screenY, time: now };
			return false;
		},
		[],
	);

	const handleTap = useCallback(
		(screenX: number, screenY: number, byMouse: boolean) => {
			// A click on a handle that did not become a drag keeps the selection.
			if (scale === 0 || lookups.handleAt(screenX, screenY)) return;
			const id = lookups.layerAt(screenX, screenY);
			const toggle = (layerId: string) =>
				onToggleSelectLayers(
					singleHeld.value
						? [layerId]
						: idsToToggle(groups, layerId, selectedLayerIds),
				);
			if (shiftHeld.value) {
				lastTapRef.current = null;
				if (id !== null) toggle(id);
				return;
			}
			tapOnNothing(id === null ? { x: screenX, y: screenY } : null);
			if (id !== null && isMarquee && !byMouse) {
				lastTapRef.current = null;
				toggle(id);
			} else if (id !== null && !isMarquee && id === selectedLayerId) {
				const docPoint = lookups.toDocument(screenX, screenY);
				if (onTapSelectedLayer) {
					lastTapRef.current = null;
					onTapSelectedLayer(docPoint);
				} else if (checkDoubleTap(id, screenX, screenY)) {
					onDoubleTapLayer?.(id, docPoint);
				}
			} else if (id !== null && !isMarquee) {
				const docPoint = lookups.toDocument(screenX, screenY);
				const drillingGroup =
					!singleHeld.value && isInSelectedGroup(groups, id, selectedLayerIds);
				if (checkDoubleTap(id, screenX, screenY)) {
					if (drillingGroup) {
						onSelectLayer(id);
					} else {
						selectAt(id);
						onDoubleTapLayer?.(id, docPoint);
					}
				} else {
					selectAt(id);
				}
			} else {
				lastTapRef.current = null;
				selectAt(id);
			}
		},
		[
			checkDoubleTap,
			groups,
			isMarquee,
			lookups,
			onDoubleTapLayer,
			onSelectLayer,
			onTapSelectedLayer,
			onToggleSelectLayers,
			scale,
			selectAt,
			selectedLayerId,
			selectedLayerIds,
			shiftHeld,
			singleHeld,
			tapOnNothing,
		],
	);

	// Double-tap on a selected layer while a drawing tool (e.g. Shape) is open.
	const handleToolSelectedTap = useCallback(
		(screenX: number, screenY: number) => {
			if (scale === 0 || !onDoubleTapLayer || !selectedLayerId) return;
			if (lookups.handleAt(screenX, screenY)) return;
			const id = lookups.layerAt(screenX, screenY);
			if (id !== selectedLayerId) return;
			if (checkDoubleTap(id, screenX, screenY)) {
				onDoubleTapLayer(id, lookups.toDocument(screenX, screenY));
			}
		},
		[checkDoubleTap, lookups, onDoubleTapLayer, scale, selectedLayerId],
	);

	const handleToolTapLayer = useCallback(
		(id: string, point: Point) => {
			const viewPoint = documentPointToView(viewport, point);
			if (checkDoubleTap(id, viewPoint.x, viewPoint.y)) {
				onDoubleTapLayer?.(id, point);
			}
		},
		[checkDoubleTap, onDoubleTapLayer, viewport],
	);
	const handleMarquee = useCallback(
		(caught: readonly string[], replace: boolean) => {
			if (replace) onSelectLayers(caught);
			else if (caught.length > 0) {
				onSelectLayers([...selectedLayerIds, ...caught]);
			}
		},
		[onSelectLayers, selectedLayerIds],
	);
	const nudgeSelection = useCallback(
		(dx: number, dy: number) => {
			if (selectedLayers.length === 0 || scale === 0) return;
			onNudgeSelection(dx / scale, dy / scale);
		},
		[selectedLayers.length, scale, onNudgeSelection],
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
		shiftHeld,
	});

	const canAltDuplicate = Platform.OS === "web" && isSelect;
	const movesSelectionAt = useCallback(
		(screenX: number, screenY: number) =>
			selectionFrame.state !== undefined &&
			insidePaddedBox(
				selectionFrame.state.transform,
				selectionFrame.state.box,
				lookups.toDocument(screenX, screenY),
				scale,
			),
		[lookups, scale, selectionFrame.state],
	);
	const { cursor, setCursor, handleHover, handleHoverEnd } = useCanvasCursor({
		scale,
		lookups,
		selectionRotation: selectionFrame.state?.transform.rotation ?? null,
		selectedLayerIds,
		dragsSelection: dragsSelection || isMarquee,
		movesSelectionAt: isSelect ? movesSelectionAt : null,
		altDuplicates: canAltDuplicate,
		altHeld,
		targets,
		zoom,
	});
	const duplicateCursor = useDuplicateCursor(
		altHeld,
		live.duplicating,
		canAltDuplicate,
	);

	const hoverDocPoint = useSharedValue<Point | null>(null);
	const canAltMeasure =
		Platform.OS === "web" && isSelect && selectionFrame.id !== null;
	const handleHoverTrack = useCallback(
		(screenX: number, screenY: number) => {
			if (Platform.OS === "web" && scale > 0) {
				hoverDocPoint.value = lookups.toDocument(screenX, screenY);
			}
			handleHover(screenX, screenY);
		},
		[handleHover, hoverDocPoint, lookups, scale],
	);
	const handleHoverEndTrack = useCallback(() => {
		if (Platform.OS === "web") {
			hoverDocPoint.value = null;
		}
		handleHoverEnd();
	}, [handleHoverEnd, hoverDocPoint]);

	const loneFinger = useLoneFinger(touched);
	const { transformGesture, ...sync } = useLayerTransformGesture({
		live,
		aspectLocked: shiftHeld,
		altHeld: canAltDuplicate ? altHeld : undefined,
		layers: sharedTargets,
		connectorTargets: sharedConnectorTargets,
		groups: sharedGroups,
		singleHeld,
		viewport,
		documentSize,
		alone: loneFinger.alone,
		onTap: dragsSelection ? handleToolSelectedTap : handleTap,
		onSelect: isMarquee ? undefined : onSelectLayer,
		onSelectGroup: onSelectLayers,
		onCommit: onCommitTransform,
		onCommitGroup: handleCommitGroup,
		onDuplicateCommit: canAltDuplicate ? onDuplicateLayersAt : undefined,
		onResize: handleResize,
		onCommitLineEndpoints,
		onCommitControl,
		poseInDocument,
		undos,
		onReselect: reselect,
		onHover: handleHoverTrack,
		onHoverEnd: handleHoverEndTrack,
		shouldTakeDrag: shouldTakeTransform,
		dragOnly: dragsSelection,
		tapWhileDragging: dragsSelection && onDoubleTapLayer !== undefined,
		enabled: isSelect || dragsSelection,
	});
	const { marqueeGesture, marqueeBox } = useMarqueeGesture({
		viewport,
		layers: sharedTargets,
		altHeld,
		shiftHeld,
		touchReplaces: isBox,
		shouldTakeDrag: shouldTakeMarquee,
		onFinish: handleMarquee,
		enabled: showsBox,
	});
	const ring = useBrushRing();
	const { paintGesture, liveStroke, painting } = useToolStroke({
		tool,
		viewport,
		scale,
		documentSize,
		document,
		targets,
		connectorTargets: sharedConnectorTargets,
		live,
		selectedLayer,
		lookups,
		shiftHeld,
		altHeld,
		singleHeld,
		shouldTakeDrag: shouldTakeStroke,
		onToolStroke,
		onSelectLayer,
		onTapLayer: onDoubleTapLayer ? handleToolTapLayer : undefined,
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
	const textGesture = useEditTextGesture({
		edit: editText,
		viewport,
		onCursor: setCursor,
	});
	const regionGesture = useRegionTap({
		input: regions ?? view,
		scale,
		lookups,
		targets,
		document,
		tapOnNothing,
		alone: loneFinger.alone,
	});
	const dialGesture = useDialGesture({
		input: dial,
		scale,
		lookups,
		alone: loneFinger.alone,
	});
	const { gesture: imageCropGesture, active: croppingImage } =
		useImageCropGesture({
			input: imageCrop,
			shown: shownViewport,
			onCursor: setCursor,
		});
	const viewOneFingerPan = useMemo(() => {
		if (imageCrop !== null && zoom !== null) {
			return (screenX: number, screenY: number) => {
				"worklet";
				const vp = readShownViewport(shownViewport);
				if (vp.scale <= 0) return false;
				return (
					imageCrop.hitTest(
						viewPointToDocument(vp, { x: screenX, y: screenY }),
						vp.scale,
					) === null
				);
			};
		}
		return shouldTakeOneFingerPan;
	}, [imageCrop, zoom, shownViewport, shouldTakeOneFingerPan]);
	const { gesture: viewGesture, active: viewing } = useViewGesture({
		shown: shownViewport,
		frame,
		live,
		twoFingers: rules.twoFingers === "view",
		shouldTakeOneFingerDrag: viewOneFingerPan,
		onCommit: commitViewport,
	});
	const undoGesture = useTwoFingerTap(onUndo ?? ignore, onUndo !== undefined);
	const interacting = useDerivedValue(
		() =>
			painting.value ||
			viewing.value ||
			croppingImage.value ||
			live.heldId.value !== null ||
			marqueeBox.active.value,
	);

	const measureGuides = useDerivedValue<readonly SpacingGuide[]>(() => {
		if (
			!canAltMeasure ||
			!altHeld.value ||
			live.heldId.value !== null ||
			marqueeBox.active.value ||
			live.activeId.value === null
		) {
			return NO_SPACING_GUIDES;
		}
		const point = hoverDocPoint.value;
		if (point === null) return NO_SPACING_GUIDES;
		const frame = liveFrame(live);
		const selectionRect = snapRectFor(documentSize, {
			transform: frame.transform,
			box: frame.box,
			clipped: false,
		});
		if (!selectionRect) return NO_SPACING_GUIDES;
		const hit = findLayerAt(sharedTargets.value, point);
		const activeId = live.activeId.value;
		const selectedIds =
			activeId === SELECTION_GROUP_ID ? live.groupIds.value : [activeId];
		if (hit !== null && !selectedIds.includes(hit.id)) {
			const targetRect = snapRectFor(documentSize, hit);
			return measureDistances(selectionRect, targetRect, documentSize);
		}
		return measureDistances(selectionRect, null, documentSize);
	}, [canAltMeasure, documentSize]);

	const selectForContextMenu = useCallback(
		(screenX: number, screenY: number): "layer" | "canvas" => {
			if (scale === 0) return "canvas";
			const id = lookups.layerAt(screenX, screenY);
			if (id === null) return "canvas";
			if (!selectedLayerIds.includes(id)) {
				selectAt(id);
			}
			return "layer";
		},
		[lookups, scale, selectAt, selectedLayerIds],
	);

	// Keep the gesture list constant so RNGH v3 does not warn about changing
	// memo dependency counts on web; inactive gestures stay disabled.
	const canvasGesture = useSimultaneousGestures(
		loneFinger.gesture,
		transformGesture,
		marqueeGesture,
		paintGesture,
		brushScrub,
		ring.hover,
		textGesture,
		regionGesture,
		dialGesture,
		imageCropGesture,
		viewGesture,
		undoGesture,
	);

	return {
		canvasGesture,
		cursor:
			sizingCursor ??
			(rules.cursor === "hover"
				? applyDuplicateCursor(cursor, duplicateCursor)
				: rules.cursor),
		// Only for tools used on the canvas: while it's on, a VoiceOver swipe that
		// starts here draws instead of moving to the next control.
		directTouch: isTool || regions !== null || isMarquee || isBox,
		nudgeSelection,
		tool,
		editText,
		liveStroke,
		interacting,
		ring,
		liveBrushSize,
		sizesByAltDrag,
		showsBox,
		marqueeBox,
		sharedTargets,
		measureGuides,
		selectForContextMenu,
		selection: {
			// What the handles are on: a layer, `SELECTION_GROUP_ID`, or nothing.
			id: selectionFrame.id,
			frame: selectionFrame,
			sync: { ...sync, undos },
			members: selectionFrame.groupIds.length > 0 ? movableLayers : NO_LAYERS,
			layerIds: selectedLayerIds,
			transforms: rules.selection === "transforms",
		},
	};
}
