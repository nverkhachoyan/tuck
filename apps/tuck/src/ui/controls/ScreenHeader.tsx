import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { interaction } from "../interaction";
import { useTooltip } from "../overlays/Tooltip";
import { Text } from "../Text";
import {
	colors,
	compactControls,
	HEADER_HEIGHT,
	numerals,
	space,
	typography,
	webTransition,
} from "../theme";
import { useWindowButtonsInset } from "../useWindowButtonsInset";

const BACK_SIZE = compactControls ? 36 : 44;

export function ScreenHeader({
	title,
	subtitle,
	titleAlign = "center",
	subtitleNumerals = false,
	backLabel = "Back",
	onBack,
	action,
}: {
	title?: string;
	subtitle?: string;
	titleAlign?: "center" | "leading";
	subtitleNumerals?: boolean;
	backLabel?: string;
	onBack?: () => void;
	action?: ReactNode;
}) {
	const windowButtons = useWindowButtonsInset();
	const leadingTitle = titleAlign === "leading";
	const heading = title ? (
		<View style={leadingTitle ? styles.leadingHeading : styles.heading}>
			<Text
				style={leadingTitle ? styles.leadingTitle : styles.title}
				numberOfLines={1}
				accessibilityRole="header"
			>
				{title}
			</Text>
			{subtitle && (
				<Text
					style={[styles.subtitle, subtitleNumerals && styles.subtitleNumerals]}
					numberOfLines={1}
				>
					{subtitle}
				</Text>
			)}
		</View>
	) : null;
	return (
		<View style={[styles.container, { paddingLeft: space.md + windowButtons }]}>
			{leadingTitle ? (
				<View style={styles.leading}>
					{onBack && <BackButton label={backLabel} onPress={onBack} />}
					{heading}
				</View>
			) : onBack ? (
				<BackButton label={backLabel} onPress={onBack} />
			) : (
				(heading ?? <View />)
			)}
			{onBack && !leadingTitle && heading && (
				<View style={styles.titleContainer}>{heading}</View>
			)}
			{action}
		</View>
	);
}

function BackButton({
	label,
	onPress,
}: {
	label: string;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(label);
	return (
		<>
			<Pressable
				{...anchor}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={label}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.back,
						webTransition,
						hovered && styles.backHovered,
						pressed && styles.backPressed,
					];
				}}
			>
				<Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
			</Pressable>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	container: {
		height: HEADER_HEIGHT,
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingHorizontal: space.md,
		backgroundColor: colors.background,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	// Centered across the full bar rather than the space beside Back.
	titleContainer: {
		...StyleSheet.absoluteFill,
		alignItems: "center",
		justifyContent: "center",
		pointerEvents: "none",
	},
	heading: {
		alignItems: "center",
		maxWidth: "50%",
	},
	leading: {
		flex: 1,
		flexShrink: 1,
		minWidth: 0,
		flexDirection: "row",
		alignItems: "center",
		marginRight: space.sm,
	},
	leadingHeading: {
		flex: 1,
		flexShrink: 1,
		minWidth: 0,
		alignItems: "flex-start",
		marginLeft: -2,
	},
	title: {
		...typography.title,
		color: colors.textPrimary,
	},
	leadingTitle: {
		...typography.bodyStrong,
		color: colors.textPrimary,
	},
	subtitle: {
		...typography.caption,
		color: colors.textSecondary,
	},
	subtitleNumerals: {
		...numerals,
	},
	// Pulled left so the chevron, not its target, lines up with the edge.
	back: {
		width: BACK_SIZE,
		height: BACK_SIZE,
		marginLeft: compactControls ? -5 : -10,
		borderRadius: BACK_SIZE / 2,
		alignItems: "center",
		justifyContent: "center",
	},
	backHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	backPressed: {
		backgroundColor: colors.pressedOverlay,
	},
});
