import { type ReactNode, useRef, useState } from "react";
import { StyleSheet, type TextInputInstance, View } from "react-native";
import Animated from "react-native-reanimated";
import { IconButton } from "@/ui/controls/IconButton";
import { NameField } from "@/ui/controls/NameField";
import { Text } from "@/ui/Text";
import { colors, compactControls, numerals, typography } from "@/ui/theme";
import type { LayerGroup } from "../../document/document";
import type { Layer } from "../../layers/layer";
import { GROUP_NAME_MAX_LENGTH, groupName } from "../../layers/layerEdits";
import { type LayerRowActions, Row, RowBody } from "./LayerRow";
import { type ReorderStack, useReorder } from "./reorderStack";

export function GroupRow({
	group,
	layers,
	slot,
	stack,
	selectedIds,
	expanded,
	compact,
	onToggle,
	onPress,
	selectsLocked,
	onRename,
	children,
	...actions
}: {
	group: LayerGroup;
	layers: Layer[];
	slot: number;
	stack: ReorderStack;
	selectedIds: ReadonlySet<string>;
	expanded: boolean;
	compact: boolean;
	onToggle: () => void;
	onRename: (id: string, name: string) => void;
	// The open group's own rows, which it's dragged with.
	children: ReactNode;
} & Omit<LayerRowActions, "onRename">) {
	const reorder = useReorder(group.id, slot, stack);
	const [renaming, setRenaming] = useState(false);
	const inputRef = useRef<TextInputInstance>(null);
	const shown = layers.filter((layer) => !layer.hidden);
	const unlocked = shown.filter((layer) => !layer.locked);
	const selectable = unlocked.length === 0 && selectsLocked ? shown : unlocked;
	const selectableIds = selectable.map((layer) => layer.id);
	const disabled = selectableIds.length === 0;
	const selected =
		!disabled && selectableIds.every((id) => selectedIds.has(id));
	const selectedCount = layers.filter((layer) =>
		selectedIds.has(layer.id),
	).length;
	// An open group's own rows show what's selected in it.
	const partlySelected =
		!expanded && !disabled && !selected && selectedCount > 0;
	const counted = `${selectedCount} of ${layers.length}`;
	return (
		<Animated.View style={reorder.style}>
			<Row
				reorder={reorder}
				label={group.name}
				selected={selected}
				partlySelected={partlySelected}
				compact={compact}
			>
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
					accessibilityLabel={
						partlySelected
							? `${group.name}, ${counted} layers selected`
							: undefined
					}
					hidden={layers.every((layer) => layer.hidden)}
					locked={layers.every((layer) => layer.locked)}
					disabled={disabled}
					selected={selected}
					compact={compact}
					onPress={(event) => onPress(selectableIds, event)}
					onMoveUp={reorder.onMoveUp}
					onMoveDown={reorder.onMoveDown}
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
					<View style={styles.title}>
						<Text style={styles.label} numberOfLines={1}>
							{group.name}
						</Text>
						<Text style={styles.count}>
							{" · "}
							{partlySelected ? `${counted} selected` : layers.length}
						</Text>
					</View>
				</RowBody>
			</Row>
			{children}
		</Animated.View>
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
	title: {
		flex: 1,
		flexDirection: "row",
		alignItems: "baseline",
	},
	// The name gives way to the count.
	label: {
		...(compactControls ? typography.labelStrong : typography.bodyStrong),
		flexShrink: 1,
		color: colors.textPrimary,
	},
	count: {
		...(compactControls ? typography.labelStrong : typography.bodyStrong),
		flexShrink: 0,
		...numerals,
		fontWeight: "500",
		color: colors.textSecondary,
	},
	field: {
		...(compactControls ? typography.labelStrong : typography.bodyStrong),
		height: compactControls ? 28 : 34,
	},
});
