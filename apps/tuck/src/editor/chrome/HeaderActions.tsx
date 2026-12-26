import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps, ReactNode } from "react";
import {
	Platform,
	Pressable,
	type StyleProp,
	StyleSheet,
	type TextStyle,
	View,
	type ViewStyle,
} from "react-native";
import { GestureDetector, useTapGesture } from "react-native-gesture-handler";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Highlight } from "@/ui/controls/Highlight";
import { ICON_BUTTON_HIT_SLOP, IconButton } from "@/ui/controls/IconButton";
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
import { INSPECTOR_KEY, LAYERS_KEY } from "../shortcuts";

const MAX_PRESS_MS = 60_000;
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

export type InspectorToggle = {
	open: boolean;
	count?: number;
	showBadge?: boolean;
	onToggle: () => void;
};

/**
 * The header's actions: undo and redo, optional wide Inspector toggle,
 * and Export. `compact` keeps the wide header's icon-only Export button.
 */
export function HeaderActions({
	compact = false,
	canvasTouched,
	canUndo,
	canRedo,
	onUndo,
	onRedo,
	inspector,
	onExport,
}: {
	compact?: boolean;
	// Undo and Redo ignore a press while a finger is on the canvas.
	canvasTouched: SharedValue<boolean>;
	canUndo: boolean;
	canRedo: boolean;
	onUndo: () => void;
	onRedo: () => void;
	inspector?: InspectorToggle;
	onExport?: () => void;
}) {
	return (
		<View style={[styles.actions, compact && styles.compactActions]}>
			<HistoryButton
				icon="arrow-undo-outline"
				label="Undo"
				shortcut="mod+Z"
				disabled={!canUndo}
				canvasTouched={canvasTouched}
				onPress={onUndo}
			/>
			<HistoryButton
				icon="arrow-redo-outline"
				label="Redo"
				shortcut="mod+shift+Z"
				disabled={!canRedo}
				canvasTouched={canvasTouched}
				onPress={onRedo}
			/>
			{inspector && (
				<>
					<View style={styles.divider} />
					<InspectorButton {...inspector} />
				</>
			)}
			{onExport && (
				<View style={compact ? styles.compactExport : styles.export}>
					<ExportButton compact={compact} onPress={onExport} />
				</View>
			)}
		</View>
	);
}

type HistoryButtonProps = Omit<ComponentProps<typeof IconButton>, "onPress"> & {
	canvasTouched: SharedValue<boolean>;
	onPress: () => void;
};

/**
 * React Native delivers touches in batches, and one can reach JavaScript before
 * a stroke lifted earlier. The tap comes from the UI thread instead, as strokes
 * and drags do, so it acts after those before it and before those after it. A
 * dimmed button takes it too: what it undoes may still be on its way.
 */
function QueuedHistoryButton({
	canvasTouched,
	onPress,
	...button
}: HistoryButtonProps) {
	const ignored = useSharedValue(false);
	const tap = useTapGesture({
		hitSlop: ICON_BUTTON_HIT_SLOP,
		maxDuration: MAX_PRESS_MS,
		shouldCancelWhenOutside: true,
		onBegin: () => {
			ignored.value = canvasTouched.value;
		},
		onDeactivate: (event) => {
			if (!event.canceled && !ignored.value) scheduleOnRN(onPress);
		},
	});
	return (
		<GestureDetector gesture={tap}>
			<IconButton
				{...button}
				onPress={(event) => {
					// A screen reader or a keyboard presses without a touch.
					if (!("touches" in event.nativeEvent)) onPress();
				}}
			/>
		</GestureDetector>
	);
}

function HistoryButton(props: HistoryButtonProps): ReactNode {
	if (Platform.OS !== "web") return <QueuedHistoryButton {...props} />;
	const { canvasTouched: _, ...button } = props;
	return <IconButton {...button} />;
}

/**
 * Borderless wide header toggle for the right Inspector, with a subtle
 * selected highlight when open and a solid-ink layer count badge when collapsed
 * or on narrow tablet widths (744–1023 pt).
 */
function InspectorButton({
	open,
	count,
	showBadge,
	onToggle,
}: InspectorToggle) {
	const tip = open ? "Hide inspector" : "Show inspector";
	const { anchor, tooltip } = useTooltip(tip, INSPECTOR_KEY);
	const label =
		showBadge && count !== undefined ? `${tip}, ${count} layers` : tip;
	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={4}
				onPress={onToggle}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ selected: open, expanded: open }}
				aria-expanded={open}
				{...chosenOnWeb(open)}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.layersHalo,
						styles.headerHalo,
						webTransition,
						hovered && styles.layersHovered,
						pressed && styles.layersPressed,
					];
				}}
			>
				{open && <Highlight style={styles.layersSelected} />}
				<MaterialCommunityIcons
					name="dock-right"
					size={LAYERS_ICON_SIZE}
					color={colors.textPrimary}
				/>
				{showBadge && count !== undefined && (
					<CountBadge count={count} style={open && styles.badgeOnSelected} />
				)}
			</Pressable>
			{tooltip}
		</>
	);
}

/**
 * Layers toggle with a solid-ink count badge (preserving the One Marker Rule):
 * - `"dock"`: compact footer toggle in active tools / layer selection (< 744 pt).
 * - `"tile"`: 48 pt captioned thumb-arc tile in the idle phone dock (< 744 pt).
 */
export function LayersButton({
	open,
	count,
	disabled = false,
	variant = "dock",
	onToggle,
}: LayersToggle & { variant?: "dock" | "tile" }) {
	const { anchor, tooltip } = useTooltip("Layers", LAYERS_KEY);
	const selected = open && !disabled;
	const iconColor = disabled ? colors.textTertiary : colors.textPrimary;
	const label = count !== undefined ? `Layers, ${count}` : "Layers";
	const badge = count !== undefined && (
		<CountBadge
			count={count}
			style={[
				variant === "tile" && styles.tileBadge,
				selected && styles.badgeOnSelected,
				disabled && styles.badgeDisabled,
			]}
		/>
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
				hitSlop={6}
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

function CountBadge({
	count,
	style,
}: {
	count: number;
	style: StyleProp<ViewStyle>;
}) {
	return (
		<View pointerEvents="none" style={[styles.badge, style]}>
			{/* The badge can't grow over its icon, and the button's label says the
			count. A cap of 1 isn't enough: Android still scales the line height. */}
			<Text allowFontScaling={false} style={styles.badgeText}>
				{count > 99 ? "99+" : count}
			</Text>
		</View>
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
		gap: space.md,
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		height: 18,
		backgroundColor: colors.borderStrong,
	},
	layersHalo: {
		width: LAYERS_HALO,
		height: LAYERS_HALO,
		borderRadius: LAYERS_HALO / 2,
		alignItems: "center",
		justifyContent: "center",
	},
	headerHalo: {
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
		marginLeft: space.xxs,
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
