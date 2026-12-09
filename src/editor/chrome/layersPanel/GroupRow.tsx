import { StyleSheet, Text, View } from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { colors, typography } from "@/ui/theme";
import type { LayerGroup } from "../../document/document";
import type { Layer } from "../../layers/layer";
import { type LayerRowActions, RowBody, StaticRow } from "./LayerRow";

export function GroupRow({
	group,
	layers,
	selectedIds,
	expanded,
	compact,
	onToggle,
	onPress,
	...actions
}: {
	group: LayerGroup;
	layers: Layer[];
	selectedIds: ReadonlySet<string>;
	expanded: boolean;
	compact: boolean;
	onToggle: () => void;
} & Omit<LayerRowActions, "onMove">) {
	const selectableIds = layers
		.filter((layer) => !layer.hidden && !layer.locked)
		.map((layer) => layer.id);
	const disabled = selectableIds.length === 0;
	const selected =
		!disabled && selectableIds.every((id) => selectedIds.has(id));
	return (
		<StaticRow selected={selected}>
			<View style={styles.chevron}>
				<IconButton
					icon={expanded ? "chevron-down" : "chevron-forward"}
					label={`${expanded ? "Collapse" : "Expand"} ${group.name}`}
					expanded={expanded}
					onPress={onToggle}
				/>
			</View>
			<RowBody
				id={group.id}
				label={group.name}
				hidden={layers.every((layer) => layer.hidden)}
				locked={layers.every((layer) => layer.locked)}
				disabled={disabled}
				selected={selected}
				compact={compact}
				onPress={(event) => onPress(selectableIds, event)}
				{...actions}
			>
				<Text style={styles.label} numberOfLines={1}>
					{group.name} · {layers.length}
				</Text>
			</RowBody>
		</StaticRow>
	);
}

const styles = StyleSheet.create({
	// Covers the button's halo and hit slop, which a parent's bounds can cut off.
	chevron: {
		alignSelf: "stretch",
		justifyContent: "center",
		marginLeft: -12,
		paddingLeft: 12,
		paddingRight: 11,
	},
	label: { ...typography.bodyStrong, flex: 1, color: colors.textPrimary },
});
