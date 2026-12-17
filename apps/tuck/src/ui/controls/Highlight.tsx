import { useEffect } from "react";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { colors, radii } from "../theme";

const FADE = { duration: 100, easing: Easing.out(Easing.cubic) };

// Must be the control's first child, under content in `colors.textPrimary`.
export function Highlight({
	under = false,
	style,
}: {
	under?: boolean;
	style?: StyleProp<ViewStyle>;
}) {
	const reduceMotion = useReducedMotion();
	const opacity = useSharedValue(reduceMotion ? 1 : 0);
	useEffect(() => {
		opacity.value = withTiming(1, FADE);
	}, [opacity]);
	const shown = useAnimatedStyle(() => ({
		opacity: opacity.value,
	}));
	return (
		<Animated.View
			style={[styles.base, under ? styles.under : styles.fill, style, shown]}
		/>
	);
}

const styles = StyleSheet.create({
	base: {
		position: "absolute",
		left: 0,
		right: 0,
	},
	fill: {
		top: 0,
		bottom: 0,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.selectedFill,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.selectedBorder,
	},
	under: {
		bottom: 1,
		height: 2,
		borderRadius: 1,
		backgroundColor: colors.textPrimary,
	},
});
