import { memo, useCallback, useState } from "react";
import {
	type AccessibilityActionEvent,
	type LayoutChangeEvent,
	Platform,
	StyleSheet,
	View,
	type ViewProps,
} from "react-native";
import {
	GestureDetector,
	useCompetingGestures,
	usePanGesture,
	useTapGesture,
} from "react-native-gesture-handler";
import Animated, {
	type DerivedValue,
	useAnimatedReaction,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import {
	isUnseenDrag,
	lateTravel,
	type Press,
	pressAfterUpdate,
	pressAt,
} from "@/ui/lateDrag";
import { Text } from "@/ui/Text";
import { colors, numerals, typography } from "@/ui/theme";
import { type DialScale, draggedDialValue } from "./dialDrag";

const TRACK = 28;
const INDICATOR = 3;
// A drag starts after a couple of pixels, leaving a double tap to reset.
const ACTIVE_PX = 2;

type WebKeyDownEvent = {
	nativeEvent: { key: string };
	preventDefault: () => void;
	stopPropagation: () => void;
};

/**
 * A ruler dragged sideways to set a value within ±`max`, like a photo app's
 * straighten or adjustment dial. It settles on 0 with a haptic tick, and a
 * double tap returns it there. `value` is shown above the ruler as
 * `readout` of its steps, when given, and read out to assistive tech as
 * `valueText`.
 * The callbacks run on the UI thread (they must be worklets), bracketing
 * each change.
 */
export function Dial({
	value,
	max,
	scale,
	label,
	increaseLabel,
	decreaseLabel,
	readout,
	valueText,
	onBegin,
	onChange,
	onEnd,
}: {
	value: DerivedValue<number>;
	max: number;
	scale: DialScale;
	label: string;
	increaseLabel: string;
	decreaseLabel: string;
	readout?: (steps: number) => string;
	valueText: (steps: number) => string;
	onBegin: () => void;
	onChange: (value: number) => void;
	onEnd: () => void;
}) {
	const { step, pxPerStep, tickEvery, majorEvery } = scale;
	const [width, setWidth] = useState(0);
	const [steps, setSteps] = useState(0);
	const start = useSharedValue(0);
	const dragging = useSharedValue(false);
	const press = useSharedValue<Press | null>(null);
	const late = useSharedValue(0);
	const maxSteps = Math.round(max / step);

	useAnimatedReaction(
		() => Math.round(value.value / step),
		(shown, previous) => {
			if (shown !== previous) scheduleOnRN(setSteps, shown);
		},
	);

	// The ruler moves under the indicator, so dragging it left raises the value.
	const turn = useCallback(
		(translationX: number) => {
			"worklet";
			onChange(
				draggedDialValue(
					start.value,
					-(translationX + late.value),
					value.value,
					scale,
					max,
				),
			);
		},
		[start, late, value, scale, max, onChange],
	);

	const pan = usePanGesture({
		minDistance: ACTIVE_PX,
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) press.value = null;
		},
		onBegin: (event) => {
			press.value = pressAt(event);
		},
		onActivate: (event) => {
			late.value = lateTravel(press.value, event, ACTIVE_PX).x;
			dragging.value = true;
			start.value = value.value;
			onBegin();
		},
		onUpdate: (event) => {
			press.value = pressAfterUpdate(press.value);
			turn(event.translationX);
		},
		onDeactivate: (event) => {
			if (isUnseenDrag(press.value, event)) turn(event.translationX);
		},
		onFinalize: () => {
			if (!dragging.value) return;
			dragging.value = false;
			onEnd();
		},
	});
	const reset = useTapGesture({
		numberOfTaps: 2,
		onDeactivate: (event) => {
			if (event.canceled) return;
			onBegin();
			onChange(0);
			onEnd();
		},
	});
	const gesture = useCompetingGestures(pan, reset);

	const ruler = useAnimatedStyle(() => ({
		transform: [{ translateX: width / 2 - (value.value / step) * pxPerStep }],
	}));
	const fill = useAnimatedStyle(() => {
		const offset = (value.value / step) * pxPerStep;
		return {
			left: width / 2 - Math.max(offset, 0),
			width: Math.abs(offset),
		};
	});

	const setFromControl = useCallback(
		(target: number) => {
			const next = Math.min(max, Math.max(-max, target));
			scheduleOnUI(() => {
				"worklet";
				onBegin();
				onChange(next);
				onEnd();
			});
		},
		[max, onBegin, onChange, onEnd],
	);
	const adjust = useCallback(
		(direction: 1 | -1) =>
			setFromControl((Math.round(value.value / step) + direction) * step),
		[value, step, setFromControl],
	);
	const handleAccessibilityAction = useCallback(
		(event: AccessibilityActionEvent) => {
			if (event.nativeEvent.actionName === "increment") adjust(1);
			else if (event.nativeEvent.actionName === "decrement") adjust(-1);
		},
		[adjust],
	);
	const handleKeyDown = useCallback(
		(event: WebKeyDownEvent) => {
			const { key } = event.nativeEvent;
			if (key === "ArrowRight" || key === "ArrowUp") adjust(1);
			else if (key === "ArrowLeft" || key === "ArrowDown") adjust(-1);
			else if (key === "Home") setFromControl(0);
			else return;
			event.preventDefault();
			event.stopPropagation();
		},
		[adjust, setFromControl],
	);
	const webKeyProps =
		Platform.OS === "web"
			? ({ onKeyDown: handleKeyDown } as unknown as ViewProps)
			: undefined;

	return (
		<View style={styles.container}>
			{readout && <Text style={styles.readout}>{readout(steps)}</Text>}
			<GestureDetector gesture={gesture}>
				<View
					{...webKeyProps}
					style={styles.track}
					onLayout={(event: LayoutChangeEvent) =>
						setWidth(event.nativeEvent.layout.width)
					}
					accessible
					focusable
					accessibilityRole="adjustable"
					accessibilityLabel={label}
					aria-valuemin={-maxSteps}
					aria-valuemax={maxSteps}
					aria-valuenow={steps}
					aria-valuetext={valueText(steps)}
					accessibilityActions={[
						{ name: "increment", label: increaseLabel },
						{ name: "decrement", label: decreaseLabel },
					]}
					onAccessibilityAction={handleAccessibilityAction}
				>
					<Animated.View style={[styles.ruler, ruler]}>
						<DialTicks
							maxSteps={maxSteps}
							tickEvery={tickEvery}
							majorEvery={majorEvery}
							pxPerStep={pxPerStep}
						/>
					</Animated.View>
					<Animated.View style={[styles.fill, fill]} />
					<View
						style={[styles.indicator, { left: width / 2 - INDICATOR / 2 }]}
					/>
				</View>
			</GestureDetector>
		</View>
	);
}

/**
 * The ruler's ticks, kept out of `Dial`'s render so passing a step
 * re-renders only the readout, not 90-odd views.
 */
const DialTicks = memo(function DialTicks({
	maxSteps,
	tickEvery,
	majorEvery,
	pxPerStep,
}: {
	maxSteps: number;
	tickEvery: number;
	majorEvery: number;
	pxPerStep: number;
}) {
	const last = Math.floor(maxSteps / tickEvery);
	return Array.from({ length: last * 2 + 1 }, (_, index) => {
		const tick = (index - last) * tickEvery;
		return (
			<View
				key={tick}
				style={[
					styles.tick,
					{ left: tick * pxPerStep },
					tick % majorEvery === 0 && styles.majorTick,
				]}
			/>
		);
	});
});

const styles = StyleSheet.create({
	container: {
		alignItems: "center",
		gap: 2,
	},
	readout: {
		...typography.labelStrong,
		...numerals,
		color: colors.textPrimary,
	},
	// Slim, as the dial is only one way to change the value: Adjust takes a
	// drag over the photo too.
	track: {
		alignSelf: "stretch",
		height: TRACK,
		overflow: "hidden",
	},
	ruler: {
		position: "absolute",
		top: 0,
		bottom: 0,
		left: 0,
	},
	tick: {
		position: "absolute",
		top: 9,
		width: 1,
		height: 8,
		backgroundColor: colors.textTertiary,
	},
	majorTick: {
		top: 6,
		height: 14,
		backgroundColor: colors.textSecondary,
	},
	fill: {
		position: "absolute",
		bottom: 2,
		height: 2,
		borderRadius: 1,
		backgroundColor: colors.primary,
	},
	indicator: {
		position: "absolute",
		top: 2,
		width: INDICATOR,
		height: 22,
		borderRadius: INDICATOR / 2,
		backgroundColor: colors.primary,
	},
});
