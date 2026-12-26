import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import {
	type GestureResponderEvent,
	Pressable,
	StyleSheet,
} from "react-native";
import { chosenOnWeb, interaction } from "../interaction";
import { useTooltip } from "../overlays/Tooltip";
import { colors, webTransition } from "../theme";
import { Highlight } from "./Highlight";

type IconName = ComponentProps<typeof Ionicons>["name"];
type IconButtonTone = "default" | "danger";

const ICON_SIZE = 22;
const HALO = 36;
const HALO_INSET = (HALO - ICON_SIZE) / 2;
export const ICON_BUTTON_HIT_SLOP = 4;

// Its halo overhangs by a negative margin, so it lays out at the icon's own size.
export function IconButton({
	icon,
	label,
	shortcut,
	tone = "default",
	disabled = false,
	selected,
	expanded,
	onPress,
}: {
	icon: IconName;
	label: string;
	shortcut?: string;
	tone?: IconButtonTone;
	disabled?: boolean;
	selected?: boolean;
	expanded?: boolean;
	onPress: (event: GestureResponderEvent) => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const color = disabled
		? colors.textTertiary
		: tone === "danger"
			? colors.danger
			: colors.textPrimary;
	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={ICON_BUTTON_HIT_SLOP}
				disabled={disabled}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ disabled, selected, expanded }}
				aria-expanded={expanded}
				{...chosenOnWeb(selected)}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.halo,
						webTransition,
						hovered &&
							!disabled &&
							(tone === "danger" ? styles.dangerHovered : styles.hovered),
						pressed && styles.pressed,
					];
				}}
			>
				{selected && <Highlight style={styles.selected} />}
				<Ionicons name={icon} size={ICON_SIZE} color={color} />
			</Pressable>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	halo: {
		width: HALO,
		height: HALO,
		margin: -HALO_INSET,
		borderRadius: HALO / 2,
		alignItems: "center",
		justifyContent: "center",
	},
	selected: {
		borderRadius: HALO / 2,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	dangerHovered: {
		backgroundColor: colors.dangerSoft,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.92 }],
	},
});
