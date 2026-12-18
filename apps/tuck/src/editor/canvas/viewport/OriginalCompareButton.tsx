import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect } from "react";
import { Platform, Pressable, StyleSheet } from "react-native";
import { hapticTick } from "@/platform/haptics";
import { Surface } from "@/ui/controls/Surface";
import { chosenOnWeb, interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import { COMPARE_KEY } from "../../shortcuts";

/**
 * Floating press-and-hold pill on the canvas mat that previews the unedited
 * base photo while held without mutating history or autosave.
 */
export function OriginalCompareButton({
	active,
	height,
	onChange,
}: {
	active: boolean;
	height?: number;
	onChange: (active: boolean) => void;
}) {
	const { anchor, tooltip } = useTooltip("Hold to compare", COMPARE_KEY);
	useEffect(() => {
		if (Platform.OS !== "web" || !active) return;
		const release = () => onChange(false);
		window.addEventListener("blur", release);
		return () => window.removeEventListener("blur", release);
	}, [active, onChange]);

	return (
		<>
			<Surface elevation="subtle" style={styles.pill}>
				<Pressable
					{...anchor}
					hitSlop={8}
					onPressIn={() => {
						anchor.onPressIn?.();
						hapticTick();
						onChange(true);
					}}
					onPressOut={() => onChange(false)}
					accessibilityRole="button"
					accessibilityLabel="Hold to compare with original"
					accessibilityHint="Press and hold to view the unedited photo"
					accessibilityState={{ selected: active }}
					{...chosenOnWeb(active)}
					style={(state) => {
						const { hovered } = interaction(state);
						return [
							styles.button,
							height !== undefined && { minHeight: height },
							webTransition,
							hovered && !active && styles.hovered,
							active && styles.active,
						];
					}}
				>
					<Ionicons
						name={active ? "eye" : "eye-outline"}
						size={17}
						color={active ? colors.onPrimary : colors.textPrimary}
					/>
					<Text
						selectable={false}
						style={[styles.label, active && styles.activeLabel]}
					>
						Original
					</Text>
				</Pressable>
			</Surface>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	pill: {
		borderRadius: radii.medium,
	},
	button: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs + 2,
		paddingVertical: space.xs,
		paddingLeft: space.sm - 2,
		paddingRight: space.sm,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	active: {
		backgroundColor: colors.primary,
	},
	label: {
		...typography.label,
		color: colors.textPrimary,
	},
	activeLabel: {
		color: colors.onPrimary,
	},
});
