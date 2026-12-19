import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { useHoverGesture } from "react-native-gesture-handler";
import {
	type SharedValue,
	useAnimatedReaction,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hitsAnyLayer, type LayerTarget } from "../selection/hitTest";
import type { ViewZoom } from "../viewport/viewport";
import { type CanvasCursor, cursorForHandle } from "./canvasCursor";
import type { CanvasLookups } from "./canvasTool";

export function applyDuplicateCursor(
	cursor: CanvasCursor,
	duplicating: boolean,
): CanvasCursor {
	return duplicating && cursor === "move" ? "copy" : cursor;
}

export function useCanvasCursor({
	scale,
	lookups,
	selectionRotation,
	selectedLayerIds,
	dragsSelection,
	movesSelectionAt,
	altDuplicates = false,
	altHeld,
	targets,
	zoom,
}: {
	scale: number;
	lookups: CanvasLookups;
	selectionRotation: number | null;
	selectedLayerIds: readonly string[];
	dragsSelection: boolean;
	movesSelectionAt: ((screenX: number, screenY: number) => boolean) | null;
	altDuplicates?: boolean;
	altHeld?: SharedValue<boolean>;
	targets: readonly LayerTarget[];
	zoom: ViewZoom | null;
}) {
	const [cursor, setCursor] = useState<CanvasCursor>("default");
	const handleHover = useCallback(
		(screenX: number, screenY: number) => {
			if (scale === 0) return;
			const handle = lookups.handleAt(screenX, screenY);
			if (handle && selectionRotation !== null) {
				setCursor(cursorForHandle(handle, selectionRotation));
				return;
			}
			if (dragsSelection) {
				let onSelection: boolean;
				if (movesSelectionAt) {
					onSelection = movesSelectionAt(screenX, screenY);
				} else {
					const hit = lookups.layerAt(screenX, screenY);
					onSelection = hit !== null && selectedLayerIds.includes(hit);
				}
				setCursor(onSelection ? "move" : "crosshair");
				return;
			}
			if (movesSelectionAt?.(screenX, screenY)) {
				setCursor("move");
				return;
			}
			if (zoom) {
				const point = lookups.toDocument(screenX, screenY);
				const onSelection =
					selectedLayerIds.length > 0 &&
					hitsAnyLayer(targets, selectedLayerIds, point);
				const onLayerWithAlt =
					altDuplicates &&
					(altHeld?.value ?? false) &&
					lookups.layerAt(screenX, screenY) !== null;
				setCursor(onSelection || onLayerWithAlt ? "move" : "grab");
				return;
			}
			setCursor(
				lookups.layerAt(screenX, screenY) === null ? "default" : "move",
			);
		},
		[
			altDuplicates,
			altHeld,
			dragsSelection,
			lookups,
			movesSelectionAt,
			scale,
			selectedLayerIds,
			selectionRotation,
			targets,
			zoom,
		],
	);
	const handleHoverEnd = useCallback(() => setCursor("default"), []);
	return { cursor, setCursor, handleHover, handleHoverEnd };
}

// Stays enabled regardless of active tool on web because hover only starts on
// pointer enter, so switching to Pen/Eraser via shortcut still shows the ring.
export function useBrushRing() {
	const x = useSharedValue(0);
	const y = useSharedValue(0);
	const shown = useSharedValue(false);
	const hover = useHoverGesture({
		enabled: Platform.OS === "web",
		onBegin: (event) => {
			x.value = event.x;
			y.value = event.y;
			shown.value = true;
		},
		onUpdate: (event) => {
			x.value = event.x;
			y.value = event.y;
			shown.value = true;
		},
		onFinalize: () => {
			shown.value = false;
		},
	});
	return { hover, x, y, shown };
}

// Says a drag will size the brush, from when Alt is pressed until it ends.
export function useBrushSizeCursor(
	altHeld: SharedValue<boolean>,
	sizing: SharedValue<boolean>,
	enabled: boolean,
): "ew-resize" | null {
	const [ready, setReady] = useState(false);
	useAnimatedReaction(
		() => enabled && (altHeld.value || sizing.value),
		(now, before) => {
			if (now !== (before ?? false)) scheduleOnRN(setReady, now);
		},
		[enabled],
	);
	return ready && enabled ? "ew-resize" : null;
}

// Upgrades the move cursor to `copy` while Alt is held or an Alt-drag is active.
export function useDuplicateCursor(
	altHeld: SharedValue<boolean>,
	duplicating: SharedValue<boolean>,
	enabled: boolean,
): boolean {
	const [ready, setReady] = useState(false);
	useAnimatedReaction(
		() => enabled && (altHeld.value || duplicating.value),
		(now, before) => {
			if (now !== (before ?? false)) scheduleOnRN(setReady, now);
		},
		[enabled],
	);
	return ready && enabled;
}
