import { useEffect } from "react";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { colors } from "../theme";

const TILT = "-2deg";
const SWIPE = { duration: 120, easing: Easing.out(Easing.cubic) };
// How far across the swipe starts, so the ink over it is legible before
// Reanimated begins, a frame or two late on web.
const SWIPE_START = 0.6;

// Must be the control's first child, under content in `colors.onHighlight`. On web,
// an entering animation would land misplaced inside a sheet that's animating in.
export function Highlight({
	under = false,
	style,
}: {
	under?: boolean;
	style?: StyleProp<ViewStyle>;
}) {
	const reduceMotion = useReducedMotion();
	const progress = useSharedValue(reduceMotion ? 1 : 0);
	useEffect(() => {
		progress.value = withTiming(1, SWIPE);
	}, [progress]);
	// On web the first frame can be stamped before the swipe started, which the
	// easing turns into a step backward.
	const swiped = useAnimatedStyle(() => ({
		transform: [
			{ rotate: TILT },
			{
				scaleX: SWIPE_START + Math.max(0, progress.value) * (1 - SWIPE_START),
			},
		],
	}));
	return (
		<Animated.View
			style={[styles.swipe, under ? styles.under : styles.fill, style, swiped]}
		/>
	);
}

const styles = StyleSheet.create({
	swipe: {
		position: "absolute",
		left: 0,
		right: 0,
		backgroundColor: colors.highlight,
		transformOrigin: "left center",
	},
	fill: {
		top: 0,
		bottom: 0,
		borderTopLeftRadius: 4,
		borderTopRightRadius: 10,
		borderBottomRightRadius: 5,
		borderBottomLeftRadius: 12,
	},
	under: {
		bottom: 1,
		height: 4,
		marginHorizontal: -2,
		borderRadius: 2,
	},
});
