import { type ReactNode, type Ref, useRef } from "react";
import {
	type AccessibilityActionEvent,
	Platform,
	type StyleProp,
	View,
	type ViewInstance,
	type ViewProps,
	type ViewStyle,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { useNormalizedDrag } from "../useNormalizedDrag";

export type WebKeyDownEvent = {
	nativeEvent: { key: string };
	preventDefault: () => void;
	stopPropagation: () => void;
};

export const STEP_ACTIONS = [
	{ name: "increment" },
	{ name: "decrement" },
] as const;

export function stepOf(event: AccessibilityActionEvent): 1 | -1 {
	return event.nativeEvent.actionName === "increment" ? 1 : -1;
}

type SliderProps = {
	ref?: Ref<ViewInstance>;
	// From 0 to 1 across the track.
	value: number;
	onMove: (fraction: number) => void;
	onBegin?: () => void;
	onEnd?: () => void;
	accessibilityLabel: string;
	accessibilityValue?: {
		min?: number;
		max?: number;
		now?: number;
		text?: string;
	};
	onStep?: (step: 1 | -1) => void;
	// The track's size and look; the thumb is centered on it.
	trackStyle: StyleProp<ViewStyle>;
	// Positioned absolutely, with its size and look.
	thumbStyle: StyleProp<ViewStyle>;
	// Width of the thumb, for grabbing it rather than jumping.
	thumbSize: number;
	// Drawn on the track, under the thumb.
	children?: ReactNode;
	style?: StyleProp<ViewStyle>;
};

// A touch on the thumb drags it from where it is, so a tap leaves the value
// alone; a touch elsewhere on the track jumps there.
export function Slider({
	ref,
	value,
	onMove,
	onBegin,
	onEnd,
	accessibilityLabel,
	accessibilityValue,
	onStep,
	trackStyle,
	thumbStyle,
	thumbSize,
	children,
	style,
}: SliderProps) {
	const grab = useRef<{ from: number; at: number } | null>(null);
	const drag = useNormalizedDrag(
		(x, _y, rawX) => {
			const held = grab.current;
			if (held) {
				onMove(Math.min(1, Math.max(0, held.from + (rawX - held.at))));
				return;
			}
			onBegin?.();
			const onThumb =
				Math.abs(rawX - value) * drag.size.current.width <= thumbSize / 2 + 8;
			grab.current = onThumb ? { from: value, at: rawX } : { from: x, at: x };
			if (!onThumb) onMove(x);
		},
		() => {
			// A gesture that failed before it began has nothing to end.
			if (!grab.current) return;
			grab.current = null;
			onEnd?.();
		},
	);
	const handleKeyDown = (event: WebKeyDownEvent) => {
		const { key } = event.nativeEvent;
		if (key === "ArrowRight" || key === "ArrowUp") onStep?.(1);
		else if (key === "ArrowLeft" || key === "ArrowDown") onStep?.(-1);
		else return;
		event.preventDefault();
		event.stopPropagation();
	};
	const webKeyProps =
		Platform.OS === "web" && onStep
			? ({ focusable: true, onKeyDown: handleKeyDown } as unknown as ViewProps)
			: undefined;
	return (
		<GestureDetector gesture={drag.gesture}>
			<View
				ref={ref}
				onLayout={drag.onLayout}
				accessible
				accessibilityRole="adjustable"
				accessibilityLabel={accessibilityLabel}
				// React Native Web drops `accessibilityValue`; both read these.
				aria-valuemin={accessibilityValue?.min}
				aria-valuemax={accessibilityValue?.max}
				aria-valuenow={accessibilityValue?.now}
				aria-valuetext={accessibilityValue?.text}
				accessibilityActions={onStep ? STEP_ACTIONS : undefined}
				onAccessibilityAction={
					onStep ? (event) => onStep(stepOf(event)) : undefined
				}
				{...webKeyProps}
				style={[trackStyle, style]}
			>
				{children}
				<View
					style={[
						thumbStyle,
						{
							top: "50%",
							left: `${Math.min(100, Math.max(0, value * 100))}%`,
						},
					]}
				/>
			</View>
		</GestureDetector>
	);
}
