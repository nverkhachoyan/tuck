import type {
	TextAlign,
	TextFont,
	TextLayer,
	TextLayerEdit,
} from "../../layers/text/text";
import { TEXT_FONTS } from "../../render/fonts";
import { ColorChip } from "../../shell/ColorOptions";
import { BarChip, BarGroup, BarSections } from "../../shell/ContextBar";
import { OptionSegments } from "../../shell/OptionSegments";
import { useEditorContext } from "../editorContext";
import { FONT_LABELS, FontPicker } from "./TextDockPanel";
import { COLOR_NAMES, type TextColorKey } from "./textSettings";
import type { TextController } from "./useTextTool";

type AlignIcon =
	| "format-align-left"
	| "format-align-center"
	| "format-align-right";

const ALIGNS: { align: TextAlign; label: string; icon: AlignIcon }[] = [
	{ align: "left", label: "Align left", icon: "format-align-left" },
	{ align: "center", label: "Align center", icon: "format-align-center" },
	{ align: "right", label: "Align right", icon: "format-align-right" },
];

const COLOR_TITLES: Record<TextColorKey, string> = {
	color: "Color",
	outlineColor: "Outline",
	backgroundColor: "Box",
};

/**
 * Text's options in the wide header, which put the caret back in the
 * hidden input as a chip closes while text is typed.
 */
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

/**
 * A text layer's style in the wide editor's header: alignment, then the
 * font, then Color, Outline, and Box. Alignment stays icons. The phone keeps
 * the tabs. `restoreFocus` puts the caret back in the hidden input when a
 * chip closes, and only while text is being typed.
 */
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
			title={COLOR_TITLES[key]}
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
				<OptionSegments
					label="Alignment"
					iconsOnly
					options={ALIGNS.map(({ label, icon }) => ({ title: label, icon }))}
					selected={ALIGNS.findIndex((choice) => choice.align === layer.align)}
					onSelect={(index) => {
						const align = ALIGNS[index]?.align;
						if (align && align !== layer.align) onChange({ align });
					}}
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

/** The font in use, opening the previews. */
function FontChip({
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
