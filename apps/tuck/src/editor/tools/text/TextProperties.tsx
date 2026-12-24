import { StyleSheet, View } from "react-native";
import { NumberField } from "@/ui/controls/NumberField";
import { space } from "@/ui/theme";
import { layerBounds } from "../../canvas/selection/layerBounds";
import { ColorChip } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { ShadowSegments } from "../../controls/ShadowControls";
import { BoldButton, FontChip } from "../../controls/TextControls";
import type { EditorDocument } from "../../document/document";
import type { TextLayer } from "../../layers/text/text";
import { useStore } from "../../store";
import { useEditorContext } from "../editorContext";
import {
	BoxOpacitySlider,
	BoxRadiusSlider,
	BoxStyleSegments,
	LetterSpacingSlider,
	LineHeightSlider,
	OutlineWidthSlider,
	TextPresetStrip,
	UppercaseButton,
} from "./TextStyleControls";
import { textPresetEdit } from "./textPresets";
import {
	ALIGN_ICONS,
	ALIGN_NAMES,
	ALIGNS,
	COLOR_NAMES,
	fontEdit,
	type TextColorKey,
	textSize,
} from "./textSettings";
import { useSelectedTextStyle } from "./useTextTool";

const MIN_TEXT_SIZE = 1;

export function TextProperties({
	layer,
	onRestylePreview,
}: {
	layer: TextLayer;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	const { transformLayer } = useStore((state) => state.actions);
	const { style, preview, endPreview } = useSelectedTextStyle(
		layer,
		onRestylePreview,
	);

	const setSize = (size: number) => {
		if (size < MIN_TEXT_SIZE) return;
		const { id, transform } = layer;
		const scale = size / textSize(layer);
		transformLayer(
			id,
			{
				...transform,
				scaleX: transform.scaleX * scale,
				scaleY: transform.scaleY * scale,
			},
			layerBounds,
		);
	};

	const colorRow = (key: TextColorKey, noneLabel?: string) => (
		<PropertyRow label={COLOR_NAMES[key]}>
			<ColorChip
				label={COLOR_NAMES[key]}
				value={layer[key]}
				customColor={customColor}
				noneLabel={noneLabel}
				onPick={(color) => {
					if (color || key !== "color") style({ [key]: color });
				}}
				onPickCustom={(color) => {
					style({ [key]: color });
					setCustomColor(color);
				}}
				onEyedropper={() => startEyedropper((color) => style({ [key]: color }))}
			/>
		</PropertyRow>
	);

	const shadow = layer.shadow;
	const setShadowColor = (color: string) => {
		if (!shadow) return;
		style({ shadow: { ...shadow, color } });
	};

	return (
		<PropertyRows>
			<PropertyRow label="Presets" stacked>
				<TextPresetStrip
					layer={layer}
					onPick={(preset) => style(textPresetEdit(preset))}
				/>
			</PropertyRow>
			<PropertyRow label="Font">
				<View style={styles.fontControls}>
					<FontChip
						font={layer.font}
						fontWeight={layer.fontWeight}
						showIcon={false}
						flexible
						onPick={(font) => style(fontEdit(font))}
					/>
					<BoldButton
						font={layer.font}
						fontWeight={layer.fontWeight}
						onChange={(fontWeight) => style({ fontWeight })}
					/>
				</View>
			</PropertyRow>
			<PropertyRow label="Size">
				<NumberField
					accessibilityLabel="Text size"
					value={textSize(layer)}
					unit="px"
					onCommit={setSize}
				/>
			</PropertyRow>
			<PropertyRow label="Alignment">
				<OptionSegments
					label="Alignment"
					iconsOnly
					variant="track"
					options={ALIGNS.map((align) => ({
						title: ALIGN_NAMES[align],
						icon: ALIGN_ICONS[align],
					}))}
					selected={ALIGNS.indexOf(layer.align)}
					onSelect={(index) => style({ align: ALIGNS[index] })}
				/>
			</PropertyRow>
			<PropertyRow label="Case">
				<UppercaseButton layer={layer} onChange={style} />
			</PropertyRow>
			<PropertyRow label="Line height" stacked>
				<LineHeightSlider
					layer={layer}
					onChange={style}
					onPreview={preview}
					onEndPreview={endPreview}
				/>
			</PropertyRow>
			<PropertyRow label="Letter spacing" stacked>
				<LetterSpacingSlider
					layer={layer}
					onChange={style}
					onPreview={preview}
					onEndPreview={endPreview}
				/>
			</PropertyRow>
			{colorRow("color")}
			<PropertyRow label="Shadow" stacked>
				<ShadowSegments
					value={layer.shadow}
					stretch={false}
					onChange={(next) => style({ shadow: next })}
				/>
			</PropertyRow>
			{shadow && (
				<PropertyRow label="Shadow color">
					<ColorChip
						label="Shadow color"
						value={shadow.color}
						customColor={customColor}
						onPick={(color) => color && setShadowColor(color)}
						onPickCustom={(color) => {
							setShadowColor(color);
							setCustomColor(color);
						}}
						onEyedropper={() => startEyedropper(setShadowColor)}
					/>
				</PropertyRow>
			)}
			{colorRow("outlineColor", "No outline")}
			{layer.outlineColor !== null && (
				<PropertyRow label="Thickness" stacked>
					<OutlineWidthSlider
						layer={layer}
						onChange={style}
						onPreview={preview}
						onEndPreview={endPreview}
					/>
				</PropertyRow>
			)}
			{colorRow("backgroundColor", "No background")}
			{layer.backgroundColor !== null && (
				<>
					<PropertyRow label="Box style">
						<BoxStyleSegments layer={layer} onChange={style} />
					</PropertyRow>
					<PropertyRow label="Radius" stacked>
						<BoxRadiusSlider
							layer={layer}
							onChange={style}
							onPreview={preview}
							onEndPreview={endPreview}
						/>
					</PropertyRow>
					<PropertyRow label="Opacity" stacked>
						<BoxOpacitySlider
							layer={layer}
							onChange={style}
							onPreview={preview}
							onEndPreview={endPreview}
						/>
					</PropertyRow>
				</>
			)}
		</PropertyRows>
	);
}

const styles = StyleSheet.create({
	fontControls: {
		flex: 1,
		minWidth: 0,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
	},
});
