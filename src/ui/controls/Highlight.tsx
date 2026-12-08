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
// Starts partially filled so `colors.onHighlight` text stays legible before Reanimated begins the swipe on web.
const SWIPE_START = 0.6;

// Render as the chosen control's first child behind content colored with `colors.onHighlight` (or pass `under` for a tab underline).
// Driven by a shared value instead of a Reanimated entering animation, which misplaces views inside animating parents like `BottomSheet` on web.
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
	// Clamp to 0 because web's first frame can be stamped before the swipe starts, turning easing negative.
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
