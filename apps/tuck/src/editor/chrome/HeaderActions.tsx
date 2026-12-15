import { StyleSheet, View } from "react-native";
import { Button } from "@/ui/controls/Button";
import { IconButton } from "@/ui/controls/IconButton";
import { space } from "@/ui/theme";
import { LAYERS_KEY } from "../shortcuts";

/**
 * The header's actions: optional layers toggle, undo and redo, optional
 * keyboard shortcuts help, and Export. `compact` tightens spacing for the wide
 * header.
 */
export function HeaderActions({
	compact = false,
	layers,
	canUndo,
	canRedo,
	onUndo,
	onRedo,
	onShortcuts,
	onExport,
}: {
	compact?: boolean;
	layers?: { open: boolean; onToggle: () => void };
	canUndo: boolean;
	canRedo: boolean;
	onUndo: () => void;
	onRedo: () => void;
	onShortcuts?: () => void;
	onExport?: () => void;
}) {
	return (
		<View style={[styles.actions, compact && styles.compactActions]}>
			{layers && (
				<IconButton
					icon="layers-outline"
					label="Layers"
					shortcut={LAYERS_KEY}
					selected={layers.open}
					onPress={layers.onToggle}
				/>
			)}
			<IconButton
				icon="arrow-undo-outline"
				label="Undo"
				shortcut="mod+Z"
				disabled={!canUndo}
				onPress={onUndo}
			/>
			<IconButton
				icon="arrow-redo-outline"
				label="Redo"
				shortcut="mod+shift+Z"
				disabled={!canRedo}
				onPress={onRedo}
			/>
			{onShortcuts && (
				<IconButton
					icon="help-circle-outline"
					label="Keyboard shortcuts"
					shortcut="?"
					onPress={onShortcuts}
				/>
			)}
			{onExport && (
				<View style={compact ? styles.compactExport : styles.export}>
					<Button
						label="Export"
						icon="share-outline"
						variant="primary"
						size="small"
						shortcut="mod+E"
						onPress={onExport}
					/>
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	actions: {
		flexDirection: "row",
		alignItems: "center",
		gap: 14,
	},
	compactActions: {
		gap: space.xxs,
	},
	export: {
		marginLeft: 6,
	},
	compactExport: {
		marginLeft: space.xs,
	},
});
