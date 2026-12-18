import { StyleSheet, View } from "react-native";
import { NumberField } from "@/ui/controls/NumberField";
import { space } from "@/ui/theme";
import { ColorChip } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { BoldButton, FontChip } from "../../controls/TextControls";
import type { TextLayer, TextLayerEdit } from "../../layers/text/text";
import { useStore } from "../../store";
import { useEditorContext } from "../editorContext";
import {
	ALIGN_ICONS,
	ALIGN_NAMES,
	ALIGNS,
	COLOR_NAMES,
	fontEdit,
	type TextColorKey,
	textSize,
	withTextEdit,
} from "./textSettings";
import { useTextStylePreference } from "./useTextTool";

const MIN_TEXT_SIZE = 1;

export function TextProperties({ layer }: { layer: TextLayer }) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	const { updateSelectedText, transformLayer } = useStore(
		(state) => state.actions,
	);
	const [, setTextStyle] = useTextStylePreference();

	const style = (patch: TextLayerEdit) => {
		setTextStyle((current) => withTextEdit(current, patch));
		updateSelectedText(patch);
	};
	const setSize = (size: number) => {
		if (size < MIN_TEXT_SIZE) return;
		const { id, transform } = layer;
		const scale = size / textSize(layer);
		transformLayer(id, {
			...transform,
			scaleX: transform.scaleX * scale,
			scaleY: transform.scaleY * scale,
		});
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
	return (
		<PropertyRows>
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
			{colorRow("color")}
			{colorRow("outlineColor", "No outline")}
			{colorRow("backgroundColor", "No background")}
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
