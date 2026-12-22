import Ionicons from "@expo/vector-icons/Ionicons";
import {
	createContext,
	type ReactNode,
	useContext,
	useRef,
	useState,
} from "react";
import {
	type AccessibilityActionEvent,
	type GestureResponderEvent,
	Platform,
	Pressable,
	StyleSheet,
	type TextInputInstance,
	View,
	type ViewStyle,
} from "react-native";
import {
	GestureDetector,
	type NativeGesture,
	usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import { IconButton } from "@/ui/controls/IconButton";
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
import { LayerThumbnail, layerLabel } from "./LayerThumbnail";

export const ROW_HEIGHT = compactControls ? 38 : 52;
const SETTLE = { duration: 160 };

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

// The handle's drag runs these on the UI thread. The panel lists the layers top
// first, one slot per row.

export function moveItem<T>(
	items: readonly T[],
	from: number,
	to: number,
): T[] {
	"worklet";
	const next = items.slice();
	const [item] = next.splice(from, 1);
	next.splice(to, 0, item);
	return next;
}

/**
 * Where a row dragged `dy` from `startSlot` is drawn, kept within the list
 * of `count` rows, and the slot it would drop into from there.
 */
export function dragRow(
	startSlot: number,
	dy: number,
	rowHeight: number,
	count: number,
): { top: number; slot: number } {
	"worklet";
	const top = Math.min(
		Math.max(startSlot * rowHeight + dy, 0),
		(count - 1) * rowHeight,
	);
	return { top, slot: Math.round(top / rowHeight) };
}

/**
 * The index in `document.layers` of the row at `slot`, of `count` rows: slot
 * 0 is the top layer.
 */
export function layerIndexForSlot(slot: number, count: number): number {
	"worklet";
	return count - 1 - slot;
}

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
	count,
	order,
	dragId,
	scrollGesture,
	selected,
	compact,
	onPress,
	selectsLocked,
	onMove,
	onRename,
	...actions
}: {
	layer: Layer;
	slot: number;
	count: number;
	order: SharedValue<string[]>;
	dragId: SharedValue<string | null>;
	scrollGesture: NativeGesture | null;
	selected: boolean;
	compact: boolean;
	onMove: (id: string, toIndex: number) => void;
} & LayerRowActions) {
	const { id, hidden, locked } = layer;
	const label = layerLabel(layer);
	const startSlot = useSharedValue(0);
	const dragTop = useSharedValue(0);
	const [hovered, setHovered] = useState(false);
	const [renaming, setRenaming] = useState(false);
	const inputRef = useRef<TextInputInstance>(null);

	// The scroll view waits for the handle, so dragging it never scrolls.
	const pan = usePanGesture({
		minDistance: 0,
		block: scrollGesture ?? undefined,
		onActivate: () => {
			if (dragId.value !== null) return;
			dragId.value = id;
			startSlot.value = order.value.indexOf(id);
			dragTop.value = startSlot.value * ROW_HEIGHT;
		},
		onUpdate: (event) => {
			if (dragId.value !== id) return;
			const next = dragRow(
				startSlot.value,
				event.translationY,
				ROW_HEIGHT,
				count,
			);
			dragTop.value = next.top;
			const current = order.value.indexOf(id);
			if (next.slot !== current) {
				order.value = moveItem(order.value, current, next.slot);
				scheduleOnRN(hapticTick);
			}
		},
		onFinalize: () => {
			if (dragId.value !== id) return;
			dragId.value = null;
			const end = order.value.indexOf(id);
			if (end !== startSlot.value) {
				scheduleOnRN(onMove, id, layerIndexForSlot(end, count));
			}
		},
	});

	const position = useAnimatedStyle(() => {
		const dragging = dragId.value === id;
		const index = order.value.indexOf(id);
		return {
			top: dragging
				? dragTop.value
				: withTiming((index === -1 ? slot : index) * ROW_HEIGHT, SETTLE),
			zIndex: dragging ? 1 : 0,
			backgroundColor: dragging
				? colors.surfacePressed
				: selected
					? colors.rowSelected
					: hovered
						? colors.hoverOverlay
						: "transparent",
			transform: [{ scale: withTiming(dragging ? 1.02 : 1, SETTLE) }],
		};
	}, [id, slot, selected, hovered]);

	const move = (event: AccessibilityActionEvent) => {
		const index = layerIndexForSlot(slot, count);
		onMove(
			id,
			event.nativeEvent.actionName === "moveUp" ? index + 1 : index - 1,
		);
	};

	return (
		<Animated.View
			style={[styles.row, styles.stackedRow, position]}
			onPointerEnter={(event) => {
				if (event.nativeEvent.pointerType === "mouse") setHovered(true);
			}}
			onPointerLeave={() => setHovered(false)}
		>
			<RowHovered.Provider value={hovered}>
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
					onMove={move}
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
			</RowHovered.Provider>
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

export function StaticLayerRow({
	layer,
	selected,
	compact,
	onPress,
	selectsLocked,
	onRename,
	...actions
}: {
	layer: Layer;
	selected: boolean;
	compact: boolean;
} & LayerRowActions) {
	const { id, hidden, locked } = layer;
	const label = layerLabel(layer);
	const [renaming, setRenaming] = useState(false);
	const inputRef = useRef<TextInputInstance>(null);
	return (
		<StaticRow selected={selected}>
			<RowBody
				id={id}
				label={label}
				hidden={hidden}
				locked={locked}
				disabled={
					hidden || (locked && !selectsLocked && layer.type !== "image")
				}
				selected={selected}
				compact={compact}
				onPress={(event) => onPress([id], event)}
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
		</StaticRow>
	);
}

export function StaticRow({
	selected,
	children,
}: {
	selected: boolean;
	children: ReactNode;
}) {
	const [hovered, setHovered] = useState(false);
	return (
		<View
			style={[
				styles.row,
				styles.staticRow,
				selected ? styles.rowSelected : hovered && styles.rowHovered,
			]}
			onPointerEnter={(event) => {
				if (event.nativeEvent.pointerType === "mouse") setHovered(true);
			}}
			onPointerLeave={() => setHovered(false)}
		>
			<RowHovered.Provider value={hovered}>{children}</RowHovered.Provider>
		</View>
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
	hidden,
	locked,
	disabled,
	selected,
	compact,
	onPress,
	onSetHidden,
	onSetLocked,
	onDelete,
	onMove,
	onRename,
	field,
	children,
}: {
	id: string;
	label: string;
	hidden: boolean;
	locked: boolean;
	disabled: boolean;
	selected: boolean;
	compact: boolean;
	onPress: (event: GestureResponderEvent) => void;
	onMove?: (event: AccessibilityActionEvent) => void;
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
					accessibilityLabel={label}
					accessibilityState={{ selected, disabled }}
					{...chosenOnWeb(selected)}
					accessibilityActions={
						onMove && onRename
							? MOVE_AND_RENAME_ACTIONS
							: onMove
								? MOVE_ACTIONS
								: onRename
									? RENAME_ACTIONS
									: undefined
					}
					onAccessibilityAction={(event) => {
						if (event.nativeEvent.actionName === "rename") onRename?.();
						else onMove?.(event);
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
					<IconButton
						icon={locked ? "lock-closed-outline" : "lock-open-outline"}
						label={locked ? `Unlock ${label}` : `Lock ${label}`}
						onPress={() => onSetLocked(id, !locked)}
					/>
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

const MOVE_ACTIONS = [
	{ name: "moveUp", label: "Move up" },
	{ name: "moveDown", label: "Move down" },
];

const RENAME_ACTIONS = [{ name: "rename", label: "Rename" }];

const MOVE_AND_RENAME_ACTIONS = [...MOVE_ACTIONS, ...RENAME_ACTIONS];

const handleCursor =
	Platform.OS === "web" ? ({ cursor: "grab" } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
	row: {
		height: ROW_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		marginHorizontal: 8,
		paddingLeft: compactControls ? 8 : 12,
		borderRadius: radii.small,
	},
	staticRow: {
		paddingRight: compactControls ? 8 : 12,
	},
	stackedRow: {
		position: "absolute",
		left: 0,
		right: 0,
	},
	// The draggable row animates its fills in its `position` style.
	rowSelected: {
		backgroundColor: colors.rowSelected,
	},
	rowHovered: {
		backgroundColor: colors.hoverOverlay,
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
