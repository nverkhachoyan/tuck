import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet } from "react-native";
import { Surface } from "@/ui/controls/Surface";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";

export function FitButton({ onPress }: { onPress: () => void }) {
	const { anchor, tooltip } = useTooltip("Zoom to fit", "mod+0");
	return (
		<>
			<Surface elevation="subtle" style={styles.fitPill}>
				<Pressable
					{...anchor}
					hitSlop={8}
					onPress={onPress}
					accessibilityRole="button"
					accessibilityLabel="Zoom to fit"
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.fitButton,
							webTransition,
							hovered && styles.fitHovered,
							pressed && styles.fitPressed,
						];
					}}
				>
					<MaterialCommunityIcons
						name="fit-to-screen-outline"
						size={18}
						color={colors.textPrimary}
					/>
					<Text style={styles.fitLabel}>Fit</Text>
				</Pressable>
			</Surface>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	fitPill: {
		borderRadius: radii.medium,
	},
	fitButton: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs + 2,
		paddingVertical: space.xs,
		paddingLeft: space.sm - 2,
		paddingRight: space.sm,
	},
	fitHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	fitPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	fitLabel: {
		...typography.label,
		color: colors.textPrimary,
	},
});
