import { type ReactNode, useMemo, useRef, useState } from "react";
import {
	type ScrollViewInstance,
	type StyleProp,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import { useScrollFocusedIntoView } from "@/ui/useKeyboardOverlap";
import type { LayerGroup } from "../../document/document";
import type { Layer } from "../../layers/layer";
import { GroupRow } from "./GroupRow";
import { type LayerRowActions, StaticLayerRow } from "./LayerRow";
import { layerListEntries } from "./layerListEntries";

export function GroupedLayerList({
	layers,
	groups,
	selectedLayerIds,
	compact,
	keyboardOverlap,
	rowActions,
	onSetGroupHidden,
	onSetGroupLocked,
	onDeleteGroup,
	onRenameGroup,
	contentContainerStyle,
	footer,
}: {
	layers: Layer[];
	groups: LayerGroup[];
	selectedLayerIds: readonly string[];
	compact: boolean;
	keyboardOverlap: number;
	rowActions: LayerRowActions;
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
	return (
		<ScrollView
			ref={scrollRef}
			onScroll={scrollFocus.onScroll}
			scrollEventThrottle={16}
			onLayout={scrollFocus.onLayout}
			contentContainerStyle={contentContainerStyle}
		>
			<View ref={contentRef}>
				{entries.map((entry) => {
					if (entry.type === "layer") {
						const { layer } = entry;
						return (
							<StaticLayerRow
								key={layer.id}
								layer={layer}
								selected={selectedIds.has(layer.id)}
								compact={compact}
								{...rowActions}
							/>
						);
					}
					const { group, layers: children } = entry;
					const isExpanded = expanded.has(group.id);
					return (
						<View key={group.id}>
							<GroupRow
								group={group}
								layers={children}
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
							/>
							{isExpanded &&
								children.map((child) => (
									<View key={child.id} style={styles.groupChild}>
										<StaticLayerRow
											layer={child}
											selected={selectedIds.has(child.id)}
											compact={compact}
											{...rowActions}
										/>
									</View>
								))}
						</View>
					);
				})}
			</View>
			{footer}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	groupChild: { marginLeft: 16 },
});
