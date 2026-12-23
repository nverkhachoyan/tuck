import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, numerals, space, typography } from "@/ui/theme";
import { BarChip, BarGroup, BarSections } from "../../controls/BarControls";
import { ColorChip } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { ShadowPopover, shadowChipLabel } from "../../controls/ShadowControls";
import { SizeDot } from "../../controls/SizeControls";
import { SHAPE_ICONS } from "../../controls/shapeIcons";
import {
	isLineShape,
	SHAPE_NAMES,
	shapeFillModes,
	shapeStrokeStyles,
	supportsCornerRadius,
} from "../../layers/shape/shape";
import { useColorTarget } from "../editorContext";
import { BadgeSequenceSegments, BadgeValueChip } from "./BadgeControls";
import { LineEndsChip, LineRoutingSegments } from "./LineStyleControls";
import {
	QUICK_SHAPES,
	ShapeInnerRatioSlider,
	ShapePickerChip,
	ShapePointsControl,
	ShapeSidesControl,
} from "./ShapePicker";
import {
	FILL_MODE_LABELS,
	ShapeCornerRadiusSlider,
	ShapeSizeOptions,
	shapeDotSize,
	strokeStyleOptions,
} from "./ShapeStyleControls";
import {
	settingsCornerRadius,
	settingsFillMode,
	shapeSizePx,
	withFillMode,
	withShapeKind,
} from "./shapeSettings";
import type { ShapeController } from "./useShapeTool";

export function ShapeBar({ controller }: { controller: ShapeController }) {
	const { settings, change, preview, endPreview, shortSide } = controller;
	const isBox = !isLineShape(settings.shape);
	const hasFill = isBox && settingsFillMode(settings) !== "outline";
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
						selected={shapeFillModes.indexOf(settingsFillMode(settings))}
						onSelect={(index) => {
							const next = shapeFillModes[index];
							if (next && next !== settingsFillMode(settings)) {
								change(withFillMode(settings, next));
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
						text={`${settingsCornerRadius(settings)} px`}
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
							<Text style={styles.popoverLabel}>Sides</Text>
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
						<View style={styles.popover}>
							<View style={styles.popoverSection}>
								<Text style={styles.popoverLabel}>Points</Text>
								<ShapePointsControl controller={controller} />
							</View>
							<View style={styles.popoverSection}>
								<Text style={styles.popoverLabel}>Inner radius</Text>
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
						<ShadowPopover
							value={settings.shadow}
							customColor={shadowColor.customColor}
							onChange={(shadow) => change({ ...settings, shadow })}
							onPickCustom={shadowColor.onPickCustom}
							onPreview={(shadow) => preview({ ...settings, shadow })}
							onEndPreview={endPreview}
							onEyedropper={shadowColor.onEyedropper}
							onClose={close}
						/>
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

const styles = StyleSheet.create({
	barPopover: {
		gap: space.xxs,
		minWidth: 220,
	},
	popover: {
		gap: space.sm,
		minWidth: 240,
	},
	popoverSection: {
		gap: space.xxs,
	},
	popoverLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
});
