import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Platform } from "react-native";
import {
	useHoverGesture,
	usePanGesture,
	useSimultaneousGestures,
} from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import type { HitTestResult } from "./caretLayout.ts";
import { createMultiTap, extendUnitRange } from "./multiTap.ts";
import {
	type CaretAffinity,
	paragraphLineRange,
	selectionAnchor,
	selectionFromAnchorFocus,
	selectionsEqual,
	type TextSelection,
	wordRange,
} from "./selection.ts";

type PressPhase = "begin" | "move" | "end" | "cancel";

type ActivePress =
	| { mode: "off"; x: number; y: number }
	| { mode: "char"; x: number; y: number; anchor: number; moved: boolean }
	| {
			mode: "word" | "line";
			x: number;
			y: number;
			anchorRange: TextSelection;
			moved: boolean;
	  };

// A mouse or trackpad, which can hover, rather than a finger.
const hasFinePointer =
	Platform.OS === "web" &&
	typeof window !== "undefined" &&
	window.matchMedia("(pointer: fine)").matches;

export type CanvasTextGestureOptions = {
	text: string;
	/** Maps view coordinates to a text index, or `null` when off the text. */
	toIndex?: (x: number, y: number, clamp: boolean) => number | null;
	/**
	 * Richer alternative to `toIndex` that also reports soft-wrap caret
	 * affinity (`"upstream" | "downstream"`). Takes precedence over `toIndex`.
	 */
	hitTest?: (x: number, y: number, clamp: boolean) => HitTestResult | null;
	/** Visual line range for triple-tap & triple-tap-drag (defaults to hard lines). */
	lineRangeAt?: (index: number, affinity?: CaretAffinity) => TextSelection;
	/** Current selection, used as the anchor for Shift+click / Shift+drag on web. */
	selection?: TextSelection;
	onSelect: (selection: TextSelection) => void;
	/** A press on the text ended without dragging. */
	onTap?: () => void;
	onDone?: () => void;
	onCursor?: (cursor: "default" | "text") => void;
	tapSlop?: number;
	/** Optional worklet predicate: return `true` to yield a touch (e.g. to a selection handle). */
	standsAside?: (x: number, y: number) => boolean;
	enabled?: boolean;
};

/**
 * Canvas pointer and touch gestures for in-place text editing:
 * - Single tap places the caret (preserving soft-wrap affinity); drag selects.
 * - Double tap selects a word; double-tap-and-drag extends by word.
 * - Triple tap selects a line; triple-tap-and-drag extends by line.
 * - Shift+click / Shift+drag on web extends from the current selection anchor.
 * - Tap off the text calls `onDone`. A second finger cancels the press so
 *   simultaneous zoom/pan gestures can take over.
 */
export function useCanvasTextGesture({
	text,
	toIndex,
	hitTest,
	lineRangeAt,
	selection,
	onSelect,
	onTap,
	onDone,
	onCursor,
	tapSlop = 6,
	standsAside,
	enabled = true,
}: CanvasTextGestureOptions) {
	const press = useRef<ActivePress | null>(null);
	const lastEmittedSelection = useRef<TextSelection | null>(null);
	const lastEmittedCursor = useRef<"default" | "text" | null>(null);
	const shiftHeld = useRef(false);
	const [taps] = useState(createMultiTap);

	useEffect(() => {
		if (Platform.OS !== "web" || !enabled || typeof window === "undefined") {
			shiftHeld.current = false;
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			shiftHeld.current = event.shiftKey;
		};
		const onPointerDown = (event: PointerEvent) => {
			shiftHeld.current = event.shiftKey;
		};
		const onBlur = () => {
			shiftHeld.current = false;
		};
		// Capture phase: react-native-web's focused `<textarea>` stops bubble-phase keydown propagation.
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("keyup", onKey, true);
		window.addEventListener("pointerdown", onPointerDown, true);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("keyup", onKey, true);
			window.removeEventListener("pointerdown", onPointerDown, true);
			window.removeEventListener("blur", onBlur);
		};
	}, [enabled]);

	const resolveHit = useCallback(
		(x: number, y: number, clamp: boolean): HitTestResult | null => {
			if (hitTest) return hitTest(x, y, clamp);
			if (!toIndex) return null;
			const index = toIndex(x, y, clamp);
			return index === null ? null : { index, affinity: "downstream" };
		},
		[hitTest, toIndex],
	);

	const emitSelect = useCallback(
		(next: TextSelection, force = false) => {
			if (
				!force &&
				lastEmittedSelection.current &&
				selectionsEqual(lastEmittedSelection.current, next)
			) {
				return;
			}
			lastEmittedSelection.current = next;
			onSelect(next);
		},
		[onSelect],
	);

	const emitCursor = useCallback(
		(cursor: "default" | "text") => {
			if (lastEmittedCursor.current === cursor) return;
			lastEmittedCursor.current = cursor;
			onCursor?.(cursor);
		},
		[onCursor],
	);

	const lineFor = useCallback(
		(index: number, affinity?: CaretAffinity) =>
			lineRangeAt
				? lineRangeAt(index, affinity)
				: paragraphLineRange(text, index),
		[lineRangeAt, text],
	);

	const beginPress = useCallback(
		(x: number, y: number) => {
			lastEmittedSelection.current = null;
			const hit = resolveHit(x, y, false);
			if (hit === null) {
				taps.reset();
				press.current = { mode: "off", x, y };
				return;
			}

			// Desktop/web Shift+click extends from the existing selection anchor.
			if (shiftHeld.current && selection) {
				taps.reset();
				const anchor = selectionAnchor(selection);
				press.current = { mode: "char", x, y, anchor, moved: false };
				emitSelect(
					selectionFromAnchorFocus(anchor, hit.index, hit.affinity),
					true,
				);
				return;
			}

			const count = taps.tap({ x, y });
			if (count === 1) {
				press.current = { mode: "char", x, y, anchor: hit.index, moved: false };
				emitSelect(
					{
						start: hit.index,
						end: hit.index,
						direction: "none",
						affinity: hit.affinity,
					},
					true,
				);
			} else if (count === 2) {
				const unit = wordRange(text, hit.index);
				press.current = {
					mode: "word",
					x,
					y,
					anchorRange: unit,
					moved: false,
				};
				emitSelect(
					{
						...unit,
						direction: unit.start === unit.end ? "none" : "forward",
					},
					true,
				);
			} else {
				const unit = lineFor(hit.index, hit.affinity);
				press.current = {
					mode: "line",
					x,
					y,
					anchorRange: unit,
					moved: false,
				};
				emitSelect(
					{
						...unit,
						direction: unit.start === unit.end ? "none" : "forward",
					},
					true,
				);
			}
		},
		[resolveHit, taps, selection, emitSelect, text, lineFor],
	);

	const followPress = useCallback(
		(phase: "move" | "end", x: number, y: number) => {
			const current = press.current;
			if (!current) return;
			if (phase === "end") press.current = null;
			const travel = Math.hypot(x - current.x, y - current.y);

			if (current.mode === "off") {
				if (phase === "end" && travel < tapSlop) onDone?.();
				return;
			}

			if (!current.moved && travel >= tapSlop) {
				current.moved = true;
			}
			// Ignore micro-jitter on stationary single/double/triple taps.
			if (!current.moved) {
				if (phase === "end") onTap?.();
				return;
			}

			const hit = resolveHit(x, y, true);
			if (!hit) return;

			if (current.mode === "char") {
				emitSelect(
					selectionFromAnchorFocus(current.anchor, hit.index, hit.affinity),
				);
				return;
			}

			const unit =
				current.mode === "word"
					? wordRange(text, hit.index)
					: lineFor(hit.index, hit.affinity);
			emitSelect(extendUnitRange(current.anchorRange, unit));
		},
		[tapSlop, onTap, onDone, resolveHit, emitSelect, text, lineFor],
	);

	const handlePress = useCallback(
		(phase: PressPhase, x: number, y: number) => {
			if (phase === "cancel") {
				press.current = null;
				lastEmittedSelection.current = null;
				taps.reset();
			} else if (phase === "begin") {
				beginPress(x, y);
			} else {
				followPress(phase, x, y);
			}
		},
		[beginPress, followPress, taps],
	);

	const handleHover = useCallback(
		(x: number, y: number) =>
			emitCursor(resolveHit(x, y, false) === null ? "default" : "text"),
		[resolveHit, emitCursor],
	);

	const handleHoverEnd = useCallback(() => emitCursor("default"), [emitCursor]);

	// Keep stable callbacks on the gesture so re-renders never tear down an active drag.
	const latest = useRef({
		press: handlePress,
		hover: handleHover,
		hoverEnd: handleHoverEnd,
	});
	useLayoutEffect(() => {
		latest.current = {
			press: handlePress,
			hover: handleHover,
			hoverEnd: handleHoverEnd,
		};
	});
	const onPress = useCallback(
		(phase: PressPhase, x: number, y: number) =>
			latest.current.press(phase, x, y),
		[],
	);
	const onHover = useCallback(
		(x: number, y: number) => latest.current.hover(x, y),
		[],
	);
	const onHoverEnd = useCallback(() => latest.current.hoverEnd(), []);
	const cancelled = useSharedValue(false);

	// Memoize RNGH v3 configs so keystroke re-renders don't re-register handlers on every frame.
	// `minDistance(0)` begins at touch-down; multi-touch is cancelled manually
	// rather than via `maxPointers`, which ends the pan without notifying us.
	const panConfig = useMemo(() => {
		const cancel = () => {
			"worklet";
			if (cancelled.value) return;
			cancelled.value = true;
			scheduleOnRN(onPress, "cancel", 0, 0);
		};
		return {
			enabled,
			minDistance: 0,
			onTouchesDown: (event: { numberOfTouches: number }) => {
				"worklet";
				if (event.numberOfTouches === 1) cancelled.value = false;
				else cancel();
			},
			onBegin: (event: { x: number; y: number; numberOfPointers: number }) => {
				"worklet";
				if (cancelled.value) return;
				if (standsAside?.(event.x, event.y)) {
					cancelled.value = true;
					return;
				}
				scheduleOnRN(onPress, "begin", event.x, event.y);
				if (event.numberOfPointers > 1) cancel();
			},
			onUpdate: (event: { x: number; y: number; numberOfPointers: number }) => {
				"worklet";
				if (event.numberOfPointers > 1) cancel();
				if (cancelled.value) return;
				scheduleOnRN(onPress, "move", event.x, event.y);
			},
			onFinalize: (event: { x: number; y: number }) => {
				"worklet";
				if (cancelled.value) return;
				scheduleOnRN(onPress, "end", event.x, event.y);
			},
		};
	}, [enabled, standsAside, cancelled, onPress]);

	const hoverConfig = useMemo(
		() => ({
			enabled: enabled && hasFinePointer,
			onBegin: (event: { x: number; y: number }) => {
				"worklet";
				scheduleOnRN(onHover, event.x, event.y);
			},
			onUpdate: (event: { x: number; y: number }) => {
				"worklet";
				scheduleOnRN(onHover, event.x, event.y);
			},
			onDeactivate: () => {
				"worklet";
				scheduleOnRN(onHoverEnd);
			},
		}),
		[enabled, onHover, onHoverEnd],
	);

	const pan = usePanGesture(panConfig);
	const hover = useHoverGesture(hoverConfig);

	return useSimultaneousGestures(hover, pan);
}
