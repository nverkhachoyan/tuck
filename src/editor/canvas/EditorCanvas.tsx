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
	type LayoutChangeEvent,
	Platform,
	StyleSheet,
	Text,
	View,
	type ViewInstance,
} from "react-native";
import {
	GestureDetector,
	useSimultaneousGestures,
} from "react-native-gesture-handler";
import { useDerivedValue, useSharedValue } from "react-native-reanimated";
import { Canvas, Group } from "react-native-skia";
import { Surface } from "@/ui/Surface";
import { colors, space, typography } from "@/ui/theme";
import type { EditorDocument } from "../document/document";
import {
	type Box,
	type GroupTransformChange,
	groupBounds,
	normalizeAngle,
	type Point,
	type Rect,
	type Transform,
	transformAbout,
} from "../document/geometry";
import type { Layer } from "../layers/layer";
import { EditorScene, type SceneDraft } from "./EditorScene";
import { FitButton } from "./FitButton";
import { cursorStyle } from "./input/canvasCursor";
import {
	type CanvasInput,
	inputRules,
	outlinedLayerFor,
} from "./input/canvasInput";
import { cutImageId, type ToolStroke } from "./input/canvasTool";
import { useBrushRing, useCanvasCursor } from "./input/useCanvasCursor";
import { useCanvasTap, useTwoFingerTap } from "./input/useCanvasTap";
import { useDialDrag } from "./input/useDialDrag";
import { useEditTextGesture } from "./input/useEditTextGesture";
import { useKeepTextFocus } from "./input/useKeepTextFocus";
import { useModifierKeys } from "./input/useModifierKeys";
import { useRegionTap } from "./input/useRegionTap";
import { useToolStroke } from "./input/useToolStroke";
import type { CanvasRegion } from "./RegionOutline";
import { strokeKindOf } from "./SceneLayer";
import { handleUnder } from "./selection/handleMetrics";
import {
	findLayerAt,
	insidePaddedBox,
	type LayerTarget,
} from "./selection/hitTest";
import { layerBounds } from "./selection/layerBounds";
import { layerTargets, resizeMode } from "./selection/layerTargets";
import {
	type LiveLayerState,
	type LiveTransform,
	readLiveBox,
	readLiveTransform,
	SELECTION_GROUP_ID,
	syncLiveTransform,
	useLiveTransform,
} from "./selection/liveTransform";
import { SelectionBarFrame } from "./selection/SelectionBarFrame";
import { MarqueeBox } from "./selection/SelectionOverlay";
import { useLayerTransformGesture } from "./selection/useLayerTransformGesture";
import { useMarqueeGesture } from "./selection/useMarqueeGesture";
import { useCanvasZoom } from "./viewport/useCanvasZoom";
import { useViewGesture } from "./viewport/useViewGesture";
import {
	type DocumentViewport,
	PHOTO_INSET,
	type ViewFrame,
	viewPointToDocument,
} from "./viewport/viewport";

const SELECT: CanvasInput = { type: "select" };
const NO_LAYERS: readonly Layer[] = [];
const NO_IDS: readonly string[] = [];
const NO_TRANSFORMS: readonly Transform[] = [];
const NO_FRAME = {
	id: null,
	state: undefined,
	groupIds: NO_IDS,
	groupTransforms: NO_TRANSFORMS,
};

// The selection's live handle under a document point. The drags below share
// it, and each still decides for itself whether the layer is hit.
function liveHandleAt(
	live: LiveTransform,
	viewport: DocumentViewport,
	point: Point,
) {
	"worklet";
	return handleUnder(
		readLiveTransform(live),
		readLiveBox(live),
		live.resizeMode.value,
		point,
		viewport.scale,
	);
}

// Whether a document point lies inside the selection's live box, padded by
// the touch padding layers get, so a thin line stays easy to grab.
function insideLiveSelection(
	live: LiveTransform,
	viewport: DocumentViewport,
	point: Point,
): boolean {
	"worklet";
	return (
		live.activeId.value !== null &&
		insidePaddedBox(
			readLiveTransform(live),
			readLiveBox(live),
			point,
			viewport.scale,
		)
	);
}

const NO_REGIONS: readonly CanvasRegion[] = [];

type EditorCanvasProps = {
	ref?: Ref<EditorCanvasHandle>;
	document: EditorDocument;
	selectedLayers?: readonly Layer[];
	// What input does (see `CanvasInput`). With no tool or text, it selects
	// and transforms layers.
	input?: CanvasInput;
	// A layer the open tool is editing in place, drawn in its place (see
	// `SceneDraft`). With an `editText` input, presses on it place the caret
	// or select, and a tap off it finishes.
	draft?: SceneDraft | null;
	// Whether a press on the canvas keeps the focus of the input taking the
	// keyboard, as while text is typed (see `useKeepTextFocus`).
	keepFocus?: boolean;
	// The smaller preview for an image layer's URI, when there is one.
	previewUri?: (uri: string) => string | null;
	onSelectLayer?: (id: string | null) => void;
	onSelectLayers?: (ids: readonly string[]) => void;
	onToggleSelectLayer?: (id: string) => void;
	// A tap on the layer that's already selected, in document space (the
	// editor edits it there, when a tool edits it in place).
	onTapSelectedLayer?: (point: Point) => void;
	onCommitTransform?: (id: string, transform: Transform) => void;
	onCommitGroupTransform?: (change: GroupTransformChange) => void;
	// A redaction's box resized by its handles, which moves its center too.
	onResizeBox?: (
		id: string,
		transform: Transform,
		width: number,
		height: number,
	) => void;
	// Moves the selection by a document-space offset (see `nudgeSelection`).
	onNudgeSelection?: (dx: number, dy: number) => void;
	// A finished stroke with a tool, in document space: a brush's points, a
	// redaction's box, a shape, or where a tap, or a drag's end, picks a color
	// or the subject to cut out.
	onToolStroke?: (stroke: ToolStroke) => void;
	// A canvas-tool gesture has finished. A tool can use this to put away its
	// options after the same gesture has drawn, rather than blocking the draw.
	onToolInteractionEnd?: () => void;
	// A tap away from what the tool works on, while painting, finding, or
	// adjusting. The editor puts the tool down, and the tap then selects what's
	// under it, as it would without a tool.
	onTapAway?: () => void;
	// Two fingers tapped the canvas: the editor undoes. Without it, the tap
	// does nothing.
	onUndo?: () => void;
	// How much of the view's bottom is covered by panels floating over it,
	// and by the keyboard they ride on. The document fits above them, and
	// what's past its edges shows under.
	bottomInset?: number;
	// The part of `bottomInset` an open tray covers: the document's fit
	// ignores it and holds still, but a zoom can rise clear of it.
	trayInset?: number;
	// How much of each side is covered, as by a wide screen's tool rail and
	// inspector.
	leftInset?: number;
	rightInset?: number;
	// Actions for the selected layer, floating by it while it can be moved.
	selectionBar?: ReactNode;
};

export type EditorCanvasHandle = {
	// Moves the selected layer by an on-screen distance, in pixels.
	nudgeSelection: (dx: number, dy: number) => void;
	// Zooms about the middle of the view, or back to the fit, easing there.
	zoom: (to: "in" | "out" | "fit") => void;
	// Zooms to show a document rectangle, with some room around it.
	zoomToArea: (rect: Rect) => void;
	// The part of the document in view, in document space, where a new layer
	// goes, or undefined before the canvas has been measured.
	visibleArea: () => Rect | undefined;
};

/**
 * Renders an EditorDocument fitted to the available space. A root group maps
 * the document's logical coordinates onto the container's screen size, so
 * layers live purely in document space and the same layer tree can later be
 * rendered at full resolution for export.
 *
 * The view zooms into the fit (see `ViewZoom`): with two fingers wherever
 * they wouldn't transform the selected layer (see `useViewGesture`), with a
 * trackpad pinch or the wheel on web (`useWheelZoom`), by key through
 * `zoom`, and with a double tap on nothing to select, which zooms in there
 * or back out. While zoomed in, one finger pans it too, unless it lands on
 * the selected layer or its handles, and so does it anywhere while
 * finding. While zoomed, a Fit button returns to the fit. A crop, which
 * changes the document's size, starts afresh at the fit.
 *
 * All touch handling (tap-to-select, drag/pinch/rotate, the selection's
 * scale, resize, and rotate handles) is a single gesture on the canvas;
 * selection is resolved by hit-testing in document space, against
 * `layerTargets`, which the UI thread shares so a drag can pick its layer
 * there. With a mouse, the cursor is `useCanvasCursor`.
 *
 * A tool's stroke is `useToolStroke`, handed to `onToolStroke` once it's
 * finished. The selection then holds still, and
 * only a redaction's, a shape's, or the mark Pen was opened on is outlined,
 * to show what the tool's style changes. Dragging out a box or a shape, a tap picks the one to change, or
 * none, and the one picked, or just drawn, shows its handles: a drag from on
 * it or them moves or resizes it, and one from anywhere else draws another.
 * With a `dial` input, a sideways drag anywhere turns the dial
 * (`input.drag`), and the image it changes is drawn live, outlined when
 * there are other images (`input.adjusting`).
 *
 * A tap away from what a tool works on calls `onTapAway`, then selects
 * what's under it: off the document while painting, off the searched image
 * while finding, and anywhere while adjusting. Without `onTapAway` it does
 * nothing. A drag from off the document still paints.
 *
 * Two fingers tapping together call `onUndo`, whatever input is in use.
 *
 * `selectionBar` floats by a layer that can be moved, following it on the
 * UI thread, and steps aside while a gesture moves it.
 */
export function EditorCanvas({
	ref,
	document,
	selectedLayers = NO_LAYERS,
	input = SELECT,
	draft = null,
	keepFocus = false,
	previewUri,
	onSelectLayer,
	onSelectLayers,
	onToggleSelectLayer,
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
}: EditorCanvasProps) {
	const [size, setSize] = useState({ width: 0, height: 0 });
	const [imageFailed, setImageFailed] = useState(false);
	const containerRef = useRef<ViewInstance>(null);
	const live = useLiveTransform();
	const { shift: aspectLocked, alt: altHeld } = useModifierKeys();
	useKeepTextFocus(containerRef, keepFocus);

	const handleImageError = useCallback((error: unknown) => {
		console.warn("Couldn't load an image layer", error);
		setImageFailed(true);
	}, []);

	const handleLayout = (event: LayoutChangeEvent) => {
		const { width, height } = event.nativeEvent.layout;
		setSize({ width, height });
	};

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
				x: leftInset,
				y: 0,
				width: size.width - leftInset - rightInset,
				height: size.height - bottomInset + trayInset,
			},
			inset: PHOTO_INSET,
			covered: trayInset,
		}),
		[documentSize, size, bottomInset, trayInset, leftInset, rightInset],
	);
	const {
		zoom,
		viewport,
		shown,
		commitViewport,
		tapOnNothing,
		zoomView,
		zoomToArea,
		visibleArea,
	} = useCanvasZoom(frame, containerRef);
	const { scale } = viewport;
	const shownTransform = useDerivedValue(() => [
		{ translateX: shown.offsetX.value },
		{ translateY: shown.offsetY.value },
		{ scale: shown.scale.value },
	]);

	const targets = useMemo(
		() => (scale > 0 ? layerTargets(document, scale) : []),
		[document, scale],
	);
	const sharedTargets = useSharedValue<readonly LayerTarget[]>([]);
	useLayoutEffect(() => {
		sharedTargets.value = targets;
	}, [sharedTargets, targets]);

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
	const rules = inputRules(
		input,
		zoom !== null,
		selectedLayer,
		selectedLayers.length > 0,
	);
	const tool = input.type === "tool" ? input.tool : null;
	// What gestures move: nothing while painting, typing, finding, or
	// adjusting, except the box or shape a tool drags out.
	const movableLayers =
		rules.selection === "still"
			? NO_LAYERS
			: rules.selection === "drags"
				? selectedLayer
					? [selectedLayer]
					: NO_LAYERS
				: selectedLayers;
	const isSelect = input.type === "select";
	const isMarquee = isSelect && input.marquee === true;
	const dragsSelection = rules.selection === "drags";

	// The turn rotating a group gave its box, and the rotation each member
	// came out with: the box stays turned while every member keeps that
	// rotation (a move or scale after), and stands upright again once one
	// doesn't (an undo, another edit) or the selection changes. A ref, so the
	// box is turned in the same render the committed rotation lands in.
	const groupTurn = useRef<{
		rotation: number;
		members: ReadonlyMap<string, number>;
	} | null>(null);

	const selectionFrame = useMemo((): {
		id: string | null;
		state: LiveLayerState | undefined;
		groupIds: readonly string[];
		groupTransforms: readonly Transform[];
	} => {
		if (movableLayers.length === 0) {
			return NO_FRAME;
		}
		if (movableLayers.length === 1) {
			const only = movableLayers[0];
			return {
				id: only.id,
				state: {
					transform: only.transform,
					box: layerBounds(only),
					resizeMode: resizeMode(only),
				},
				groupIds: NO_IDS,
				groupTransforms: NO_TRANSFORMS,
			};
		}
		const turn = groupTurn.current;
		const turned =
			turn !== null &&
			turn.members.size === movableLayers.length &&
			movableLayers.every(
				(layer) => turn.members.get(layer.id) === layer.transform.rotation,
			);
		const bounds = groupBounds(
			movableLayers.map((layer) => ({
				transform: layer.transform,
				box: layerBounds(layer),
			})),
			turned ? turn.rotation : 0,
		);
		return bounds
			? {
					id: SELECTION_GROUP_ID,
					state: { ...bounds, resizeMode: "none" },
					groupIds: movableLayers.map((layer) => layer.id),
					groupTransforms: movableLayers.map((layer) => layer.transform),
				}
			: NO_FRAME;
	}, [movableLayers]);

	// Keep the gesture-driven values in step with the selection: when it
	// changes, and when any member does (a commit, undo, restyle).
	useLayoutEffect(() => {
		syncLiveTransform(
			live,
			selectionFrame.id,
			selectionFrame.state,
			selectionFrame.groupIds,
			selectionFrame.groupTransforms,
		);
	}, [live, selectionFrame]);

	const toDocument = useCallback(
		(screenX: number, screenY: number) =>
			viewPointToDocument(viewport, { x: screenX, y: screenY }),
		[viewport],
	);

	// The selection's handle under a point reported by the view.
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

	// Topmost selectable layer under a point reported by the view.
	const layerAt = useCallback(
		(screenX: number, screenY: number) =>
			findLayerAt(targets, toDocument(screenX, screenY))?.id ?? null,
		[targets, toDocument],
	);

	const tapAway = useCallback(
		(point: Point) => {
			if (!onTapAway) return;
			onTapAway();
			onSelectLayer?.(findLayerAt(targets, point)?.id ?? null);
		},
		[onTapAway, onSelectLayer, targets],
	);
	const lookups = useMemo(
		() => ({ handleAt, layerAt, toDocument, tapAway }),
		[handleAt, layerAt, toDocument, tapAway],
	);

	const handleTap = useCallback(
		(screenX: number, screenY: number) => {
			// A click on a handle that didn't become a drag does nothing, rather
			// than deselecting the layer that owns it.
			if (scale === 0 || lookups.handleAt(screenX, screenY)) return;
			const id = lookups.layerAt(screenX, screenY);
			if (isMarquee) {
				tapOnNothing(id === null ? { x: screenX, y: screenY } : null);
				if (id !== null) onToggleSelectLayer?.(id);
				else onSelectLayer?.(null);
				return;
			}
			if (aspectLocked.value && onToggleSelectLayer) {
				if (id !== null) onToggleSelectLayer(id);
				return;
			}
			tapOnNothing(id === null ? { x: screenX, y: screenY } : null);
			if (id !== null && id === selectedLayerId) {
				onTapSelectedLayer?.(lookups.toDocument(screenX, screenY));
			} else {
				onSelectLayer?.(id);
			}
		},
		[
			aspectLocked,
			isMarquee,
			lookups,
			onSelectLayer,
			onTapSelectedLayer,
			onToggleSelectLayer,
			scale,
			selectedLayerId,
			tapOnNothing,
		],
	);

	// Where one finger moves the view too: anywhere while finding, whose taps
	// don't drag, and while zoomed in, anywhere outside the selection's box
	// and handles, so another layer is tapped before it's dragged. At the fit,
	// where the view can't move, a drag picks up the layer under it, or moves
	// the selection. Painting, typing, and adjusting keep one finger for
	// themselves. Both the view's gesture and the layers' ask it, once, where
	// the finger lands.
	const oneFingerMode = rules.oneFinger;
	const dragAlone = useMemo(() => {
		if (oneFingerMode === null) return null;
		if (oneFingerMode === "anywhere") {
			return () => {
				"worklet";
				return true;
			};
		}
		return (x: number, y: number) => {
			"worklet";
			if (live.activeId.value === null) return true;
			const point = viewPointToDocument(viewport, { x, y });
			return (
				liveHandleAt(live, viewport, point) === null &&
				!insideLiveSelection(live, viewport, point)
			);
		};
	}, [oneFingerMode, live, viewport]);

	// Where a drag draws a box with no tool open, on web, from where it lands
	// off the selection's handles: with Alt, anywhere, replacing the
	// selection; with Shift, on empty canvas outside the selection's box,
	// adding to it. The view and the layers stand aside there.
	const drawsBox = useMemo(() => {
		if (!isSelect || isMarquee || Platform.OS !== "web") return null;
		return (x: number, y: number) => {
			"worklet";
			if (!altHeld.value && !aspectLocked.value) return false;
			const point = viewPointToDocument(viewport, { x, y });
			const active = live.activeId.value !== null;
			if (active && liveHandleAt(live, viewport, point) !== null) return false;
			if (altHeld.value) return true;
			return (
				!insideLiveSelection(live, viewport, point) &&
				findLayerAt(sharedTargets.value, point) === null
			);
		};
	}, [
		altHeld,
		aspectLocked,
		isMarquee,
		isSelect,
		live,
		sharedTargets,
		viewport,
	]);
	const viewDragAlone = useMemo(() => {
		if (drawsBox === null || dragAlone === null) return dragAlone;
		return (x: number, y: number) => {
			"worklet";
			return !drawsBox(x, y) && dragAlone(x, y);
		};
	}, [dragAlone, drawsBox]);
	const layersStandAside = useMemo(() => {
		if (drawsBox === null) return viewDragAlone;
		return (x: number, y: number) => {
			"worklet";
			return drawsBox(x, y) || (viewDragAlone?.(x, y) ?? false);
		};
	}, [drawsBox, viewDragAlone]);
	const boxStandsAside = useMemo(() => {
		if (drawsBox === null) return null;
		return (x: number, y: number) => {
			"worklet";
			return !drawsBox(x, y);
		};
	}, [drawsBox]);

	// Where a drag moves the selection rather than drawing a tool stroke or
	// marquee box: on its handles; for the Select tool, anywhere inside its
	// box unless Alt is held, which always draws a box; for a tool, on the
	// selection where it's topmost, so a new shape can start inside it.
	const selectionDrag = useMemo(() => {
		if (!dragsSelection && !isMarquee) return null;
		const onSelection = (x: number, y: number) => {
			"worklet";
			const id = live.activeId.value;
			if (id === null) return false;
			const point = viewPointToDocument(viewport, { x, y });
			if (liveHandleAt(live, viewport, point) !== null) return true;
			if (isMarquee) {
				return !altHeld.value && insideLiveSelection(live, viewport, point);
			}
			const top = findLayerAt(sharedTargets.value, point)?.id;
			if (top === undefined) return false;
			return id === SELECTION_GROUP_ID
				? live.groupIds.value.includes(top)
				: top === id;
		};
		const offSelection = (x: number, y: number) => {
			"worklet";
			return !onSelection(x, y);
		};
		return { onSelection, offSelection };
	}, [altHeld, dragsSelection, isMarquee, live, sharedTargets, viewport]);

	// Whether a drag from a point reported by the view would move the
	// selection, inside its box, for the cursor.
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
	const handleCommitGroup = useCallback(
		(change: GroupTransformChange) => {
			if (change.rotation !== 0) {
				groupTurn.current = {
					rotation: normalizeAngle(
						(selectionFrame.state?.transform.rotation ?? 0) + change.rotation,
					),
					members: new Map(
						movableLayers.map((layer) => [
							layer.id,
							transformAbout(layer.transform, change).rotation,
						]),
					),
				};
			}
			onCommitGroupTransform?.(change);
		},
		[movableLayers, onCommitGroupTransform, selectionFrame.state],
	);
	const handleResize = useCallback(
		(id: string, transform: Transform, box: Box) =>
			onResizeBox?.(id, transform, box.halfWidth * 2, box.halfHeight * 2),
		[onResizeBox],
	);
	// A box adds what it catches to the selection, as taps do in the Select
	// tool: a touch screen has no Shift to add with. An Alt+drag box, which
	// can start over the selection, replaces it instead.
	const handleMarquee = useCallback(
		(caught: readonly string[], replace: boolean) => {
			if (replace) onSelectLayers?.(caught);
			else if (caught.length > 0) {
				onSelectLayers?.([...selectedLayerIds, ...caught]);
			}
		},
		[onSelectLayers, selectedLayerIds],
	);

	const isTool = input.type === "tool";
	const isEditText = input.type === "editText";
	const isRegions = input.type === "regions";
	const isDial = input.type === "dial";

	const gesture = useLayerTransformGesture({
		live,
		aspectLocked,
		layers: sharedTargets,
		viewport,
		documentSize,
		onTap: handleTap,
		onSelect: isMarquee ? undefined : onSelectLayer,
		onCommit: handleCommit,
		onCommitGroup: handleCommitGroup,
		onResize: handleResize,
		onHover: handleHover,
		onHoverEnd: handleHoverEnd,
		standsAside: selectionDrag?.offSelection ?? layersStandAside,
		dragOnly: dragsSelection,
		enabled: isSelect || dragsSelection,
	});
	const { marqueeGesture, marqueeBox } = useMarqueeGesture({
		viewport,
		layers: sharedTargets,
		replaces: altHeld,
		standsAside: selectionDrag?.onSelection ?? boxStandsAside,
		onFinish: handleMarquee,
		enabled: isMarquee || drawsBox !== null,
	});
	const viewGesture = useViewGesture({
		shown,
		frame,
		live,
		twoFingers: rules.twoFingers === "view",
		dragAlone: viewDragAlone,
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

	// On web, the Eraser's and Pen's size follows the pointer, hidden while
	// it drags, and the Stroke eraser lights up the stroke under it.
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
		standsAside: selectionDrag?.onSelection,
		onToolStroke,
		onSelectLayer,
		onToolInteractionEnd,
		hover: ring,
		enabled: isTool,
	});
	const cuttingOutId = cutImageId(tool);
	const outlinedLayer = outlinedLayerFor(input, {
		layers: document.layers,
		selectedLayer,
	});
	const handleIdleTap = useCallback(
		(screenX: number, screenY: number) => {
			if (scale === 0) return;
			lookups.tapAway(lookups.toDocument(screenX, screenY));
		},
		[lookups, scale],
	);
	const idleGesture = useCanvasTap(handleIdleTap, isDial);
	// With a dial, a sideways drag turns it, and a tap still puts the tool
	// down.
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
		enabled: isRegions,
	});

	const undoGesture = useTwoFingerTap(
		useCallback(() => onUndo?.(), [onUndo]),
		onUndo !== undefined,
	);

	// The canvas's gestures join at the top in a single, stable composition:
	// in RNGH v3, `useSimultaneousGestures` automatically inlines same-type child compositions.
	// Keeping the composed gesture structure constant avoids React useMemo dependency array size warnings
	// in NativeDetector / HostGestureDetector on web, while inactive gestures remain disabled.
	const canvasGesture = useSimultaneousGestures(
		gesture,
		marqueeGesture,
		paintGesture,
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
						cursorStyle(rules.cursor === "hover" ? cursor : rules.cursor),
					]}
					onLayout={handleLayout}
				>
					{/* sRGB, like export's offscreen surface: filters and adjustments
				    work in the canvas's color space, so a P3 one would look stronger. */}
					<Canvas style={styles.canvas} colorSpace="srgb">
						{scale > 0 && (
							<Group transform={shownTransform}>
								<EditorScene
									document={document}
									selectedLayerId={selectionFrame.id}
									draft={draft}
									viewScale={shown.scale}
									settledScale={scale}
									live={live}
									stroke={liveStroke}
									outlinedLayer={outlinedLayer}
									groupMembers={
										selectionFrame.groupIds.length > 0
											? movableLayers
											: NO_LAYERS
									}
									adjusting={input.type === "dial" ? input.adjusting : null}
									cuttingOutId={cuttingOutId}
									dimExcept={tool?.type === "erase" ? tool.scope : null}
									regions={
										input.type === "regions" ? input.regions : NO_REGIONS
									}
									onImageError={handleImageError}
									previewUri={previewUri}
								/>
							</Group>
						)}
						{tool &&
							strokeKindOf(tool).renderOverlay?.({
								tool,
								ring,
								scale: shown.scale,
								stroke: liveStroke,
								selectionColor: colors.selection,
							})}
						{(isMarquee || drawsBox !== null) && (
							<MarqueeBox box={marqueeBox} />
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
				</View>
			</GestureDetector>
			{/* Outside the gesture's view, so a press on the bar is the bar's. */}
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
						shown={shown}
						documentSize={document}
						width={size.width - rightInset}
						height={size.height - bottomInset}
					>
						{selectionBar}
					</SelectionBarFrame>
				)}
			{zoom && (
				<View
					style={[
						styles.fit,
						{ left: leftInset + space.sm, bottom: bottomInset + space.sm },
					]}
				>
					<FitButton onPress={() => zoomView("fit")} />
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
	canvas: {
		flex: 1,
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
