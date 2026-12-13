import { useEffect } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { IconButton } from "../controls/IconButton";
import { TextButton } from "../controls/TextButton";
import { Text } from "../Text";
import { colors, floatingShadow, radii, space, typography } from "../theme";

const RISE = { duration: 160, easing: Easing.out(Easing.cubic) };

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
	inset: Pick<ViewStyle, "left" | "right" | "bottom">;
}) {
	const reduceMotion = useReducedMotion();
	const progress = useSharedValue(reduceMotion ? 1 : 0);
	useEffect(() => {
		progress.value = withTiming(1, RISE);
	}, [progress]);
	const appear = useAnimatedStyle(() => ({
		opacity: progress.value,
		transform: [{ translateY: (1 - progress.value) * 6 }],
	}));
	return (
		<View style={[styles.area, inset]}>
			<Animated.View style={[styles.toast, appear]}>
				<Text style={styles.message} numberOfLines={1}>
					{message}
				</Text>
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
	toast: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.md,
		minHeight: 44,
		paddingLeft: space.md,
		paddingRight: space.md,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
		backgroundColor: colors.surface,
		boxShadow: floatingShadow,
	},
	message: {
		...typography.label,
		flexShrink: 1,
		color: colors.textPrimary,
	},
});
