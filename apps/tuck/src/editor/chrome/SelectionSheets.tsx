import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import {
	type GestureResponderEvent,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Modal } from "@/ui/overlays/Modal";
import { SheetScrollView } from "@/ui/overlays/SheetScrollView";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import { BlendOptions } from "../controls/BlendControls";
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
import type { LayerAction } from "../controls/toolList";
import type { EditorDocument } from "../document/document";
import type { LayerBlendMode } from "../layers/base";
import type { ImageLayer } from "../layers/image/image";
import type { Alignment, DistributeAxis } from "../layers/layerLayout";
import { ImageFrameSheetContent } from "./ImageFrameControls";
import { TidyControls, type TidyControlsProps } from "./TidyControls";
import type { SharedStyle } from "./useSharedStyle";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

export type SelectionSheet = "more" | "style" | "frame";

export type SelectionSheetContentProps = SharedStyle & {
	blend?: {
		value: LayerBlendMode | null;
		onPick: (blend: LayerBlendMode) => void;
	};
	imageFrame?: ImageLayer;
	onRestylePreview?: (document: EditorDocument | null) => void;
	stretched: boolean;
	onToggleStretch?: () => void;
	onFlipHorizontal?: () => void;
	onFlipVertical?: () => void;
	onReplaceImage?: () => void;
	onSeparate?: () => void;
	onAlign?: (alignment: Alignment) => void;
	onDistribute?: (axis: DistributeAxis) => void;
	tidy?: TidyControlsProps;
	onGroup?: () => void;
	onUngroup?: () => void;
	onCopy: () => void;
	onPaste?: () => void;
	onCopyStyle?: () => void;
	onPasteStyle?: () => void;
	saveToKit?: LayerAction | null;
};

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

/** Phone `More` / `Frame` / `Style` bottom sheets launched from `SelectionBar`. */
export function SelectionSheets({
	sheet,
	onClose,
	color,
	effect,
	width,
	font,
	align,
	blend,
	imageFrame,
	onRestylePreview,
	stretched,
	onToggleStretch,
	onFlipHorizontal,
	onFlipVertical,
	onReplaceImage,
	onSeparate,
	onAlign,
	onDistribute,
	tidy,
	onGroup,
	onUngroup,
	onCopy,
	onPaste,
	onCopyStyle,
	onPasteStyle,
	saveToKit,
}: SelectionSheetContentProps & {
	sheet: SelectionSheet | null;
	onClose: () => void;
}) {
	const hasStyle = Boolean(color || effect || width || font || align);
	const hasFrame = Boolean(imageFrame);
	const modalOpen =
		sheet === "more" ||
		(sheet === "style" && hasStyle) ||
		(sheet === "frame" && hasFrame);
	const runAndClose = (action: () => void) => () => {
		onClose();
		action();
	};

	return (
		<Modal
			transparent
			visible={modalOpen}
			animationType="none"
			onRequestClose={onClose}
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
					onPress={onClose}
				/>
				{sheet === "more" && (
					<View accessibilityViewIsModal style={styles.sheetColumn}>
						<BottomSheet
							title="More"
							closeLabel="Close more actions"
							onClose={onClose}
						>
							<SheetScrollView contentContainerStyle={styles.sheetBody}>
								{blend && !hasStyle && (
									<>
										<View style={styles.sheetSection}>
											<Text style={styles.sectionLabel}>Blend</Text>
											<BlendOptions value={blend.value} onPick={blend.onPick} />
										</View>
										<View style={styles.sheetDivider} />
									</>
								)}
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
								{tidy && (
									<>
										<View style={styles.sheetSection}>
											<Text style={styles.sectionLabel}>Tidy</Text>
											<TidyControls {...tidy} />
										</View>
										<View style={styles.sheetDivider} />
									</>
								)}
								<View style={styles.sheetRows}>
									{onGroup && (
										<SheetRow
											icon="group"
											label="Group"
											onPress={runAndClose(onGroup)}
										/>
									)}
									{onUngroup && (
										<SheetRow
											icon="ungroup"
											label="Ungroup"
											onPress={runAndClose(onUngroup)}
										/>
									)}
									{onFlipHorizontal && (
										<SheetRow
											icon="flip-horizontal"
											label="Flip horizontal"
											onPress={runAndClose(onFlipHorizontal)}
										/>
									)}
									{onFlipVertical && (
										<SheetRow
											icon="flip-vertical"
											label="Flip vertical"
											onPress={runAndClose(onFlipVertical)}
										/>
									)}
									{onReplaceImage && (
										<SheetRow
											icon="image-refresh-outline"
											label="Replace photo"
											onPress={runAndClose(onReplaceImage)}
										/>
									)}
									{onToggleStretch && (
										<SheetRow
											icon="arrow-expand-horizontal"
											label="Free resize"
											checked={stretched}
											onPress={runAndClose(onToggleStretch)}
										/>
									)}
									{onSeparate && (
										<SheetRow
											icon="call-split"
											label="Separate"
											onPress={runAndClose(onSeparate)}
										/>
									)}
									<SheetRow
										icon="content-copy"
										label="Copy"
										onPress={runAndClose(onCopy)}
									/>
									{onPaste && (
										<SheetRow
											icon="content-paste"
											label="Paste"
											onPress={runAndClose(onPaste)}
										/>
									)}
									{onCopyStyle && (
										<SheetRow
											icon="format-paint"
											label="Copy style"
											onPress={runAndClose(onCopyStyle)}
										/>
									)}
									{onPasteStyle && (
										<SheetRow
											icon="content-paste"
											label="Paste style"
											onPress={runAndClose(onPasteStyle)}
										/>
									)}
									{saveToKit && (
										<SheetRow
											icon="view-grid-plus-outline"
											label={saveToKit.label}
											disabled={saveToKit.disabled}
											onPress={runAndClose(saveToKit.onPress)}
										/>
									)}
								</View>
							</SheetScrollView>
						</BottomSheet>
					</View>
				)}
				{sheet === "frame" && imageFrame && (
					<View accessibilityViewIsModal style={styles.sheetColumn}>
						<BottomSheet
							title="Frame"
							closeLabel="Close frame"
							onClose={onClose}
						>
							<SheetScrollView contentContainerStyle={styles.styleSheetBody}>
								<ImageFrameSheetContent
									layer={imageFrame}
									onRestylePreview={onRestylePreview}
									onClose={onClose}
								/>
							</SheetScrollView>
						</BottomSheet>
					</View>
				)}
				{sheet === "style" && hasStyle && (
					<View accessibilityViewIsModal style={styles.sheetColumn}>
						<BottomSheet
							title="Style"
							closeLabel="Close style"
							onClose={onClose}
						>
							<SheetScrollView contentContainerStyle={styles.styleSheetBody}>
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
											onEyedropper={runAndClose(color.onEyedropper)}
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
								{blend && (
									<View style={styles.sheetSection}>
										<Text style={styles.sectionLabel}>Blend</Text>
										<BlendOptions value={blend.value} onPick={blend.onPick} />
									</View>
								)}
							</SheetScrollView>
						</BottomSheet>
					</View>
				)}
			</View>
		</Modal>
	);
}

export function SheetRow({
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
	onPress: (event: GestureResponderEvent) => void;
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
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.96 }],
	},
	disabled: {
		opacity: 0.35,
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
});
