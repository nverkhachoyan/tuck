import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ReactNode } from "react";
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
import { useTooltip } from "@/ui/overlays/Tooltip";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import { BAR_ITEM_HEIGHT, type BarIcon, barItemStyles } from "./ContextBar";

type SegmentOption = {
	title: string;
	icon?: BarIcon;
	// Drawn in place of the icon, in the ink it's given.
	glyph?: (ink: string) => ReactNode;
	busy?: boolean;
};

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
	iconsOnly?: boolean;
	onSelect: (index: number) => void;
}) {
	return (
		<View
			accessibilityRole="radiogroup"
			accessibilityLabel={label}
			style={styles.segments}
		>
			{options.map((option, index) => (
				<Segment
					key={option.title}
					option={option}
					chosen={index === selected}
					iconOnly={iconsOnly}
					onPress={() => onSelect(index)}
				/>
			))}
		</View>
	);
}

function Segment({
	option,
	chosen,
	iconOnly,
	onPress,
}: {
	option: SegmentOption;
	chosen: boolean;
	iconOnly: boolean;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(option.title);
	const busy = option.busy === true;
	const ink = chosen ? colors.onHighlight : colors.textPrimary;
	return (
		<MeasuredItem>
			<Pressable
				{...(iconOnly ? anchor : undefined)}
				accessibilityRole="radio"
				accessibilityLabel={option.title}
				accessibilityState={{ checked: chosen, busy, disabled: busy }}
				aria-checked={chosen}
				disabled={busy}
				onPress={onPress}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.segment,
						iconOnly && barItemStyles.iconOnly,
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
						{option.glyph?.(ink)}
						{!option.glyph && option.icon && (
							<MaterialCommunityIcons
								name={option.icon}
								size={18}
								color={ink}
							/>
						)}
						{!iconOnly && (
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
			{iconOnly && tooltip}
		</MeasuredItem>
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
