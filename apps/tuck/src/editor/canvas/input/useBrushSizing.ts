import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { usePanGesture } from "react-native-gesture-handler";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
	type BrushSize,
	type BrushSizing,
	OPACITY_DEADZONE_PX,
	scrubbedOpacity,
	scrubbedSize,
} from "./brushSizing";

const NO_RANGE = [0.01, 0.1] as const;

/** The brush's size while a drag changes it, and the saved one otherwise. */
export type LiveBrushSize = {
	active: SharedValue<boolean>;
	// Whether this drag changes the opacity too.
	setsOpacity: SharedValue<boolean>;
	share: SharedValue<number>;
	opacity: SharedValue<number | null>;
	// Where the brush is shown while `active`, in screen points.
	x: SharedValue<number>;
	y: SharedValue<number>;
	// Worklets. `end` saves the size unless it's canceled or unchanged.
	begin: (x: number, y: number, setsOpacity: boolean) => void;
	set: (share: number, opacity: number | null) => void;
	end: (canceled: boolean) => void;
};

export function useLiveBrushSize(sizing: BrushSizing | null): LiveBrushSize {
	const active = useSharedValue(false);
	const setsOpacity = useSharedValue(false);
	const x = useSharedValue(0);
	const y = useSharedValue(0);
	const share = useSharedValue(sizing?.share ?? 0);
	const opacity = useSharedValue<number | null>(sizing?.opacity ?? null);
	const startShare = useSharedValue(0);
	const startOpacity = useSharedValue<number | null>(null);

	const latest = useRef(sizing);
	useLayoutEffect(() => {
		latest.current = sizing;
	});
	const savedShare = sizing?.share ?? 0;
	const savedOpacity = sizing?.opacity ?? null;
	useLayoutEffect(() => {
		share.value = savedShare;
		opacity.value = savedOpacity;
	}, [share, opacity, savedShare, savedOpacity]);

	const preview = useCallback(
		(size: BrushSize) => latest.current?.onPreview?.(size),
		[],
	);
	const finish = useCallback(
		(size: BrushSize | null) => latest.current?.onEnd(size),
		[],
	);
	// A brush put down or swapped mid-drag, as by a shortcut, drops the drag.
	const range = sizing?.range;
	useLayoutEffect(() => {
		if (!range) return;
		return () => {
			active.value = false;
			finish(null);
		};
	}, [active, finish, range]);
	const previews = sizing?.onPreview !== undefined;

	return useMemo(
		() => ({
			active,
			setsOpacity,
			share,
			opacity,
			x,
			y,
			begin: (atX, atY, withOpacity) => {
				"worklet";
				startShare.value = share.value;
				startOpacity.value = opacity.value;
				x.value = atX;
				y.value = atY;
				setsOpacity.value = withOpacity;
				active.value = true;
			},
			set: (nextShare, nextOpacity) => {
				"worklet";
				if (!active.value) return;
				if (nextShare === share.value && nextOpacity === opacity.value) return;
				share.value = nextShare;
				opacity.value = nextOpacity;
				if (previews) {
					scheduleOnRN(preview, { share: nextShare, opacity: nextOpacity });
				}
			},
			end: (canceled) => {
				"worklet";
				if (!active.value) return;
				active.value = false;
				const changed =
					share.value !== startShare.value ||
					opacity.value !== startOpacity.value;
				if (canceled) {
					share.value = startShare.value;
					opacity.value = startOpacity.value;
				}
				scheduleOnRN(
					finish,
					changed && !canceled
						? { share: share.value, opacity: opacity.value }
						: null,
				);
			},
		}),
		[
			active,
			setsOpacity,
			share,
			opacity,
			x,
			y,
			startShare,
			startOpacity,
			previews,
			preview,
			finish,
		],
	);
}

/** Alt+drag on web: sideways for the size, up and down for the opacity. */
export function useBrushScrub({
	sizing,
	live,
	shouldTakeDrag,
	enabled,
}: {
	sizing: BrushSizing | null;
	live: LiveBrushSize;
	// Worklet; returns true when this gesture owns the touch-down point.
	shouldTakeDrag: (screenX: number, screenY: number) => boolean;
	enabled: boolean;
}) {
	const ownsDrag = useSharedValue(false);
	const startX = useSharedValue(0);
	const startY = useSharedValue(0);
	const fromShare = useSharedValue(0);
	const fromOpacity = useSharedValue<number | null>(null);
	// The side it first strayed to: 1 up, -1 down, 0 for neither yet.
	const strayed = useSharedValue(0);
	const range = sizing?.range ?? NO_RANGE;
	const minOpacity = sizing?.minOpacity ?? 0;

	const release = (canceled: boolean) => {
		"worklet";
		if (!ownsDrag.value) return;
		ownsDrag.value = false;
		live.end(canceled);
	};

	return usePanGesture({
		enabled,
		minDistance: 0,
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) release(true);
		},
		onBegin: (event) => {
			ownsDrag.value =
				event.numberOfPointers === 1 && shouldTakeDrag(event.x, event.y);
			if (!ownsDrag.value) return;
			startX.value = event.x;
			startY.value = event.y;
			fromShare.value = live.share.value;
			fromOpacity.value = live.opacity.value;
			strayed.value = 0;
			live.begin(event.x, event.y, fromOpacity.value !== null);
		},
		onUpdate: (event) => {
			if (!ownsDrag.value) return;
			const rise = startY.value - event.y;
			if (strayed.value === 0 && Math.abs(rise) > OPACITY_DEADZONE_PX) {
				strayed.value = Math.sign(rise);
			}
			live.set(
				scrubbedSize(range, fromShare.value, event.x - startX.value),
				fromOpacity.value === null
					? null
					: scrubbedOpacity(
							fromOpacity.value,
							minOpacity,
							// Measured from the deadzone's edge, so the opacity doesn't jump.
							strayed.value === 0
								? 0
								: rise - strayed.value * OPACITY_DEADZONE_PX,
						),
			);
		},
		onFinalize: (event) => release(event.canceled),
	});
}
