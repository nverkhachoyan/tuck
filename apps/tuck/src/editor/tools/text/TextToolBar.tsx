import { StyleSheet, View } from "react-native";
import { colors, numerals, space } from "@/ui/theme";
import {
	BarButton,
	BarChip,
	BarGroup,
	BarSections,
} from "../../controls/BarControls";
import { ColorChip } from "../../controls/ColorControls";
import { ToolSlider, useSliderDraft } from "../../controls/SizeControls";
import { BoldButton, FontChip } from "../../controls/TextControls";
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
import type { TextLayer, TextLayerEdit } from "../../layers/text/text";
import { useEditorContext } from "../editorContext";
import {
	ALIGN_ICONS,
	alignLabel,
	COLOR_NAMES,
	fontEdit,
	NEXT_ALIGN,
	type TextColorKey,
} from "./textSettings";
import type { TextController } from "./useTextTool";

// While text is typed, a chip that closes puts the caret back in the hidden
// input.
export function TextToolBar({
	controller: text,
}: {
	controller: TextController;
}) {
	const restoreFocus = () => text.inputRef.current?.focus();
	if (text.edit.target.kind === "shape") {
		return (
			<ShapeLabelBar
				layer={text.edit.target.layer}
				onChange={text.styleShapeLabel}
				restoreFocus={restoreFocus}
			/>
		);
	}
	return (
		<TextBar
			layer={text.edit.target.layer}
			onChange={text.style}
			restoreFocus={restoreFocus}
		/>
	);
}

const SLIDER_MIN = 12;
const SLIDER_MAX = 96;
const noop = () => {};

function sizeToSlider(size: number): number {
	return Math.min(
		1,
		Math.max(0, (size - SLIDER_MIN) / (SLIDER_MAX - SLIDER_MIN)),
	);
}

function sliderToSize(along: number): number {
	return Math.round(SLIDER_MIN + along * (SLIDER_MAX - SLIDER_MIN));
}

function ShapeLabelBar({
	layer,
	onChange,
	restoreFocus,
}: {
	layer: ShapeLayer;
	onChange: (patch: ShapeLabelStyleEdit) => void;
	restoreFocus?: () => void;
}) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	const align = shapeLabelAlign(layer);
	const font = shapeLabelFont(layer);
	const fontSize = shapeLabelFontSize(layer);
	const resolvedColor = shapeLabelColor(layer);
	const explicitColor = layer.labelStyle?.color ?? null;
	const { draft, move, end } = useSliderDraft(
		sizeToSlider(fontSize),
		(along) => onChange({ fontSize: sliderToSize(along) }),
		noop,
		(along) => onChange({ fontSize: sliderToSize(along) }),
	);
	const shownSize = draft === null ? fontSize : sliderToSize(draft);

	return (
		<BarSections>
			<BarGroup>
				<BarButton
					label={alignLabel(align)}
					icon={ALIGN_ICONS[align]}
					iconOnly
					onPress={() => onChange({ align: NEXT_ALIGN[align] })}
				/>
			</BarGroup>
			<BarGroup>
				<FontChip
					font={font}
					onPick={(next) => onChange({ font: next })}
					restoreFocus={restoreFocus}
				/>
			</BarGroup>
			<BarGroup>
				<BarChip
					label="Text size"
					icon="format-size"
					text={`${shownSize} px`}
					textStyle={numerals}
					restoreFocus={restoreFocus}
				>
					<View style={styles.sizePopover}>
						<ToolSlider
							label="Text size"
							value={draft ?? sizeToSlider(fontSize)}
							valueText={`${shownSize} px`}
							numeric={{
								value: shownSize,
								unit: "px",
								accessibilityLabel: "Text size in pixels",
								min: MIN_SHAPE_LABEL_FONT_SIZE,
								max: MAX_SHAPE_LABEL_FONT_SIZE,
								onCommit: (next) => onChange({ fontSize: next }),
							}}
							thumbColor={colors.textPrimary}
							onMove={move}
							onEnd={end}
							onStep={(step) => onChange({ fontSize: fontSize + step * 2 })}
						/>
					</View>
				</BarChip>
			</BarGroup>
			<BarGroup>
				<ColorChip
					label="Text color"
					value={explicitColor}
					swatchColor={resolvedColor}
					customColor={customColor}
					noneLabel="Auto"
					onPick={(color) => onChange({ color })}
					onPickCustom={(color) => {
						onChange({ color });
						setCustomColor(color);
					}}
					onEyedropper={() => startEyedropper((color) => onChange({ color }))}
					restoreFocus={restoreFocus}
				/>
			</BarGroup>
		</BarSections>
	);
}

function TextBar({
	layer,
	onChange,
	restoreFocus,
}: {
	layer: TextLayer;
	onChange: (patch: TextLayerEdit) => void;
	restoreFocus?: () => void;
}) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	const chip = (key: TextColorKey, noneLabel?: string) => (
		<ColorChip
			key={key}
			label={COLOR_NAMES[key]}
			value={layer[key]}
			customColor={customColor}
			noneLabel={noneLabel}
			onPick={(color) => {
				if (key === "color" && !color) return;
				onChange({ [key]: color });
			}}
			onPickCustom={(color) => {
				onChange({ [key]: color });
				setCustomColor(color);
			}}
			onEyedropper={() =>
				startEyedropper((color) => onChange({ [key]: color }))
			}
			restoreFocus={restoreFocus}
		/>
	);
	return (
		<BarSections>
			<BarGroup>
				<BarButton
					label={alignLabel(layer.align)}
					icon={ALIGN_ICONS[layer.align]}
					iconOnly
					onPress={() => onChange({ align: NEXT_ALIGN[layer.align] })}
				/>
			</BarGroup>
			<BarGroup>
				<FontChip
					font={layer.font}
					fontWeight={layer.fontWeight}
					onPick={(font) => onChange(fontEdit(font))}
					restoreFocus={restoreFocus}
				/>
				<BoldButton
					font={layer.font}
					fontWeight={layer.fontWeight}
					onChange={(fontWeight) => onChange({ fontWeight })}
				/>
			</BarGroup>
			<BarGroup>
				{chip("color")}
				{chip("outlineColor", "No outline")}
				{chip("backgroundColor", "No background")}
			</BarGroup>
		</BarSections>
	);
}

const styles = StyleSheet.create({
	sizePopover: {
		width: 220,
		padding: space.xs,
	},
});
