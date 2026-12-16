import { useLayoutEffect } from "react";
import {
	cancelAnimation,
	type DerivedValue,
	Easing,
	type SharedValue,
	useAnimatedReaction,
	useDerivedValue,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import { Group, Rect, rect as skRect } from "react-native-skia";
import type { TextRect } from "./caretLayout.ts";

export type CaretProps = {
	/** Caret box from `CaretLayout.caretRect` (plain rect or UI-thread derived value). */
	rect: TextRect | DerivedValue<TextRect>;
	/** One screen pixel in the canvas's local units (default `1`). */
	pixel?: DerivedValue<number> | number;
	color?: string;
	haloColor?: string;
	/** Caret bar width in screen pixels (default `2`). */
	width?: number;
	/** Halo margin around the bar in screen pixels (default `1`). */
	halo?: number;
	/** Time the caret holds visible/hidden in ms; `0` disables blinking (default `530`). */
	blinkMs?: number;
	/**
	 * Fade duration in ms when blinking (`0` = crisp on/off toggle, ~`120`–`160` =
	 * smooth iOS-style pulse). Default `0`.
	 */
	fadeMs?: number;
	/** Changing this value resets the blink phase to solid without remounting. */
	blinkResetKey?: string | number;
};

function isSharedRect(
	value: TextRect | DerivedValue<TextRect>,
): value is DerivedValue<TextRect> {
	return "value" in value;
}

export function isSharedNumber(
	value: DerivedValue<number> | number,
): value is DerivedValue<number> {
	return typeof value === "object" && value !== null && "value" in value;
}

function startBlink(
	opacity: SharedValue<number>,
	blinkMs: number,
	fadeMs: number,
) {
	"worklet";
	cancelAnimation(opacity);
	opacity.value = 1;
	if (blinkMs <= 0) return;
	if (fadeMs <= 0) {
		opacity.value = withRepeat(
			withSequence(
				withDelay(blinkMs, withTiming(0, { duration: 0 })),
				withDelay(blinkMs, withTiming(1, { duration: 0 })),
			),
			-1,
		);
	} else {
		const fade = Math.min(fadeMs, blinkMs);
		const offHold = Math.max(0, blinkMs - fade);
		const ease = Easing.inOut(Easing.ease);
		opacity.value = withRepeat(
			withSequence(
				withDelay(blinkMs, withTiming(0, { duration: fade, easing: ease })),
				withDelay(offHold, withTiming(1, { duration: fade, easing: ease })),
			),
			-1,
		);
	}
}

/**
 * A text caret drawn in a Skia canvas. Position and blink run on the UI thread
 * via Reanimated shared values, resetting smoothly whenever the caret moves or
 * `blinkResetKey` changes—no per-keystroke remount `key` needed.
 */
export function Caret({
	rect,
	pixel = 1,
	color = "#0A84FF",
	haloColor = "rgba(0, 0, 0, 0.22)",
	width = 2,
	halo = 1,
	blinkMs = 530,
	fadeMs = 0,
	blinkResetKey,
}: CaretProps) {
	const sharedRect = isSharedRect(rect) ? rect : null;
	const plainX = sharedRect ? 0 : (rect as TextRect).x;
	const plainY = sharedRect ? 0 : (rect as TextRect).y;
	const plainH = sharedRect ? 0 : (rect as TextRect).height;

	const rx = useSharedValue(plainX);
	const ry = useSharedValue(plainY);
	const rh = useSharedValue(plainH);

	useLayoutEffect(() => {
		if (sharedRect) return;
		rx.value = plainX;
		ry.value = plainY;
		rh.value = plainH;
	}, [sharedRect, plainX, plainY, plainH, rx, ry, rh]);

	const sharedPixel = isSharedNumber(pixel) ? pixel : null;
	const plainPixel = sharedPixel ? 1 : (pixel as number);

	const bar = useDerivedValue(() => {
		const px = sharedPixel ? sharedPixel.value : plainPixel;
		const x = sharedRect ? sharedRect.value.x : rx.value;
		const y = sharedRect ? sharedRect.value.y : ry.value;
		const h = sharedRect ? sharedRect.value.height : rh.value;
		const barWidth = width * px;
		return skRect(x - barWidth / 2, y, barWidth, h);
	}, [sharedRect, sharedPixel, plainPixel, width, rx, ry, rh]);

	const haloRect = useDerivedValue(() => {
		const px = sharedPixel ? sharedPixel.value : plainPixel;
		const x = sharedRect ? sharedRect.value.x : rx.value;
		const y = sharedRect ? sharedRect.value.y : ry.value;
		const h = sharedRect ? sharedRect.value.height : rh.value;
		const margin = halo * px;
		const haloWidth = width * px + margin * 2;
		return skRect(x - haloWidth / 2, y - margin, haloWidth, h + margin * 2);
	}, [sharedRect, sharedPixel, plainPixel, width, halo, rx, ry, rh]);

	const opacity = useSharedValue(1);

	// Layout-phase reset keeps `opacity` synced with the position update so resuming
	// typing mid-blink never flashes invisible for a frame.
	useLayoutEffect(() => {
		void plainX;
		void plainY;
		void plainH;
		void blinkResetKey;
		startBlink(opacity, blinkMs, fadeMs);
		return () => cancelAnimation(opacity);
	}, [opacity, blinkMs, fadeMs, plainX, plainY, plainH, blinkResetKey]);

	useAnimatedReaction(
		() => {
			if (!sharedRect) return null;
			const { x, y, height } = sharedRect.value;
			return `${x},${y},${height}`;
		},
		(current, previous) => {
			if (current !== null && previous !== null && current !== previous) {
				startBlink(opacity, blinkMs, fadeMs);
			}
		},
		[sharedRect, opacity, blinkMs, fadeMs],
	);

	return (
		<Group opacity={opacity}>
			{halo > 0 && <Rect rect={haloRect} color={haloColor} />}
			<Rect rect={bar} color={color} />
		</Group>
	);
}
