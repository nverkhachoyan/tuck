import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { compactControls } from "../density";
import { interaction } from "../interaction";
import { useTooltip } from "../overlays/Tooltip";
import {
	colors,
	HEADER_HEIGHT,
	space,
	typography,
	webTransition,
} from "../theme";

const BACK_SIZE = compactControls ? 36 : 44;

/**
 * Top bar with a Back action, an optional centered title (with a `subtitle`
 * under it, in small print), and an optional trailing action. `bar` takes
 * the title's place and fills the room between Back and the action: the
 * wide editor's context. Back is a chevron; `backLabel` names where it goes, for
 * assistive tech and as its tooltip on web. With `backColumn`, Back is
 * centered over a column that wide at the bar's left (the wide editor's
 * rail) rather than lined up with the edge. Without `onBack`, the title, if
 * any, takes Back's place. Crop's phone header has neither: it covers the
 * editor like a dialog, and its name is in the dock's footer. On a wide
 * window that name and its options are the header's bar.
 */
export function ScreenHeader({
	title,
	subtitle,
	backLabel = "Back",
	backColumn,
	onBack,
	action,
	bar,
}: {
	title?: string;
	subtitle?: string;
	backLabel?: string;
	backColumn?: number;
	onBack?: () => void;
	action?: ReactNode;
	bar?: ReactNode;
}) {
	const heading = title ? (
		<View style={styles.heading}>
			<Text style={styles.title} numberOfLines={1} accessibilityRole="header">
				{title}
			</Text>
			{subtitle && (
				<Text style={styles.subtitle} numberOfLines={1}>
					{subtitle}
				</Text>
			)}
		</View>
	) : null;
	return (
		<View style={styles.container}>
			{onBack ? (
				<BackButton label={backLabel} column={backColumn} onPress={onBack} />
			) : (
				!bar && (heading ?? <View />)
			)}
			{bar ? (
				<View style={styles.barSlot}>{bar}</View>
			) : (
				onBack &&
				heading && <View style={styles.titleContainer}>{heading}</View>
			)}
			{action}
		</View>
	);
}

function BackButton({
	label,
	column,
	onPress,
}: {
	label: string;
	column?: number;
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
						column !== undefined && {
							marginLeft: (column - BACK_SIZE) / 2 - space.md,
						},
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
	},
	// Fills the room between Back and the trailing action.
	barSlot: {
		flex: 1,
		minWidth: 0,
		flexDirection: "row",
		alignItems: "center",
		marginLeft: space.sm,
	},
	// Centered on the whole bar rather than the space left of Back.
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
	title: {
		...typography.title,
		color: colors.textPrimary,
	},
	subtitle: {
		...typography.caption,
		color: colors.textSecondary,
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
