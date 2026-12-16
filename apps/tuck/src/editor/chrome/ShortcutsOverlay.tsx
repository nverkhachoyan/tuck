import { ScrollView, StyleSheet, View } from "react-native";
import { Dialog } from "@/ui/overlays/Dialog";
import { formatShortcut } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, numerals, space, typography } from "@/ui/theme";
import type { ShortcutGroup } from "../shortcuts";

/**
 * Every keyboard shortcut (`groups`, from `shortcutGroups`), opened with ?,
 * which closes it again too (`shortcutCommand`).
 */
export function ShortcutsOverlay({
	open,
	groups,
	onClose,
}: {
	open: boolean;
	groups: ShortcutGroup[];
	onClose: () => void;
}) {
	return (
		<Dialog
			open={open}
			title="Keyboard shortcuts"
			closeLabel="Close shortcuts"
			onClose={onClose}
		>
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
		</Dialog>
	);
}

const styles = StyleSheet.create({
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
