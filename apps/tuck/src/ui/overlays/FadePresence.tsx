import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { LayoutChangeEvent, StyleProp, ViewStyle } from "react-native";
import Animated, {
	cancelAnimation,
	type EasingFunction,
	type EasingFunctionFactory,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

type FadePresenceProps = {
	open: boolean;
	slideX?: number;
	enterDuration?: number;
	exitDuration?: number;
	enterEasing?: EasingFunction | EasingFunctionFactory;
	exitEasing?: EasingFunction | EasingFunctionFactory;
	style?: StyleProp<ViewStyle>;
	onLayout?: (event: LayoutChangeEvent) => void;
	children: ReactNode;
};

/**
 * Component-owned enter/exit fade (and optional horizontal slide) for overlays
 * over the canvas. Replaces Reanimated's `entering`/`exiting` layout animations
 * because Android's push-model `LayoutAnimationsProxy` can drop the final frame
 * or hold stale pre-resize coordinates when a JS commit lands mid-transition
 * (docs/GOTCHAS.md).
 */
export function FadePresence({
	open,
	slideX = 0,
	enterDuration = 200,
	exitDuration = 150,
	enterEasing,
	exitEasing,
	style,
	onLayout,
	children,
}: FadePresenceProps) {
	const [mounted, setMounted] = useState(open);
	if (open && !mounted) setMounted(true);

	const handleExited = useCallback(() => {
		setMounted(false);
	}, []);

	if (!mounted && !open) return null;

	return (
		<FadePresenceBody
			open={open}
			slideX={slideX}
			enterDuration={enterDuration}
			exitDuration={exitDuration}
			enterEasing={enterEasing}
			exitEasing={exitEasing}
			style={style}
			onLayout={onLayout}
			onExited={handleExited}
		>
			{children}
		</FadePresenceBody>
	);
}

function FadePresenceBody({
	open,
	slideX,
	enterDuration,
	exitDuration,
	enterEasing,
	exitEasing,
	style,
	onLayout,
	onExited,
	children,
}: Required<
	Pick<FadePresenceProps, "open" | "slideX" | "enterDuration" | "exitDuration">
> &
	Pick<
		FadePresenceProps,
		"enterEasing" | "exitEasing" | "style" | "onLayout" | "children"
	> & {
		onExited: () => void;
	}) {
	const reduceMotion = useReducedMotion();
	const progress = useSharedValue(reduceMotion ? 1 : 0);
	const seqRef = useRef(0);
	const onExitedRef = useRef(onExited);
	onExitedRef.current = onExited;

	const finishExit = useCallback((seq: number) => {
		if (seqRef.current === seq) onExitedRef.current();
	}, []);

	useEffect(() => {
		const seq = ++seqRef.current;
		if (open) {
			if (reduceMotion) {
				cancelAnimation(progress);
				progress.value = 1;
				return;
			}
			progress.value = withTiming(1, {
				duration: enterDuration,
				...(enterEasing ? { easing: enterEasing } : {}),
			});
			return;
		}
		if (reduceMotion) {
			cancelAnimation(progress);
			progress.value = 0;
			onExitedRef.current();
			return;
		}
		progress.value = withTiming(
			0,
			{
				duration: exitDuration,
				...(exitEasing ? { easing: exitEasing } : {}),
			},
			(finished) => {
				"worklet";
				if (finished) scheduleOnRN(finishExit, seq);
			},
		);
	}, [
		open,
		reduceMotion,
		enterDuration,
		exitDuration,
		enterEasing,
		exitEasing,
		progress,
		finishExit,
	]);

	useEffect(
		() => () => {
			seqRef.current += 1;
			cancelAnimation(progress);
		},
		[progress],
	);

	const animatedStyle = useAnimatedStyle(() => {
		const p = progress.value;
		if (slideX !== 0) {
			return {
				opacity: p,
				transform: [{ translateX: (1 - p) * slideX }],
			};
		}
		return { opacity: p };
	});

	return (
		<Animated.View
			onLayout={onLayout}
			pointerEvents={open ? "auto" : "none"}
			accessibilityElementsHidden={!open}
			importantForAccessibility={open ? "auto" : "no-hide-descendants"}
			style={reduceMotion ? style : [style, animatedStyle]}
		>
			{children}
		</Animated.View>
	);
}
