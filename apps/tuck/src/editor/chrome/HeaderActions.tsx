import { StyleSheet, View } from "react-native";
import { Button } from "@/ui/controls/Button";
import { IconButton } from "@/ui/controls/IconButton";
import { space } from "@/ui/theme";
import { LAYERS_KEY } from "../shortcuts";

/**
 * The header's actions: the layers toggle where the layers don't always
 * show, undo and redo, keyboard shortcuts help, and Export. A wide window
 * sets them closer, as its header holds more.
 */
export function HeaderActions({
	wide,
	layers,
	canUndo,
	canRedo,
	onUndo,
	onRedo,
	onShortcuts,
	onExport,
}: {
	wide: boolean;
	layers?: { open: boolean; onToggle: () => void };
	canUndo: boolean;
	canRedo: boolean;
	onUndo: () => void;
	onRedo: () => void;
	onShortcuts?: () => void;
	onExport?: () => void;
}) {
	return (
		<View style={[styles.actions, wide && styles.wideActions]}>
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
				<View style={wide ? styles.wideExport : styles.export}>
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
	wideActions: {
		gap: space.xxs,
	},
	export: {
		marginLeft: 6,
	},
	wideExport: {
		marginLeft: space.xs,
	},
});
