import { useRef, useState } from "react";
import { StyleSheet, type TextInputInstance, View } from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { NameField } from "@/ui/controls/NameField";
import { Text } from "@/ui/Text";
import { colors, compactControls, numerals, typography } from "@/ui/theme";
import type { LayerGroup } from "../../document/document";
import type { Layer } from "../../layers/layer";
import { GROUP_NAME_MAX_LENGTH, groupName } from "../../layers/layerEdits";
import { type LayerRowActions, RowBody, StaticRow } from "./LayerRow";

export function GroupRow({
	group,
	layers,
	selectedIds,
	expanded,
	compact,
	onToggle,
	onPress,
	selectsLocked,
	onRename,
	...actions
}: {
	group: LayerGroup;
	layers: Layer[];
	selectedIds: ReadonlySet<string>;
	expanded: boolean;
	compact: boolean;
	onToggle: () => void;
	onRename: (id: string, name: string) => void;
} & Omit<LayerRowActions, "onRename">) {
	const [renaming, setRenaming] = useState(false);
	const inputRef = useRef<TextInputInstance>(null);
	const shown = layers.filter((layer) => !layer.hidden);
	const unlocked = shown.filter((layer) => !layer.locked);
	const selectable = unlocked.length === 0 && selectsLocked ? shown : unlocked;
	const selectableIds = selectable.map((layer) => layer.id);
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
				onRename={() => setRenaming(true)}
				field={
					renaming && (
						<NameField
							inputRef={inputRef}
							label={group.name}
							accessibilityLabel={`Group name, ${group.name}`}
							maxLength={GROUP_NAME_MAX_LENGTH}
							normalize={groupName}
							autoFocus
							style={styles.field}
							onRename={(name) => onRename(group.id, name)}
							onDone={() => setRenaming(false)}
						/>
					)
				}
				{...actions}
			>
				<Text style={styles.label} numberOfLines={1}>
					{group.name}
					<Text style={styles.count}> · {layers.length}</Text>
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
	label: {
		...(compactControls ? typography.labelStrong : typography.bodyStrong),
		flex: 1,
		color: colors.textPrimary,
	},
	count: {
		...numerals,
		fontWeight: "500",
		color: colors.textSecondary,
	},
	field: {
		...(compactControls ? typography.labelStrong : typography.bodyStrong),
		height: compactControls ? 28 : 34,
	},
});
