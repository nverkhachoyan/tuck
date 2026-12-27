import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useCallback, useRef, useState } from "react";
import {
	type GestureResponderEvent,
	Pressable,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import { Surface } from "@/ui/controls/Surface";
import { interaction } from "@/ui/interaction";
import { Popover } from "@/ui/overlays/Popover";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import {
	BAR_ITEM_SLOP,
	BarChip,
	BarGroup,
	BarSections,
	BarButton as HeaderButton,
} from "../controls/BarControls";
import type { LayerAction } from "../controls/toolList";
import type { ArrangeMove } from "../layers/layerEdits";
import type { Alignment, DistributeAxis } from "../layers/layerLayout";
import { QueuedPress } from "./QueuedPress";
import {
	type SelectionSheet,
	type SelectionSheetContentProps,
	SelectionSheets,
	SheetRow,
} from "./SelectionSheets";
import { TidyControls, type TidyControlsProps } from "./TidyControls";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

// Below this width, `Edit` drops its text label so the strip still clears
// `Original` at 1.35× text scale without clipping.
const EDIT_LABEL_MIN_WIDTH = 360;
const STRIP_SLOP = { top: 6, bottom: 6, left: 5, right: 5 };

type StripActions = {
	canMoveForward: boolean;
	canMoveBackward: boolean;
	onEdit?: () => void;
	onFillSlot?: () => void;
	onReplaceImage?: () => void;
	onArrange: (move: ArrangeMove) => void;
	onDuplicate: () => void;
	onDelete: () => void;
};

// `forward` moves need a layer above.
const ARRANGE_MOVES: readonly {
	move: ArrangeMove;
	label: string;
	icon: IconName;
	shortcut?: string;
	forward: boolean;
}[] = [
	{
		move: "front",
		label: "To front",
		icon: "arrange-bring-to-front",
		forward: true,
	},
	{
		move: "forward",
		label: "Forward",
		icon: "arrange-bring-forward",
		shortcut: "mod+]",
		forward: true,
	},
	{
		move: "backward",
		label: "Backward",
		icon: "arrange-send-backward",
		shortcut: "mod+[",
		forward: false,
	},
	{
		move: "back",
		label: "To back",
		icon: "arrange-send-to-back",
		forward: false,
	},
];

type AlignItem = { label: string; icon: IconName } & (
	| { alignment: Alignment }
	| { axis: DistributeAxis }
);

// Columns of two, so the horizontal and vertical rows line up.
const ALIGN_COLUMNS: readonly (readonly [AlignItem, AlignItem])[] = [
	[
		{ alignment: "left", label: "Left", icon: "align-horizontal-left" },
		{ alignment: "top", label: "Top", icon: "align-vertical-top" },
	],
	[
		{ alignment: "center", label: "Center", icon: "align-horizontal-center" },
		{ alignment: "middle", label: "Middle", icon: "align-vertical-center" },
	],
	[
		{ alignment: "right", label: "Right", icon: "align-horizontal-right" },
		{ alignment: "bottom", label: "Bottom", icon: "align-vertical-bottom" },
	],
	[
		{
			axis: "horizontal",
			label: "Distribute horizontally",
			icon: "distribute-horizontal-center",
		},
		{
			axis: "vertical",
			label: "Distribute vertically",
			icon: "distribute-vertical-center",
		},
	],
];

export function AlignRow({
	onAlign,
	onDistribute,
}: {
	onAlign: (alignment: Alignment) => void;
	onDistribute: ((axis: DistributeAxis) => void) | undefined;
}) {
	return (
		<View style={styles.alignRow}>
			{[0, 1].flatMap((row) =>
				ALIGN_COLUMNS.map((column) => {
					const item = column[row];
					return (
						<HeaderButton
							key={item.label}
							icon={item.icon}
							label={
								"axis" in item
									? item.label
									: `Align ${item.label.toLowerCase()}`
							}
							iconOnly
							{...alignPress(item, onAlign, onDistribute)}
						/>
					);
				}),
			)}
		</View>
	);
}

function alignPress(
	item: AlignItem,
	onAlign: (alignment: Alignment) => void,
	onDistribute: ((axis: DistributeAxis) => void) | undefined,
) {
	return "axis" in item
		? { disabled: !onDistribute, onPress: () => onDistribute?.(item.axis) }
		: { disabled: false, onPress: () => onAlign(item.alignment) };
}

/**
 * Dock-anchored selection strip for phone layouts (`< 744 pt`). Secondary
 * actions open via `Popover` (`Arrange`) or `SelectionSheets` (`Style`, `More`);
 * wide windows use `SelectionBarItems`.
 */
export function SelectionBar({
	selectionKey,
	canMoveForward,
	canMoveBackward,
	onEdit,
	onFillSlot,
	onArrange,
	onDuplicate,
	onDelete,
	...sheetProps
}: StripActions &
	SelectionSheetContentProps & {
		// Another selection closes what is open.
		selectionKey: string;
	}) {
	const { width: windowWidth } = useWindowDimensions();
	const arrangeRef = useRef<ViewInstance>(null);
	const [arrangeOpen, setArrangeOpen] = useState(false);
	const [sheet, setSheet] = useState<SelectionSheet | null>(null);
	// Not a `key`: remounting the strip would drop a press already on it.
	const [shownKey, setShownKey] = useState(selectionKey);
	if (shownKey !== selectionKey) {
		setShownKey(selectionKey);
		setArrangeOpen(false);
		setSheet(null);
	}
	const closeSheet = useCallback(() => setSheet(null), []);

	const hasStyle = Boolean(
		sheetProps.color ||
			sheetProps.effect ||
			sheetProps.width ||
			sheetProps.font ||
			sheetProps.align,
	);
	const hasFrame = Boolean(sheetProps.imageFrame);
	const canArrange = canMoveForward || canMoveBackward;
	const showEditLabel = windowWidth >= EDIT_LABEL_MIN_WIDTH;

	return (
		<>
			<Surface
				elevation="subtle"
				style={styles.strip}
				contentStyle={styles.stripContent}
			>
				{onEdit && (
					<QueuedStripButton
						icon="cursor-text"
						label="Edit"
						text={showEditLabel ? "Edit" : undefined}
						onPress={onEdit}
					/>
				)}
				{onFillSlot && (
					<QueuedStripButton
						icon="image-plus"
						label="Add photo"
						text={showEditLabel ? "Add photo" : undefined}
						onPress={onFillSlot}
					/>
				)}
				{hasFrame && (
					<QueuedStripButton
						icon="image-frame"
						label="Frame"
						expanded={sheet === "frame"}
						onPress={() => {
							setArrangeOpen(false);
							setSheet("frame");
						}}
					/>
				)}
				{hasStyle && (
					<QueuedStripButton
						icon="palette-outline"
						label="Style"
						expanded={sheet === "style"}
						onPress={() => {
							setArrangeOpen(false);
							setSheet("style");
						}}
					/>
				)}
				{canArrange && (
					<View ref={arrangeRef} collapsable={false}>
						<QueuedStripButton
							icon="arrange-bring-forward"
							label="Arrange"
							expanded={arrangeOpen}
							onPress={() => {
								setSheet(null);
								setArrangeOpen((open) => !open);
							}}
						/>
					</View>
				)}
				<QueuedStripButton
					icon="content-duplicate"
					label="Duplicate"
					shortcut="mod+D"
					onPress={onDuplicate}
				/>
				<QueuedStripButton
					icon="dots-horizontal"
					label="More"
					expanded={sheet === "more"}
					onPress={() => {
						setArrangeOpen(false);
						setSheet("more");
					}}
				/>
				<View style={styles.divider} />
				<QueuedStripButton
					icon="trash-can-outline"
					label="Delete"
					shortcut="Delete"
					danger
					onPress={onDelete}
				/>
			</Surface>

			{/* Arrange's popover stays open so a layer can step several places. */}
			<Popover
				anchor={arrangeRef}
				open={arrangeOpen && canArrange}
				onClose={() => setArrangeOpen(false)}
				label="Arrange"
				placement="above"
				padding="compact"
			>
				<View style={styles.arrangeList}>
					{ARRANGE_MOVES.map(({ move, label, icon, forward }) => (
						<QueuedPress
							key={move}
							disabled={forward ? !canMoveForward : !canMoveBackward}
							onPress={() => onArrange(move)}
						>
							{(press) => (
								<SheetRow
									icon={icon}
									label={label}
									disabled={forward ? !canMoveForward : !canMoveBackward}
									compact
									onPress={press}
								/>
							)}
						</QueuedPress>
					))}
				</View>
			</Popover>

			<SelectionSheets sheet={sheet} onClose={closeSheet} {...sheetProps} />
		</>
	);
}

export function SelectionBarItems({
	canMoveForward,
	canMoveBackward,
	onEdit,
	onFillSlot,
	onReplaceImage,
	onSeparate,
	onArrange,
	onGroup,
	onUngroup,
	onCopy,
	onCopyStyle,
	onPasteStyle,
	onDuplicate,
	onDelete,
	saveToKit,
	tidy,
}: StripActions & {
	tidy?: TidyControlsProps;
	onSeparate?: () => void;
	onGroup?: () => void;
	onUngroup?: () => void;
	onCopy: () => void;
	onCopyStyle?: () => void;
	onPasteStyle?: () => void;
	saveToKit?: LayerAction | null;
}) {
	return (
		<BarSections>
			<BarGroup key="selection-actions">
				{onEdit && (
					<QueuedBarButton
						icon="cursor-text"
						label="Edit"
						iconOnly
						onPress={onEdit}
					/>
				)}
				{onFillSlot && (
					<QueuedBarButton
						icon="image-plus"
						label="Add photo"
						onPress={onFillSlot}
					/>
				)}
				{onReplaceImage && (
					<QueuedBarButton
						icon="image-refresh-outline"
						label="Replace photo"
						onPress={onReplaceImage}
					/>
				)}
				{onSeparate && (
					<QueuedBarButton
						icon="call-split"
						label="Separate"
						iconOnly
						onPress={onSeparate}
					/>
				)}
				{canMoveForward || canMoveBackward ? (
					<BarChip
						label="Arrange"
						icon="arrange-bring-forward"
						wrapButton={queuedChip}
					>
						<View style={styles.moves}>
							{ARRANGE_MOVES.map(({ move, label, icon, shortcut, forward }) => (
								<QueuedBarButton
									key={move}
									icon={icon}
									label={label}
									shortcut={shortcut}
									disabled={forward ? !canMoveForward : !canMoveBackward}
									onPress={() => onArrange(move)}
								/>
							))}
						</View>
					</BarChip>
				) : (
					<HeaderButton
						icon="arrange-bring-forward"
						label="Arrange"
						disabled
						iconOnly
						onPress={() => {}}
					/>
				)}
				{tidy && (
					<BarChip
						label="Tidy"
						icon="view-grid-outline"
						text="Tidy"
						wrapButton={queuedChip}
					>
						<TidyControls {...tidy} />
					</BarChip>
				)}
				{onGroup && (
					<QueuedBarButton
						icon="group"
						label="Group"
						shortcut="mod+G"
						iconOnly
						onPress={onGroup}
					/>
				)}
				{onUngroup && (
					<QueuedBarButton
						icon="ungroup"
						label="Ungroup"
						shortcut="mod+shift+G"
						iconOnly
						onPress={onUngroup}
					/>
				)}
				<QueuedBarButton
					icon="content-copy"
					label="Copy"
					shortcut="mod+C"
					iconOnly
					onPress={onCopy}
				/>
				{onCopyStyle && (
					<QueuedBarButton
						icon="format-paint"
						label="Copy style"
						shortcut="alt+mod+C"
						iconOnly
						onPress={onCopyStyle}
					/>
				)}
				{onPasteStyle && (
					<QueuedBarButton
						icon="content-paste"
						label="Paste style"
						shortcut="alt+mod+V"
						iconOnly
						onPress={onPasteStyle}
					/>
				)}
				{saveToKit && (
					<QueuedBarButton
						icon={saveToKit.icon}
						label={saveToKit.label}
						busy={saveToKit.busy}
						disabled={saveToKit.disabled}
						iconOnly
						onPress={saveToKit.onPress}
					/>
				)}
				<QueuedBarButton
					icon="content-duplicate"
					label="Duplicate"
					shortcut="mod+D"
					iconOnly
					onPress={onDuplicate}
				/>
			</BarGroup>
			<BarGroup key="selection-delete">
				<QueuedBarButton
					icon="trash-can-outline"
					label="Delete"
					shortcut="Delete"
					tone="danger"
					iconOnly
					onPress={onDelete}
				/>
			</BarGroup>
		</BarSections>
	);
}

const queuedChip: ComponentProps<typeof BarChip>["wrapButton"] = (
	toggle,
	button,
) => (
	<QueuedPress
		hitSlop={{ top: BAR_ITEM_SLOP, bottom: BAR_ITEM_SLOP }}
		onPress={toggle}
	>
		{button}
	</QueuedPress>
);

/** For what acts on the selection at once, which the canvas may be changing. */
export function QueuedBarButton({
	onPress,
	...button
}: Omit<ComponentProps<typeof HeaderButton>, "onPress"> & {
	onPress: () => void;
}) {
	return (
		<QueuedPress
			hitSlop={{ top: BAR_ITEM_SLOP, bottom: BAR_ITEM_SLOP }}
			disabled={button.disabled || button.busy}
			onPress={onPress}
		>
			{(press) => <HeaderButton {...button} onPress={press} />}
		</QueuedPress>
	);
}

function QueuedStripButton({
	onPress,
	...button
}: Omit<ComponentProps<typeof StripButton>, "onPress"> & {
	onPress: () => void;
}) {
	return (
		<QueuedPress hitSlop={STRIP_SLOP} onPress={onPress}>
			{(press) => <StripButton {...button} onPress={press} />}
		</QueuedPress>
	);
}

function StripButton({
	icon,
	label,
	text,
	shortcut,
	expanded,
	danger = false,
	onPress,
}: {
	icon: IconName;
	label: string;
	text?: string;
	shortcut?: string;
	expanded?: boolean;
	danger?: boolean;
	onPress: (event: GestureResponderEvent) => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const color = danger ? colors.danger : colors.textPrimary;
	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={STRIP_SLOP}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={expanded !== undefined ? { expanded } : undefined}
				aria-expanded={expanded}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.stripButton,
						text !== undefined && styles.stripButtonLabeled,
						webTransition,
						expanded && styles.stripButtonExpanded,
						hovered && (danger ? styles.dangerHovered : styles.hovered),
						pressed && (danger ? styles.dangerPressed : styles.pressed),
					];
				}}
			>
				<MaterialCommunityIcons
					name={icon}
					size={text !== undefined ? 18 : 19}
					color={color}
				/>
				{text !== undefined && (
					<Text style={[styles.stripLabel, { color }]} numberOfLines={1}>
						{text}
					</Text>
				)}
			</Pressable>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	strip: {
		borderRadius: radii.medium,
		flexShrink: 1,
	},
	stripContent: {
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: 3,
		paddingVertical: 2,
		gap: 2,
	},
	stripButton: {
		minWidth: 34,
		minHeight: 32,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 4,
	},
	stripButtonLabeled: {
		paddingHorizontal: space.xs,
	},
	stripButtonExpanded: {
		backgroundColor: colors.selectedFill,
	},
	stripLabel: {
		...typography.labelStrong,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.96 }],
	},
	dangerHovered: {
		backgroundColor: colors.dangerSoft,
	},
	dangerPressed: {
		backgroundColor: colors.dangerSoft,
		transform: [{ scale: 0.96 }],
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		alignSelf: "stretch",
		marginVertical: 7,
		marginHorizontal: 2,
		backgroundColor: colors.border,
	},
	arrangeList: {
		minWidth: 164,
		gap: 2,
	},
	alignRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		marginHorizontal: -4,
	},
	moves: {
		flexDirection: "row",
		gap: 2,
	},
});
