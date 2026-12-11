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
import { ColorOptions, ColorSwatchRow } from "../shell/ColorOptions";
import {
	BarChip,
	BarGroup,
	BarButton as HeaderButton,
} from "../shell/ContextBar";
import type { RedactLook } from "../shell/redactLook";
import { EFFECTS, EffectChoices, StrengthChoices } from "../shell/redactStyle";
import { SizeChoices } from "../shell/SizeControls";
import { ToolOption } from "../shell/ToolOptions";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

// A null `value` is a mix, with none chosen.
type ColorControl = {
	value: string | null;
	customColor: string | null;
	onPick: (color: string) => void;
	onPickCustom: (color: string) => void;
	onEyedropper: () => void;
};

type EffectControl = {
	value: RedactLook | null;
	onPick: (change: Partial<RedactLook>) => void;
};

// `value` is a quick pick's index.
type WidthControl = {
	value: number | null;
	onPick: (index: number) => void;
};

type SelectionActions = {
	color?: ColorControl;
	effect?: EffectControl;
	width?: WidthControl;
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
	color,
	effect,
	width,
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
	onCopy,
	onDelete,
}: SelectionActions & { onCopy: () => void }) {
	const [view, setView] = useState<"actions" | "arrange" | "align" | "style">(
		"actions",
	);
	const back = (
		<>
			<BarButton
				icon="chevron-left"
				label="Back"
				onPress={() => setView("actions")}
			/>
			<View style={styles.divider} />
		</>
	);
	return (
		<Surface style={styles.bar} contentStyle={styles.content}>
			{view === "style" && (color || effect || width) ? (
				<>
					{back}
					<View style={styles.styleRows}>
						{color && (
							<View style={styles.swatches}>
								<ColorSwatchRow
									value={color.value}
									customColor={color.customColor}
									onPick={color.onPick}
									onPickCustom={color.onPickCustom}
									onEyedropper={color.onEyedropper}
								/>
							</View>
						)}
						{effect && (
							<View style={styles.effects}>
								{EFFECTS.map(({ effect: choice, title, icon }) => (
									<BarButton
										key={choice}
										icon={icon}
										label={title}
										selected={effect.value?.effect === choice}
										onPress={() => effect.onPick({ effect: choice })}
									/>
								))}
								{effect.value && effect.value.effect !== "solid" && (
									<>
										<View style={styles.divider} />
										<StrengthChoices
											nowrap
											effect={effect.value.effect}
											strength={effect.value.strength}
											onPick={(strength) => effect.onPick({ strength })}
										/>
									</>
								)}
							</View>
						)}
						{width && (
							<View style={styles.swatches}>
								<SizeChoices
									nowrap
									index={width.value ?? -1}
									color={color?.value ?? colors.textPrimary}
									onPick={width.onPick}
								/>
							</View>
						)}
					</View>
				</>
			) : view === "align" && onAlign ? (
				<>
					{back}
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
					{back}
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
					{(color || effect || width) && (
						<BarButton
							icon="palette-outline"
							label="Style"
							onPress={() => setView("style")}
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
						label="Copy"
						shortcut="mod+C"
						onPress={onCopy}
					/>
					<BarButton
						icon="content-duplicate"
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

// Arrange's popover stays open so a layer can step several places.
export function SelectionBarItems({
	color,
	effect,
	width,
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
				<HeaderButton
					icon="cursor-text"
					label="Edit"
					iconOnly
					onPress={onEdit}
				/>
			)}
			{onToggleStretch && (
				<HeaderButton
					icon="arrow-expand-horizontal"
					label="Free resize"
					checked={stretched === true}
					iconOnly
					onPress={onToggleStretch}
				/>
			)}
			{onSeparate && (
				<HeaderButton
					icon="call-split"
					label="Separate"
					iconOnly
					onPress={onSeparate}
				/>
			)}
			{(color || effect || width) && (
				<BarChip label="Style" icon="palette-outline">
					{(close) => (
						<View style={styles.stylePopover}>
							{color && (
								<ToolOption label="Color">
									<ColorOptions
										value={color.value}
										customColor={color.customColor}
										onPick={(picked) => picked && color.onPick(picked)}
										onSwatch={close}
										onPickCustom={color.onPickCustom}
										onEyedropper={() => {
											close();
											color.onEyedropper();
										}}
									/>
								</ToolOption>
							)}
							{effect && (
								<ToolOption label="Effect">
									<EffectChoices
										look={effect.value}
										onChange={effect.onPick}
										close={close}
									/>
								</ToolOption>
							)}
							{width && (
								<ToolOption label="Width">
									<SizeChoices
										index={width.value ?? -1}
										color={color?.value ?? colors.textPrimary}
										onPick={(index) => {
											width.onPick(index);
											close();
										}}
									/>
								</ToolOption>
							)}
						</View>
					)}
				</BarChip>
			)}
			{canMoveForward || canMoveBackward ? (
				<BarChip label="Arrange" icon="arrange-bring-forward">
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
					iconOnly
					onPress={() => {}}
				/>
			)}
			{onAlign && (
				<BarChip label="Align" icon="align-horizontal-left">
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
					iconOnly
					onPress={onGroup}
				/>
			)}
			{onUngroup && (
				<HeaderButton
					icon="ungroup"
					label="Ungroup"
					shortcut="mod+shift+G"
					iconOnly
					onPress={onUngroup}
				/>
			)}
			<HeaderButton
				icon="content-duplicate"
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
	// Narrow enough for seven actions, with labels, across a 375pt phone.
	button: {
		minWidth: 46,
		height: 48,
		paddingHorizontal: 4,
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
	stylePopover: {
		gap: space.sm,
	},
	styleRows: {
		gap: 2,
	},
	swatches: {
		paddingHorizontal: space.xs,
	},
	effects: {
		flexDirection: "row",
		alignItems: "center",
		gap: 2,
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		alignSelf: "stretch",
		marginVertical: 10,
		backgroundColor: colors.borderStrong,
	},
});
