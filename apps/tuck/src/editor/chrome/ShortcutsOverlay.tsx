import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Surface } from "@/ui/controls/Surface";
import { PanelHeader } from "@/ui/overlays/BottomSheet";
import { formatShortcut } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, numerals, radii, space, typography } from "@/ui/theme";
import type { ShortcutGroup } from "../shortcuts";

/**
 * Every keyboard shortcut (`groups`, from `shortcutGroups`), in a card over
 * the editor, opened with ?. A click outside it, Escape, or ? again closes
 * it.
 */
export function ShortcutsOverlay({
	groups,
	onClose,
}: {
	groups: ShortcutGroup[];
	onClose: () => void;
}) {
	return (
		<Animated.View
			entering={FadeIn.duration(140)}
			exiting={FadeOut.duration(100)}
			style={styles.overlay}
		>
			{/* Behind the card, not around it: on web, a click on the card would
			    bubble up to it and close the card. */}
			<Pressable
				style={[StyleSheet.absoluteFill, styles.scrim]}
				onPress={onClose}
				accessibilityLabel="Close shortcuts"
			/>
			<Surface style={styles.card} contentStyle={styles.cardContent}>
				<PanelHeader
					title="Keyboard shortcuts"
					closeLabel="Close shortcuts"
					onClose={onClose}
				/>
				<ScrollView contentContainerStyle={styles.groups}>
					{groups.map(({ title, items }) => (
						<View key={title} style={styles.group}>
							<Text style={styles.groupTitle}>{title}</Text>
							{items.map(({ keys, action }) => (
								<View key={keys + action} style={styles.row}>
									<Text style={styles.action}>{action}</Text>
									<Text style={styles.keys}>{formatShortcut(keys)}</Text>
								</View>
							))}
						</View>
					))}
				</ScrollView>
			</Surface>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	overlay: {
		...StyleSheet.absoluteFill,
		zIndex: 20,
		alignItems: "center",
		justifyContent: "center",
		padding: space.lg,
	},
	scrim: {
		backgroundColor: colors.scrim,
	},
	card: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "100%",
		borderRadius: radii.large,
	},
	cardContent: {
		flexShrink: 1,
	},
	// Two columns where there's room, one on a narrow window.
	groups: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.lg,
		padding: space.lg,
	},
	group: {
		flexGrow: 1,
		flexBasis: 220,
		gap: space.xs,
	},
	groupTitle: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	row: {
		flexDirection: "row",
		justifyContent: "space-between",
		gap: space.sm,
	},
	action: {
		...typography.label,
		flexShrink: 1,
		color: colors.textPrimary,
	},
	keys: {
		...typography.labelStrong,
		...numerals,
		color: colors.textSecondary,
	},
});
