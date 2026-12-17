import { Pressable, StyleSheet, View } from "react-native";
import { interaction } from "../interaction";
import { Text } from "../Text";
import {
	colors,
	compactControls,
	numerals,
	radii,
	space,
	thumbShadow,
	typography,
	webTransition,
} from "../theme";

export function Segmented({
	label,
	accessibilityLabel,
	options,
	numericDetails = false,
	selected,
	disabled = false,
	onSelect,
}: {
	label?: string;
	accessibilityLabel?: string;
	options: { title: string; detail?: string; accessibilityLabel?: string }[];
	numericDetails?: boolean;
	selected: number;
	disabled?: boolean;
	onSelect: (index: number) => void;
}) {
	const hasDetails = options.some((option) => Boolean(option.detail));
	return (
		<View
			style={styles.segmented}
			accessibilityRole="radiogroup"
			accessibilityLabel={accessibilityLabel ?? label}
		>
			{label && <Text style={styles.label}>{label}</Text>}
			<View style={styles.segments}>
				{options.map(({ title, detail, accessibilityLabel }, index) => {
					const chosen = index === selected;
					return (
						<Pressable
							key={title}
							disabled={disabled}
							onPress={() => onSelect(index)}
							accessibilityRole="radio"
							accessibilityLabel={
								accessibilityLabel ?? (detail ? `${title}, ${detail}` : title)
							}
							accessibilityState={{ checked: chosen, disabled }}
							aria-checked={chosen}
							style={(state) => {
								const { pressed, hovered } = interaction(state);
								return [
									styles.segment,
									hasDetails && styles.segmentTall,
									webTransition,
									chosen
										? styles.segmentChosen
										: [
												hovered && styles.segmentHovered,
												pressed && styles.segmentPressed,
											],
								];
							}}
						>
							<Text
								numberOfLines={1}
								style={[styles.title, chosen && styles.titleChosen]}
							>
								{title}
							</Text>
							{detail && (
								<Text style={[styles.detail, numericDetails && numerals]}>
									{detail}
								</Text>
							)}
						</Pressable>
					);
				})}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	segmented: {
		gap: space.xs,
	},
	label: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	segments: {
		flexDirection: "row",
		gap: 3,
		padding: 3,
		borderRadius: radii.small + 2,
		borderCurve: "continuous",
		backgroundColor: colors.segmentTrack,
	},
	segment: {
		flex: 1,
		minHeight: compactControls ? 30 : 36,
		paddingHorizontal: space.xs,
		paddingVertical: 5,
		borderRadius: radii.small - 1,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
		gap: 2,
	},
	segmentTall: {
		minHeight: 46,
	},
	segmentChosen: {
		backgroundColor: colors.segmentThumb,
		boxShadow: thumbShadow,
	},
	segmentHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	segmentPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	title: {
		...typography.label,
		fontWeight: "500",
		color: colors.textSecondary,
	},
	titleChosen: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	detail: {
		...typography.caption,
		fontVariant: ["tabular-nums"],
		color: colors.textSecondary,
		textAlign: "center",
	},
});
