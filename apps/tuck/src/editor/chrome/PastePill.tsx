import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { Surface } from "@/ui/controls/Surface";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";

const APPEAR = { duration: 160, easing: Easing.out(Easing.cubic) };
// Separate horizontal slops keep both buttons at >= 44 pt touch targets without
// overlapping across the divider.
const PASTE_SLOP = { top: 6, bottom: 6, left: 6, right: 2 };
const CLEAR_SLOP = { top: 6, bottom: 6, left: 2, right: 8 };

/**
 * Dismissible floating Paste pill shown in the phone `SelectionBar` slot while
 * idle with copied layers on the clipboard.
 */
export function PastePill({
	copiedCount,
	onPaste,
	onClear,
}: {
	copiedCount: number;
	onPaste: () => void;
	onClear: () => void;
}) {
	const reduceMotion = useReducedMotion();
	const progress = useSharedValue(reduceMotion ? 1 : 0);
	useEffect(() => {
		if (reduceMotion) {
			cancelAnimation(progress);
			progress.value = 1;
			return;
		}
		progress.value = withTiming(1, APPEAR);
		return () => cancelAnimation(progress);
	}, [progress, reduceMotion]);

	const appear = useAnimatedStyle(() => ({
		opacity: progress.value,
		transform: [{ translateY: (1 - progress.value) * 6 }],
	}));

	const clearLabel =
		copiedCount > 1 ? "Clear copied layers" : "Clear copied layer";
	const pasteTip = useTooltip("Paste", "mod+V");
	const clearTip = useTooltip(clearLabel);

	return (
		<>
			<Animated.View
				style={reduceMotion ? styles.wrapper : [styles.wrapper, appear]}
			>
				<Surface
					elevation="subtle"
					style={styles.pill}
					contentStyle={styles.pillContent}
				>
					<Pressable
						{...pasteTip.anchor}
						hitSlop={PASTE_SLOP}
						onPress={onPaste}
						accessibilityRole="button"
						accessibilityLabel="Paste"
						style={(state) => {
							const { pressed, hovered } = interaction(state);
							return [
								styles.pasteButton,
								webTransition,
								hovered && styles.hovered,
								pressed && styles.pressed,
							];
						}}
					>
						<MaterialCommunityIcons
							name="content-paste"
							size={18}
							color={colors.textPrimary}
						/>
						<Text style={styles.pasteLabel} numberOfLines={1}>
							Paste
						</Text>
					</Pressable>
					<View style={styles.divider} />
					<Pressable
						{...clearTip.anchor}
						hitSlop={CLEAR_SLOP}
						onPress={onClear}
						accessibilityRole="button"
						accessibilityLabel={clearLabel}
						style={(state) => {
							const { pressed, hovered } = interaction(state);
							return [
								styles.clearButton,
								webTransition,
								hovered && styles.hovered,
								pressed && styles.pressed,
							];
						}}
					>
						<MaterialCommunityIcons
							name="close"
							size={18}
							color={colors.textPrimary}
						/>
					</Pressable>
				</Surface>
			</Animated.View>
			{pasteTip.tooltip}
			{clearTip.tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	wrapper: {
		flexShrink: 1,
	},
	pill: {
		borderRadius: radii.medium,
		flexShrink: 1,
	},
	pillContent: {
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: 3,
		paddingVertical: 2,
		gap: 2,
	},
	pasteButton: {
		minHeight: 32,
		paddingHorizontal: space.sm - 2,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xxs + 2,
	},
	pasteLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	clearButton: {
		minWidth: 34,
		minHeight: 32,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.96 }],
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		alignSelf: "stretch",
		marginVertical: 7,
		marginHorizontal: 2,
		backgroundColor: colors.border,
	},
});
