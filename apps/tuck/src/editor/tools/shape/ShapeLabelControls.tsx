import { StyleSheet, View } from "react-native";
import { NumberField } from "@/ui/controls/NumberField";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { BarChip } from "../../controls/BarControls";
import { ColorChip, ColorOptions } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PanelButton } from "../../controls/PanelButton";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { ToolSlider, useSliderDraft } from "../../controls/SizeControls";
import {
	ALIGN_ICONS,
	ALIGN_NAMES,
	ALIGNS,
	FontChip,
	FontPicker,
} from "../../controls/TextControls";
import {
	MAX_SHAPE_LABEL_FONT_SIZE,
	MIN_SHAPE_LABEL_FONT_SIZE,
	type ShapeLabelStyleEdit,
	type ShapeLayer,
	shapeHasLabel,
	shapeLabelAlign,
	shapeLabelColor,
	shapeLabelFont,
	shapeLabelFontSize,
} from "../../layers/shape/shape";
import { useStore } from "../../store";
import { useColorTarget } from "../editorContext";

const DOCK_SLIDER_MIN = 12;
const DOCK_SLIDER_MAX = 96;

function sizeToSlider(size: number): number {
	return Math.min(
		1,
		Math.max(0, (size - DOCK_SLIDER_MIN) / (DOCK_SLIDER_MAX - DOCK_SLIDER_MIN)),
	);
}

function sliderToSize(along: number): number {
	return Math.round(
		DOCK_SLIDER_MIN + along * (DOCK_SLIDER_MAX - DOCK_SLIDER_MIN),
	);
}

/** Wide right-inspector "Text" section for a labeled shape layer. */
export function ShapeLabelProperties({
	layer,
	onEditText,
}: {
	layer: ShapeLayer;
	onEditText: () => void;
}) {
	const { setShapeStyle } = useStore((state) => state.actions);
	const updateLabelStyle = (patch: ShapeLabelStyleEdit) =>
		setShapeStyle(layer.id, { labelStyle: patch });

	const font = shapeLabelFont(layer);
	const align = shapeLabelAlign(layer);
	const fontSize = shapeLabelFontSize(layer);
	const scaleY = Math.abs(layer.transform.scaleY) || 1;
	const docSize = Math.round(fontSize * scaleY);
	const resolvedColor = shapeLabelColor(layer);
	const explicitColor = layer.labelStyle?.color ?? null;
	const labelColor = useColorTarget((color) => updateLabelStyle({ color }));

	if (!shapeHasLabel(layer)) return null;

	return (
		<PropertyRows>
			<View style={styles.editRow}>
				<PanelButton
					label="Edit text"
					text="Edit text"
					icon="cursor-text"
					onPress={onEditText}
				/>
			</View>
			<PropertyRow label="Font">
				<FontChip
					font={font}
					showIcon={false}
					flexible
					onPick={(next) => updateLabelStyle({ font: next })}
				/>
			</PropertyRow>
			<PropertyRow label="Size">
				<NumberField
					accessibilityLabel="Label text size"
					value={docSize}
					unit="px"
					onCommit={(nextDocSize) => {
						if (nextDocSize < MIN_SHAPE_LABEL_FONT_SIZE) return;
						updateLabelStyle({
							fontSize: Math.round(nextDocSize / scaleY),
						});
					}}
				/>
			</PropertyRow>
			<PropertyRow label="Alignment">
				<OptionSegments
					label="Label alignment"
					iconsOnly
					variant="track"
					options={ALIGNS.map((each) => ({
						title: ALIGN_NAMES[each],
						icon: ALIGN_ICONS[each],
					}))}
					selected={ALIGNS.indexOf(align)}
					onSelect={(index) => updateLabelStyle({ align: ALIGNS[index] })}
				/>
			</PropertyRow>
			<PropertyRow label="Color">
				<ColorChip
					label="Label text color"
					value={explicitColor}
					swatchColor={resolvedColor}
					noneLabel="Auto"
					customColor={labelColor.customColor}
					onPick={(color) => updateLabelStyle({ color })}
					onPickCustom={labelColor.onPickCustom}
					onEyedropper={labelColor.onEyedropper}
				/>
			</PropertyRow>
		</PropertyRows>
	);
}

const noop = () => {};

/** Compact above-dock "Text" popover chip in `ShapeStyleDock` for labeled shapes. */
export function ShapeLabelDockChip({
	layer,
	onEditText,
}: {
	layer: ShapeLayer;
	onEditText?: () => void;
}) {
	const { setShapeStyle } = useStore((state) => state.actions);
	const updateLabelStyle = (patch: ShapeLabelStyleEdit) =>
		setShapeStyle(layer.id, { labelStyle: patch });

	const font = shapeLabelFont(layer);
	const align = shapeLabelAlign(layer);
	const fontSize = shapeLabelFontSize(layer);
	const explicitColor = layer.labelStyle?.color ?? null;
	const labelColor = useColorTarget((color) => updateLabelStyle({ color }));
	const { draft, move, end } = useSliderDraft(
		sizeToSlider(fontSize),
		noop,
		noop,
		(along) => updateLabelStyle({ fontSize: sliderToSize(along) }),
	);
	const shownSize = draft === null ? fontSize : sliderToSize(draft);

	if (!shapeHasLabel(layer)) return null;

	return (
		<BarChip label="Text" icon="format-text" text="Text" placement="above">
			{(close) => (
				<View style={styles.dockPopover}>
					{onEditText && (
						<View style={styles.dockEditRow}>
							<PanelButton
								label="Edit text"
								text="Edit text"
								icon="cursor-text"
								onPress={() => {
									close();
									onEditText();
								}}
							/>
						</View>
					)}
					<View style={styles.dockSection}>
						<Text style={styles.dockLabel}>Font</Text>
						<FontPicker
							bleed={false}
							value={font}
							onPick={(next) => updateLabelStyle({ font: next })}
						/>
					</View>
					<View style={styles.dockAlignRow}>
						<Text style={styles.dockLabel}>Alignment</Text>
						<OptionSegments
							label="Label alignment"
							iconsOnly
							variant="track"
							options={ALIGNS.map((each) => ({
								title: ALIGN_NAMES[each],
								icon: ALIGN_ICONS[each],
							}))}
							selected={ALIGNS.indexOf(align)}
							onSelect={(index) => updateLabelStyle({ align: ALIGNS[index] })}
						/>
					</View>
					<View style={styles.dockSection}>
						<ToolSlider
							label="Text size"
							value={draft ?? sizeToSlider(fontSize)}
							valueText={`${shownSize} px`}
							numeric={{
								value: shownSize,
								unit: "px",
								accessibilityLabel: "Label text size in pixels",
								min: MIN_SHAPE_LABEL_FONT_SIZE,
								max: MAX_SHAPE_LABEL_FONT_SIZE,
								onCommit: (next) => updateLabelStyle({ fontSize: next }),
							}}
							thumbColor={colors.textPrimary}
							onMove={move}
							onEnd={end}
							onStep={(step) =>
								updateLabelStyle({ fontSize: fontSize + step * 2 })
							}
						/>
					</View>
					<View style={styles.dockSection}>
						<Text style={styles.dockLabel}>Color</Text>
						<ColorOptions
							value={explicitColor}
							noneLabel="Auto"
							customColor={labelColor.customColor}
							onPick={(color) => updateLabelStyle({ color })}
							onPickCustom={labelColor.onPickCustom}
							onEyedropper={labelColor.onEyedropper}
						/>
					</View>
				</View>
			)}
		</BarChip>
	);
}

const styles = StyleSheet.create({
	editRow: {
		flexDirection: "row",
	},
	dockPopover: {
		width: 264,
		padding: space.xs,
		gap: space.sm,
	},
	dockEditRow: {
		flexDirection: "row",
	},
	dockSection: {
		gap: space.xxs,
	},
	dockAlignRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.xs,
	},
	dockLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
});
