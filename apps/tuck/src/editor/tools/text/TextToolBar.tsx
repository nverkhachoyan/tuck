import type {
	TextFont,
	TextLayer,
	TextLayerEdit,
} from "../../layers/text/text";
import { TEXT_FONTS } from "../../render/fonts";
import { ColorChip } from "../../shell/ColorOptions";
import {
	BarButton,
	BarChip,
	BarGroup,
	BarSections,
} from "../../shell/ContextBar";
import { useEditorContext } from "../editorContext";
import { FONT_LABELS, FontPicker } from "./TextDockPanel";
import {
	ALIGN_ICONS,
	alignLabel,
	COLOR_NAMES,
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
	const { styledText, edit, inputRef } = text;
	return (
		styledText && (
			<TextBar
				layer={styledText}
				onChange={text.style}
				restoreFocus={edit ? () => inputRef.current?.focus() : undefined}
			/>
		)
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
					onPick={(font) => onChange({ font })}
					restoreFocus={restoreFocus}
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

export function FontChip({
	font,
	onPick,
	restoreFocus,
}: {
	font: TextFont;
	onPick: (font: TextFont) => void;
	restoreFocus?: () => void;
}) {
	return (
		<BarChip
			label={FONT_LABELS[font]}
			icon="format-font"
			text={FONT_LABELS[font]}
			textStyle={{ fontFamily: TEXT_FONTS[font].family }}
			restoreFocus={restoreFocus}
		>
			{(close) => (
				<FontPicker
					value={font}
					onPick={(picked) => {
						onPick(picked);
						close();
					}}
				/>
			)}
		</BarChip>
	);
}
