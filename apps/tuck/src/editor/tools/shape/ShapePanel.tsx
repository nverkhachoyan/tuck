import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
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
import { colors, numerals, space, typography } from "@/ui/theme";
import { BarChip, BarGroup, BarSections } from "../../controls/BarControls";
import {
	ColorChip,
	ColorOptions,
	ColorSwatchRow,
} from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import {
	dotSizeFor,
	SIZE_DOTS,
	SizeDot,
	ToolSlider,
	useSliderDraft,
} from "../../controls/SizeControls";
import { SHAPE_ICONS } from "../../controls/shapeIcons";
import { ToolButton, ToolRow } from "../../controls/ToolButton";
import { ToolChoices, ToolOption, ToolOptions } from "../../controls/ToolTray";
import type { EditorDocument } from "../../document/document";
import type { Size } from "../../document/geometry";
import {
	crispShadow,
	type LayerShadow,
	matchingShadowPreset,
	shadowsEqual,
	softShadow,
} from "../../layers/shadow";
import {
	isLineShape,
	SHAPE_NAMES,
	SHAPE_SIZES,
	type ShapeFillMode,
	type ShapeKind,
	type ShapeLayer,
	type ShapeStrokeStyle,
	shapeFillModes,
	shapeHasLabel,
	shapeStrokeStyles,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "../../layers/shape/shape";
import { useColorTarget, useEditorContext } from "../editorContext";
import {
	BadgeDockChip,
	BadgePropertyRows,
	BadgeSequenceSegments,
	BadgeTrayOptions,
	BadgeValueChip,
} from "./BadgeControls";
import {
	LineDockChip,
	LineEndsChip,
	LinePropertyRows,
	LineRoutingSegments,
	LineTrayOptions,
} from "./LineStyleControls";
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
	type ShapeSettings,
	shapePresetIndex,
	shapeSizePx,
	shapeSizeToSlider,
	sliderToShapeSize,
	stepShapeSize,
	withCornerRadius,
	withShapeKind,
	withShapeSize,
	withShapeSizePx,
} from "./shapeSettings";
import {
	type ShapeController,
	type ShapeStyleControls,
	useSelectedShapeStyle,
} from "./useShapeTool";

const FILL_MODE_LABELS: Record<ShapeFillMode, string> = {
	outline: "Outline",
	filled: "Filled",
	tinted: "Tinted",
};

const STROKE_STYLE_LABELS: Record<ShapeStrokeStyle, string> = {
	solid: "Solid",
	dashed: "Dashed",
	dotted: "Dotted",
	rough: "Sketchy",
};

const SHADOW_OPTIONS = [
	{ title: "Off" },
	{ title: "Soft" },
	{ title: "Crisp" },
] as const;

function selectedShadowIndex(shadow: LayerShadow | null): number {
	if (!shadow) return 0;
	const preset = matchingShadowPreset(shadow);
	return preset === "soft" ? 1 : preset === "crisp" ? 2 : -1;
}

function nextShadowForIndex(
	current: LayerShadow | null,
	index: number,
): LayerShadow | null {
	if (index === 0) return null;
	if (index === 1) return softShadow(current?.color);
	if (index === 2) return crispShadow(current?.color);
	return current;
}

function shadowChipLabel(shadow: LayerShadow | null): string {
	if (!shadow) return "Shadow";
	const preset = matchingShadowPreset(shadow);
	if (preset === "soft") return "Soft";
	if (preset === "crisp") return "Crisp";
	return "Shadow";
}

function ShapeShadowSegments({
	settings,
	change,
}: {
	settings: ShapeSettings;
	change: (next: ShapeSettings) => void;
}) {
	return (
		<OptionSegments
			label="Shadow"
			variant="track"
			stretch
			options={SHADOW_OPTIONS}
			selected={selectedShadowIndex(settings.shadow)}
			onSelect={(index) => {
				const next = nextShadowForIndex(settings.shadow, index);
				if (!shadowsEqual(next, settings.shadow)) {
					change({ ...settings, shadow: next });
				}
			}}
		/>
	);
}

function ShapeShadowPopover({
	controller: { settings, change, preview, endPreview },
	onClose,
}: {
	controller: ShapeStyleControls;
	onClose: () => void;
}) {
	const shadow = settings.shadow;
	const shadowColor = useColorTarget((color) => {
		if (!shadow) return;
		change({ ...settings, shadow: { ...shadow, color } });
	});
	return (
		<View style={styles.dockPopover}>
			<View style={styles.dockPopoverSection}>
				<Text style={styles.dockPopoverLabel}>Shadow</Text>
				<ShapeShadowSegments settings={settings} change={change} />
			</View>
			{shadow && (
				<View style={styles.dockPopoverSection}>
					<Text style={styles.dockPopoverLabel}>Shadow color</Text>
					<ColorOptions
						value={shadow.color}
						customColor={shadowColor.customColor}
						onPick={(color) =>
							color && change({ ...settings, shadow: { ...shadow, color } })
						}
						onPickCustom={shadowColor.onPickCustom}
						onPreview={(color) =>
							preview({ ...settings, shadow: { ...shadow, color } })
						}
						onEndPreview={endPreview}
						onEyedropper={() => {
							onClose();
							shadowColor.onEyedropper();
						}}
					/>
				</View>
			)}
		</View>
	);
}

function StrokeStyleGlyph({
	style,
	color,
}: {
	style: ShapeStrokeStyle;
	color: string;
}) {
	if (style === "solid") {
		return (
			<View style={styles.strokeGlyph}>
				<View style={[styles.glyphSolid, { backgroundColor: color }]} />
			</View>
		);
	}
	if (style === "dashed") {
		return (
			<View style={styles.strokeGlyph}>
				<View style={[styles.glyphDash, { backgroundColor: color }]} />
				<View style={[styles.glyphDash, { backgroundColor: color }]} />
				<View style={[styles.glyphDash, { backgroundColor: color }]} />
			</View>
		);
	}
	if (style === "dotted") {
		return (
			<View style={styles.strokeGlyph}>
				<View style={[styles.glyphDot, { backgroundColor: color }]} />
				<View style={[styles.glyphDot, { backgroundColor: color }]} />
				<View style={[styles.glyphDot, { backgroundColor: color }]} />
				<View style={[styles.glyphDot, { backgroundColor: color }]} />
			</View>
		);
	}
	return (
		<View style={styles.strokeGlyph}>
			<MaterialCommunityIcons name="tilde" size={18} color={color} />
		</View>
	);
}

function strokeStyleOptions() {
	return shapeStrokeStyles.map((style) => ({
		title: STROKE_STYLE_LABELS[style],
		glyph: (ink: string) => <StrokeStyleGlyph style={style} color={ink} />,
	}));
}

function shapeDotSize(share: number): number {
	return dotSizeFor(
		shapeSizeToSlider(share),
		shapeSizeToSlider(SHAPE_SIZES[0]),
		shapeSizeToSlider(SHAPE_SIZES[SHAPE_SIZES.length - 1]),
	);
}

function ShapeSizeOptions({
	controller: { settings, change, preview, endPreview, shortSide },
	nowrap = false,
	showPresets = true,
	onPickPreset,
}: {
	controller: ShapeStyleControls;
	nowrap?: boolean;
	showPresets?: boolean;
	onPickPreset?: () => void;
}) {
	const saved = settings.size;
	const sized = (along: number) =>
		withShapeSize(settings, sliderToShapeSize(along));
	const { draft, move, end } = useSliderDraft(
		shapeSizeToSlider(saved),
		(along) => preview(sized(along)),
		endPreview,
		(along) => change(sized(along)),
	);
	const [scrubPx, setScrubPx] = useState<number | null>(null);
	const share =
		scrubPx !== null
			? withShapeSizePx(settings, scrubPx, shortSide).size
			: draft === null
				? saved
				: sliderToShapeSize(draft);
	const px = scrubPx ?? shapeSizePx(share, shortSide);
	const chosen = shapePresetIndex(share);
	return (
		<View style={styles.sizeOptions}>
			{showPresets && (
				<ToolChoices nowrap={nowrap}>
					{SHAPE_SIZES.map((preset, index) => (
						<RingChoice
							key={preset}
							label={`Size ${index + 1} of ${SHAPE_SIZES.length}`}
							selected={index === chosen}
							onPress={() => {
								change(withShapeSize(settings, preset));
								onPickPreset?.();
							}}
						>
							<SizeDot size={SIZE_DOTS[index]} color={settings.color} />
						</RingChoice>
					))}
				</ToolChoices>
			)}
			<ToolSlider
				label="Stroke width"
				value={draft ?? shapeSizeToSlider(share)}
				valueText={`${px} px`}
				numeric={{
					value: px,
					unit: "px",
					accessibilityLabel: "Stroke width in pixels",
					min: 1,
					max: shortSide,
					onCommit: (nextPx) => {
						const next = withShapeSizePx(settings, nextPx, shortSide);
						if (next !== settings) change(next);
					},
					onScrub: (nextPx) => {
						setScrubPx(nextPx);
						preview(withShapeSizePx(settings, nextPx, shortSide));
					},
					onScrubEnd: () => {
						setScrubPx(null);
						endPreview();
					},
				}}
				thumbColor={settings.color}
				onMove={move}
				onEnd={end}
				onStep={(step) => {
					const next = stepShapeSize(settings, step);
					if (next !== settings) change(next);
				}}
			/>
		</View>
	);
}

function ShapeCornerRadiusSlider({
	controller: { settings, change, preview, endPreview, maxCornerRadius },
}: {
	controller: ShapeStyleControls;
}) {
	const max = Math.max(1, maxCornerRadius);
	const saved = Math.min(settings.cornerRadius, max);
	const toRadius = (along: number) => Math.round(along * max);
	const toAlong = (radius: number) => Math.min(1, Math.max(0, radius / max));
	const { draft, move, end } = useSliderDraft(
		toAlong(saved),
		(along) => preview(withCornerRadius(settings, toRadius(along))),
		endPreview,
		(along) => change(withCornerRadius(settings, toRadius(along))),
	);
	const [scrubPx, setScrubPx] = useState<number | null>(null);
	const px = scrubPx ?? (draft === null ? saved : toRadius(draft));
	return (
		<ToolSlider
			label="Corner radius"
			value={draft ?? toAlong(px)}
			now={Math.round(toAlong(px) * 100)}
			valueText={`${px} px`}
			numeric={{
				value: px,
				unit: "px",
				accessibilityLabel: "Corner radius in pixels",
				min: 0,
				max,
				onCommit: (nextPx) => {
					const next = withCornerRadius(settings, Math.min(max, nextPx));
					if (next !== settings) change(next);
				},
				onScrub: (nextPx) => {
					const clamped = Math.max(0, Math.min(max, nextPx));
					setScrubPx(clamped);
					preview(withCornerRadius(settings, clamped));
				},
				onScrubEnd: () => {
					setScrubPx(null);
					endPreview();
				},
			}}
			thumbColor={settings.color}
			onMove={move}
			onEnd={end}
			onStep={(step) => {
				const delta = Math.max(1, Math.round(max * 0.05));
				const next = withCornerRadius(
					settings,
					Math.min(max, Math.max(0, saved + step * delta)),
				);
				if (next !== settings) change(next);
			}}
		/>
	);
}

export function ShapeBar({ controller }: { controller: ShapeController }) {
	const { settings, change, preview, endPreview, shortSide } = controller;
	const isBox = !isLineShape(settings.shape);
	const hasFill = isBox && settings.fillMode !== "outline";
	const hasCorners = supportsCornerRadius(settings.shape);
	const quickIndex = QUICK_SHAPES.indexOf(settings.shape);
	const strokeColor = useColorTarget((color) => change({ ...settings, color }));
	const fillColor = useColorTarget((color) =>
		change({ ...settings, fillColor: color }),
	);
	const shadowColor = useColorTarget((color) => {
		if (!settings.shadow) return;
		change({ ...settings, shadow: { ...settings.shadow, color } });
	});
	const px = shapeSizePx(settings.size, shortSide);

	return (
		<BarSections>
			<BarGroup>
				<OptionSegments
					label="Quick shapes"
					iconsOnly
					options={QUICK_SHAPES.map((kind) => ({
						title: SHAPE_NAMES[kind],
						icon: SHAPE_ICONS[kind],
					}))}
					selected={quickIndex}
					onSelect={(index) => {
						const next = QUICK_SHAPES[index];
						if (next && next !== settings.shape) {
							change(withShapeKind(settings, next));
						}
					}}
				/>
				<ShapePickerChip
					selected={settings.shape}
					label={quickIndex === -1 ? "Choose shape" : "More shapes"}
					icon={quickIndex === -1 ? SHAPE_ICONS[settings.shape] : "tuck:shapes"}
					text={quickIndex === -1 ? SHAPE_NAMES[settings.shape] : undefined}
					onSelect={(shape) => change(withShapeKind(settings, shape))}
				/>
			</BarGroup>
			{!isBox && (
				<BarGroup>
					<LineRoutingSegments controller={controller} />
					<LineEndsChip controller={controller} />
				</BarGroup>
			)}
			{settings.shape === "badge" && (
				<BarGroup>
					<BadgeSequenceSegments controller={controller} />
					<BadgeValueChip controller={controller} />
				</BarGroup>
			)}
			{isBox && (
				<BarGroup>
					<OptionSegments
						label="Fill mode"
						options={shapeFillModes.map((mode) => ({
							title: FILL_MODE_LABELS[mode],
						}))}
						selected={shapeFillModes.indexOf(settings.fillMode)}
						onSelect={(index) => {
							const next = shapeFillModes[index];
							if (next && next !== settings.fillMode) {
								change({ ...settings, fillMode: next });
							}
						}}
					/>
				</BarGroup>
			)}
			<BarGroup>
				<ColorChip
					label={hasFill ? "Stroke color" : "Color"}
					title={hasFill ? "Stroke" : undefined}
					value={settings.color}
					customColor={strokeColor.customColor}
					onPick={(c) => c && change({ ...settings, color: c })}
					onPickCustom={strokeColor.onPickCustom}
					onPreview={(color) => preview({ ...settings, color })}
					onEndPreview={endPreview}
					onEyedropper={strokeColor.onEyedropper}
				/>
				{hasFill && (
					<ColorChip
						label="Fill color"
						title="Fill"
						value={settings.fillColor}
						swatchColor={settings.fillColor ?? settings.color}
						noneLabel="Match stroke"
						customColor={fillColor.customColor}
						onPick={(c) => change({ ...settings, fillColor: c })}
						onPickCustom={fillColor.onPickCustom}
						onPreview={(color) => preview({ ...settings, fillColor: color })}
						onEndPreview={endPreview}
						onEyedropper={fillColor.onEyedropper}
					/>
				)}
			</BarGroup>
			<BarGroup>
				<OptionSegments
					label="Stroke style"
					iconsOnly
					options={strokeStyleOptions()}
					selected={shapeStrokeStyles.indexOf(settings.strokeStyle)}
					onSelect={(index) => {
						const next = shapeStrokeStyles[index];
						if (next && next !== settings.strokeStyle) {
							change({ ...settings, strokeStyle: next });
						}
					}}
				/>
			</BarGroup>
			<BarGroup>
				<BarChip
					label="Stroke width"
					text={`${px} px`}
					textStyle={numerals}
					shortcut="[ ]"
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
				{hasCorners && (
					<BarChip
						label="Corner radius"
						icon="rounded-corner"
						text={`${settings.cornerRadius} px`}
						textStyle={numerals}
					>
						<ShapeCornerRadiusSlider controller={controller} />
					</BarChip>
				)}
				{settings.shape === "polygon" && (
					<BarChip
						label="Sides"
						icon="hexagon-outline"
						text={`${settings.sides}`}
						textStyle={numerals}
					>
						<View style={styles.barPopover}>
							<Text style={styles.dockPopoverLabel}>Sides</Text>
							<ShapeSidesControl controller={controller} />
						</View>
					</BarChip>
				)}
				{settings.shape === "star" && (
					<BarChip
						label="Star geometry"
						icon="star-outline"
						text={`${settings.points} pt · ${Math.round(settings.innerRatio * 100)}%`}
						textStyle={numerals}
					>
						<View style={styles.dockPopover}>
							<View style={styles.dockPopoverSection}>
								<Text style={styles.dockPopoverLabel}>Points</Text>
								<ShapePointsControl controller={controller} />
							</View>
							<View style={styles.dockPopoverSection}>
								<Text style={styles.dockPopoverLabel}>Inner radius</Text>
								<ShapeInnerRatioSlider controller={controller} />
							</View>
						</View>
					</BarChip>
				)}
			</BarGroup>
			<BarGroup>
				<BarChip
					label="Shadow"
					icon="box-shadow"
					text={shadowChipLabel(settings.shadow)}
				>
					{(close) => (
						<ShapeShadowPopover controller={controller} onClose={close} />
					)}
				</BarChip>
				{settings.shadow && (
					<ColorChip
						label="Shadow color"
						value={settings.shadow.color}
						customColor={shadowColor.customColor}
						onPick={(color) =>
							color &&
							settings.shadow &&
							change({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onPickCustom={shadowColor.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onEndPreview={endPreview}
						onEyedropper={shadowColor.onEyedropper}
					/>
				)}
			</BarGroup>
		</BarSections>
	);
}

export function ShapeProperties({
	layer,
	documentSize,
	onRestylePreview,
}: {
	layer: ShapeLayer;
	documentSize: Size;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const controller = useSelectedShapeStyle(
		layer,
		documentSize,
		onRestylePreview,
	);
	const { settings, change, preview, endPreview } = controller;
	const isBox = !isLineShape(settings.shape);
	const hasFill = isBox && settings.fillMode !== "outline";
	const hasCorners = supportsCornerRadius(settings.shape);
	const strokeColor = useColorTarget((color) => change({ ...settings, color }));
	const fillColor = useColorTarget((color) =>
		change({ ...settings, fillColor: color }),
	);
	const shadowColor = useColorTarget((color) => {
		if (!settings.shadow) return;
		change({ ...settings, shadow: { ...settings.shadow, color } });
	});
	return (
		<PropertyRows>
			<PropertyRow label="Shape">
				<ShapePickerChip
					selected={settings.shape}
					text={SHAPE_NAMES[settings.shape]}
					onSelect={(shape) => change(withShapeKind(settings, shape))}
				/>
			</PropertyRow>
			{!isBox && <LinePropertyRows controller={controller} />}
			{settings.shape === "badge" && (
				<BadgePropertyRows controller={controller} />
			)}
			{settings.shape === "polygon" && (
				<PropertyRow label="Sides" stacked>
					<ShapeSidesControl controller={controller} />
				</PropertyRow>
			)}
			{settings.shape === "star" && (
				<>
					<PropertyRow label="Points" stacked>
						<ShapePointsControl controller={controller} />
					</PropertyRow>
					<PropertyRow label="Inner radius" stacked>
						<ShapeInnerRatioSlider controller={controller} />
					</PropertyRow>
				</>
			)}
			{isBox && (
				<PropertyRow label="Look" stacked>
					<Segmented
						accessibilityLabel="Fill mode"
						options={shapeFillModes.map((mode) => ({
							title: FILL_MODE_LABELS[mode],
						}))}
						selected={shapeFillModes.indexOf(settings.fillMode)}
						onSelect={(index) => {
							const next = shapeFillModes[index];
							if (next && next !== settings.fillMode) {
								change({ ...settings, fillMode: next });
							}
						}}
					/>
				</PropertyRow>
			)}
			<PropertyRow label={hasFill ? "Stroke" : "Color"}>
				<ColorChip
					label={hasFill ? "Stroke color" : "Color"}
					value={settings.color}
					customColor={strokeColor.customColor}
					onPick={(color) => color && change({ ...settings, color })}
					onPickCustom={strokeColor.onPickCustom}
					onPreview={(color) => preview({ ...settings, color })}
					onEndPreview={endPreview}
					onEyedropper={strokeColor.onEyedropper}
				/>
			</PropertyRow>
			{hasFill && (
				<PropertyRow label="Fill">
					<ColorChip
						label="Fill color"
						value={settings.fillColor}
						swatchColor={settings.fillColor ?? settings.color}
						noneLabel="Match stroke"
						customColor={fillColor.customColor}
						onPick={(color) => change({ ...settings, fillColor: color })}
						onPickCustom={fillColor.onPickCustom}
						onPreview={(color) => preview({ ...settings, fillColor: color })}
						onEndPreview={endPreview}
						onEyedropper={fillColor.onEyedropper}
					/>
				</PropertyRow>
			)}
			<PropertyRow label="Style">
				<OptionSegments
					label="Stroke style"
					iconsOnly
					variant="track"
					options={strokeStyleOptions()}
					selected={shapeStrokeStyles.indexOf(settings.strokeStyle)}
					onSelect={(index) => {
						const next = shapeStrokeStyles[index];
						if (next && next !== settings.strokeStyle) {
							change({ ...settings, strokeStyle: next });
						}
					}}
				/>
			</PropertyRow>
			<PropertyRow label="Stroke width" stacked>
				<ShapeSizeOptions controller={controller} showPresets={false} />
			</PropertyRow>
			{hasCorners && (
				<PropertyRow label="Corner radius" stacked>
					<ShapeCornerRadiusSlider controller={controller} />
				</PropertyRow>
			)}
			<PropertyRow label="Shadow" stacked>
				<ShapeShadowSegments settings={settings} change={change} />
			</PropertyRow>
			{settings.shadow && (
				<PropertyRow label="Shadow color">
					<ColorChip
						label="Shadow color"
						value={settings.shadow.color}
						customColor={shadowColor.customColor}
						onPick={(color) =>
							color &&
							settings.shadow &&
							change({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onPickCustom={shadowColor.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onEndPreview={endPreview}
						onEyedropper={shadowColor.onEyedropper}
					/>
				</PropertyRow>
			)}
		</PropertyRows>
	);
}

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
	const isBox = !isLineShape(settings.shape);
	const hasFill = isBox && settings.fillMode !== "outline";
	const hasCorners = supportsCornerRadius(settings.shape);
	const strokeColor = useColorTarget((color) => change({ ...settings, color }));
	const fillColor = useColorTarget((color) =>
		change({ ...settings, fillColor: color }),
	);
	return (
		<View style={styles.dockColumn}>
			{/* Scrolls once a label's chip and a line's chips crowd a phone's width. */}
			<FadeRow style={styles.dockChips} contentStyle={styles.dockChipsContent}>
				<BarSections>
					<BarGroup>
						<ShapePickerChip
							selected={settings.shape}
							text={SHAPE_NAMES[settings.shape]}
							placement="above"
							onSelect={(shape) => change(withShapeKind(settings, shape))}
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
												if (style !== settings.strokeStyle) {
													change({ ...settings, strokeStyle: style });
												}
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
								text={FILL_MODE_LABELS[settings.fillMode]}
							>
								<View style={styles.dockPopover}>
									<Segmented
										accessibilityLabel="Fill mode"
										options={shapeFillModes.map((mode) => ({
											title: FILL_MODE_LABELS[mode],
										}))}
										selected={shapeFillModes.indexOf(settings.fillMode)}
										onSelect={(index) => {
											const next = shapeFillModes[index];
											if (next && next !== settings.fillMode) {
												change({ ...settings, fillMode: next });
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
												onPick={(c) => change({ ...settings, fillColor: c })}
												onPickCustom={fillColor.onPickCustom}
												onPreview={(color) =>
													preview({ ...settings, fillColor: color })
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
								<ShapeShadowPopover controller={controller} onClose={close} />
							)}
						</BarChip>
					</BarGroup>
				</BarSections>
			</FadeRow>
			<View style={styles.dockRow}>
				<ColorSwatchRow
					value={settings.color}
					customColor={strokeColor.customColor}
					onPick={(color) => change({ ...settings, color })}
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
			change(withShapeKind(settings, shape));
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
					compact
					selected={settings.shape}
					onSelect={(shape) => {
						if (shape !== settings.shape)
							change(withShapeKind(settings, shape));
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
	const hasFill = isBox && settings.fillMode !== "outline";
	const hasCorners = supportsCornerRadius(settings.shape);
	const strokeColor = useColorTarget((color) => change({ ...settings, color }));
	const fillColor = useColorTarget((color) =>
		change({ ...settings, fillColor: color }),
	);
	const shadowColor = useColorTarget((color) => {
		if (!settings.shadow) return;
		change({ ...settings, shadow: { ...settings.shadow, color } });
	});

	return (
		<ToolOptions
			closeLabel="Close shape options"
			bottomInset={bottomInset}
			rightInset={rightInset}
			onClose={closeTray}
			dismissOnOutsidePress={false}
			maxHeight={Math.round(windowHeight * 0.56)}
		>
			<ToolOption label="Shape">
				<ShapePickerGrid
					selected={settings.shape}
					onSelect={(shape) => {
						if (shape !== settings.shape)
							change(withShapeKind(settings, shape));
					}}
				/>
			</ToolOption>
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
						selected={shapeFillModes.indexOf(settings.fillMode)}
						onSelect={(index) => {
							const next = shapeFillModes[index];
							if (next && next !== settings.fillMode) {
								change({ ...settings, fillMode: next });
							}
						}}
					/>
				</ToolOption>
			)}
			<ToolOption label={hasFill ? "Stroke" : "Color"}>
				<ColorOptions
					value={settings.color}
					customColor={strokeColor.customColor}
					onPick={(c) => c && change({ ...settings, color: c })}
					onPickCustom={strokeColor.onPickCustom}
					onPreview={(color) => preview({ ...settings, color })}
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
						onPick={(c) => change({ ...settings, fillColor: c })}
						onPickCustom={fillColor.onPickCustom}
						onPreview={(color) => preview({ ...settings, fillColor: color })}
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
								if (style !== settings.strokeStyle) {
									change({ ...settings, strokeStyle: style });
								}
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
				<ShapeShadowSegments settings={settings} change={change} />
			</ToolOption>
			{settings.shadow && (
				<ToolOption label="Shadow color">
					<ColorOptions
						value={settings.shadow.color}
						customColor={shadowColor.customColor}
						onPick={(color) =>
							color &&
							settings.shadow &&
							change({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onPickCustom={shadowColor.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview({ ...settings, shadow: { ...settings.shadow, color } })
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
	const fillMode = isBox ? settings.fillMode : "outline";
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
	sizeOptions: {
		gap: space.xxs,
	},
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
	barPopover: {
		gap: space.xxs,
		minWidth: 220,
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
	strokeGlyph: {
		width: 18,
		height: 18,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 2,
	},
	glyphSolid: {
		width: 16,
		height: 2.5,
		borderRadius: 1.25,
	},
	glyphDash: {
		width: 4,
		height: 2.5,
		borderRadius: 1.25,
	},
	glyphDot: {
		width: 3,
		height: 3,
		borderRadius: 1.5,
	},
});
