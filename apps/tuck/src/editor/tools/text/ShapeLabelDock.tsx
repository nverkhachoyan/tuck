import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { ColorSwatches, customSwatch } from "../../controls/ColorControls";
import { PixelSlider } from "../../controls/SizeControls";
import { FontPicker } from "../../controls/TextControls";
import {
	MAX_SHAPE_LABEL_FONT_SIZE,
	MIN_SHAPE_LABEL_FONT_SIZE,
	type ShapeLabelStyleEdit,
	type ShapeLayer,
	shapeLabelAlign,
	shapeLabelColor,
	shapeLabelFont,
	shapeLabelFontSize,
} from "../../layers/shape/shape";
import { useEditorContext } from "../editorContext";
import { InlineTextColorPicker } from "./InlineTextColorPicker";
import { AlignButton, DockShell, DockTab, SwatchRow } from "./TextDockPanel";
import { NEXT_ALIGN } from "./textSettings";

type ShapeLabelTab = "font" | "color" | "size";

const SHAPE_LABEL_TABS: { tab: ShapeLabelTab; label: string }[] = [
	{ tab: "font", label: "Font" },
	{ tab: "color", label: "Color" },
	{ tab: "size", label: "Size" },
];

const LABEL_SLIDER_MIN = 12;
const LABEL_SLIDER_MAX = 96;

export function ShapeLabelDock({
	layer,
	onChange,
	onPreview,
	pickerOpen,
	onOpenPicker,
	onClosePicker,
}: {
	layer: ShapeLayer;
	onChange: (patch: ShapeLabelStyleEdit) => void;
	onPreview: (patch: ShapeLabelStyleEdit) => void;
	pickerOpen: boolean;
	onOpenPicker: () => void;
	onClosePicker: () => void;
}) {
	const { customColor } = useEditorContext();
	const [tab, setTab] = useState<ShapeLabelTab>("font");
	const align = shapeLabelAlign(layer);
	const font = shapeLabelFont(layer);
	const fontSize = shapeLabelFontSize(layer);
	const resolvedColor = shapeLabelColor(layer);
	const explicitColor = layer.labelStyle?.color ?? null;

	if (pickerOpen) {
		return (
			<InlineTextColorPicker
				layer={{
					type: "text",
					id: layer.id,
					text: layer.label ?? "",
					font,
					fontSize,
					color: resolvedColor,
					outlineColor: null,
					backgroundColor: null,
					align,
					maxWidth: 100,
					transform: layer.transform,
					hidden: false,
					locked: false,
				}}
				colorKey="color"
				onChange={(patch) => {
					if (patch.color) onChange({ color: patch.color });
				}}
				onPreview={(patch) => {
					if (patch.color) onPreview({ color: patch.color });
				}}
				onClose={onClosePicker}
			/>
		);
	}

	return (
		<DockShell
			header={
				<View style={styles.shapeTabs} accessibilityRole="tablist">
					{SHAPE_LABEL_TABS.map(({ tab: value, label }) => (
						<DockTab
							key={value}
							label={label}
							active={tab === value}
							grow
							onPress={() => setTab(value)}
						/>
					))}
				</View>
			}
			actions={
				<AlignButton
					align={align}
					onPress={() => onChange({ align: NEXT_ALIGN[align] })}
				/>
			}
		>
			{tab === "font" && (
				<FontPicker
					key="font"
					value={font}
					onPick={(next) => onChange({ font: next })}
				/>
			)}
			{tab === "color" && (
				<SwatchRow key="color">
					<ColorSwatches
						value={explicitColor}
						noneLabel="Auto"
						custom={customSwatch(
							explicitColor,
							customColor,
							(color) => onChange({ color }),
							onOpenPicker,
						)}
						onPick={(color) => onChange({ color })}
					/>
				</SwatchRow>
			)}
			{tab === "size" && (
				<View key="size" style={styles.sizeRow}>
					<PixelSlider
						label="Text size"
						value={fontSize}
						min={LABEL_SLIDER_MIN}
						max={LABEL_SLIDER_MAX}
						step={2}
						numeric={{
							accessibilityLabel: "Text size in pixels",
							min: MIN_SHAPE_LABEL_FONT_SIZE,
							max: MAX_SHAPE_LABEL_FONT_SIZE,
							scrub: false,
						}}
						onPreview={(next) => onPreview({ fontSize: next })}
						onCommit={(next) => onChange({ fontSize: next })}
					/>
				</View>
			)}
		</DockShell>
	);
}

const styles = StyleSheet.create({
	shapeTabs: {
		flex: 1,
		minWidth: 0,
		flexDirection: "row",
	},
	sizeRow: {
		flex: 1,
		justifyContent: "center",
	},
});
