import { useRef } from "react";
import {
	type AccessibilityActionEvent,
	Platform,
	type StyleProp,
	StyleSheet,
	View,
	type ViewProps,
	type ViewStyle,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { colors } from "../theme";
import { useNormalizedDrag } from "./useNormalizedDrag";

const BAR_HEIGHT = 24;
const THUMB = 24;

type ColorSliderBarProps = {
	value: number;
	thumbColor: string;
	background: StyleProp<ViewStyle>;
	onMove: (fraction: number) => void;
	onEnd?: () => void;
	accessibilityLabel: string;
	accessibilityValue?: {
		min?: number;
		max?: number;
		now?: number;
		text?: string;
	};
	onStep?: (step: 1 | -1) => void;
	style?: StyleProp<ViewStyle>;
};

export type WebKeyDownEvent = {
	nativeEvent: { key: string };
	preventDefault: () => void;
	stopPropagation: () => void;
};

export const STEP_ACTIONS = [
	{ name: "increment" },
	{ name: "decrement" },
] as const;

// Distance in pixels from the thumb's center that grabs it instead of jumping.
const THUMB_GRAB = THUMB / 2 + 8;

// A touch on the thumb drags it from where it is, so a tap leaves the value
// alone; a touch elsewhere on the track jumps there.
export function ColorSliderBar({
	value,
	thumbColor,
	background,
	onMove,
	onEnd,
	accessibilityLabel,
	accessibilityValue,
	onStep,
	style,
}: ColorSliderBarProps) {
	const grab = useRef<{ from: number; at: number } | null>(null);
	const drag = useNormalizedDrag(
		(x, _y, rawX) => {
			const held = grab.current;
			if (held) {
				onMove(Math.min(1, Math.max(0, held.from + (rawX - held.at))));
				return;
			}
			const onThumb =
				Math.abs(rawX - value) * drag.size.current.width <= THUMB_GRAB;
			grab.current = onThumb ? { from: value, at: rawX } : { from: x, at: x };
			if (!onThumb) onMove(x);
		},
		() => {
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
				style={[styles.bar, background, style]}
			>
				<View
					style={[
						colorThumbStyles.thumb,
						styles.barThumb,
						{
							left: `${Math.min(100, Math.max(0, value * 100))}%`,
							backgroundColor: thumbColor,
						},
					]}
				/>
			</View>
		</GestureDetector>
	);
}

export function stepOf(event: AccessibilityActionEvent): 1 | -1 {
	return event.nativeEvent.actionName === "increment" ? 1 : -1;
}

export const colorThumbStyles = StyleSheet.create({
	thumb: {
		position: "absolute",
		width: THUMB,
		height: THUMB,
		marginLeft: -THUMB / 2,
		marginTop: -THUMB / 2,
		borderRadius: THUMB / 2,
		borderWidth: 3,
		borderColor: colors.textPrimary,
		boxShadow: "0 1px 4px rgba(0, 0, 0, 0.5)",
	},
});

const styles = StyleSheet.create({
	// No flex here: in a column sized by its content (the text panel's
	// sliders), flex collapses a bar to zero height.
	bar: {
		height: BAR_HEIGHT,
		borderRadius: BAR_HEIGHT / 2,
	},
	barThumb: {
		top: "50%",
	},
});
