import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	type LayoutChangeEvent,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewStyle,
} from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { IconButton } from "../controls/IconButton";
import { TextButton } from "../controls/TextButton";
import { Text } from "../Text";
import { colors, radii, space, subtleShadow, typography } from "../theme";

const RISE = { duration: 160, easing: Easing.out(Easing.cubic) };
const MIN_TOAST_HEIGHT = 44;
// Below this viewport width, two-action toasts tighten outer padding so both
// actions and the message stay on screen without clipping.
const NARROW_TOAST_WIDTH = 360;
export const NOTICE_TOP_MARGIN = space.xs;

export type NoticeInset = Pick<ViewStyle, "left" | "right" | "bottom"> & {
	// Distance from the screen's bottom to the bottom of the header; when set,
	// notices clamp so they never cover the header or go off screen.
	availableHeight?: number;
};

/**
 * Clamps a bottom-anchored notice's `bottom` offset so it never covers the
 * header or runs past the top of its stage on short viewports.
 */
export function clampNoticeBottom({
	bottom,
	overlayHeight,
	availableHeight,
	topMargin = NOTICE_TOP_MARGIN,
}: {
	bottom: number;
	overlayHeight: number;
	availableHeight?: number;
	topMargin?: number;
}): number {
	if (availableHeight === undefined || availableHeight <= 0) {
		return Math.max(0, bottom);
	}
	const maxBottom = Math.max(0, availableHeight - overlayHeight - topMargin);
	return Math.max(0, Math.min(bottom, maxBottom));
}

// Its caller announces it: web reads out a live region that was there before
// its text, which one mounted with the toast isn't.
export function Toast({
	message,
	action,
	secondAction,
	onDismiss,
	inset,
}: {
	message: string;
	action?: { label: string; onPress: () => void };
	secondAction?: { label: string; onPress: () => void };
	onDismiss?: () => void;
	inset: NoticeInset;
}) {
	const { width: windowWidth } = useWindowDimensions();
	const reduceMotion = useReducedMotion();
	const [measuredHeight, setMeasuredHeight] = useState(MIN_TOAST_HEIGHT);
	const compact = Boolean(secondAction) && windowWidth < NARROW_TOAST_WIDTH;

	const numericBottom = typeof inset.bottom === "number" ? inset.bottom : null;
	const clampedBottom =
		numericBottom !== null
			? clampNoticeBottom({
					bottom: numericBottom,
					overlayHeight: measuredHeight,
					availableHeight: inset.availableHeight,
				})
			: inset.bottom;

	const progress = useSharedValue(reduceMotion ? 1 : 0);
	const shiftY = useSharedValue(0);
	const lastBottomRef = useRef(
		typeof clampedBottom === "number" ? clampedBottom : 0,
	);

	useEffect(() => {
		if (reduceMotion) {
			cancelAnimation(progress);
			progress.value = 1;
			return;
		}
		progress.value = withTiming(1, RISE);
	}, [progress, reduceMotion]);

	useLayoutEffect(() => {
		if (typeof clampedBottom !== "number") return;
		const previous = lastBottomRef.current;
		lastBottomRef.current = clampedBottom;
		const delta = clampedBottom - previous;
		if (delta === 0) return;
		if (reduceMotion) {
			cancelAnimation(shiftY);
			shiftY.value = 0;
			return;
		}
		// Increasing `bottom` moves the toast upward; start at the old screen y
		// and glide smoothly to `0` so appearing/disappearing chrome doesn't snap.
		shiftY.value = shiftY.value + delta;
		shiftY.value = withTiming(0, RISE);
	}, [clampedBottom, reduceMotion, shiftY]);

	useEffect(
		() => () => {
			cancelAnimation(progress);
			cancelAnimation(shiftY);
		},
		[progress, shiftY],
	);

	const handleLayout = useCallback((event: LayoutChangeEvent) => {
		const next = Math.ceil(event.nativeEvent.layout.height);
		if (next > 0) setMeasuredHeight((prev) => (prev === next ? prev : next));
	}, []);

	const appear = useAnimatedStyle(() => ({
		opacity: progress.value,
		transform: [{ translateY: (1 - progress.value) * 6 + shiftY.value }],
	}));

	const hasControls = Boolean(secondAction || action || onDismiss);
	const areaInset: Pick<ViewStyle, "left" | "right" | "bottom"> = {
		left: inset.left,
		right: inset.right,
		bottom: clampedBottom,
	};

	return (
		<View style={[styles.area, compact && styles.areaCompact, areaInset]}>
			<Animated.View
				onLayout={handleLayout}
				style={[styles.toast, compact && styles.toastCompact, appear]}
			>
				<Text style={styles.message} numberOfLines={2}>
					{message}
				</Text>
				{hasControls && (
					<View style={styles.actions}>
						{secondAction && (
							<TextButton
								label={secondAction.label}
								onPress={secondAction.onPress}
							/>
						)}
						{action && (
							<TextButton
								label={action.label}
								tone="strong"
								onPress={action.onPress}
							/>
						)}
						{onDismiss && (
							<IconButton icon="close" label="Dismiss" onPress={onDismiss} />
						)}
					</View>
				)}
			</Animated.View>
		</View>
	);
}

const styles = StyleSheet.create({
	// A plain View, since on web Reanimated drops `pointerEvents: "box-none"`.
	area: {
		position: "absolute",
		alignItems: "center",
		paddingHorizontal: space.md,
		pointerEvents: "box-none",
	},
	areaCompact: {
		paddingHorizontal: space.sm,
	},
	toast: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.md,
		minHeight: MIN_TOAST_HEIGHT,
		maxWidth: "100%",
		paddingHorizontal: space.md,
		paddingVertical: space.xs,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
		boxShadow: subtleShadow,
	},
	toastCompact: {
		gap: space.sm,
		paddingHorizontal: space.sm,
	},
	actions: {
		flexDirection: "row",
		alignItems: "center",
		flexShrink: 0,
		gap: space.md,
	},
	message: {
		...typography.label,
		flexShrink: 1,
		minWidth: 0,
		color: colors.textPrimary,
	},
});
