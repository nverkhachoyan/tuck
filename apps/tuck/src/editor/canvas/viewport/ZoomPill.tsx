import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps, ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Surface } from "@/ui/controls/Surface";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import type { ZoomTarget } from "./viewport";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

const BUTTON_HEIGHT = 30;
/** Inner height of `ZoomPill` so companion pills (Original compare) align with it. */
export const ZOOM_PILL_HEIGHT = BUTTON_HEIGHT + space.xxs * 2;
/** How far the pill rises from the canvas's bottom, with its margin, so notices sit above it. */
export const ZOOM_PILL_CLEARANCE = ZOOM_PILL_HEIGHT + space.sm;

/** The wide canvas's view: zoom out, the percentage (to 100%), in, Fit, and rulers. */
export function ZoomPill({
	scale,
	zoomed,
	onZoom,
	rulers,
	onToggleRulers,
}: {
	scale: number;
	zoomed: boolean;
	onZoom: (to: ZoomTarget) => void;
	rulers: boolean;
	onToggleRulers: () => void;
}) {
	const percent = `${Math.round(scale * 100)}%`;
	return (
		<Surface elevation="subtle" style={styles.pill}>
			<View style={styles.row}>
				<PillButton
					tip="Zoom out"
					shortcut="mod+-"
					disabled={!zoomed}
					onPress={() => onZoom("out")}
				>
					<PillIcon name="minus" disabled={!zoomed} />
				</PillButton>
				<PillButton
					tip="Zoom to 100%"
					shortcut="shift+0"
					label={`Zoom ${percent}, zoom to 100%`}
					onPress={() => onZoom("actual")}
				>
					<Text style={styles.percent}>{percent}</Text>
				</PillButton>
				<PillButton tip="Zoom in" shortcut="mod+=" onPress={() => onZoom("in")}>
					<PillIcon name="plus" />
				</PillButton>
				<View style={styles.divider} />
				<PillButton
					tip="Zoom to fit"
					shortcut="mod+0"
					disabled={!zoomed}
					onPress={() => onZoom("fit")}
				>
					<PillIcon name="fit-to-screen-outline" disabled={!zoomed} />
					<Text style={[styles.fitLabel, !zoomed && styles.disabledText]}>
						Fit
					</Text>
				</PillButton>
				<View style={styles.divider} />
				<PillButton
					tip="Rulers"
					shortcut="shift+R"
					checked={rulers}
					onPress={onToggleRulers}
				>
					<PillIcon name="ruler-square" />
				</PillButton>
			</View>
		</Surface>
	);
}

function PillButton({
	tip,
	shortcut,
	label = tip,
	disabled = false,
	checked,
	onPress,
	children,
}: {
	tip: string;
	shortcut: string;
	label?: string;
	disabled?: boolean;
	checked?: boolean;
	onPress: () => void;
	children: ReactNode;
}) {
	const { anchor, tooltip } = useTooltip(tip, shortcut);
	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={4}
				disabled={disabled}
				onPress={onPress}
				accessibilityRole={checked === undefined ? "button" : "switch"}
				accessibilityLabel={label}
				accessibilityState={{ disabled, checked }}
				aria-checked={checked}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.button,
						webTransition,
						checked && styles.checked,
						hovered && !disabled && styles.hovered,
						pressed && styles.pressed,
					];
				}}
			>
				{children}
			</Pressable>
			{tooltip}
		</>
	);
}

function PillIcon({ name, disabled }: { name: IconName; disabled?: boolean }) {
	return (
		<MaterialCommunityIcons
			name={name}
			size={18}
			color={disabled ? colors.textTertiary : colors.textPrimary}
		/>
	);
}

const styles = StyleSheet.create({
	pill: {
		borderRadius: radii.medium,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		padding: space.xxs,
		gap: space.xxs,
	},
	button: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xxs + 2,
		minWidth: BUTTON_HEIGHT,
		height: BUTTON_HEIGHT,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
	},
	checked: {
		backgroundColor: colors.surfacePressed,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
	},
	percent: {
		...typography.numeral,
		color: colors.textPrimary,
		minWidth: 40,
		textAlign: "center",
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		alignSelf: "stretch",
		marginVertical: space.xs,
		backgroundColor: colors.border,
	},
	fitLabel: {
		...typography.label,
		color: colors.textPrimary,
	},
	disabledText: {
		color: colors.textTertiary,
	},
});
