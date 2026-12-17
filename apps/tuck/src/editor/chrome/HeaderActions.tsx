import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import {
	colors,
	compactControls,
	radii,
	space,
	webTransition,
} from "@/ui/theme";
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
					<ExportButton onPress={onExport} />
				</View>
			)}
		</View>
	);
}

function ExportButton({ onPress }: { onPress: () => void }) {
	const { anchor, tooltip } = useTooltip("Export", "mod+E");
	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={6}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel="Export"
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.exportBtn,
						webTransition,
						hovered && styles.exportBtnHovered,
						pressed && styles.exportBtnPressed,
					];
				}}
			>
				<Ionicons
					name="share-outline"
					size={18}
					color={colors.onPrimary}
					style={styles.exportIcon}
				/>
			</Pressable>
			{tooltip}
		</>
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
	exportBtn: {
		width: compactControls ? 32 : 36,
		height: compactControls ? 30 : 34,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.primary,
	},
	exportBtnHovered: {
		backgroundColor: colors.primaryHover,
	},
	exportBtnPressed: {
		backgroundColor: colors.primaryPressed,
		transform: [{ scale: 0.96 }],
	},
	exportIcon: {
		marginTop: -1,
	},
});
