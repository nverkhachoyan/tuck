import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, space, typography, webTransition } from "@/ui/theme";
import { ColorSwatches, customSwatch } from "../../controls/ColorControls";
import { ToolSlider, useSliderDraft } from "../../controls/SizeControls";
import { FontPicker } from "../../controls/TextControls";
import type { EditorDocument } from "../../document/document";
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
import {
	resolveTextFontWeight,
	supportsFontWeight,
	type TextAlign,
	type TextFont,
	type TextFontWeight,
	type TextLayer,
	type TextLayerEdit,
	textCaseOf,
} from "../../layers/text/text";
import { useEditorContext } from "../editorContext";
import { InlineTextColorPicker } from "./InlineTextColorPicker";
import {
	BoxOpacitySlider,
	BoxRadiusSlider,
	BoxStyleSegments,
	LetterSpacingSlider,
	LineHeightSlider,
	OutlineWidthSlider,
	ShadowSegments,
	TextPresetStrip,
} from "./TextStyleControls";
import { textPresetEdit } from "./textPresets";
import {
	ALIGN_ICONS,
	alignLabel,
	fontEdit,
	NEXT_ALIGN,
	type TextColorKey,
	type TextPickerKey,
} from "./textSettings";
import { type TextController, useSelectedTextStyle } from "./useTextTool";

// Fixed heights keep every tab within the dock's 100 pt content budget
// (38 + 2 + 58 = 98 pt) so switching tabs or modes never shifts the canvas.
const HEADER_HEIGHT = 38;
const CONTENT_HEIGHT = 58;
const TAB_HEIGHT = 28;
const PADDING = 16;

type Tab = "preset" | "font" | "color" | "style" | "box";
type StyleSubTab = "shadow" | "outline" | "width" | "line" | "track";
type BoxSubTab = "color" | "style" | "radius" | "opacity";
type ShapeLabelTab = "font" | "color" | "size";

const TABS: { tab: Tab; label: string }[] = [
	{ tab: "preset", label: "Preset" },
	{ tab: "font", label: "Font" },
	{ tab: "color", label: "Color" },
	{ tab: "style", label: "Style" },
	{ tab: "box", label: "Box" },
];

const SHAPE_LABEL_TABS: { tab: ShapeLabelTab; label: string }[] = [
	{ tab: "font", label: "Font" },
	{ tab: "color", label: "Color" },
	{ tab: "size", label: "Size" },
];

const LABEL_SLIDER_MIN = 12;
const LABEL_SLIDER_MAX = 96;
const noop = () => {};

export function TextDock({ controller: text }: { controller: TextController }) {
	if (text.edit.target.kind === "shape") {
		return (
			<ShapeLabelDock
				layer={text.edit.target.layer}
				onChange={text.styleShapeLabel}
				onPreview={text.previewShapeLabel}
				pickerOpen={text.picker === "color"}
				onOpenPicker={() => text.openPicker("color")}
				onClosePicker={text.closePicker}
			/>
		);
	}
	return (
		<TextStylePanel
			layer={text.edit.target.layer}
			onChange={text.style}
			onPreview={text.preview}
			onEndPreview={noop}
			pickerKey={text.picker}
			onOpenPicker={text.openPicker}
			onClosePicker={text.closePicker}
		/>
	);
}

function ShapeLabelDock({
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
	const toAlong = (size: number) =>
		Math.min(
			1,
			Math.max(
				0,
				(size - LABEL_SLIDER_MIN) / (LABEL_SLIDER_MAX - LABEL_SLIDER_MIN),
			),
		);
	const toSize = (along: number) =>
		Math.round(
			LABEL_SLIDER_MIN + along * (LABEL_SLIDER_MAX - LABEL_SLIDER_MIN),
		);
	const { draft, move, end } = useSliderDraft(
		toAlong(fontSize),
		(along) => onPreview({ fontSize: toSize(along) }),
		noop,
		(along) => onChange({ fontSize: toSize(along) }),
	);
	const shownSize = draft === null ? fontSize : toSize(draft);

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
		<View style={styles.container}>
			<View style={styles.tabsHeader}>
				<View style={styles.shapeTabs} accessibilityRole="tablist">
					{SHAPE_LABEL_TABS.map(({ tab: value, label }) => (
						<Tab
							key={value}
							label={label}
							active={tab === value}
							grow
							onPress={() => setTab(value)}
						/>
					))}
				</View>
				<View style={styles.headerActions}>
					<AlignButton
						align={align}
						onPress={() => onChange({ align: NEXT_ALIGN[align] })}
					/>
				</View>
			</View>
			<View style={styles.content}>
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
						<ToolSlider
							label="Text size"
							value={draft ?? toAlong(fontSize)}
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
				)}
			</View>
		</View>
	);
}

/** Styles a selected text layer in the phone dock while Text isn't open. */
export function TextStyleDock({
	layer,
	onRestylePreview,
}: {
	layer: TextLayer;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const { style, preview, endPreview } = useSelectedTextStyle(
		layer,
		onRestylePreview,
	);
	const [picker, setPicker] = useState<{
		layerId: string;
		key: TextPickerKey;
	} | null>(null);
	if (picker && picker.layerId !== layer.id) setPicker(null);

	return (
		<TextStylePanel
			layer={layer}
			onChange={style}
			onPreview={preview}
			onEndPreview={endPreview}
			pickerKey={picker?.key ?? null}
			onOpenPicker={(key) => setPicker({ layerId: layer.id, key })}
			onClosePicker={() => setPicker(null)}
		/>
	);
}

type TextStylePanelProps = {
	layer: TextLayer;
	onChange: (patch: TextLayerEdit) => void;
	onPreview: (patch: TextLayerEdit) => void;
	onEndPreview: () => void;
	pickerKey: TextPickerKey | null;
	onOpenPicker: (key: TextPickerKey) => void;
	onClosePicker: () => void;
};

function TextStylePanel({
	layer,
	onChange,
	onPreview,
	onEndPreview,
	pickerKey,
	onOpenPicker,
	onClosePicker,
}: TextStylePanelProps) {
	const { customColor } = useEditorContext();
	const [tab, setTab] = useState<Tab>("font");
	const [styleSub, setStyleSub] = useState<StyleSubTab>("shadow");
	const [boxSub, setBoxSub] = useState<BoxSubTab>("color");

	if (pickerKey) {
		return (
			<InlineTextColorPicker
				layer={layer}
				colorKey={pickerKey}
				onChange={onChange}
				onPreview={onPreview}
				onClose={onClosePicker}
			/>
		);
	}

	return (
		<View style={styles.container}>
			<View style={styles.tabsHeader}>
				<View style={styles.tabsScroll} accessibilityRole="tablist">
					<FadeRow style={styles.tabsScroll} contentStyle={styles.tabs}>
						{TABS.map(({ tab: value, label }) => (
							<MeasuredItem key={value}>
								<Tab
									label={label}
									active={tab === value}
									onPress={() => setTab(value)}
								/>
							</MeasuredItem>
						))}
					</FadeRow>
				</View>
				<View style={styles.headerActions}>
					<DockBoldButton
						font={layer.font}
						fontWeight={layer.fontWeight}
						onChange={(fontWeight) => onChange({ fontWeight })}
					/>
					<DockUppercaseButton layer={layer} onChange={onChange} />
					<AlignButton
						align={layer.align}
						onPress={() => onChange({ align: NEXT_ALIGN[layer.align] })}
					/>
				</View>
			</View>

			<View style={styles.content}>
				{/* A fresh row for each tab: on web, a swatch that only moves
				    doesn't report its new place to the fade. */}
				<TabContent
					key={tab}
					tab={tab}
					styleSub={styleSub}
					onSelectStyleSub={setStyleSub}
					boxSub={boxSub}
					onSelectBoxSub={setBoxSub}
					layer={layer}
					customColor={customColor}
					onChange={onChange}
					onPreview={onPreview}
					onEndPreview={onEndPreview}
					onOpenPicker={onOpenPicker}
				/>
			</View>
		</View>
	);
}

function TabContent({
	tab,
	styleSub,
	onSelectStyleSub,
	boxSub,
	onSelectBoxSub,
	layer,
	customColor,
	onChange,
	onPreview,
	onEndPreview,
	onOpenPicker,
}: {
	tab: Tab;
	styleSub: StyleSubTab;
	onSelectStyleSub: (next: StyleSubTab) => void;
	boxSub: BoxSubTab;
	onSelectBoxSub: (next: BoxSubTab) => void;
	layer: TextLayer;
	customColor: string | null;
	onChange: (patch: TextLayerEdit) => void;
	onPreview: (patch: TextLayerEdit) => void;
	onEndPreview: () => void;
	onOpenPicker: (key: TextPickerKey) => void;
}) {
	const custom = (key: TextColorKey) =>
		customSwatch(
			layer[key],
			customColor,
			(color) => onChange({ [key]: color }),
			() => onOpenPicker(key),
		);
	switch (tab) {
		case "preset":
			return (
				<TextPresetStrip
					layout="dock"
					layer={layer}
					onPick={(preset) => onChange(textPresetEdit(preset))}
				/>
			);
		case "font":
			return (
				<FontPicker
					value={layer.font}
					onPick={(font) => onChange(fontEdit(font))}
				/>
			);
		// Text always has a fill; only outline and background can be off.
		case "color":
			return (
				<SwatchRow>
					<ColorSwatches
						value={layer.color}
						custom={custom("color")}
						onPick={(color) => color && onChange({ color })}
					/>
				</SwatchRow>
			);
		case "style": {
			const hasOutline = layer.outlineColor !== null;
			const activeSub: StyleSubTab =
				styleSub === "width" && !hasOutline ? "outline" : styleSub;
			const pills: { id: StyleSubTab; label: string }[] = [
				{ id: "shadow", label: "Shadow" },
				{ id: "outline", label: "Outline" },
				...(hasOutline ? [{ id: "width" as const, label: "Thickness" }] : []),
				{ id: "line", label: "Line" },
				{ id: "track", label: "Track" },
			];
			return (
				<View style={styles.subTabStack}>
					<SubPillBar
						options={pills}
						active={activeSub}
						onSelect={onSelectStyleSub}
					/>
					<View style={styles.subControlRow}>
						{activeSub === "shadow" && (
							<View style={styles.shadowRow}>
								<ShadowSegments layer={layer} onChange={onChange} />
								{layer.shadow && (
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Shadow color"
										onPress={() => onOpenPicker("shadowColor")}
										hitSlop={4}
										style={(state) => [
											styles.shadowColorChip,
											webTransition,
											interaction(state).hovered && styles.tabHovered,
											interaction(state).pressed && styles.tabPressed,
										]}
									>
										<View
											style={[
												styles.shadowColorDot,
												{ backgroundColor: layer.shadow.color },
											]}
										/>
									</Pressable>
								)}
							</View>
						)}
						{activeSub === "outline" && (
							<SwatchRow>
								<ColorSwatches
									value={layer.outlineColor}
									noneLabel="No outline"
									custom={custom("outlineColor")}
									onPick={(outlineColor) => onChange({ outlineColor })}
								/>
							</SwatchRow>
						)}
						{activeSub === "width" && hasOutline && (
							<View style={styles.sliderFill}>
								<OutlineWidthSlider
									layer={layer}
									onChange={onChange}
									onPreview={onPreview}
									onEndPreview={onEndPreview}
								/>
							</View>
						)}
						{activeSub === "line" && (
							<View style={styles.sliderFill}>
								<LineHeightSlider
									layer={layer}
									onChange={onChange}
									onPreview={onPreview}
									onEndPreview={onEndPreview}
								/>
							</View>
						)}
						{activeSub === "track" && (
							<View style={styles.sliderFill}>
								<LetterSpacingSlider
									layer={layer}
									onChange={onChange}
									onPreview={onPreview}
									onEndPreview={onEndPreview}
								/>
							</View>
						)}
					</View>
				</View>
			);
		}
		case "box": {
			const hasBox = layer.backgroundColor !== null;
			const activeSub: BoxSubTab = !hasBox ? "color" : boxSub;
			const pills: { id: BoxSubTab; label: string }[] = [
				{ id: "color", label: "Color" },
				...(hasBox
					? [
							{ id: "style" as const, label: "Style" },
							{ id: "radius" as const, label: "Radius" },
							{ id: "opacity" as const, label: "Opacity" },
						]
					: []),
			];
			return (
				<View style={styles.subTabStack}>
					<SubPillBar
						options={pills}
						active={activeSub}
						onSelect={onSelectBoxSub}
					/>
					<View style={styles.subControlRow}>
						{activeSub === "color" && (
							<SwatchRow>
								<ColorSwatches
									value={layer.backgroundColor}
									noneLabel="No background"
									custom={custom("backgroundColor")}
									onPick={(backgroundColor) => onChange({ backgroundColor })}
								/>
							</SwatchRow>
						)}
						{activeSub === "style" && hasBox && (
							<BoxStyleSegments layer={layer} onChange={onChange} />
						)}
						{activeSub === "radius" && hasBox && (
							<View style={styles.sliderFill}>
								<BoxRadiusSlider
									layer={layer}
									onChange={onChange}
									onPreview={onPreview}
									onEndPreview={onEndPreview}
								/>
							</View>
						)}
						{activeSub === "opacity" && hasBox && (
							<View style={styles.sliderFill}>
								<BoxOpacitySlider
									layer={layer}
									onChange={onChange}
									onPreview={onPreview}
									onEndPreview={onEndPreview}
								/>
							</View>
						)}
					</View>
				</View>
			);
		}
	}
}

function SubPillBar<T extends string>({
	options,
	active,
	onSelect,
}: {
	options: readonly { id: T; label: string }[];
	active: T;
	onSelect: (id: T) => void;
}) {
	return (
		<FadeRow style={styles.bleed} contentStyle={styles.subPills}>
			{options.map(({ id, label }) => {
				const selected = id === active;
				return (
					<MeasuredItem key={id}>
						<Pressable
							accessibilityRole="tab"
							accessibilityState={{ selected }}
							aria-selected={selected}
							hitSlop={4}
							onPress={() => onSelect(id)}
							style={(state) => {
								const { hovered, pressed } = interaction(state);
								return [
									styles.subPill,
									webTransition,
									selected && styles.subPillActive,
									!selected && hovered && styles.tabHovered,
									pressed && styles.tabPressed,
								];
							}}
						>
							<Text
								style={[
									styles.subPillLabel,
									selected && styles.subPillLabelActive,
								]}
							>
								{label}
							</Text>
						</Pressable>
					</MeasuredItem>
				);
			})}
		</FadeRow>
	);
}

function SwatchRow({ children }: { children: ReactNode }) {
	return (
		<FadeRow style={styles.bleed} contentStyle={styles.swatches}>
			{children}
		</FadeRow>
	);
}

function DockBoldButton({
	font,
	fontWeight,
	onChange,
}: {
	font: TextFont;
	fontWeight?: TextFontWeight;
	onChange: (fontWeight: TextFontWeight | undefined) => void;
}) {
	const canToggle = supportsFontWeight(font);
	const isBold = resolveTextFontWeight(font, fontWeight) === "bold";
	const { anchor, tooltip } = useTooltip("Bold");
	return (
		<>
			<Pressable
				{...anchor}
				accessibilityRole="switch"
				accessibilityLabel="Bold"
				accessibilityState={{
					disabled: !canToggle,
					checked: isBold,
				}}
				aria-checked={isBold}
				hitSlop={4}
				disabled={!canToggle}
				onPress={() => onChange(isBold ? undefined : "bold")}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					const active = canToggle && isBold;
					return [
						styles.headerIconButton,
						webTransition,
						active && styles.headerIconActive,
						!canToggle && styles.headerIconDisabled,
						canToggle &&
							hovered &&
							(active ? styles.headerIconActiveHovered : styles.tabHovered),
						canToggle &&
							pressed &&
							(active ? styles.headerIconActivePressed : styles.tabPressed),
					];
				}}
			>
				<MaterialCommunityIcons
					name="format-bold"
					size={18}
					color={colors.textPrimary}
				/>
			</Pressable>
			{tooltip}
		</>
	);
}

function DockUppercaseButton({
	layer,
	onChange,
}: {
	layer: Pick<TextLayer, "textCase">;
	onChange: (patch: TextLayerEdit) => void;
}) {
	const isUppercase = textCaseOf(layer) === "uppercase";
	const { anchor, tooltip } = useTooltip("Uppercase");
	return (
		<>
			<Pressable
				{...anchor}
				accessibilityRole="switch"
				accessibilityLabel="Uppercase"
				accessibilityState={{ checked: isUppercase }}
				aria-checked={isUppercase}
				hitSlop={4}
				onPress={() =>
					onChange({ textCase: isUppercase ? "none" : "uppercase" })
				}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.headerIconButton,
						webTransition,
						isUppercase && styles.headerIconActive,
						hovered &&
							(isUppercase
								? styles.headerIconActiveHovered
								: styles.tabHovered),
						pressed &&
							(isUppercase
								? styles.headerIconActivePressed
								: styles.tabPressed),
					];
				}}
			>
				<Text style={styles.headerCaseLabel}>AA</Text>
			</Pressable>
			{tooltip}
		</>
	);
}

function AlignButton({
	align,
	onPress,
}: {
	align: TextAlign;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(alignLabel(align));
	return (
		<>
			<Pressable
				{...anchor}
				accessibilityRole="button"
				accessibilityLabel={alignLabel(align)}
				hitSlop={4}
				onPress={onPress}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.headerIconButton,
						webTransition,
						hovered && styles.tabHovered,
						pressed && styles.tabPressed,
					];
				}}
			>
				<MaterialCommunityIcons
					name={ALIGN_ICONS[align]}
					size={18}
					color={colors.textPrimary}
				/>
			</Pressable>
			{tooltip}
		</>
	);
}

function Tab({
	label,
	active,
	grow = false,
	onPress,
}: {
	label: string;
	active: boolean;
	grow?: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="tab"
			accessibilityState={{ selected: active }}
			aria-selected={active}
			hitSlop={4}
			style={(state) => [
				styles.target,
				grow ? styles.tabGrow : styles.tabScrollItem,
				webTransition,
				interaction(state).hovered && styles.tabHovered,
			]}
		>
			<View style={styles.segment}>
				{active && <Highlight under />}
				<Text style={styles.tabLabel}>{label}</Text>
			</View>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
		minWidth: 0,
		justifyContent: "center",
		paddingHorizontal: PADDING,
		gap: 2,
	},
	tabsHeader: {
		height: HEADER_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	tabsScroll: {
		flex: 1,
		minWidth: 0,
	},
	tabs: {
		alignItems: "center",
		gap: 2,
	},
	shapeTabs: {
		flex: 1,
		minWidth: 0,
		flexDirection: "row",
	},
	headerActions: {
		flexDirection: "row",
		alignItems: "center",
		gap: 2,
		marginLeft: 4,
	},
	headerIconButton: {
		width: 32,
		height: 32,
		borderRadius: 16,
		alignItems: "center",
		justifyContent: "center",
	},
	headerCaseLabel: {
		...typography.caption,
		fontWeight: "700",
		color: colors.textPrimary,
	},
	headerIconActive: {
		backgroundColor: colors.selectedFill,
	},
	headerIconActiveHovered: {
		backgroundColor: colors.controlFillHover,
	},
	headerIconActivePressed: {
		backgroundColor: colors.controlFillPressed,
	},
	headerIconDisabled: {
		opacity: 0.4,
	},
	// Rounded so a browser's focus ring hugs what's drawn inside.
	target: {
		height: HEADER_HEIGHT,
		borderRadius: HEADER_HEIGHT / 2,
		justifyContent: "center",
	},
	tabGrow: {
		flexGrow: 1,
	},
	tabScrollItem: {
		paddingHorizontal: 8,
	},
	tabHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	tabPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	segment: {
		alignSelf: "center",
		height: TAB_HEIGHT,
		paddingHorizontal: 2,
		justifyContent: "center",
	},
	tabLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	// Fixed height across tabs so switching never shifts the row above or the dock.
	content: {
		height: CONTENT_HEIGHT,
		justifyContent: "center",
	},
	subTabStack: {
		height: CONTENT_HEIGHT,
		justifyContent: "space-between",
	},
	subPills: {
		gap: space.xxs,
		paddingHorizontal: PADDING,
		alignItems: "center",
	},
	subPill: {
		height: 20,
		paddingHorizontal: 8,
		borderRadius: 10,
		justifyContent: "center",
		alignItems: "center",
		backgroundColor: colors.controlFill,
	},
	subPillActive: {
		backgroundColor: colors.selectedFill,
	},
	subPillLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	subPillLabelActive: {
		fontWeight: "600",
		color: colors.textPrimary,
	},
	subControlRow: {
		height: 34,
		justifyContent: "center",
	},
	shadowRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	shadowColorChip: {
		width: 32,
		height: 32,
		borderRadius: 16,
		alignItems: "center",
		justifyContent: "center",
	},
	shadowColorDot: {
		width: 22,
		height: 22,
		borderRadius: 11,
		borderWidth: 1,
		borderColor: colors.swatchRing,
	},
	sliderFill: {
		flex: 1,
		justifyContent: "center",
	},
	sizeRow: {
		flex: 1,
		justifyContent: "center",
	},
	bleed: {
		marginHorizontal: -PADDING,
	},
	swatches: {
		paddingHorizontal: PADDING,
	},
});
