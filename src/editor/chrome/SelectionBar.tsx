import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Highlight } from "@/ui/controls/Highlight";
import { Surface } from "@/ui/controls/Surface";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import type {
	Alignment,
	ArrangeMove,
	DistributeAxis,
} from "../layers/layerEdits";
import {
	BarChip,
	BarGroup,
	BarButton as HeaderButton,
} from "../shell/ContextBar";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

type SelectionActions = {
	canMoveForward: boolean;
	canMoveBackward: boolean;
	onEdit?: () => void;
	stretched?: boolean;
	onToggleStretch?: () => void;
	onSeparate?: () => void;
	onArrange: (move: ArrangeMove) => void;
	onAlign?: (alignment: Alignment) => void;
	onDistribute?: (axis: DistributeAxis) => void;
	onGroup?: () => void;
	onUngroup?: () => void;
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

function alignPress(
	item: AlignItem,
	onAlign: (alignment: Alignment) => void,
	onDistribute: ((axis: DistributeAxis) => void) | undefined,
) {
	return "axis" in item
		? { disabled: !onDistribute, onPress: () => onDistribute?.(item.axis) }
		: { disabled: false, onPress: () => onAlign(item.alignment) };
}

// The phone's, which the canvas floats by the selection (`EditorCanvas`). A wide
// window puts the same actions in the header (`SelectionBarItems`).
export function SelectionBar({
	canMoveForward,
	canMoveBackward,
	onEdit,
	stretched,
	onToggleStretch,
	onSeparate,
	onArrange,
	onAlign,
	onDistribute,
	onGroup,
	onUngroup,
	onDuplicate,
	onDelete,
}: SelectionActions) {
	const [view, setView] = useState<"actions" | "arrange" | "align">("actions");
	return (
		<Surface style={styles.bar} contentStyle={styles.content}>
			{view === "align" && onAlign ? (
				<>
					<BarButton
						icon="chevron-left"
						label="Back"
						onPress={() => setView("actions")}
					/>
					<View style={styles.divider} />
					{ALIGN_COLUMNS.map((column) => (
						<View key={column[0].label} style={styles.column}>
							{column.map((item) => (
								<BarButton
									key={item.label}
									icon={item.icon}
									label={item.label}
									text={"axis" in item ? "Distribute" : item.label}
									{...alignPress(item, onAlign, onDistribute)}
								/>
							))}
						</View>
					))}
				</>
			) : view === "arrange" ? (
				<>
					<BarButton
						icon="chevron-left"
						label="Back"
						onPress={() => setView("actions")}
					/>
					<View style={styles.divider} />
					{ARRANGE_MOVES.map(({ move, label, icon, shortcut, forward }) => (
						<BarButton
							key={move}
							icon={icon}
							label={label}
							shortcut={shortcut}
							disabled={forward ? !canMoveForward : !canMoveBackward}
							onPress={() => onArrange(move)}
						/>
					))}
				</>
			) : (
				<>
					{onEdit && (
						<BarButton icon="cursor-text" label="Edit" onPress={onEdit} />
					)}
					{onToggleStretch && (
						<BarButton
							icon="arrow-expand-horizontal"
							label="Free resize"
							selected={stretched}
							onPress={onToggleStretch}
						/>
					)}
					{onSeparate && (
						<BarButton
							icon="call-split"
							label="Separate"
							onPress={onSeparate}
						/>
					)}
					<BarButton
						icon="arrange-bring-forward"
						label="Arrange"
						disabled={!canMoveForward && !canMoveBackward}
						onPress={() => setView("arrange")}
					/>
					{onAlign && (
						<BarButton
							icon="align-horizontal-left"
							label="Align"
							onPress={() => setView("align")}
						/>
					)}
					{onGroup && (
						<BarButton
							icon="group"
							label="Group"
							shortcut="mod+G"
							onPress={onGroup}
						/>
					)}
					{onUngroup && (
						<BarButton
							icon="ungroup"
							label="Ungroup"
							shortcut="mod+shift+G"
							onPress={onUngroup}
						/>
					)}
					<BarButton
						icon="content-copy"
						label="Duplicate"
						shortcut="mod+D"
						onPress={onDuplicate}
					/>
					<BarButton
						icon="trash-can-outline"
						label="Delete"
						shortcut="Delete"
						danger
						onPress={onDelete}
					/>
				</>
			)}
		</Surface>
	);
}

// Duplicate and Delete are icons, so the group fits beside text's options at
// 1440 points. Arrange's popover stays open so a layer can step several places.
export function SelectionBarItems({
	canMoveForward,
	canMoveBackward,
	onEdit,
	stretched,
	onToggleStretch,
	onSeparate,
	onArrange,
	onAlign,
	onDistribute,
	onGroup,
	onUngroup,
	onDuplicate,
	onDelete,
}: SelectionActions) {
	return (
		<BarGroup>
			{onEdit && (
				<HeaderButton icon="cursor-text" label="Edit" onPress={onEdit} />
			)}
			{onToggleStretch && (
				<HeaderButton
					icon="arrow-expand-horizontal"
					label="Free resize"
					checked={stretched === true}
					onPress={onToggleStretch}
				/>
			)}
			{onSeparate && (
				<HeaderButton icon="call-split" label="Separate" onPress={onSeparate} />
			)}
			{canMoveForward || canMoveBackward ? (
				<BarChip label="Arrange" icon="arrange-bring-forward" text="Arrange">
					<View style={styles.moves}>
						{ARRANGE_MOVES.map(({ move, label, icon, shortcut, forward }) => (
							<HeaderButton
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
					onPress={() => {}}
				/>
			)}
			{onAlign && (
				<BarChip label="Align" icon="align-horizontal-left" text="Align">
					<View style={styles.alignGrid}>
						{ALIGN_COLUMNS.map((column) => (
							<View key={column[0].label} style={styles.column}>
								{column.map((item) => (
									<HeaderButton
										key={item.label}
										icon={item.icon}
										label={item.label}
										iconOnly
										{...alignPress(item, onAlign, onDistribute)}
									/>
								))}
							</View>
						))}
					</View>
				</BarChip>
			)}
			{onGroup && (
				<HeaderButton
					icon="group"
					label="Group"
					shortcut="mod+G"
					onPress={onGroup}
				/>
			)}
			{onUngroup && (
				<HeaderButton
					icon="ungroup"
					label="Ungroup"
					shortcut="mod+shift+G"
					onPress={onUngroup}
				/>
			)}
			<HeaderButton
				icon="content-copy"
				label="Duplicate"
				shortcut="mod+D"
				iconOnly
				onPress={onDuplicate}
			/>
			<HeaderButton
				icon="trash-can-outline"
				label="Delete"
				shortcut="Delete"
				iconOnly
				onPress={onDelete}
			/>
		</BarGroup>
	);
}

function BarButton({
	icon,
	label,
	text = label,
	shortcut,
	selected,
	danger = false,
	disabled = false,
	onPress,
}: {
	icon: IconName;
	label: string;
	text?: string;
	shortcut?: string;
	selected?: boolean;
	danger?: boolean;
	disabled?: boolean;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const color = danger
		? colors.danger
		: selected
			? colors.onHighlight
			: colors.textPrimary;
	return (
		<>
			<Pressable
				{...(shortcut ? anchor : undefined)}
				hitSlop={4}
				disabled={disabled}
				onPress={onPress}
				accessibilityRole={selected === undefined ? "button" : "switch"}
				accessibilityLabel={label}
				accessibilityState={
					selected === undefined
						? { disabled }
						: { disabled, checked: selected }
				}
				aria-checked={selected}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.button,
						webTransition,
						!disabled && hovered && styles.hovered,
						!disabled && pressed && styles.pressed,
						disabled && styles.disabled,
					];
				}}
			>
				{selected && <Highlight />}
				<MaterialCommunityIcons name={icon} size={20} color={color} />
				<Text style={[styles.label, { color }]} numberOfLines={1}>
					{text}
				</Text>
			</Pressable>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	bar: {
		borderRadius: radii.medium,
	},
	content: {
		flexDirection: "row",
		alignItems: "center",
		padding: 4,
		gap: 2,
	},
	button: {
		minWidth: 52,
		height: 48,
		paddingHorizontal: 6,
		borderRadius: radii.small,
		alignItems: "center",
		justifyContent: "center",
		gap: 2,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.94 }],
	},
	disabled: {
		opacity: 0.35,
	},
	label: {
		...typography.caption,
	},
	column: {
		gap: 2,
	},
	alignGrid: {
		flexDirection: "row",
		gap: 2,
		padding: space.xs,
	},
	moves: {
		flexDirection: "row",
		gap: 2,
		padding: space.xs,
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		alignSelf: "stretch",
		marginVertical: 10,
		backgroundColor: colors.borderStrong,
	},
});
