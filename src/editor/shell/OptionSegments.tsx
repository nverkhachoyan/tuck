import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
	ActivityIndicator,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { MeasuredItem } from "@/ui/controls/FadeRow";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import { BAR_ITEM_HEIGHT, type BarIcon, barItemStyles } from "./ContextBar";

type SegmentOption = {
	title: string;
	icon?: BarIcon;
	busy?: boolean;
};

/**
 * One choice among a tool's modes, as a single control: an icon and its
 * name in each segment, the chosen one marked with the highlighter. The
 * icon is the same glyph the dock uses for that mode. `iconsOnly` drops the
 * name, for alignment. `label` names the group for screen readers.
 */
export function OptionSegments({
	label,
	options,
	selected,
	iconsOnly = false,
	onSelect,
}: {
	label: string;
	options: readonly SegmentOption[];
	selected: number;
	// Alignment stays icons, since left, center, and
	// right mean the same thing without their names.
	iconsOnly?: boolean;
	onSelect: (index: number) => void;
}) {
	return (
		<View
			accessibilityRole="radiogroup"
			accessibilityLabel={label}
			style={styles.segments}
		>
			{options.map((option, index) => {
				const chosen = index === selected;
				const busy = option.busy === true;
				const ink = chosen ? colors.onHighlight : colors.textPrimary;
				return (
					<MeasuredItem key={option.title}>
						<Pressable
							accessibilityRole="radio"
							accessibilityLabel={option.title}
							accessibilityState={{ checked: chosen, busy, disabled: busy }}
							aria-checked={chosen}
							disabled={busy}
							onPress={() => onSelect(index)}
							style={(state) => {
								const { pressed, hovered } = interaction(state);
								return [
									styles.segment,
									iconsOnly && barItemStyles.iconOnly,
									webTransition,
									hovered && !busy && !chosen && barItemStyles.hovered,
									pressed && !busy && barItemStyles.pressed,
								];
							}}
						>
							{chosen && <Highlight />}
							{busy ? (
								<ActivityIndicator color={colors.textPrimary} />
							) : (
								<>
									{option.icon && (
										<MaterialCommunityIcons
											name={option.icon}
											size={18}
											color={ink}
										/>
									)}
									{!iconsOnly && (
										<Text
											style={[
												styles.segmentLabel,
												chosen && styles.segmentLabelChosen,
											]}
										>
											{option.title}
										</Text>
									)}
								</>
							)}
						</Pressable>
					</MeasuredItem>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	segments: {
		flexDirection: "row",
		flexShrink: 0,
		alignItems: "center",
		gap: 2,
	},
	segment: {
		height: BAR_ITEM_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingHorizontal: 10,
		borderRadius: radii.small,
	},
	segmentLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	segmentLabelChosen: {
		color: colors.onHighlight,
	},
});
