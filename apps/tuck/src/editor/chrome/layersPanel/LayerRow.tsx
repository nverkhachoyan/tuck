import Ionicons from "@expo/vector-icons/Ionicons";
import {
	createContext,
	type ReactNode,
	useContext,
	useRef,
	useState,
} from "react";
import {
	type GestureResponderEvent,
	Platform,
	Pressable,
	StyleSheet,
	type TextInputInstance,
	View,
	type ViewStyle,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { ICON_BUTTON_HIT_SLOP, IconButton } from "@/ui/controls/IconButton";
import { NameField } from "@/ui/controls/NameField";
import { chosenOnWeb } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	typography,
	webTransition,
} from "@/ui/theme";
import type { Layer } from "../../layers/layer";
import { LAYER_NAME_MAX_LENGTH, layerName } from "../../layers/layerEdits";
import { QueuedPress } from "../QueuedPress";
import { LayerThumbnail, layerLabel } from "./LayerThumbnail";
import { type Reorder, type ReorderStack, useReorder } from "./reorderStack";

export const ROW_HEIGHT = compactControls ? 38 : 52;

// Where a mouse can hover, a row's buttons wait for it, leaving their room to
// the name. On a touch wide inspector, Eye and Lock stay subtly visible while
// Delete waits for selection to avoid accidental taps. It keeps its room, or it
// would open under a finger on Lock, whose press focuses the row.
const REVEAL_ON_HOVER =
	Platform.OS === "web" &&
	typeof matchMedia === "function" &&
	matchMedia("(hover: hover)").matches;

export type RowActionState = "shown" | "subtle" | "reserved" | "quiet";

export function rowActionVisibility({
	revealOnHover,
	compact,
	selected,
	hovered,
	focused,
	hidden,
	locked,
}: {
	revealOnHover: boolean;
	compact: boolean;
	selected: boolean;
	hovered: boolean;
	focused: boolean;
	hidden: boolean;
	locked: boolean;
}): {
	eye: RowActionState;
	lock: RowActionState;
	delete: RowActionState;
} {
	if (revealOnHover) {
		if (focused || hovered) {
			return { eye: "shown", lock: "shown", delete: "shown" };
		}
		// The buttons are right-aligned, so one opening to the right of a shown
		// button would push it from under the pointer: it holds its room instead.
		return {
			eye: hidden ? "shown" : "quiet",
			lock: locked ? "shown" : hidden ? "reserved" : "quiet",
			delete: hidden || locked ? "reserved" : "quiet",
		};
	}
	if (!compact || selected || focused) {
		return { eye: "shown", lock: "shown", delete: "shown" };
	}
	return {
		eye: hidden ? "shown" : "subtle",
		lock: locked ? "shown" : "subtle",
		delete: "reserved",
	};
}

const RowHovered = createContext(false);

export type LayerRowActions = {
	onPress: (ids: readonly string[], event: GestureResponderEvent) => void;
	// Where Properties can show a locked layer.
	selectsLocked: boolean;
	onSetHidden: (id: string, hidden: boolean) => void;
	onSetLocked: (id: string, locked: boolean) => void;
	onDelete: (id: string) => void;
	onRename?: (id: string, name: string) => void;
};

export function LayerRow({
	layer,
	slot,
	stack,
	selected,
	compact,
	onPress,
	selectsLocked,
	onRename,
	...actions
}: {
	layer: Layer;
	slot: number;
	stack: ReorderStack;
	selected: boolean;
	compact: boolean;
} & LayerRowActions) {
	const { id, hidden, locked } = layer;
	const label = layerLabel(layer);
	const reorder = useReorder(id, slot, stack);
	const [renaming, setRenaming] = useState(false);
	const inputRef = useRef<TextInputInstance>(null);
	return (
		<Animated.View style={reorder.style}>
			<Row
				reorder={reorder}
				label={label}
				selected={selected}
				compact={compact}
			>
				<RowBody
					id={id}
					label={label}
					hidden={hidden}
					locked={locked}
					// Locked images stay selectable on phones so Frame, Cut, and Adjust work on the base photo.
					disabled={
						hidden || (locked && !selectsLocked && layer.type !== "image")
					}
					selected={selected}
					compact={compact}
					onPress={(event) => onPress([id], event)}
					onMoveUp={reorder.onMoveUp}
					onMoveDown={reorder.onMoveDown}
					onRename={onRename ? () => setRenaming(true) : undefined}
					field={
						renaming &&
						onRename && (
							<View style={styles.renameRow}>
								<LayerThumbnail key={layer.type} layer={layer} />
								<NameField
									inputRef={inputRef}
									label={label}
									accessibilityLabel={`Layer name, ${label}`}
									maxLength={LAYER_NAME_MAX_LENGTH}
									normalize={layerName}
									autoFocus
									style={styles.nameField}
									onRename={(name) => onRename(id, name)}
									onDone={() => setRenaming(false)}
								/>
							</View>
						)
					}
					{...actions}
				>
					<LayerRowContent layer={layer} label={label} />
				</RowBody>
			</Row>
		</Animated.View>
	);
}

/** A layer's or a group's own row, with the handle that drags its block. */
export function Row({
	reorder: { id, dragId, pan },
	label,
	selected,
	partlySelected = false,
	compact,
	children,
}: {
	reorder: Reorder;
	label: string;
	selected: boolean;
	// Some of what's inside the row is selected, and no row of its own shows it.
	partlySelected?: boolean;
	compact: boolean;
	children: ReactNode;
}) {
	const [hovered, setHovered] = useState(false);
	// The dragged block has a fill of its own.
	const fill = useAnimatedStyle(
		() => ({
			backgroundColor:
				dragId.value === id
					? "transparent"
					: selected
						? colors.rowSelected
						: partlySelected || hovered
							? colors.hoverOverlay
							: "transparent",
		}),
		[id, selected, partlySelected, hovered],
	);
	return (
		<Animated.View
			style={[styles.row, fill]}
			onPointerEnter={(event) => {
				if (event.nativeEvent.pointerType === "mouse") setHovered(true);
			}}
			onPointerLeave={() => setHovered(false)}
		>
			<RowHovered.Provider value={hovered}>{children}</RowHovered.Provider>
			<GestureDetector gesture={pan}>
				<View
					style={[
						styles.trailing,
						compact && styles.compactTrailing,
						handleCursor,
					]}
					accessibilityLabel={`Reorder ${label}`}
				>
					<Ionicons
						name="reorder-three-outline"
						size={compactControls ? 18 : 24}
						color={colors.textSecondary}
					/>
				</View>
			</GestureDetector>
		</Animated.View>
	);
}

function LayerRowContent({ layer, label }: { layer: Layer; label: string }) {
	return (
		<>
			<LayerThumbnail key={layer.type} layer={layer} />
			<Text style={styles.label} numberOfLines={1}>
				{label}
			</Text>
		</>
	);
}

export function RowBody({
	id,
	label,
	accessibilityLabel = label,
	hidden,
	locked,
	disabled,
	selected,
	compact,
	onPress,
	onSetHidden,
	onSetLocked,
	onDelete,
	onMoveUp,
	onMoveDown,
	onRename,
	field,
	children,
}: {
	id: string;
	label: string;
	// The row's own, where it says more than the name its buttons go by.
	accessibilityLabel?: string;
	hidden: boolean;
	locked: boolean;
	disabled: boolean;
	selected: boolean;
	compact: boolean;
	onPress: (event: GestureResponderEvent) => void;
	// Left out at the top and the bottom of what the row moves within.
	onMoveUp?: () => void;
	onMoveDown?: () => void;
	onRename?: () => void;
	// Shown in place of the row's button, which a click inside would press.
	field?: ReactNode;
	children: ReactNode;
} & Omit<LayerRowActions, "onPress" | "selectsLocked" | "onRename">) {
	const hovered = useContext(RowHovered);
	const [focused, setFocused] = useState(false);
	const focus = {
		onFocus: () => setFocused(true),
		onBlur: () => setFocused(false),
	};
	const visibility = rowActionVisibility({
		revealOnHover: REVEAL_ON_HOVER,
		compact,
		selected,
		hovered,
		focused,
		hidden,
		locked,
	});
	const button = (state: RowActionState) => [
		compact ? styles.compactAction : styles.action,
		webTransition,
		state === "subtle" && styles.subtle,
		state === "reserved" && styles.reserved,
		state === "quiet" && styles.quiet,
	];
	return (
		<>
			{field ? (
				<View style={styles.field}>{field}</View>
			) : (
				<Pressable
					style={[styles.main, hidden && styles.dimmed]}
					disabled={disabled}
					onPress={(event) => {
						const { detail } = event.nativeEvent as unknown as MouseEvent;
						if (onRename && detail === 2) onRename();
						else onPress(event);
					}}
					onLongPress={onRename}
					{...focus}
					accessibilityRole="button"
					accessibilityLabel={accessibilityLabel}
					accessibilityState={{ selected, disabled }}
					{...chosenOnWeb(selected)}
					accessibilityActions={[
						...(onMoveUp ? [{ name: "moveUp", label: "Move up" }] : []),
						...(onMoveDown ? [{ name: "moveDown", label: "Move down" }] : []),
						...(onRename ? [{ name: "rename", label: "Rename" }] : []),
					]}
					onAccessibilityAction={({ nativeEvent: { actionName } }) => {
						if (actionName === "moveUp") onMoveUp?.();
						else if (actionName === "moveDown") onMoveDown?.();
						else onRename?.();
					}}
				>
					{children}
				</Pressable>
			)}
			<View
				style={styles.actions}
				// React Native Web passes focus events through; native has no focus.
				{...(focus as object)}
			>
				<View style={button(visibility.eye)}>
					<IconButton
						icon={hidden ? "eye-off-outline" : "eye-outline"}
						label={hidden ? `Show ${label}` : `Hide ${label}`}
						onPress={() => onSetHidden(id, !hidden)}
					/>
				</View>
				<View style={button(visibility.lock)}>
					{/* Locked first, a layer would refuse a drag that ended before. */}
					<QueuedPress
						hitSlop={ICON_BUTTON_HIT_SLOP}
						onPress={() => onSetLocked(id, !locked)}
					>
						{(press) => (
							<IconButton
								icon={locked ? "lock-closed-outline" : "lock-open-outline"}
								label={locked ? `Unlock ${label}` : `Lock ${label}`}
								onPress={press}
							/>
						)}
					</QueuedPress>
				</View>
				<View style={button(visibility.delete)}>
					<IconButton
						icon="trash-outline"
						label={`Delete ${label}`}
						onPress={() => onDelete(id)}
					/>
				</View>
			</View>
		</>
	);
}

const handleCursor =
	Platform.OS === "web" ? ({ cursor: "grab" } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
	row: {
		height: ROW_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		paddingLeft: compactControls ? 8 : 12,
		borderRadius: radii.small,
	},
	main: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		gap: compactControls ? 8 : 12,
		alignSelf: "stretch",
		userSelect: "none",
	},
	field: {
		flex: 1,
		alignSelf: "stretch",
		justifyContent: "center",
	},
	renameRow: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		gap: compactControls ? 8 : 12,
	},
	nameField: {
		...(compactControls ? typography.label : typography.body),
		flex: 1,
		height: compactControls ? 28 : 34,
	},
	dimmed: {
		opacity: 0.4,
	},
	label: {
		...(compactControls ? typography.label : typography.body),
		flex: 1,
		color: colors.textPrimary,
	},
	actions: {
		flexDirection: "row",
	},
	action: {
		marginLeft: 22,
	},
	compactAction: {
		marginLeft: compactControls ? 10 : 14,
	},
	subtle: {
		opacity: 0.45,
	},
	// A touch or pen arrives without hovering first, and mustn't press it unseen.
	reserved: {
		opacity: 0,
		pointerEvents: "none",
	},
	// Still there for the keyboard to reach, which shows it.
	quiet: {
		width: 0,
		marginLeft: 0,
		opacity: 0,
		overflow: "hidden",
	},
	trailing: {
		width: 60,
		alignSelf: "stretch",
		alignItems: "center",
		justifyContent: "center",
	},
	compactTrailing: {
		width: compactControls ? 32 : 44,
	},
});
