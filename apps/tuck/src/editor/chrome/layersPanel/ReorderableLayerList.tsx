import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import {
	type ScrollViewInstance,
	type StyleProp,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { type NativeGesture, ScrollView } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { useScrollFocusedIntoView } from "@/ui/useKeyboardOverlap";
import type { LayerGroup } from "../../document/document";
import type { Layer } from "../../layers/layer";
import { GroupRow } from "./GroupRow";
import { LayerRow, type LayerRowActions, ROW_HEIGHT } from "./LayerRow";
import { layerListEntries } from "./layerListEntries";
import { type ReorderList, useReorderStack } from "./reorderStack";

type RowProps = {
	selectedIds: ReadonlySet<string>;
	compact: boolean;
	rowActions: LayerRowActions;
	onMoveInGroup: (id: string, belowId: string | null) => void;
};

export function ReorderableLayerList({
	layers,
	groups,
	selectedLayerIds,
	compact,
	keyboardOverlap,
	rowActions,
	onMoveEntry,
	onMoveInGroup,
	onSetGroupHidden,
	onSetGroupLocked,
	onDeleteGroup,
	onRenameGroup,
	contentContainerStyle,
	footer,
}: Omit<RowProps, "selectedIds"> & {
	layers: Layer[];
	groups: LayerGroup[];
	selectedLayerIds: readonly string[];
	keyboardOverlap: number;
	onMoveEntry: (id: string, belowId: string | null) => void;
	onSetGroupHidden: (id: string, hidden: boolean) => void;
	onSetGroupLocked: (id: string, locked: boolean) => void;
	onDeleteGroup: (id: string) => void;
	onRenameGroup: (id: string, name: string) => void;
	contentContainerStyle: StyleProp<ViewStyle>;
	footer: ReactNode;
}) {
	const scrollRef = useRef<ScrollViewInstance>(null);
	const contentRef = useRef<ViewInstance>(null);
	const scrollFocus = useScrollFocusedIntoView(
		scrollRef,
		contentRef,
		keyboardOverlap,
	);
	const selectedIds = useMemo(
		() => new Set(selectedLayerIds),
		[selectedLayerIds],
	);
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const entries = useMemo(
		() => layerListEntries(layers, groups),
		[layers, groups],
	);
	const ids = useMemo(
		() =>
			entries.map((entry) =>
				entry.type === "layer" ? entry.layer.id : entry.group.id,
			),
		[entries],
	);
	const heights = useMemo(
		() =>
			entries.map((entry) =>
				entry.type === "group" && expanded.has(entry.group.id)
					? ROW_HEIGHT * (1 + entry.layers.length)
					: ROW_HEIGHT,
			),
		[entries, expanded],
	);
	const dragId = useSharedValue<string | null>(null);
	const [scrollGesture, setScrollGesture] = useState<NativeGesture | null>(
		null,
	);
	// On web the gesture object is new every render, and storing each one
	// re-renders forever. Its handler tag lasts as long as the scroll view.
	const scrollTag = useRef<number | null>(null);
	const takeScrollGesture = useCallback((gesture: NativeGesture) => {
		if (scrollTag.current === gesture.handlerTag) return;
		scrollTag.current = gesture.handlerTag;
		setScrollGesture(gesture);
	}, []);
	const stack = useReorderStack({
		dragId,
		scrollGesture,
		ids,
		heights,
		expanded,
		onMove: onMoveEntry,
	});
	const rowProps = { selectedIds, compact, rowActions, onMoveInGroup };

	return (
		<ScrollView
			ref={scrollRef}
			keyboardShouldPersistTaps="handled"
			onScroll={scrollFocus.onScroll}
			scrollEventThrottle={16}
			onLayout={scrollFocus.onLayout}
			onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={takeScrollGesture}
			contentContainerStyle={contentContainerStyle}
		>
			<View
				ref={contentRef}
				style={[
					styles.rows,
					{ height: heights.reduce((sum, height) => sum + height, 0) },
				]}
			>
				{entries.map((entry, slot) => {
					if (entry.type === "layer") {
						const { layer } = entry;
						return (
							<LayerRow
								key={layer.id}
								layer={layer}
								slot={slot}
								stack={stack}
								selected={selectedIds.has(layer.id)}
								compact={compact}
								{...rowActions}
							/>
						);
					}
					const { group, layers: children } = entry;
					const isExpanded = expanded.has(group.id);
					return (
						<GroupRow
							key={group.id}
							group={group}
							layers={children}
							slot={slot}
							stack={stack}
							selectedIds={selectedIds}
							expanded={isExpanded}
							compact={compact}
							onToggle={() =>
								setExpanded((current) => {
									const next = new Set(current);
									if (next.has(group.id)) next.delete(group.id);
									else next.add(group.id);
									return next;
								})
							}
							onPress={rowActions.onPress}
							selectsLocked={rowActions.selectsLocked}
							onSetHidden={onSetGroupHidden}
							onSetLocked={onSetGroupLocked}
							onDelete={onDeleteGroup}
							onRename={onRenameGroup}
						>
							{isExpanded && (
								<GroupLayers
									layers={children}
									dragId={dragId}
									scrollGesture={scrollGesture}
									{...rowProps}
								/>
							)}
						</GroupRow>
					);
				})}
			</View>
			{entries.length === 0 && <Text style={styles.empty}>No layers</Text>}
			{footer}
		</ScrollView>
	);
}

function GroupLayers({
	layers,
	dragId,
	scrollGesture,
	selectedIds,
	compact,
	rowActions,
	onMoveInGroup,
}: ReorderList & RowProps & { layers: Layer[] }) {
	const ids = useMemo(() => layers.map((layer) => layer.id), [layers]);
	const heights = useMemo(() => layers.map(() => ROW_HEIGHT), [layers]);
	const stack = useReorderStack({
		dragId,
		scrollGesture,
		ids,
		heights,
		onMove: onMoveInGroup,
	});
	return (
		<View style={[styles.groupLayers, { height: layers.length * ROW_HEIGHT }]}>
			{layers.map((layer, slot) => (
				<LayerRow
					key={layer.id}
					layer={layer}
					slot={slot}
					stack={stack}
					selected={selectedIds.has(layer.id)}
					compact={compact}
					{...rowActions}
				/>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	rows: { marginHorizontal: 8 },
	groupLayers: { marginLeft: 16 },
	// One line stays centered in the row. Wrapped lines use a normal line
	// height and grow the box, so they sit above Background.
	empty: {
		...typography.label,
		minHeight: ROW_HEIGHT,
		lineHeight: 18,
		paddingVertical: (ROW_HEIGHT - 18) / 2,
		paddingHorizontal: space.md,
		color: colors.textSecondary,
	},
});
