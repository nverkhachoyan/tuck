import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { MeasuredItem } from "@/ui/controls/FadeRow";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import { BAR_ITEM_HEIGHT, BAR_ITEM_SLOP, barItemStyles } from "./BarControls";
import { ToolGlyph } from "./ToolGlyph";
import type { ToolIcon } from "./toolList";

type SegmentOption = {
	title: string;
	icon?: ToolIcon;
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
	const ink = chosen ? colors.onPrimary : colors.textPrimary;
	return (
		<MeasuredItem>
			<Pressable
				{...(iconOnly ? anchor : undefined)}
				accessibilityRole="radio"
				accessibilityLabel={option.title}
				accessibilityState={{ checked: chosen, busy, disabled: busy }}
				aria-checked={chosen}
				hitSlop={{ top: BAR_ITEM_SLOP, bottom: BAR_ITEM_SLOP }}
				disabled={busy}
				onPress={onPress}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.segment,
						iconOnly && barItemStyles.iconOnly,
						webTransition,
						chosen
							? [
									styles.segmentChosen,
									hovered && !busy && styles.segmentChosenHovered,
									pressed && !busy && styles.segmentChosenPressed,
								]
							: [
									hovered && !busy && barItemStyles.hovered,
									pressed && !busy && barItemStyles.pressed,
								],
					];
				}}
			>
				{busy ? (
					<ActivityIndicator color={ink} />
				) : (
					<>
						{option.glyph?.(ink)}
						{!option.glyph && option.icon && (
							<ToolGlyph icon={option.icon} size={18} color={ink} />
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
	segmentChosen: {
		backgroundColor: colors.primary,
	},
	segmentChosenHovered: {
		backgroundColor: colors.primaryHover,
	},
	segmentChosenPressed: {
		backgroundColor: colors.primaryPressed,
	},
	segmentLabelChosen: {
		color: colors.onPrimary,
	},
});
