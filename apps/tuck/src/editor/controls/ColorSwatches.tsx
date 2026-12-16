import type { RefObject } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { gradientBackground } from "@/ui/color/gradient";
import { FadeGroup } from "@/ui/controls/FadeRow";
import { RING_TARGET, RingChoice } from "@/ui/controls/RingChoice";
import { colors } from "@/ui/theme";
import { SWATCHES } from "./swatches";

const SWATCH_SIZE = 26;
// The custom color's dot, inside the custom swatch's rainbow.
const CUSTOM_DOT = 14;

export function isCustomColor(value: string | null): value is string {
	return value !== null && !SWATCHES.some((swatch) => swatch.color === value);
}

type CustomSwatch = {
	color: string | null;
	onPress: () => void;
	anchorRef?: RefObject<ViewInstance | null>;
};

// A press picks `customColor` again unless `value` is already custom, then
// opens the picker.
export function customSwatch(
	value: string | null,
	customColor: string | null,
	pickCustom: (color: string) => void,
	open: () => void,
): CustomSwatch {
	return {
		color: isCustomColor(value) ? value : customColor,
		onPress: () => {
			if (customColor && !isCustomColor(value)) pickCustom(customColor);
			open();
		},
	};
}

// In a `FadeRow`, each swatch is an option the fade stops between.
export function ColorSwatches({
	value,
	noneLabel,
	custom,
	spread = false,
	onPick,
}: {
	value: string | null;
	noneLabel?: string;
	custom?: CustomSwatch;
	// Fills the width, the first and last swatches at its ends.
	spread?: boolean;
	onPick: (color: string | null) => void;
}) {
	return (
		<FadeGroup style={[styles.swatches, spread && styles.spread]}>
			{noneLabel && (
				<RingChoice
					label={noneLabel}
					selected={value === null}
					onPress={() => onPick(null)}
				>
					<View style={styles.swatch}>
						<View style={styles.swatchSlash} />
					</View>
				</RingChoice>
			)}
			{SWATCHES.map(({ color, name }) => (
				<RingChoice
					key={color}
					label={name}
					selected={value === color}
					onPress={() => onPick(color)}
				>
					<View style={[styles.swatch, { backgroundColor: color }]} />
				</RingChoice>
			))}
			{custom && (
				<View ref={custom.anchorRef} collapsable={false}>
					<RingChoice
						label="Custom color"
						selected={isCustomColor(value)}
						onPress={custom.onPress}
					>
						<View style={[styles.swatch, styles.rainbow]}>
							{custom.color && (
								<View
									style={[styles.customDot, { backgroundColor: custom.color }]}
								/>
							)}
						</View>
					</RingChoice>
				</View>
			)}
		</FadeGroup>
	);
}

const styles = StyleSheet.create({
	// Lines the first swatch up with the panel's edge, past its target's margin,
	// and wraps in a narrow row such as a wide window's inspector.
	swatches: {
		flexDirection: "row",
		flexWrap: "wrap",
		marginHorizontal: -(RING_TARGET - SWATCH_SIZE) / 2,
	},
	spread: {
		justifyContent: "space-between",
	},
	swatch: {
		width: SWATCH_SIZE,
		height: SWATCH_SIZE,
		borderRadius: SWATCH_SIZE / 2,
		borderWidth: 1,
		borderColor: colors.swatchRing,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
	},
	// Diagonal, so the small swatch shows every hue.
	rainbow: gradientBackground(
		"linear-gradient(135deg, #FF3B30, #FFD60A, #34C759, #0A84FF, #BF5AF2)",
	),
	customDot: {
		width: CUSTOM_DOT,
		height: CUSTOM_DOT,
		borderRadius: CUSTOM_DOT / 2,
		borderWidth: 1.5,
		borderColor: colors.surface,
	},
	swatchSlash: {
		width: 36,
		height: 2,
		backgroundColor: colors.textSecondary,
		transform: [{ rotate: "-45deg" }],
	},
});
