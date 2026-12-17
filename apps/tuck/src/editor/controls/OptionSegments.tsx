import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { MeasuredItem } from "@/ui/controls/FadeRow";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	radii,
	thumbShadow,
	typography,
	webTransition,
} from "@/ui/theme";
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
	variant = "ink",
	onSelect,
}: {
	label: string;
	options: readonly SegmentOption[];
	selected: number;
	iconsOnly?: boolean;
	variant?: "ink" | "track";
	onSelect: (index: number) => void;
}) {
	const track = variant === "track";
	return (
		<View
			accessibilityRole="radiogroup"
			accessibilityLabel={label}
			style={[
				styles.segments,
				track && styles.track,
				track && iconsOnly && styles.trackFill,
			]}
		>
			{options.map((option, index) => (
				<Segment
					key={option.title}
					option={option}
					chosen={index === selected}
					iconOnly={iconsOnly}
					track={track}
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
	track,
	onPress,
}: {
	option: SegmentOption;
	chosen: boolean;
	iconOnly: boolean;
	track: boolean;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(option.title);
	const busy = option.busy === true;
	const ink = track
		? chosen
			? colors.textPrimary
			: colors.textSecondary
		: chosen
			? colors.onPrimary
			: colors.textPrimary;
	const content = (
		<>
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
						track && styles.trackSegment,
						track && iconOnly && styles.trackSegmentEqual,
						iconOnly && !track && barItemStyles.iconOnly,
						webTransition,
						chosen
							? track
								? styles.trackChosen
								: [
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
							<ToolGlyph
								icon={option.icon}
								size={track ? 16 : 18}
								color={ink}
							/>
						)}
						{!iconOnly && (
							<Text
								numberOfLines={1}
								style={[
									styles.segmentLabel,
									track && !chosen && styles.trackLabelMuted,
									!track && chosen && styles.segmentLabelChosen,
								]}
							>
								{option.title}
							</Text>
						)}
					</>
				)}
			</Pressable>
			{iconOnly && tooltip}
		</>
	);
	return track ? content : <MeasuredItem>{content}</MeasuredItem>;
}

const styles = StyleSheet.create({
	segments: {
		flexDirection: "row",
		flexShrink: 0,
		alignItems: "center",
		gap: 2,
	},
	track: {
		padding: 2,
		gap: 2,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.segmentTrack,
	},
	trackFill: {
		flex: 1,
	},
	segment: {
		height: BAR_ITEM_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingHorizontal: 10,
		borderRadius: radii.small,
	},
	trackSegment: {
		flexShrink: 0,
		height: BAR_ITEM_HEIGHT - 4,
		justifyContent: "center",
		paddingHorizontal: 10,
		borderRadius: 6,
		borderCurve: "continuous",
	},
	trackSegmentEqual: {
		flex: 1,
		paddingHorizontal: 6,
	},
	trackChosen: {
		backgroundColor: colors.segmentThumb,
		boxShadow: thumbShadow,
	},
	trackLabelMuted: {
		fontWeight: "500",
		color: colors.textSecondary,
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
