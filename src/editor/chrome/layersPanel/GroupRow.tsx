import { Pressable, StyleSheet, Text, View } from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { colors, radii, typography } from "@/ui/theme";
import type { LayerGroup } from "../../document/document";
import type { Layer } from "../../layers/layer";
import { ROW_HEIGHT } from "./LayerRow";

export function GroupRow({
	group,
	layers,
	expanded,
	compact,
	onToggle,
	onSetHidden,
	onSetLocked,
	onDelete,
}: {
	group: LayerGroup;
	layers: Layer[];
	expanded: boolean;
	compact: boolean;
	onToggle: () => void;
	onSetHidden: (id: string, hidden: boolean) => void;
	onSetLocked: (id: string, locked: boolean) => void;
	onDelete: (id: string) => void;
}) {
	const hidden = layers.every((layer) => layer.hidden);
	const locked = layers.every((layer) => layer.locked);
	return (
		<View style={[styles.groupRow, hidden && styles.dimmed]}>
			<Pressable
				style={styles.groupMain}
				onPress={onToggle}
				accessibilityRole="button"
				accessibilityLabel={`${expanded ? "Collapse" : "Expand"} ${group.name}`}
			>
				<Text style={styles.disclosure}>{expanded ? "⌄" : "›"}</Text>
				<Text style={styles.groupLabel} numberOfLines={1}>
					{group.name} · {layers.length}
				</Text>
			</Pressable>
			<View style={[styles.groupActions, compact && styles.compactActions]}>
				<IconButton
					icon={hidden ? "eye-off-outline" : "eye-outline"}
					label={hidden ? `Show ${group.name}` : `Hide ${group.name}`}
					onPress={() => onSetHidden(group.id, !hidden)}
				/>
				<IconButton
					icon={locked ? "lock-closed-outline" : "lock-open-outline"}
					label={locked ? `Unlock ${group.name}` : `Lock ${group.name}`}
					onPress={() => onSetLocked(group.id, !locked)}
				/>
				<IconButton
					icon="trash-outline"
					label={`Delete ${group.name}`}
					onPress={() => onDelete(group.id)}
				/>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	groupRow: {
		height: ROW_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		marginHorizontal: 8,
		paddingLeft: 12,
		borderRadius: radii.medium,
		backgroundColor: colors.surfaceHover,
	},
	groupMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
	disclosure: { ...typography.title, color: colors.textSecondary },
	groupLabel: { ...typography.bodyStrong, flex: 1, color: colors.textPrimary },
	groupActions: { flexDirection: "row", gap: 22, paddingLeft: 12 },
	compactActions: { gap: 14 },
	dimmed: { opacity: 0.4 },
});
