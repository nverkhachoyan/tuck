import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { usePanGesture } from "react-native-gesture-handler";
import {
	type DerivedValue,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import { Circle, Group, Rect, rect as skRect } from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import type { HitTestResult, TextPoint, TextRect } from "./caretLayout.ts";
import {
	selectionFromAnchorFocus,
	selectionsEqual,
	type TextSelection,
} from "./selection.ts";

export const DEFAULT_HANDLE_KNOB_RADIUS = 5.5;

export type SelectionHandlesProps = {
	/** Caret rect at the start of the selection, in local canvas units. */
	startRect: TextRect;
	/** Caret rect at the end of the selection, in local canvas units. */
	endRect: TextRect;
	/** One screen pixel in local canvas units (default `1`). */
	pixel?: DerivedValue<number> | number;
	color?: string;
	haloColor?: string;
	/** Handle knob radius in screen pixels (default `5.5`). */
	knobRadius?: number;
	/** Stem width in screen pixels (default `2`). */
	stemWidth?: number;
	/** Halo width in screen pixels (default `1`). */
	halo?: number;
};

function isSharedNumber(
	value: DerivedValue<number> | number,
): value is DerivedValue<number> {
	return typeof value === "object" && value !== null && "value" in value;
}

/**
 * Draws iOS-style touch selection handles (start knob above the first line,
 * end knob below the last line) inside a Skia canvas, sized consistently in
 * screen pixels at any canvas zoom.
 */
export function SelectionHandles({
	startRect,
	endRect,
	pixel = 1,
	color = "#0A84FF",
	haloColor = "rgba(0, 0, 0, 0.22)",
	knobRadius = DEFAULT_HANDLE_KNOB_RADIUS,
	stemWidth = 2,
	halo = 1,
}: SelectionHandlesProps) {
	const sharedPixel = isSharedNumber(pixel) ? pixel : null;
	const plainPixel = sharedPixel ? 1 : (pixel as number);

	const sx = useSharedValue(startRect.x);
	const sy = useSharedValue(startRect.y);
	const sh = useSharedValue(startRect.height);
	const ex = useSharedValue(endRect.x);
	const ey = useSharedValue(endRect.y);
	const eh = useSharedValue(endRect.height);

	useLayoutEffect(() => {
		sx.value = startRect.x;
		sy.value = startRect.y;
		sh.value = startRect.height;
		ex.value = endRect.x;
		ey.value = endRect.y;
		eh.value = endRect.height;
	}, [startRect, endRect, sx, sy, sh, ex, ey, eh]);

	const startStem = useDerivedValue(() => {
		const px = sharedPixel ? sharedPixel.value : plainPixel;
		const w = stemWidth * px;
		return skRect(sx.value - w / 2, sy.value, w, sh.value);
	}, [sharedPixel, plainPixel, stemWidth, sx, sy, sh]);

	const endStem = useDerivedValue(() => {
		const px = sharedPixel ? sharedPixel.value : plainPixel;
		const w = stemWidth * px;
		return skRect(ex.value - w / 2, ey.value, w, eh.value);
	}, [sharedPixel, plainPixel, stemWidth, ex, ey, eh]);

	const startStemHalo = useDerivedValue(() => {
		const px = sharedPixel ? sharedPixel.value : plainPixel;
		const margin = halo * px;
		const w = stemWidth * px + margin * 2;
		return skRect(
			sx.value - w / 2,
			sy.value - margin,
			w,
			sh.value + margin * 2,
		);
	}, [sharedPixel, plainPixel, stemWidth, halo, sx, sy, sh]);

	const endStemHalo = useDerivedValue(() => {
		const px = sharedPixel ? sharedPixel.value : plainPixel;
		const margin = halo * px;
		const w = stemWidth * px + margin * 2;
		return skRect(
			ex.value - w / 2,
			ey.value - margin,
			w,
			eh.value + margin * 2,
		);
	}, [sharedPixel, plainPixel, stemWidth, halo, ex, ey, eh]);

	const r = useDerivedValue(
		() => knobRadius * (sharedPixel ? sharedPixel.value : plainPixel),
		[sharedPixel, plainPixel, knobRadius],
	);
	const haloR = useDerivedValue(
		() => (knobRadius + halo) * (sharedPixel ? sharedPixel.value : plainPixel),
		[sharedPixel, plainPixel, knobRadius, halo],
	);

	const startKnobY = useDerivedValue(() => {
		const px = sharedPixel ? sharedPixel.value : plainPixel;
		return sy.value - knobRadius * px;
	}, [sharedPixel, plainPixel, knobRadius, sy]);

	const endKnobY = useDerivedValue(() => {
		const px = sharedPixel ? sharedPixel.value : plainPixel;
		return ey.value + eh.value + knobRadius * px;
	}, [sharedPixel, plainPixel, knobRadius, ey, eh]);

	return (
		<Group>
			{halo > 0 && (
				<>
					<Rect rect={startStemHalo} color={haloColor} />
					<Circle cx={sx} cy={startKnobY} r={haloR} color={haloColor} />
					<Rect rect={endStemHalo} color={haloColor} />
					<Circle cx={ex} cy={endKnobY} r={haloR} color={haloColor} />
				</>
			)}
			<Rect rect={startStem} color={color} />
			<Circle cx={sx} cy={startKnobY} r={r} color={color} />
			<Rect rect={endStem} color={color} />
			<Circle cx={ex} cy={endKnobY} r={r} color={color} />
		</Group>
	);
}

export type SelectionHandlePoints = {
	start: TextPoint;
	end: TextPoint;
};

export type SelectionHandleGestureOptions = {
	/** Current non-collapsed selection. */
	selection: TextSelection;
	/** Screen/view positions of the start and end handle knobs, or `null` when hidden. */
	handlePoints: SelectionHandlePoints | null;
	/** Maps view coordinates to the nearest text index (or hit test result). */
	hitTest: (x: number, y: number) => HitTestResult | number | null;
	onSelect: (selection: TextSelection) => void;
	onDraggingChange?: (dragging: boolean) => void;
	/** Touch target radius around each handle knob in view points (default `26`). */
	hitRadius?: number;
	enabled?: boolean;
};

/**
 * Composable pan gesture for dragging start/end touch selection handles.
 * Compose with `useCanvasTextGesture` via `useSimultaneousGestures` and pass
 * `isOnHandle` to `useCanvasTextGesture`'s `standsAside` so handle touches
 * never trigger caret taps or canvas selection drags.
 */
export function useSelectionHandleGesture({
	selection,
	handlePoints,
	hitTest,
	onSelect,
	onDraggingChange,
	hitRadius = 26,
	enabled = true,
}: SelectionHandleGestureOptions) {
	// Shared values keep handle hit-testing synchronous on the UI thread.
	const hasHandles = useSharedValue(handlePoints !== null);
	const startX = useSharedValue(handlePoints?.start.x ?? 0);
	const startY = useSharedValue(handlePoints?.start.y ?? 0);
	const endX = useSharedValue(handlePoints?.end.x ?? 0);
	const endY = useSharedValue(handlePoints?.end.y ?? 0);
	const radius = useSharedValue(hitRadius);

	useLayoutEffect(() => {
		hasHandles.value = handlePoints !== null;
		if (handlePoints) {
			startX.value = handlePoints.start.x;
			startY.value = handlePoints.start.y;
			endX.value = handlePoints.end.x;
			endY.value = handlePoints.end.y;
		}
		radius.value = hitRadius;
	}, [handlePoints, hitRadius, hasHandles, startX, startY, endX, endY, radius]);

	const dragAnchor = useRef<number | null>(null);
	const lastEmitted = useRef<TextSelection | null>(null);

	const latest = useRef({ selection, hitTest, onSelect, onDraggingChange });
	useLayoutEffect(() => {
		latest.current = { selection, hitTest, onSelect, onDraggingChange };
	});

	const beginHandle = useCallback((which: "start" | "end") => {
		const { selection: cur, onDraggingChange: notify } = latest.current;
		// Keep the opposite end fixed as the anchor so handles can cross cleanly.
		dragAnchor.current = which === "start" ? cur.end : cur.start;
		lastEmitted.current = cur;
		notify?.(true);
	}, []);

	const moveHandle = useCallback((x: number, y: number) => {
		const anchor = dragAnchor.current;
		if (anchor === null) return;
		const hit = latest.current.hitTest(x, y);
		if (hit === null) return;
		const index = typeof hit === "number" ? hit : hit.index;
		// Skip collapsing to a zero-width selection so handles cross without cancelling the drag.
		if (index === anchor) return;
		const affinity = typeof hit === "number" ? undefined : hit.affinity;
		const next = selectionFromAnchorFocus(anchor, index, affinity);
		if (lastEmitted.current && selectionsEqual(lastEmitted.current, next)) {
			return;
		}
		lastEmitted.current = next;
		latest.current.onSelect(next);
	}, []);

	const endHandle = useCallback(() => {
		if (dragAnchor.current === null) return;
		dragAnchor.current = null;
		lastEmitted.current = null;
		latest.current.onDraggingChange?.(false);
	}, []);

	const active = useSharedValue<0 | 1 | 2>(0); // 0 none, 1 start, 2 end

	const isOnHandle = useCallback(
		(x: number, y: number): boolean => {
			"worklet";
			if (!hasHandles.value) return false;
			const dStart = Math.hypot(x - startX.value, y - startY.value);
			const dEnd = Math.hypot(x - endX.value, y - endY.value);
			return Math.min(dStart, dEnd) <= radius.value;
		},
		[hasHandles, startX, startY, endX, endY, radius],
	);

	const gestureEnabled = enabled && handlePoints !== null;
	const panConfig = useMemo(
		() => ({
			enabled: gestureEnabled,
			minDistance: 0,
			onTouchesDown: (event: { numberOfTouches: number }) => {
				"worklet";
				if (event.numberOfTouches > 1 && active.value !== 0) {
					active.value = 0;
					scheduleOnRN(endHandle);
				}
			},
			onBegin: (event: { x: number; y: number; numberOfPointers: number }) => {
				"worklet";
				if (!hasHandles.value || event.numberOfPointers > 1) {
					active.value = 0;
					return;
				}
				const dStart = Math.hypot(
					event.x - startX.value,
					event.y - startY.value,
				);
				const dEnd = Math.hypot(event.x - endX.value, event.y - endY.value);
				if (Math.min(dStart, dEnd) <= radius.value) {
					const which = dStart <= dEnd ? 1 : 2;
					active.value = which;
					scheduleOnRN(beginHandle, which === 1 ? "start" : "end");
				} else {
					active.value = 0;
				}
			},
			onUpdate: (event: { x: number; y: number; numberOfPointers: number }) => {
				"worklet";
				if (active.value === 0) return;
				if (event.numberOfPointers > 1) {
					active.value = 0;
					scheduleOnRN(endHandle);
					return;
				}
				scheduleOnRN(moveHandle, event.x, event.y);
			},
			onFinalize: () => {
				"worklet";
				if (active.value === 0) return;
				active.value = 0;
				scheduleOnRN(endHandle);
			},
		}),
		[
			gestureEnabled,
			active,
			hasHandles,
			startX,
			startY,
			endX,
			endY,
			radius,
			beginHandle,
			moveHandle,
			endHandle,
		],
	);

	const gesture = usePanGesture(panConfig);

	return { gesture, isOnHandle };
}
