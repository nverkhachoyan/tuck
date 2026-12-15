import { useCallback, useMemo } from "react";
import { Platform } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import type { Point } from "../../document/geometry";
import { type GroupFrame, idsToToggle } from "../selection/groupSelection";
import { handleUnder } from "../selection/handleMetrics";
import {
	findLayerAt,
	insidePaddedBox,
	type LayerTarget,
} from "../selection/hitTest";
import {
	type LiveTransform,
	readLiveBox,
	readLiveTransform,
	SELECTION_GROUP_ID,
} from "../selection/liveTransform";
import {
	type DocumentViewport,
	viewPointToDocument,
} from "../viewport/viewport";
import type { InputRules } from "./canvasInput";
import type { CanvasLookups } from "./canvasTool";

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

export function useCanvasGestureArbitration({
	oneFingerMode,
	isSelect,
	isMarquee,
	isBox,
	dragsSelection,
	live,
	viewport,
	scale,
	sharedTargets,
	altHeld,
	aspectLocked,
	singleHeld,
	groups,
	lookups,
	selectedLayerId,
	selectedLayerIds,
	tapOnNothing,
	onSelectAt,
	onSelectLayers,
	onToggleSelectLayers,
	onTapSelectedLayer,
}: {
	oneFingerMode: InputRules["oneFinger"];
	isSelect: boolean;
	isMarquee: boolean;
	isBox: boolean;
	dragsSelection: boolean;
	live: LiveTransform;
	viewport: DocumentViewport;
	scale: number;
	sharedTargets: SharedValue<readonly LayerTarget[]>;
	altHeld: SharedValue<boolean>;
	aspectLocked: SharedValue<boolean>;
	singleHeld: SharedValue<boolean>;
	groups: readonly GroupFrame[];
	lookups: CanvasLookups;
	selectedLayerId: string | null;
	selectedLayerIds: readonly string[];
	tapOnNothing: (point: Point | null) => void;
	onSelectAt: (id: string | null) => void;
	onSelectLayers?: (ids: readonly string[]) => void;
	onToggleSelectLayers?: (ids: readonly string[]) => void;
	onTapSelectedLayer?: (point: Point) => void;
}) {
	// Where one finger pans the view. The view's gesture and the layers' both ask
	// where the finger lands, so only one of them takes the drag.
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

	// On web with no tool open, Alt+drag draws a replacement marquee anywhere off
	// handles and Shift+drag on empty canvas draws an additive marquee. With
	// `isBox`, any drag on empty canvas draws one, on every platform.
	const drawsBox = useMemo(() => {
		if (!isSelect || isMarquee || (!isBox && Platform.OS !== "web")) {
			return null;
		}
		return (x: number, y: number) => {
			"worklet";
			if (!isBox && !altHeld.value && !aspectLocked.value) return false;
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
		isBox,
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

	// Where a drag moves the selection. With a tool, its box counts only where
	// it's the topmost layer, so a new shape can start inside it.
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
				onSelectAt(id);
			}
		},
		[
			aspectLocked,
			groups,
			isMarquee,
			lookups,
			onSelectAt,
			onTapSelectedLayer,
			onToggleSelectLayers,
			scale,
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

	return {
		drawsBox,
		viewDragAlone,
		layersStandAside,
		boxStandsAside,
		selectionDrag,
		handleTap,
		handleMarquee,
	};
}
