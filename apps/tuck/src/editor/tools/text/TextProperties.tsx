import { NumberField } from "@/ui/controls/NumberField";
import { ColorChip } from "../../shell/ColorOptions";
import { OptionSegments } from "../../shell/OptionSegments";
import { PropertyRow, PropertyRows } from "../../shell/PropertyRow";
import { useEditorContext } from "../editorContext";
import { FontChip } from "./TextToolBar";
import {
	ALIGN_ICONS,
	ALIGN_NAMES,
	ALIGNS,
	COLOR_NAMES,
	type TextColorKey,
	textSize,
} from "./textSettings";
import type { TextController } from "./useTextTool";

export function TextProperties({
	controller: { styledText: layer, style, setSize },
}: {
	controller: TextController;
}) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	if (!layer) return null;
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
				<FontChip font={layer.font} onPick={(font) => style({ font })} />
			</PropertyRow>
			<PropertyRow label="Size">
				<NumberField
					label="T"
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
