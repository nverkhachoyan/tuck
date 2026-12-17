import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Text } from "../Text";
import { colors, radii, space, typography } from "../theme";

// Pointer events pass through, so the drop reaches the page.
export function DropOverlay({ label }: { label: string }) {
	return (
		<Animated.View
			entering={FadeIn.duration(120)}
			exiting={FadeOut.duration(120)}
			style={styles.overlay}
		>
			<View style={styles.frame}>
				<Ionicons name="image-outline" size={28} color={colors.textPrimary} />
				<Text style={styles.label}>{label}</Text>
			</View>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	overlay: {
		...StyleSheet.absoluteFill,
		zIndex: 10,
		padding: space.md,
		backgroundColor: colors.scrim,
		pointerEvents: "none",
	},
	frame: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		borderRadius: radii.medium,
		borderWidth: 1.5,
		borderStyle: "dashed",
		borderColor: colors.highlightBorder,
		backgroundColor: colors.highlightSoft,
	},
	label: {
		...typography.title,
		color: colors.textPrimary,
	},
});
