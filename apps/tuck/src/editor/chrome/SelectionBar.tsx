import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useCallback, useRef, useState } from "react";
import {
	Pressable,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import { Surface } from "@/ui/controls/Surface";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Modal } from "@/ui/overlays/Modal";
import { Popover } from "@/ui/overlays/Popover";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import {
	BarChip,
	BarGroup,
	BarSections,
	BarButton as HeaderButton,
} from "../controls/BarControls";
import { ColorOptions } from "../controls/ColorControls";
import { OptionSegments } from "../controls/OptionSegments";
import { EFFECTS, StrengthChoices } from "../controls/redactStyle";
import { SizeChoices } from "../controls/SizeControls";
import {
	ALIGN_ICONS,
	ALIGN_NAMES,
	ALIGNS,
	FontPicker,
} from "../controls/TextControls";
import type { EditorDocument } from "../document/document";
import type { ImageLayer } from "../layers/image/image";
import type {
	Alignment,
	ArrangeMove,
	DistributeAxis,
} from "../layers/layerEdits";
import { ImageFrameSheetContent } from "./ImageFrameControls";
import type { SharedStyle } from "./useSharedStyle";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

// Below this width, `Edit` drops its text label so the strip still clears
// `Original` at 1.35× text scale without clipping.
const EDIT_LABEL_MIN_WIDTH = 360;

type SelectionActions = {
	canMoveForward: boolean;
	canMoveBackward: boolean;
	onEdit?: () => void;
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

const ALIGN_GRID_ROWS: readonly (readonly {
	alignment: Alignment;
	label: string;
	icon: IconName;
}[])[] = [
	[
		{ alignment: "left", label: "Left", icon: "align-horizontal-left" },
		{ alignment: "center", label: "Center", icon: "align-horizontal-center" },
		{ alignment: "right", label: "Right", icon: "align-horizontal-right" },
	],
	[
		{ alignment: "top", label: "Top", icon: "align-vertical-top" },
		{ alignment: "middle", label: "Middle", icon: "align-vertical-center" },
		{ alignment: "bottom", label: "Bottom", icon: "align-vertical-bottom" },
	],
];

const DISTRIBUTE_ITEMS: readonly {
	axis: DistributeAxis;
	label: string;
	shortLabel: string;
	icon: IconName;
}[] = [
	{
		axis: "horizontal",
		label: "Distribute horizontally",
		shortLabel: "Horizontal",
		icon: "distribute-horizontal-center",
	},
	{
		axis: "vertical",
		label: "Distribute vertically",
		shortLabel: "Vertical",
		icon: "distribute-vertical-center",
	},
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
 * Slim dock-anchored selection strip for phone layouts (`< 1024 pt`), matching
 * `OriginalCompareButton`'s crisp paper styling. Secondary actions open via a
 * compact `Popover` (`Arrange`) or `BottomSheet` (`Style`, `More`) with ≥ 44 pt
 * touch targets rather than nested subviews. Wide windows use `SelectionBarItems`.
 */
export function SelectionBar({
	color,
	effect,
	width,
	font,
	align,
	imageFrame,
	onRestylePreview,
	canMoveForward,
	canMoveBackward,
	onEdit,
	stretched,
	onToggleStretch,
	onFlipHorizontal,
	onFlipVertical,
	onSeparate,
	onArrange,
	onAlign,
	onDistribute,
	onGroup,
	onUngroup,
	onDuplicate,
	onCopy,
	onCopyStyle,
	onPasteStyle,
	onDelete,
}: SelectionActions &
	SharedStyle & {
		imageFrame?: ImageLayer;
		onRestylePreview?: (document: EditorDocument | null) => void;
		stretched: boolean;
		onToggleStretch?: () => void;
		onFlipHorizontal?: () => void;
		onFlipVertical?: () => void;
		onCopy: () => void;
		onCopyStyle?: () => void;
		onPasteStyle?: () => void;
	}) {
	const { width: windowWidth } = useWindowDimensions();
	const arrangeRef = useRef<ViewInstance>(null);
	const [arrangeOpen, setArrangeOpen] = useState(false);
	const [sheet, setSheet] = useState<"more" | "style" | "frame" | null>(null);
	const closeSheet = useCallback(() => setSheet(null), []);

	const hasStyle = Boolean(color || effect || width || font || align);
	const hasFrame = Boolean(imageFrame);
	const canArrange = canMoveForward || canMoveBackward;
	const showEditLabel = windowWidth >= EDIT_LABEL_MIN_WIDTH;
	const modalOpen =
		sheet === "more" ||
		(sheet === "style" && hasStyle) ||
		(sheet === "frame" && hasFrame);

	return (
		<>
			<Surface
				elevation="subtle"
				style={styles.strip}
				contentStyle={styles.stripContent}
			>
				{onEdit && (
					<StripButton
						icon="cursor-text"
						label="Edit"
						text={showEditLabel ? "Edit" : undefined}
						onPress={onEdit}
					/>
				)}
				{hasFrame && (
					<StripButton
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
					<StripButton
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
						<StripButton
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
				<StripButton
					icon="content-duplicate"
					label="Duplicate"
					shortcut="mod+D"
					onPress={onDuplicate}
				/>
				<StripButton
					icon="dots-horizontal"
					label="More"
					expanded={sheet === "more"}
					onPress={() => {
						setArrangeOpen(false);
						setSheet("more");
					}}
				/>
				<View style={styles.divider} />
				<StripButton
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
						<SheetRow
							key={move}
							icon={icon}
							label={label}
							disabled={forward ? !canMoveForward : !canMoveBackward}
							compact
							onPress={() => onArrange(move)}
						/>
					))}
				</View>
			</Popover>

			<Modal
				transparent
				visible={modalOpen}
				animationType="none"
				onRequestClose={closeSheet}
				statusBarTranslucent
				supportedOrientations={["portrait", "landscape"]}
			>
				<View style={styles.sheetHost}>
					{/* Behind the sheet, not around it: on web, a click on the sheet
					    would bubble up to it and close the sheet. */}
					<Pressable
						style={[StyleSheet.absoluteFill, styles.sheetScrim]}
						focusable={false}
						accessible={false}
						onPress={closeSheet}
					/>
					{sheet === "more" && (
						<View accessibilityViewIsModal style={styles.sheetColumn}>
							<BottomSheet
								title="More"
								closeLabel="Close more actions"
								onClose={closeSheet}
							>
								<ScrollView
									showsVerticalScrollIndicator={false}
									contentContainerStyle={styles.sheetBody}
								>
									{onAlign && (
										<>
											<View style={styles.sheetSection}>
												<Text style={styles.sectionLabel}>Align</Text>
												<View style={styles.alignGrid}>
													{ALIGN_GRID_ROWS.map((row) => (
														<View
															key={row[0].alignment}
															style={styles.alignGridRow}
														>
															{row.map((item) => (
																<AlignTile
																	key={item.alignment}
																	icon={item.icon}
																	label={item.label}
																	accessibilityLabel={`Align ${item.label.toLowerCase()}`}
																	onPress={() => onAlign(item.alignment)}
																/>
															))}
														</View>
													))}
												</View>
												<Text style={[styles.sectionLabel, styles.subSection]}>
													Distribute
												</Text>
												<View style={styles.alignGridRow}>
													{DISTRIBUTE_ITEMS.map((item) => (
														<AlignTile
															key={item.axis}
															icon={item.icon}
															label={item.shortLabel}
															accessibilityLabel={item.label}
															disabled={!onDistribute}
															onPress={() => onDistribute?.(item.axis)}
														/>
													))}
												</View>
											</View>
											<View style={styles.sheetDivider} />
										</>
									)}
									<View style={styles.sheetRows}>
										{onGroup && (
											<SheetRow
												icon="group"
												label="Group"
												onPress={() => {
													closeSheet();
													onGroup();
												}}
											/>
										)}
										{onUngroup && (
											<SheetRow
												icon="ungroup"
												label="Ungroup"
												onPress={() => {
													closeSheet();
													onUngroup();
												}}
											/>
										)}
										{onFlipHorizontal && (
											<SheetRow
												icon="flip-horizontal"
												label="Flip horizontal"
												onPress={() => {
													closeSheet();
													onFlipHorizontal();
												}}
											/>
										)}
										{onFlipVertical && (
											<SheetRow
												icon="flip-vertical"
												label="Flip vertical"
												onPress={() => {
													closeSheet();
													onFlipVertical();
												}}
											/>
										)}
										{onToggleStretch && (
											<SheetRow
												icon="arrow-expand-horizontal"
												label="Free resize"
												checked={stretched}
												onPress={() => {
													closeSheet();
													onToggleStretch();
												}}
											/>
										)}
										{onSeparate && (
											<SheetRow
												icon="call-split"
												label="Separate"
												onPress={() => {
													closeSheet();
													onSeparate();
												}}
											/>
										)}
										<SheetRow
											icon="content-copy"
											label="Copy"
											onPress={() => {
												closeSheet();
												onCopy();
											}}
										/>
										{onCopyStyle && (
											<SheetRow
												icon="format-paint"
												label="Copy style"
												onPress={() => {
													closeSheet();
													onCopyStyle();
												}}
											/>
										)}
										{onPasteStyle && (
											<SheetRow
												icon="content-paste"
												label="Paste style"
												onPress={() => {
													closeSheet();
													onPasteStyle();
												}}
											/>
										)}
									</View>
								</ScrollView>
							</BottomSheet>
						</View>
					)}
					{sheet === "frame" && imageFrame && (
						<View accessibilityViewIsModal style={styles.sheetColumn}>
							<BottomSheet
								title="Frame"
								closeLabel="Close frame"
								onClose={closeSheet}
							>
								<ScrollView
									showsVerticalScrollIndicator={false}
									contentContainerStyle={styles.styleSheetBody}
								>
									<ImageFrameSheetContent
										layer={imageFrame}
										onRestylePreview={onRestylePreview}
										onClose={closeSheet}
									/>
								</ScrollView>
							</BottomSheet>
						</View>
					)}
					{sheet === "style" && hasStyle && (
						<View accessibilityViewIsModal style={styles.sheetColumn}>
							<BottomSheet
								title="Style"
								closeLabel="Close style"
								onClose={closeSheet}
							>
								<ScrollView
									showsVerticalScrollIndicator={false}
									contentContainerStyle={styles.styleSheetBody}
								>
									{font && (
										<View style={styles.sheetSection}>
											<Text style={styles.sectionLabel}>Font</Text>
											<FontPicker value={font.value} onPick={font.onPick} />
										</View>
									)}
									{align && (
										<View style={styles.sheetSection}>
											<Text style={styles.sectionLabel}>Alignment</Text>
											<View style={styles.effectTrack}>
												<OptionSegments
													label="Alignment"
													variant="track"
													options={ALIGNS.map((option) => ({
														title: ALIGN_NAMES[option],
														icon: ALIGN_ICONS[option],
													}))}
													selected={
														align.value ? ALIGNS.indexOf(align.value) : -1
													}
													onSelect={(index) => {
														const next = ALIGNS[index];
														if (next) align.onPick(next);
													}}
												/>
											</View>
										</View>
									)}
									{color && (
										<View style={styles.sheetSection}>
											<Text style={styles.sectionLabel}>Color</Text>
											<ColorOptions
												value={color.value}
												customColor={color.customColor}
												onPick={(picked) => {
													if (picked) color.onPick(picked);
												}}
												onPickCustom={color.onPickCustom}
												onEyedropper={() => {
													closeSheet();
													color.onEyedropper();
												}}
											/>
										</View>
									)}
									{effect && (
										<View style={styles.sheetSection}>
											<Text style={styles.sectionLabel}>Effect</Text>
											<View style={styles.effectTrack}>
												<OptionSegments
													label="Redaction effect"
													variant="track"
													options={EFFECTS.map(({ title, icon }) => ({
														title,
														icon,
													}))}
													selected={EFFECTS.findIndex(
														(choice) => choice.effect === effect.value?.effect,
													)}
													onSelect={(index) => {
														const next = EFFECTS[index]?.effect;
														if (next) effect.onPick({ effect: next });
													}}
												/>
											</View>
											{effect.value && effect.value.effect !== "solid" && (
												<View style={styles.subSectionBlock}>
													<Text style={styles.sectionLabel}>Strength</Text>
													<StrengthChoices
														nowrap
														effect={effect.value.effect}
														strength={effect.value.strength}
														onPick={(strength) => effect.onPick({ strength })}
													/>
												</View>
											)}
										</View>
									)}
									{width && (
										<View style={styles.sheetSection}>
											<Text style={styles.sectionLabel}>Size</Text>
											<SizeChoices
												nowrap
												index={width.value ?? -1}
												color={color?.value ?? colors.textPrimary}
												onPick={width.onPick}
											/>
										</View>
									)}
								</ScrollView>
							</BottomSheet>
						</View>
					)}
				</View>
			</Modal>
		</>
	);
}

// Arrange's popover stays open so a layer can step several places.
export function SelectionBarItems({
	canMoveForward,
	canMoveBackward,
	onEdit,
	onSeparate,
	onArrange,
	onGroup,
	onUngroup,
	onCopy,
	onCopyStyle,
	onPasteStyle,
	onDuplicate,
	onDelete,
}: Omit<SelectionActions, "onAlign" | "onDistribute"> & {
	onCopy: () => void;
	onCopyStyle?: () => void;
	onPasteStyle?: () => void;
}) {
	return (
		<BarSections>
			<BarGroup key="selection-actions">
				{onEdit && (
					<HeaderButton
						icon="cursor-text"
						label="Edit"
						iconOnly
						onPress={onEdit}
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
					icon="content-copy"
					label="Copy"
					shortcut="mod+C"
					iconOnly
					onPress={onCopy}
				/>
				{onCopyStyle && (
					<HeaderButton
						icon="format-paint"
						label="Copy style"
						shortcut="alt+mod+C"
						iconOnly
						onPress={onCopyStyle}
					/>
				)}
				{onPasteStyle && (
					<HeaderButton
						icon="content-paste"
						label="Paste style"
						shortcut="alt+mod+V"
						iconOnly
						onPress={onPasteStyle}
					/>
				)}
				<HeaderButton
					icon="content-duplicate"
					label="Duplicate"
					shortcut="mod+D"
					iconOnly
					onPress={onDuplicate}
				/>
			</BarGroup>
			<BarGroup key="selection-delete">
				<HeaderButton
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
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const color = danger ? colors.danger : colors.textPrimary;
	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={{ top: 6, bottom: 6, left: 5, right: 5 }}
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

function SheetRow({
	icon,
	label,
	checked,
	disabled = false,
	compact = false,
	onPress,
}: {
	icon: IconName;
	label: string;
	checked?: boolean;
	disabled?: boolean;
	compact?: boolean;
	onPress: () => void;
}) {
	const isSwitch = checked !== undefined;
	return (
		<Pressable
			disabled={disabled}
			onPress={onPress}
			accessibilityRole={isSwitch ? "switch" : "button"}
			accessibilityLabel={label}
			accessibilityState={isSwitch ? { disabled, checked } : { disabled }}
			aria-checked={isSwitch ? checked : undefined}
			aria-disabled={disabled}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.sheetRow,
					compact && styles.sheetRowCompact,
					checked && styles.sheetRowChecked,
					webTransition,
					!disabled && hovered && styles.hovered,
					!disabled && pressed && styles.pressed,
					disabled && styles.disabled,
				];
			}}
		>
			<MaterialCommunityIcons
				name={icon}
				size={20}
				color={colors.textPrimary}
			/>
			<Text
				style={[styles.sheetRowLabel, compact && styles.sheetRowLabelCompact]}
				numberOfLines={1}
			>
				{label}
			</Text>
			{checked && (
				<MaterialCommunityIcons
					name="check"
					size={18}
					color={colors.textPrimary}
				/>
			)}
		</Pressable>
	);
}

function AlignTile({
	icon,
	label,
	accessibilityLabel,
	disabled = false,
	onPress,
}: {
	icon: IconName;
	label: string;
	accessibilityLabel: string;
	disabled?: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			disabled={disabled}
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={accessibilityLabel}
			accessibilityState={{ disabled }}
			aria-disabled={disabled}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.alignTile,
					webTransition,
					!disabled && hovered && styles.alignTileHovered,
					!disabled && pressed && styles.alignTilePressed,
					disabled && styles.disabled,
				];
			}}
		>
			<MaterialCommunityIcons
				name={icon}
				size={18}
				color={colors.textPrimary}
			/>
			<Text style={styles.alignTileLabel} numberOfLines={1}>
				{label}
			</Text>
		</Pressable>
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
	disabled: {
		opacity: 0.35,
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
	sheetHost: {
		flex: 1,
		justifyContent: "flex-end",
		alignItems: "center",
	},
	sheetScrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "82%",
	},
	sheetBody: {
		paddingTop: space.xs,
		paddingBottom: space.sm,
	},
	styleSheetBody: {
		paddingVertical: space.md,
		gap: space.md,
	},
	sheetSection: {
		paddingHorizontal: space.md,
		gap: space.xs,
	},
	subSection: {
		marginTop: space.xs,
	},
	subSectionBlock: {
		marginTop: space.xs,
		gap: space.xs,
	},
	effectTrack: {
		alignSelf: "flex-start",
	},
	sectionLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
	alignGrid: {
		gap: space.xs,
	},
	alignGridRow: {
		flexDirection: "row",
		gap: space.xs,
	},
	alignTile: {
		flex: 1,
		minHeight: 44,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
	},
	alignTileHovered: {
		backgroundColor: colors.controlFillHover,
	},
	alignTilePressed: {
		backgroundColor: colors.controlFillPressed,
		transform: [{ scale: 0.98 }],
	},
	alignTileLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
		flexShrink: 1,
	},
	sheetDivider: {
		height: StyleSheet.hairlineWidth,
		marginVertical: space.sm,
		marginHorizontal: space.md,
		backgroundColor: colors.border,
	},
	sheetRows: {
		paddingHorizontal: space.sm,
		gap: 2,
	},
	sheetRow: {
		minHeight: 46,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
	},
	sheetRowCompact: {
		minHeight: 44,
	},
	sheetRowChecked: {
		backgroundColor: colors.selectedFill,
	},
	sheetRowLabel: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		flex: 1,
	},
	sheetRowLabelCompact: {
		...typography.labelStrong,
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
