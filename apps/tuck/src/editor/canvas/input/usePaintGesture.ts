import { Platform } from "react-native";
import {
	type PanGestureActiveEvent,
	usePanGesture,
} from "react-native-gesture-handler";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import { straightStroke } from "../../layers/strokes";
import {
	type DocumentViewport,
	viewPointToDocument,
} from "../viewport/viewport";
import { TAP_SLOP_PX } from "./pointerTravel";
import { placeStroke, type StrokePlaces } from "./strokePlaces";
import type { PenNib } from "./usePenNib";

const MIN_POINT_GAP_PX = 1.5;
// Stillness thresholds in screen pixels: `STILL_PX` before the first move, then
// tighter `HOLD_PX` mid-stroke so slow tracing does not trigger straightening.
const STILL_PX = 8;
const HOLD_PX = 3;
const STILL_MS = 500;

// Commits from `onFinalize`, since iOS activates a pan only once it moves and a tap
// must leave a dot. `maxPointers` would fail like a tap, so it isn't used to cancel.
export function usePaintGesture({
	viewport,
	points,
	strokeId,
	places,
	onStroke,
	shouldTakeDrag,
	straighten = false,
	straightenAtStart = false,
	smoothing = 0,
	shiftHeld = null,
	nib = null,
	onSegment = null,
	active = null,
	enabled = true,
}: {
	viewport: DocumentViewport;
	points: SharedValue<number[]>;
	// Goes up by one with each stroke.
	strokeId: SharedValue<number>;
	// What's drawn of `points` and the strokes before it.
	places: StrokePlaces;
	// Times are in milliseconds since the epoch.
	onStroke: (
		points: number[],
		id: number,
		startedAt: number,
		endedAt: number,
		shares: number[],
	) => void;
	// Worklet; returns true when this gesture owns the touch-down point.
	shouldTakeDrag?: (screenX: number, screenY: number) => boolean;
	straighten?: boolean;
	straightenAtStart?: boolean;
	// Screen points the lazy brush trails behind the pointer.
	smoothing?: number;
	shiftHeld?: SharedValue<boolean> | null;
	// Varies the line's width. A straightened line has none.
	nib?: PenNib | null;
	// Worklet; receives [] on reset/cancel, [x, y] on first point, or [x0, y0, x1, y1].
	onSegment?: ((points: number[]) => void) | null;
	// Set true once a stroke drags past touch-down; cleared on cancel or finalize.
	active?: SharedValue<boolean> | null;
	enabled?: boolean;
}) {
	const cancelled = useSharedValue(false);
	const down = useSharedValue(false);
	const ownsDrag = useSharedValue(false);
	const straight = useSharedValue(false);
	const moved = useSharedValue(false);
	const strayed = useSharedValue(false);
	const generation = useSharedValue(0);
	const anchorX = useSharedValue(0);
	const anchorY = useSharedValue(0);
	const startedAt = useSharedValue(0);
	const brushX = useSharedValue(0);
	const brushY = useSharedValue(0);
	const fingerX = useSharedValue(0);
	const fingerY = useSharedValue(0);
	const tick = Platform.OS !== "web";

	// Match the model's 0.01 rounding so saved strokes match what was drawn.
	const toDocument = (x: number, y: number) => {
		"worklet";
		const point = viewPointToDocument(viewport, { x, y });
		return [Math.round(point.x * 100) / 100, Math.round(point.y * 100) / 100];
	};

	const show = () => {
		"worklet";
		placeStroke(places, strokeId.value, points.value, nib?.shares.value ?? []);
	};

	const cancel = () => {
		"worklet";
		cancelled.value = true;
		if (active) active.value = false;
		generation.value += 1;
		// Two fingers landing at once cancel before `onBegin`, when the last stroke is
		// already on its way to the document.
		if (!down.value) return;
		points.value = [];
		nib?.clear();
		show();
		onSegment?.([]);
	};

	const markStraight = () => {
		"worklet";
		if (straight.value || cancelled.value || !ownsDrag.value) return;
		generation.value += 1;
		straight.value = true;
		nib?.clear();
		// To the finger, which a smoothed line trails.
		const line = points.value;
		const away =
			line.length >= 2 &&
			(fingerX.value !== line[0] || fingerY.value !== line[1]);
		points.value = away
			? straightStroke([line[0], line[1], fingerX.value, fingerY.value])
			: line;
		show();
		if (tick) scheduleOnRN(hapticTick);
	};

	// Lifting, cancelling, or rearming bumps `generation`, so an older timer is stale.
	const onStill = (token: number) => {
		"worklet";
		if (generation.value !== token) return;
		markStraight();
	};

	const armStillness = () => {
		"worklet";
		if (!straighten) return;
		generation.value += 1;
		const token = generation.value;
		setTimeout(onStill, STILL_MS, token);
	};

	const extendStroke = (x: number, y: number) => {
		"worklet";
		const gap = MIN_POINT_GAP_PX / viewport.scale;
		const line = points.value;
		const lastX = line[line.length - 2];
		const lastY = line[line.length - 1];
		const dx = x - lastX;
		const dy = y - lastY;
		// Empty when it began before its first finger's touch-down reset it.
		const first = line.length === 0;
		if (!first && dx * dx + dy * dy < gap * gap) return;
		points.modify((value) => {
			"worklet";
			value.push(x, y);
			return value;
		});
		nib?.mark();
		show();
		onSegment?.(first ? [x, y] : [lastX, lastY, x, y]);
	};

	const followFinger = (x: number, y: number) => {
		"worklet";
		if (smoothing <= 0) {
			extendStroke(x, y);
			return;
		}
		const lag = smoothing / viewport.scale;
		const dx = x - brushX.value;
		const dy = y - brushY.value;
		const distance = Math.hypot(dx, dy);
		if (distance <= lag) return;
		const pull = (distance - lag) / distance;
		brushX.value += dx * pull;
		brushY.value += dy * pull;
		extendStroke(
			Math.round(brushX.value * 100) / 100,
			Math.round(brushY.value * 100) / 100,
		);
	};

	const restartStillness = (screenX: number, screenY: number) => {
		"worklet";
		const dx = screenX - anchorX.value;
		const dy = screenY - anchorY.value;
		const still = strayed.value ? HOLD_PX : STILL_PX;
		if (dx * dx + dy * dy <= still * still) return;
		strayed.value = true;
		anchorX.value = screenX;
		anchorY.value = screenY;
		armStillness();
	};

	const follow = (event: PanGestureActiveEvent) => {
		"worklet";
		if (event.numberOfPointers > 1) cancel();
		if (cancelled.value || !ownsDrag.value) return;
		if (active) active.value = true;
		const [x, y] = toDocument(event.x, event.y);
		fingerX.value = x;
		fingerY.value = y;
		if (!moved.value) {
			moved.value = true;
			if (straighten && shiftHeld?.value) markStraight();
		}
		if (straight.value && points.value.length >= 2) {
			const line = points.value;
			points.value = straightStroke([line[0], line[1], x, y]);
			show();
			return;
		}
		nib?.move(event);
		followFinger(x, y);
		if (straighten) restartStillness(event.x, event.y);
	};

	// Simultaneous fingers arrive as one `onTouchesDown` before `onBegin`.
	return usePanGesture({
		enabled,
		minDistance: 0,
		onTouchesDown: (event) => {
			if (event.numberOfTouches === 1) cancelled.value = false;
			else cancel();
		},
		onBegin: (event) => {
			down.value = true;
			ownsDrag.value = shouldTakeDrag?.(event.x, event.y) ?? true;
			if (active) active.value = false;
			straight.value = false;
			moved.value = false;
			strayed.value = false;
			startedAt.value = Date.now();
			strokeId.value += 1;
			points.value =
				cancelled.value || !ownsDrag.value ? [] : toDocument(event.x, event.y);
			nib?.press(event);
			if (points.value.length > 0) nib?.mark();
			show();
			onSegment?.([]);
			if (points.value.length > 0) onSegment?.(points.value);
			brushX.value = points.value[0] ?? 0;
			brushY.value = points.value[1] ?? 0;
			fingerX.value = brushX.value;
			fingerY.value = brushY.value;
			anchorX.value = event.x;
			anchorY.value = event.y;
			if (event.numberOfPointers > 1) cancel();
			else if (!cancelled.value && ownsDrag.value && straightenAtStart) {
				armStillness();
			}
		},
		onUpdate: follow,
		// iOS sends no update when a drag's last moves and its lift wait together
		// behind a slow frame. A tap can end here too on web, where a press activates.
		onDeactivate: (event) => {
			const dx = event.x - anchorX.value;
			const dy = event.y - anchorY.value;
			if (!moved.value && dx * dx + dy * dy > TAP_SLOP_PX * TAP_SLOP_PX) {
				follow(event);
			}
		},
		onFinalize: () => {
			down.value = false;
			if (active) active.value = false;
			generation.value += 1;
			if (!cancelled.value && ownsDrag.value) {
				if (smoothing > 0 && !straight.value && points.value.length > 0) {
					extendStroke(fingerX.value, fingerY.value);
				}
				scheduleOnRN(
					onStroke,
					points.value,
					strokeId.value,
					startedAt.value,
					Date.now(),
					nib?.shares.value ?? [],
				);
			}
		},
	});
}
