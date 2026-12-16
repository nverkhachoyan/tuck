import { type ReactNode, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import { compactControls } from "../density";
import { interaction } from "../interaction";
import { Popover } from "../overlays/Popover";
import { useTooltip } from "../overlays/Tooltip";
import { Text } from "../Text";
import { colors, radii, typography, webTransition } from "../theme";
import { CheckerFill } from "./CheckerFill";

// The context bar's item height and slop (`BAR_ITEM_HEIGHT` in
// `editor/controls/BarControls.tsx`).
const CHIP = compactControls ? 28 : 32;
const CHIP_SLOP = compactControls ? 4 : 6;
const CHIP_SWATCH = 20;

// A null `value` draws as a slash when `empty` is "none", a dash when it's "mixed",
// or the checkerboard when it's "transparent".
export function SwatchChip({
	label,
	title,
	value,
	empty,
	restoreFocus,
	children,
}: {
	label: string;
	title?: string;
	value: string | null;
	empty: "none" | "mixed" | "transparent";
	// Overrides where focus returns when the popover closes instead of this chip.
	restoreFocus?: () => void;
	children: (close: () => void) => ReactNode;
}) {
	const ownRef = useRef<ViewInstance>(null);
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	const { anchor, tooltip } = useTooltip(label);
	const ref = anchor.ref ?? ownRef;
	return (
		<>
			<Pressable
				{...anchor}
				ref={ref}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ expanded: open }}
				aria-expanded={open}
				hitSlop={{ top: CHIP_SLOP, bottom: CHIP_SLOP }}
				onPress={() => setOpen((shown) => !shown)}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.chip,
						title ? styles.chipTitled : styles.chipRound,
						webTransition,
						hovered && styles.chipHovered,
						pressed && styles.chipPressed,
					];
				}}
			>
				{title && <Text style={styles.chipTitle}>{title}</Text>}
				<View
					style={[
						styles.chipSwatch,
						value !== null
							? { backgroundColor: value }
							: empty !== "transparent" && styles.chipEmpty,
					]}
				>
					{value === null &&
						(empty !== "transparent" ? (
							<View
								style={empty === "none" ? styles.chipSlash : styles.chipDash}
							/>
						) : (
							<CheckerFill
								width={CHIP_SWATCH}
								height={CHIP_SWATCH}
								cell={CHIP_SWATCH / 2}
							/>
						))}
				</View>
			</Pressable>
			{tooltip}
			<Popover
				anchor={ref}
				open={open}
				onClose={close}
				label={label}
				restoreFocus={restoreFocus}
			>
				{children(close)}
			</Popover>
		</>
	);
}

const styles = StyleSheet.create({
	chip: {
		height: CHIP,
		alignItems: "center",
		justifyContent: "center",
	},
	chipRound: {
		width: CHIP,
		borderRadius: CHIP / 2,
	},
	chipHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	chipPressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.92 }],
	},
	chipTitled: {
		flexDirection: "row",
		gap: 6,
		paddingHorizontal: 12,
		borderRadius: radii.small,
	},
	chipTitle: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	chipSwatch: {
		width: CHIP_SWATCH,
		height: CHIP_SWATCH,
		borderRadius: CHIP_SWATCH / 2,
		borderWidth: 1,
		borderColor: colors.swatchRing,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
	},
	chipEmpty: {
		backgroundColor: colors.field,
	},
	chipDash: {
		width: 8,
		height: 2,
		backgroundColor: colors.textSecondary,
	},
	chipSlash: {
		width: 28,
		height: 2,
		backgroundColor: colors.textSecondary,
		transform: [{ rotate: "-45deg" }],
	},
});
