import { useRef } from "react";
import { ScrollView, StyleSheet, View, type ViewInstance } from "react-native";
import { Text } from "@/ui/Text";
import { colors, numerals, space, typography } from "@/ui/theme";
import { useKeepTextFocus } from "@/ui/webFocus";
import {
	BarButton,
	BarChip,
	BarGroup,
	BarSections,
} from "../../controls/BarControls";
import { ColorChip, ColorOptions } from "../../controls/ColorControls";
import { ShadowSegments } from "../../controls/ShadowControls";
import { PixelSlider } from "../../controls/SizeControls";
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
	TextPresetMenu,
	UppercaseButton,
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
				onPreview={text.previewShapeLabel}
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

function ShapeLabelBar({
	layer,
	onChange,
	onPreview,
	restoreFocus,
}: {
	layer: ShapeLayer;
	onChange: (patch: ShapeLabelStyleEdit) => void;
	onPreview: (patch: ShapeLabelStyleEdit) => void;
	restoreFocus?: () => void;
}) {
	const { customColor, setCustomColor, startEyedropper } = useEditorContext();
	const align = shapeLabelAlign(layer);
	const font = shapeLabelFont(layer);
	const fontSize = shapeLabelFontSize(layer);
	const resolvedColor = shapeLabelColor(layer);
	const explicitColor = layer.labelStyle?.color ?? null;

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
					text={`${fontSize} px`}
					textStyle={numerals}
					restoreFocus={restoreFocus}
				>
					<View style={styles.sizePopover}>
						<PixelSlider
							label="Text size"
							value={fontSize}
							min={SLIDER_MIN}
							max={SLIDER_MAX}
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
	useKeepTextFocus(containerRef, keepFocus);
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
					<ShadowSegments
						value={layer.shadow}
						stretch={false}
						onChange={(next) => onChange({ shadow: next })}
					/>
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
	useKeepTextFocus(containerRef, keepFocus);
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
		minWidth: 220,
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
