import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { chosenOnWeb, interaction } from "../interaction";
import { useTooltip } from "../overlays/Tooltip";
import { colors, compactControls, radii, webTransition } from "../theme";
import { Highlight } from "./Highlight";

export const RING_TARGET = compactControls ? 36 : 44;
const RING = compactControls ? 30 : 36;
const COMPACT_TARGET = 28;
const COMPACT_RING = 26;
const COMPACT_HIT_SLOP = 8;

// Colors are ringed when chosen, and icons take the `highlight` variant, with
// `children` a function of the color to draw the icon in.
export function RingChoice({
	label,
	selected,
	variant = "ring",
	compact = false,
	onPress,
	children,
}: {
	label: string;
	selected: boolean;
	variant?: "ring" | "highlight";
	// Tighter 28 pt layout footprint (44 pt touch target via hitSlop) for
	// height-constrained inline rows such as the phone text color picker.
	compact?: boolean;
	onPress: () => void;
	children: ReactNode | ((ink: string) => ReactNode);
}) {
	const highlight = variant === "highlight";
	const ink = colors.textPrimary;
	const { anchor, tooltip } = useTooltip(label);
	return (
		<>
			<Pressable
				{...anchor}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ selected }}
				hitSlop={compact ? COMPACT_HIT_SLOP : undefined}
				{...chosenOnWeb(selected)}
				style={compact ? styles.compactTarget : styles.target}
			>
				{(state) => {
					const { pressed, hovered } = interaction(state);
					return (
						<View
							style={[
								styles.ring,
								compact && styles.compactRing,
								highlight && styles.plain,
								webTransition,
								hovered &&
									(highlight ? styles.plainHovered : styles.ringHovered),
								selected && !highlight && styles.ringSelected,
								pressed && styles.ringPressed,
							]}
						>
							{highlight && selected && <Highlight />}
							{typeof children === "function" ? children(ink) : children}
						</View>
					);
				}}
			</Pressable>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	target: {
		width: RING_TARGET,
		height: RING_TARGET,
		borderRadius: RING_TARGET / 2,
		alignItems: "center",
		justifyContent: "center",
	},
	compactTarget: {
		width: COMPACT_TARGET,
		height: COMPACT_TARGET,
		borderRadius: COMPACT_TARGET / 2,
		alignItems: "center",
		justifyContent: "center",
	},
	ring: {
		width: RING,
		height: RING,
		borderRadius: RING / 2,
		borderWidth: 2,
		borderColor: "transparent",
		alignItems: "center",
		justifyContent: "center",
	},
	compactRing: {
		width: COMPACT_RING,
		height: COMPACT_RING,
		borderRadius: COMPACT_RING / 2,
	},
	ringHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	ringSelected: {
		borderColor: colors.chosen,
	},
	plain: {
		borderWidth: 0,
		borderRadius: radii.small,
	},
	plainHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	ringPressed: {
		transform: [{ scale: 0.92 }],
	},
});
