import { useRef } from "react";
import { ScrollView, StyleSheet, View, type ViewInstance } from "react-native";
import { Text } from "@/ui/Text";
import { colors, numerals, space, typography } from "@/ui/theme";
import {
	BarButton,
	BarChip,
	BarGroup,
	BarSections,
} from "../../controls/BarControls";
import { ColorChip, ColorOptions } from "../../controls/ColorControls";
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
	BoxOpacitySlider,
	BoxRadiusSlider,
	BoxStyleSegments,
	LetterSpacingSlider,
	LineHeightSlider,
	OutlineWidthSlider,
	ShadowSegments,
	TextPresetMenu,
	UppercaseButton,
	useHoldWebFocus,
} from "./TextStyleControls";
import {
	matchingTextPreset,
	TEXT_PRESETS,
	textPresetEdit,
} from "./textPresets";
import {
	ALIGN_ICONS,
	alignLabel,
	COLOR_NAMES,
	fontEdit,
	NEXT_ALIGN,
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
			onPreview={text.preview}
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
	onPreview,
	restoreFocus,
}: {
	layer: TextLayer;
	onChange: (patch: TextLayerEdit) => void;
	onPreview: (patch: TextLayerEdit) => void;
	restoreFocus?: () => void;
}) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	const activePresetId = matchingTextPreset(layer);
	const presetTitle =
		TEXT_PRESETS.find((preset) => preset.id === activePresetId)?.label ??
		"Preset";

	return (
		<BarSections>
			<BarGroup>
				<BarChip
					label={`Preset: ${presetTitle}`}
					icon="auto-fix"
					text={presetTitle}
					padding="compact"
					restoreFocus={restoreFocus}
				>
					{(close) => (
						<TextPresetMenu
							layer={layer}
							keepFocus={Boolean(restoreFocus)}
							onPick={(preset) => {
								onChange(textPresetEdit(preset));
								close();
							}}
						/>
					)}
				</BarChip>
			</BarGroup>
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
				<ColorChip
					label={COLOR_NAMES.color}
					value={layer.color}
					customColor={customColor}
					onPick={(color) => {
						if (color) onChange({ color });
					}}
					onPickCustom={(color) => {
						onChange({ color });
						setCustomColor(color);
					}}
					onEyedropper={() => startEyedropper((color) => onChange({ color }))}
					restoreFocus={restoreFocus}
				/>
			</BarGroup>
			<BarGroup>
				<BarChip
					label="Text effects"
					icon="tune-variant"
					text="Effects"
					restoreFocus={restoreFocus}
				>
					{(close) => (
						<TextEffectsPopover
							layer={layer}
							keepFocus={Boolean(restoreFocus)}
							onChange={onChange}
							onPreview={onPreview}
							onClose={close}
						/>
					)}
				</BarChip>
				<BarChip
					label="Text box"
					icon="card-text-outline"
					text="Box"
					restoreFocus={restoreFocus}
				>
					{(close) => (
						<TextBoxPopover
							layer={layer}
							keepFocus={Boolean(restoreFocus)}
							onChange={onChange}
							onPreview={onPreview}
							onClose={close}
						/>
					)}
				</BarChip>
			</BarGroup>
		</BarSections>
	);
}

function TextEffectsPopover({
	layer,
	keepFocus,
	onChange,
	onPreview,
	onClose,
}: {
	layer: TextLayer;
	keepFocus: boolean;
	onChange: (patch: TextLayerEdit) => void;
	onPreview: (patch: TextLayerEdit) => void;
	onClose: () => void;
}) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	const containerRef = useRef<ViewInstance>(null);
	useHoldWebFocus(containerRef, keepFocus);
	const shadow = layer.shadow;
	const setShadowColor = (color: string) => {
		if (!shadow) return;
		onChange({ shadow: { ...shadow, color } });
	};
	return (
		<ScrollView
			style={styles.popoverScroll}
			showsVerticalScrollIndicator={false}
			keyboardShouldPersistTaps="handled"
			bounces={false}
		>
			<View ref={containerRef} style={styles.stylePopover}>
				<View style={styles.popoverInlineRow}>
					<Text style={styles.popoverHeading}>Case</Text>
					<UppercaseButton layer={layer} onChange={onChange} />
				</View>
				<View style={styles.popoverSection}>
					<Text style={styles.popoverHeading}>Shadow</Text>
					<ShadowSegments layer={layer} onChange={onChange} />
					{shadow && (
						<ColorOptions
							value={shadow.color}
							customColor={customColor}
							onPick={(color) => color && setShadowColor(color)}
							onPickCustom={(color) => {
								setShadowColor(color);
								setCustomColor(color);
							}}
							onEyedropper={() => {
								onClose();
								startEyedropper(setShadowColor);
							}}
						/>
					)}
				</View>
				<View style={styles.popoverSection}>
					<Text style={styles.popoverHeading}>Outline</Text>
					<ColorOptions
						value={layer.outlineColor}
						customColor={customColor}
						noneLabel="No outline"
						onPick={(outlineColor) => onChange({ outlineColor })}
						onPickCustom={(outlineColor) => {
							onChange({ outlineColor });
							setCustomColor(outlineColor);
						}}
						onEyedropper={() => {
							onClose();
							startEyedropper((outlineColor) => onChange({ outlineColor }));
						}}
					/>
					{layer.outlineColor !== null && (
						<OutlineWidthSlider
							layer={layer}
							showLabel
							onChange={onChange}
							onPreview={onPreview}
							onEndPreview={noop}
						/>
					)}
				</View>
				<View style={styles.popoverSection}>
					<Text style={styles.popoverHeading}>Spacing</Text>
					<LineHeightSlider
						layer={layer}
						showLabel
						onChange={onChange}
						onPreview={onPreview}
						onEndPreview={noop}
					/>
					<LetterSpacingSlider
						layer={layer}
						showLabel
						onChange={onChange}
						onPreview={onPreview}
						onEndPreview={noop}
					/>
				</View>
			</View>
		</ScrollView>
	);
}

function TextBoxPopover({
	layer,
	keepFocus,
	onChange,
	onPreview,
	onClose,
}: {
	layer: TextLayer;
	keepFocus: boolean;
	onChange: (patch: TextLayerEdit) => void;
	onPreview: (patch: TextLayerEdit) => void;
	onClose: () => void;
}) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	const containerRef = useRef<ViewInstance>(null);
	useHoldWebFocus(containerRef, keepFocus);
	return (
		<View ref={containerRef} style={styles.stylePopover}>
			<View style={styles.popoverSection}>
				<Text style={styles.popoverHeading}>Box</Text>
				<ColorOptions
					value={layer.backgroundColor}
					customColor={customColor}
					noneLabel="No background"
					onPick={(backgroundColor) => onChange({ backgroundColor })}
					onPickCustom={(backgroundColor) => {
						onChange({ backgroundColor });
						setCustomColor(backgroundColor);
					}}
					onEyedropper={() => {
						onClose();
						startEyedropper((backgroundColor) => onChange({ backgroundColor }));
					}}
				/>
			</View>
			{layer.backgroundColor !== null && (
				<>
					<View style={styles.popoverSection}>
						<BoxStyleSegments layer={layer} onChange={onChange} />
					</View>
					<View style={styles.popoverSection}>
						<BoxRadiusSlider
							layer={layer}
							showLabel
							onChange={onChange}
							onPreview={onPreview}
							onEndPreview={noop}
						/>
						<BoxOpacitySlider
							layer={layer}
							showLabel
							onChange={onChange}
							onPreview={onPreview}
							onEndPreview={noop}
						/>
					</View>
				</>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	sizePopover: {
		width: 220,
		padding: space.xs,
	},
	popoverScroll: {
		maxHeight: 420,
	},
	stylePopover: {
		width: 260,
		gap: space.sm,
	},
	popoverSection: {
		gap: space.xs,
	},
	popoverInlineRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	popoverHeading: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
});
