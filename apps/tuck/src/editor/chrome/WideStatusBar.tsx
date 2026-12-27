import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps, ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import { OriginalCompareButton } from "../canvas/viewport/OriginalCompareButton";
import type { ZoomTarget } from "../canvas/viewport/viewport";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

/** Slim docked footer height below the wide canvas stage (excluding safe-area bottom). */
export const STATUS_BAR_HEIGHT = compactControls ? 30 : 36;
const BUTTON_HEIGHT = compactControls ? 24 : 28;
const BUTTON_SLOP = compactControls ? 3 : 4;

/**
 * Slim docked status bar below the wide canvas stage: hold-to-compare Original
 * (when edits exist), zoom controls (-, %, +, Fit), and the Rulers toggle.
 * Keeps viewport controls off the photo and hides cleanly in Zen mode.
 */
export function WideStatusBar({
	zoomPercent,
	zoomed,
	zoomDisabled = false,
	onZoom,
	rulers,
	onToggleRulers,
	originalCompare,
}: {
	zoomPercent: number;
	zoomed: boolean;
	zoomDisabled?: boolean;
	onZoom: (to: ZoomTarget) => void;
	rulers: boolean;
	onToggleRulers: () => void;
	originalCompare?: { active: boolean; onChange: (active: boolean) => void };
}) {
	const { bottom } = useSafeAreaInsets();
	const percent = zoomPercent > 0 ? `${zoomPercent}%` : "—";
	const canFitOrOut = !zoomDisabled && zoomed;

	return (
		<View style={[styles.bar, { paddingBottom: bottom }]}>
			<View style={styles.row}>
				{originalCompare && (
					<>
						<OriginalCompareButton
							variant="bar"
							active={originalCompare.active}
							onChange={originalCompare.onChange}
						/>
						<View style={styles.divider} />
					</>
				)}
				<StatusButton
					tip="Zoom out"
					shortcut="mod+-"
					disabled={!canFitOrOut}
					onPress={() => onZoom("out")}
				>
					<StatusIcon name="minus" disabled={!canFitOrOut} />
				</StatusButton>
				<StatusButton
					tip="Zoom to 100%"
					shortcut="shift+0"
					label={
						zoomDisabled ? `Zoom ${percent}` : `Zoom ${percent}, zoom to 100%`
					}
					disabled={zoomDisabled || zoomPercent <= 0}
					onPress={() => onZoom("actual")}
				>
					<Text style={[styles.percent, zoomDisabled && styles.disabledText]}>
						{percent}
					</Text>
				</StatusButton>
				<StatusButton
					tip="Zoom in"
					shortcut="mod+="
					disabled={zoomDisabled}
					onPress={() => onZoom("in")}
				>
					<StatusIcon name="plus" disabled={zoomDisabled} />
				</StatusButton>
				<View style={styles.divider} />
				<StatusButton
					tip="Zoom to fit"
					shortcut="mod+0"
					disabled={!canFitOrOut}
					onPress={() => onZoom("fit")}
				>
					<StatusIcon name="fit-to-screen-outline" disabled={!canFitOrOut} />
					<Text style={[styles.label, !canFitOrOut && styles.disabledText]}>
						Fit
					</Text>
				</StatusButton>
				<View style={styles.divider} />
				<StatusButton
					tip="Rulers"
					shortcut="shift+R"
					checked={rulers}
					onPress={onToggleRulers}
				>
					<StatusIcon name="ruler-square" />
					<Text style={styles.label}>Rulers</Text>
				</StatusButton>
			</View>
		</View>
	);
}

function StatusButton({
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
	const toggle = checked !== undefined;
	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={{ top: BUTTON_SLOP, bottom: BUTTON_SLOP }}
				disabled={disabled}
				onPress={onPress}
				accessibilityRole={toggle ? "switch" : "button"}
				accessibilityLabel={label}
				accessibilityState={{
					disabled,
					checked: toggle ? checked : undefined,
				}}
				aria-checked={toggle ? checked : undefined}
				{...(toggle ? chosenOnWeb(checked) : null)}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.button,
						webTransition,
						checked && styles.checked,
						hovered && !disabled && styles.hovered,
						pressed && !disabled && styles.pressed,
					];
				}}
			>
				{children}
			</Pressable>
			{!disabled && tooltip}
		</>
	);
}

function StatusIcon({
	name,
	disabled,
}: {
	name: IconName;
	disabled?: boolean;
}) {
	return (
		<MaterialCommunityIcons
			name={name}
			size={16}
			color={disabled ? colors.textTertiary : colors.textPrimary}
		/>
	);
}

const styles = StyleSheet.create({
	bar: {
		backgroundColor: colors.chrome2,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
	},
	row: {
		height: STATUS_BAR_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "flex-end",
		paddingHorizontal: space.sm,
		gap: 2,
	},
	button: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xxs + 1,
		minWidth: BUTTON_HEIGHT,
		height: BUTTON_HEIGHT,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
	},
	checked: {
		backgroundColor: colors.selectedFill,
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
		minWidth: 38,
		textAlign: "center",
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		height: 14,
		marginHorizontal: space.xxs,
		backgroundColor: colors.borderStrong,
	},
	label: {
		...typography.label,
		color: colors.textPrimary,
	},
	disabledText: {
		color: colors.textTertiary,
	},
});
