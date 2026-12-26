import { useRef, useState } from "react";
import {
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import { FadeRow } from "@/ui/controls/FadeRow";
import { RingChoice } from "@/ui/controls/RingChoice";
import { Segmented } from "@/ui/controls/Segmented";
import { Popover } from "@/ui/overlays/Popover";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { BarChip, BarGroup, BarSections } from "../../controls/BarControls";
import { ColorOptions, ColorSwatchRow } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import {
	ShadowPopover,
	ShadowSegments,
	shadowChipLabel,
	withShadowColor,
} from "../../controls/ShadowControls";
import { SizeDot } from "../../controls/SizeControls";
import { SHAPE_ICONS } from "../../controls/shapeIcons";
import { ToolButton, ToolRow } from "../../controls/ToolButton";
import { ToolChoices, ToolOption, ToolOptions } from "../../controls/ToolTray";
import type { EditorDocument } from "../../document/document";
import type { Size } from "../../document/geometry";
import {
	isLineShape,
	isPhotoSlot,
	SHAPE_NAMES,
	type ShapeKind,
	type ShapeLayer,
	shapeFillModes,
	shapeHasLabel,
	shapeStrokeStyles,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "../../layers/shape/shape";
import { useStore } from "../../store";
import { useColorTarget, useEditorContext } from "../editorContext";
import { BadgeDockChip, BadgeTrayOptions } from "./BadgeControls";
import { LineDockChip, LineTrayOptions } from "./LineStyleControls";
import { ShapeLabelDockChip } from "./ShapeLabelControls";
import {
	isQuickShape,
	QUICK_SHAPES,
	ShapeInnerRatioSlider,
	ShapePickerChip,
	ShapePickerGrid,
	ShapePointsControl,
	ShapeSidesControl,
} from "./ShapePicker";
import {
	FILL_MODE_LABELS,
	ShapeCornerRadiusSlider,
	ShapeSizeOptions,
	STROKE_STYLE_LABELS,
	StrokeStyleGlyph,
	shapeDotSize,
} from "./ShapeStyleControls";
import {
	type ShapeSettings,
	settingsFillMode,
	withFillMode,
	withShapeKind,
} from "./shapeSettings";
import { type ShapeController, useSelectedShapeStyle } from "./useShapeTool";

const PHOTO_SLOT_OPTIONS = [{ title: "Off" }, { title: "On" }] as const;
// Of the window's height, so the shape being styled stays in view above it.
const TRAY_HEIGHT_SHARE = 0.4;

export function ShapeStyleDock({
	layer,
	documentSize,
	onEditText,
	onRestylePreview,
}: {
	layer: ShapeLayer;
	documentSize: Size;
	onEditText?: () => void;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const controller = useSelectedShapeStyle(
		layer,
		documentSize,
		onRestylePreview,
	);
	const { settings, change, preview, endPreview } = controller;
	const { setShapePhotoSlot } = useStore((state) => state.actions);
	const isBox = !isLineShape(settings.shape);
	const hasFill = isBox && settingsFillMode(settings) !== "outline";
	const hasCorners = supportsCornerRadius(settings.shape);
	const strokeColor = useColorTarget((color) =>
		change((current) => ({ ...current, color })),
	);
	const fillColor = useColorTarget((color) =>
		change((current) => ({ ...current, fillColor: color })),
	);
	const shadowColor = useColorTarget((color) =>
		change((current) => withShadowColor(current, color)),
	);
	return (
		<View style={styles.dockColumn}>
			{/* Scrolls once a label's chip and a line's chips crowd a phone's width. */}
			<FadeRow
				style={styles.dockChips}
				contentStyle={styles.dockChipsContent}
				contentKey={layer.id}
			>
				<BarSections>
					<BarGroup>
						<ShapePickerChip
							selected={settings.shape}
							text={SHAPE_NAMES[settings.shape]}
							placement="above"
							onSelect={(shape) =>
								change((current) => withShapeKind(current, shape))
							}
						/>
					</BarGroup>
					<BarGroup>
						<BarChip
							label="Stroke style"
							placement="above"
							glyph={
								<StrokeStyleGlyph
									style={settings.strokeStyle}
									color={colors.textPrimary}
								/>
							}
						>
							{(close) => (
								<ToolChoices nowrap>
									{shapeStrokeStyles.map((style) => (
										<RingChoice
											key={style}
											variant="highlight"
											label={STROKE_STYLE_LABELS[style]}
											selected={settings.strokeStyle === style}
											onPress={() => {
												change((current) => ({
													...current,
													strokeStyle: style,
												}));
												close();
											}}
										>
											{(ink) => <StrokeStyleGlyph style={style} color={ink} />}
										</RingChoice>
									))}
								</ToolChoices>
							)}
						</BarChip>
						<BarChip
							label="Stroke width"
							placement="above"
							glyph={
								<SizeDot
									size={shapeDotSize(settings.size)}
									color={colors.textPrimary}
								/>
							}
						>
							{(close) => (
								<ShapeSizeOptions
									controller={controller}
									nowrap
									onPickPreset={close}
								/>
							)}
						</BarChip>
						{!isBox && <LineDockChip controller={controller} />}
						{settings.shape === "badge" && (
							<BadgeDockChip controller={controller} />
						)}
						{shapeHasLabel(layer) && (
							<ShapeLabelDockChip layer={layer} onEditText={onEditText} />
						)}
						{isBox && (
							<BarChip
								label="Fill and geometry"
								placement="above"
								text={FILL_MODE_LABELS[settingsFillMode(settings)]}
							>
								<View style={styles.dockPopover}>
									<Segmented
										accessibilityLabel="Fill mode"
										options={shapeFillModes.map((mode) => ({
											title: FILL_MODE_LABELS[mode],
										}))}
										selected={shapeFillModes.indexOf(
											settingsFillMode(settings),
										)}
										onSelect={(index) => {
											const next = shapeFillModes[index];
											if (next) {
												change((current) => withFillMode(current, next));
											}
										}}
									/>
									{hasFill && (
										<View style={styles.dockPopoverSection}>
											<Text style={styles.dockPopoverLabel}>Fill</Text>
											<ColorOptions
												value={settings.fillColor}
												noneLabel="Match stroke"
												customColor={fillColor.customColor}
												onPick={(c) =>
													change((current) => ({ ...current, fillColor: c }))
												}
												onPickCustom={fillColor.onPickCustom}
												onPreview={(color) =>
													preview((current) => ({
														...current,
														fillColor: color,
													}))
												}
												onEndPreview={endPreview}
												onEyedropper={fillColor.onEyedropper}
											/>
										</View>
									)}
									{settings.shape === "polygon" && (
										<View style={styles.dockPopoverSection}>
											<Text style={styles.dockPopoverLabel}>Sides</Text>
											<ShapeSidesControl controller={controller} />
										</View>
									)}
									{settings.shape === "star" && (
										<>
											<View style={styles.dockPopoverSection}>
												<Text style={styles.dockPopoverLabel}>Points</Text>
												<ShapePointsControl controller={controller} />
											</View>
											<View style={styles.dockPopoverSection}>
												<Text style={styles.dockPopoverLabel}>
													Inner radius
												</Text>
												<ShapeInnerRatioSlider controller={controller} />
											</View>
										</>
									)}
									{hasCorners && (
										<View style={styles.dockPopoverSection}>
											<Text style={styles.dockPopoverLabel}>Corner radius</Text>
											<ShapeCornerRadiusSlider controller={controller} />
										</View>
									)}
									{settings.shape === "rectangle" && (
										<View style={styles.dockPopoverSection}>
											<Text style={styles.dockPopoverLabel}>Photo slot</Text>
											<OptionSegments
												label="Photo slot"
												variant="track"
												stretch
												options={PHOTO_SLOT_OPTIONS}
												selected={isPhotoSlot(layer) ? 1 : 0}
												onSelect={(index) =>
													setShapePhotoSlot(layer.id, index === 1)
												}
											/>
										</View>
									)}
								</View>
							</BarChip>
						)}
						<BarChip
							label="Shadow"
							placement="above"
							icon="box-shadow"
							text={shadowChipLabel(settings.shadow)}
						>
							{(close) => (
								<ShadowPopover
									value={settings.shadow}
									customColor={shadowColor.customColor}
									onChange={(shadow) =>
										change((current) => ({ ...current, shadow }))
									}
									onPickCustom={shadowColor.onPickCustom}
									onPreview={(shadow) =>
										preview((current) => ({ ...current, shadow }))
									}
									onEndPreview={endPreview}
									onEyedropper={shadowColor.onEyedropper}
									onClose={close}
								/>
							)}
						</BarChip>
					</BarGroup>
				</BarSections>
			</FadeRow>
			<View style={styles.dockRow}>
				<ColorSwatchRow
					value={settings.color}
					customColor={strokeColor.customColor}
					onPick={(color) => change((current) => ({ ...current, color }))}
					onPickCustom={strokeColor.onPickCustom}
					onEyedropper={strokeColor.onEyedropper}
				/>
			</View>
		</View>
	);
}

export function ShapePanel({
	controller: { settings, change },
}: {
	controller: ShapeController;
}) {
	const { trayOpen, toggleTray } = useEditorContext();
	const [pickerOpen, setPickerOpen] = useState(false);
	const moreRef = useRef<ViewInstance>(null);
	const nonQuick = !isQuickShape(settings.shape);

	const selectShape = (shape: ShapeKind) => {
		if (settings.shape === shape) {
			toggleTray();
		} else {
			change((current) => withShapeKind(current, shape));
		}
	};

	return (
		<>
			<ToolRow>
				{QUICK_SHAPES.map((shape) => (
					<ToolButton
						key={shape}
						label={SHAPE_NAMES[shape]}
						icon={SHAPE_ICONS[shape]}
						selected={settings.shape === shape}
						onPress={() => selectShape(shape)}
					/>
				))}
				<ToolButton
					buttonRef={moreRef}
					label={nonQuick ? SHAPE_NAMES[settings.shape] : "More"}
					icon={nonQuick ? SHAPE_ICONS[settings.shape] : "tuck:shapes"}
					selected={nonQuick}
					open={pickerOpen}
					onPress={() => setPickerOpen((open) => !open)}
				/>
				<ToolButton
					label="Style"
					icon="palette-outline"
					glyph={<StyleGlyph settings={settings} />}
					open={trayOpen}
					onPress={toggleTray}
				/>
			</ToolRow>
			<Popover
				anchor={moreRef}
				open={pickerOpen}
				onClose={() => setPickerOpen(false)}
				label="More shapes"
				placement="above"
			>
				<ShapePickerGrid
					selected={settings.shape}
					onSelect={(shape) => {
						change((current) => withShapeKind(current, shape));
						setPickerOpen(false);
					}}
				/>
			</Popover>
		</>
	);
}

export function ShapeTray({ controller }: { controller: ShapeController }) {
	const { settings, change, preview, endPreview } = controller;
	const { bottomInset, rightInset, closeTray } = useEditorContext();
	const { height: windowHeight } = useWindowDimensions();
	const isBox = !isLineShape(settings.shape);
	const hasFill = isBox && settingsFillMode(settings) !== "outline";
	const hasCorners = supportsCornerRadius(settings.shape);
	const strokeColor = useColorTarget((color) =>
		change((current) => ({ ...current, color })),
	);
	const fillColor = useColorTarget((color) =>
		change((current) => ({ ...current, fillColor: color })),
	);
	const shadowColor = useColorTarget((color) =>
		change((current) => withShadowColor(current, color)),
	);

	return (
		<ToolOptions
			closeLabel="Close shape options"
			bottomInset={bottomInset}
			rightInset={rightInset}
			onClose={closeTray}
			dismissOnOutsidePress={false}
			maxHeight={Math.round(windowHeight * TRAY_HEIGHT_SHARE)}
		>
			{!isBox && <LineTrayOptions controller={controller} />}
			{settings.shape === "badge" && (
				<BadgeTrayOptions controller={controller} />
			)}
			{settings.shape === "polygon" && (
				<ToolOption label="Sides">
					<ShapeSidesControl controller={controller} />
				</ToolOption>
			)}
			{settings.shape === "star" && (
				<>
					<ToolOption label="Points">
						<ShapePointsControl controller={controller} />
					</ToolOption>
					<ToolOption label="Inner radius">
						<ShapeInnerRatioSlider controller={controller} />
					</ToolOption>
				</>
			)}
			{isBox && (
				<ToolOption label="Look">
					<Segmented
						accessibilityLabel="Fill mode"
						options={shapeFillModes.map((mode) => ({
							title: FILL_MODE_LABELS[mode],
						}))}
						selected={shapeFillModes.indexOf(settingsFillMode(settings))}
						onSelect={(index) => {
							const next = shapeFillModes[index];
							if (next) {
								change((current) => withFillMode(current, next));
							}
						}}
					/>
				</ToolOption>
			)}
			<ToolOption label={hasFill ? "Stroke" : "Color"}>
				<ColorOptions
					value={settings.color}
					customColor={strokeColor.customColor}
					onPick={(c) => c && change((current) => ({ ...current, color: c }))}
					onPickCustom={strokeColor.onPickCustom}
					onPreview={(color) => preview((current) => ({ ...current, color }))}
					onEndPreview={endPreview}
					onEyedropper={strokeColor.onEyedropper}
				/>
			</ToolOption>
			{hasFill && (
				<ToolOption label="Fill">
					<ColorOptions
						value={settings.fillColor}
						noneLabel="Match stroke"
						customColor={fillColor.customColor}
						onPick={(c) => change((current) => ({ ...current, fillColor: c }))}
						onPickCustom={fillColor.onPickCustom}
						onPreview={(color) =>
							preview((current) => ({ ...current, fillColor: color }))
						}
						onEndPreview={endPreview}
						onEyedropper={fillColor.onEyedropper}
					/>
				</ToolOption>
			)}
			<ToolOption label="Style">
				<ToolChoices>
					{shapeStrokeStyles.map((style) => (
						<RingChoice
							key={style}
							variant="highlight"
							label={STROKE_STYLE_LABELS[style]}
							selected={settings.strokeStyle === style}
							onPress={() => {
								change((current) => ({ ...current, strokeStyle: style }));
							}}
						>
							{(ink) => <StrokeStyleGlyph style={style} color={ink} />}
						</RingChoice>
					))}
				</ToolChoices>
			</ToolOption>
			<ToolOption label="Size">
				<ShapeSizeOptions controller={controller} />
			</ToolOption>
			{hasCorners && (
				<ToolOption label="Corner radius">
					<ShapeCornerRadiusSlider controller={controller} />
				</ToolOption>
			)}
			<ToolOption label="Shadow">
				<ShadowSegments
					value={settings.shadow}
					onChange={(shadow) => change((current) => ({ ...current, shadow }))}
				/>
			</ToolOption>
			{settings.shadow && (
				<ToolOption label="Shadow color">
					<ColorOptions
						value={settings.shadow.color}
						customColor={shadowColor.customColor}
						onPick={(color) =>
							color &&
							settings.shadow &&
							change((current) => withShadowColor(current, color))
						}
						onPickCustom={shadowColor.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview((current) => withShadowColor(current, color))
						}
						onEndPreview={endPreview}
						onEyedropper={shadowColor.onEyedropper}
					/>
				</ToolOption>
			)}
		</ToolOptions>
	);
}

function StyleGlyph({ settings }: { settings: ShapeSettings }) {
	const isBox = !isLineShape(settings.shape);
	const fillMode = isBox ? settingsFillMode(settings) : "outline";
	const fill = settings.fillColor ?? settings.color;
	const borderStyle =
		settings.strokeStyle === "dashed"
			? "dashed"
			: settings.strokeStyle === "dotted"
				? "dotted"
				: "solid";
	return (
		<View
			style={[
				styles.colorTile,
				fillMode === "outline"
					? { borderWidth: 2.5, borderColor: settings.color, borderStyle }
					: { borderWidth: 2, borderColor: settings.color, borderStyle },
			]}
		>
			{fillMode !== "outline" && (
				<View
					style={[
						StyleSheet.absoluteFill,
						{
							backgroundColor: fill,
							opacity: fillMode === "tinted" ? TINT_FILL_OPACITY : 1,
						},
					]}
				/>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	dockColumn: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
		gap: space.xs,
	},
	dockRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
	},
	dockChips: {
		alignSelf: "stretch",
	},
	// Grows to the row's width so the chips stay centered until they overflow.
	dockChipsContent: {
		flexGrow: 1,
		justifyContent: "center",
		alignItems: "center",
		paddingHorizontal: space.sm,
	},
	dockPopover: {
		gap: space.sm,
		minWidth: 240,
	},
	dockPopoverSection: {
		gap: space.xxs,
	},
	dockPopoverLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
	colorTile: {
		width: 22,
		height: 22,
		borderRadius: 6,
		overflow: "hidden",
		borderWidth: 1,
		borderColor: colors.swatchRing,
	},
});
