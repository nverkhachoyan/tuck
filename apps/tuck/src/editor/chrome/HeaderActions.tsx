import Ionicons from "@expo/vector-icons/Ionicons";
import {
	Platform,
	Pressable,
	StyleSheet,
	type TextStyle,
	View,
} from "react-native";
import { Highlight } from "@/ui/controls/Highlight";
import { IconButton } from "@/ui/controls/IconButton";
import { chosenOnWeb, interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { LAYERS_KEY } from "../shortcuts";

const LAYERS_ICON_SIZE = 22;
const LAYERS_HALO = 36;
const LAYERS_HALO_INSET = (LAYERS_HALO - LAYERS_ICON_SIZE) / 2;
const unwrapped =
	Platform.OS === "web"
		? ({ whiteSpace: "nowrap" } as unknown as TextStyle)
		: null;

export type LayersToggle = {
	open: boolean;
	count?: number;
	disabled?: boolean;
	onToggle: () => void;
};

/**
 * The header's actions: optional layers toggle, undo and redo, optional
 * keyboard shortcuts help, and Export. `compact` tightens spacing for the wide
 * header and keeps its icon-only Export button.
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
	layers?: LayersToggle;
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
				<LayersButton
					open={layers.open}
					count={layers.count}
					disabled={layers.disabled}
					onToggle={layers.onToggle}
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
					<ExportButton compact={compact} onPress={onExport} />
				</View>
			)}
		</View>
	);
}

/**
 * Layers toggle with a solid-ink count badge (preserving the One Marker Rule):
 * - `"header"`: 900–1023 pt sidebar toggle in `HeaderActions`.
 * - `"dock"`: compact footer toggle in active tools / layer selection (< 900 pt).
 * - `"tile"`: 48 pt captioned thumb-arc tile in the idle phone dock (< 900 pt).
 */
export function LayersButton({
	open,
	count,
	disabled = false,
	variant = "header",
	onToggle,
}: LayersToggle & { variant?: "header" | "dock" | "tile" }) {
	const { anchor, tooltip } = useTooltip("Layers", LAYERS_KEY);
	const selected = open && !disabled;
	const iconColor = disabled ? colors.textTertiary : colors.textPrimary;
	const label = count !== undefined ? `Layers, ${count}` : "Layers";
	const badge = count !== undefined && (
		<View
			pointerEvents="none"
			style={[
				styles.badge,
				variant === "tile" && styles.tileBadge,
				selected && styles.badgeOnSelected,
				disabled && styles.badgeDisabled,
			]}
		>
			<Text style={styles.badgeText}>{count > 99 ? "99+" : count}</Text>
		</View>
	);

	if (variant === "tile") {
		return (
			<>
				<Pressable
					{...anchor}
					hitSlop={8}
					disabled={disabled}
					onPress={onToggle}
					accessibilityRole="button"
					accessibilityLabel={label}
					accessibilityState={{ disabled, selected }}
					{...chosenOnWeb(selected)}
					style={[styles.tileContainer, disabled && styles.tileDisabled]}
				>
					{(state) => {
						const { pressed, hovered } = interaction(state);
						return (
							<>
								<View
									style={[
										styles.tileBox,
										webTransition,
										!selected && hovered && !disabled && styles.layersHovered,
										pressed && styles.layersPressed,
									]}
								>
									{selected && <Highlight style={styles.tileSelected} />}
									<Ionicons name="layers-outline" size={24} color={iconColor} />
									{badge}
								</View>
								<Text numberOfLines={1} style={[styles.tileLabel, unwrapped]}>
									Layers
								</Text>
							</>
						);
					}}
				</Pressable>
				{tooltip}
			</>
		);
	}

	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={variant === "dock" ? 6 : 4}
				disabled={disabled}
				onPress={onToggle}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ disabled, selected }}
				{...chosenOnWeb(selected)}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.layersHalo,
						variant === "header" && styles.layersHeaderHalo,
						webTransition,
						hovered && !disabled && styles.layersHovered,
						pressed && styles.layersPressed,
					];
				}}
			>
				{selected && <Highlight style={styles.layersSelected} />}
				<Ionicons
					name="layers-outline"
					size={LAYERS_ICON_SIZE}
					color={iconColor}
				/>
				{badge}
			</Pressable>
			{tooltip}
		</>
	);
}

function ExportButton({
	compact,
	onPress,
}: {
	compact: boolean;
	onPress: () => void;
}) {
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
						compact ? styles.exportIconBtn : styles.exportPill,
						webTransition,
						hovered && styles.exportBtnHovered,
						pressed && styles.exportBtnPressed,
					];
				}}
			>
				{compact ? (
					<Ionicons
						name="share-outline"
						size={18}
						color={colors.onPrimary}
						style={styles.exportIcon}
					/>
				) : (
					<Text style={styles.exportLabel} numberOfLines={1}>
						Export
					</Text>
				)}
			</Pressable>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	actions: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.md,
	},
	compactActions: {
		gap: space.xxs,
	},
	layersHalo: {
		width: LAYERS_HALO,
		height: LAYERS_HALO,
		borderRadius: LAYERS_HALO / 2,
		alignItems: "center",
		justifyContent: "center",
	},
	layersHeaderHalo: {
		margin: -LAYERS_HALO_INSET,
	},
	layersSelected: {
		borderRadius: LAYERS_HALO / 2,
	},
	tileContainer: {
		minWidth: 56,
		alignItems: "center",
		gap: 6,
	},
	tileDisabled: {
		opacity: 0.4,
	},
	tileBox: {
		width: 48,
		height: 48,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	tileSelected: {
		borderRadius: radii.small,
	},
	tileBadge: {
		top: 3,
		right: 3,
	},
	tileLabel: {
		...typography.caption,
		letterSpacing: 0.1,
		color: colors.textPrimary,
		textAlign: "center",
		paddingHorizontal: 6,
	},
	layersHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	layersPressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.92 }],
	},
	badge: {
		position: "absolute",
		top: 1,
		right: 0,
		minWidth: 16,
		height: 16,
		paddingHorizontal: space.xxs,
		borderRadius: 8,
		borderWidth: 1.5,
		borderColor: colors.background,
		backgroundColor: colors.primary,
		alignItems: "center",
		justifyContent: "center",
	},
	badgeOnSelected: {
		borderColor: colors.selectedFill,
	},
	badgeDisabled: {
		backgroundColor: colors.textTertiary,
	},
	badgeText: {
		...typography.numeralSmall,
		color: colors.onPrimary,
		lineHeight: 12,
	},
	export: {
		marginLeft: space.xxs,
	},
	compactExport: {
		marginLeft: space.xs,
	},
	exportIconBtn: {
		width: compactControls ? 32 : 36,
		height: compactControls ? 30 : 34,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.primary,
	},
	exportPill: {
		height: 34,
		paddingHorizontal: space.sm,
		borderRadius: 17,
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
	exportLabel: {
		...typography.labelStrong,
		color: colors.onPrimary,
	},
});
