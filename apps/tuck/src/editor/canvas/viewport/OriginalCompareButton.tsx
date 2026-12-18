import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect } from "react";
import { Platform, Pressable, StyleSheet } from "react-native";
import { hapticTick } from "@/platform/haptics";
import { Surface } from "@/ui/controls/Surface";
import { chosenOnWeb, interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { COMPARE_KEY } from "../../shortcuts";

const FLOATING_SIZE = 36;
const BAR_BUTTON_HEIGHT = compactControls ? 24 : 28;
const BAR_BUTTON_SLOP = compactControls ? 3 : 4;

/**
 * Press-and-hold control that previews the unedited base photo while held
 * without mutating history or autosave.
 * - `"floating"`: compact icon-only pill above the phone dock.
 * - `"bar"`: flat labeled button inside the wide editor's docked status bar.
 */
export function OriginalCompareButton({
	active,
	variant = "floating",
	onChange,
}: {
	active: boolean;
	variant?: "floating" | "bar";
	onChange: (active: boolean) => void;
}) {
	const { anchor, tooltip } = useTooltip("Hold to compare", COMPARE_KEY);
	useEffect(() => {
		if (Platform.OS !== "web" || !active) return;
		const release = () => onChange(false);
		window.addEventListener("blur", release);
		return () => window.removeEventListener("blur", release);
	}, [active, onChange]);

	const bar = variant === "bar";
	const pressable = (
		<Pressable
			{...anchor}
			hitSlop={bar ? { top: BAR_BUTTON_SLOP, bottom: BAR_BUTTON_SLOP } : 8}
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
					bar ? styles.barButton : styles.floatingButton,
					webTransition,
					hovered && !active && styles.hovered,
					active && styles.active,
				];
			}}
		>
			<Ionicons
				name={active ? "eye" : "eye-outline"}
				size={bar ? 15 : 19}
				color={active ? colors.onPrimary : colors.textPrimary}
			/>
			{bar && (
				<Text
					selectable={false}
					style={[styles.label, active && styles.activeLabel]}
				>
					Original
				</Text>
			)}
		</Pressable>
	);

	return (
		<>
			{bar ? (
				pressable
			) : (
				<Surface elevation="subtle" style={styles.pill}>
					{pressable}
				</Surface>
			)}
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	pill: {
		borderRadius: radii.medium,
	},
	floatingButton: {
		width: FLOATING_SIZE,
		height: FLOATING_SIZE,
		alignItems: "center",
		justifyContent: "center",
	},
	barButton: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xxs + 1,
		height: BAR_BUTTON_HEIGHT,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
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
