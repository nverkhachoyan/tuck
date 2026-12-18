import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { FadeRow } from "@/ui/controls/FadeRow";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, typography, webTransition } from "@/ui/theme";
import { ColorSwatches, customSwatch } from "../../controls/ColorControls";
import { ToolSlider, useSliderDraft } from "../../controls/SizeControls";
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
import {
	resolveTextFontWeight,
	supportsFontWeight,
	type TextAlign,
	type TextFont,
	type TextFontWeight,
	type TextLayer,
	type TextLayerEdit,
} from "../../layers/text/text";
import { useStore } from "../../store";
import { useEditorContext } from "../editorContext";
import { InlineTextColorPicker } from "./InlineTextColorPicker";
import {
	ALIGN_ICONS,
	alignLabel,
	fontEdit,
	NEXT_ALIGN,
	type TextColorKey,
	withTextEdit,
} from "./textSettings";
import { type TextController, useTextStylePreference } from "./useTextTool";

// Controls are boxes this big, not smaller views with `hitSlop`, which can't
// reach past a parent's bounds.
const TARGET = 44;
const TAB_HEIGHT = 30;
const PADDING = 16;

type Tab = "font" | "color" | "outline" | "background";
type ShapeLabelTab = "font" | "color" | "size";

// Short, so every tab fits across a phone.
const TABS: { tab: Tab; label: string }[] = [
	{ tab: "font", label: "Font" },
	{ tab: "color", label: "Color" },
	{ tab: "outline", label: "Outline" },
	{ tab: "background", label: "Box" },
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
				<View style={styles.tabs} accessibilityRole="tablist">
					{SHAPE_LABEL_TABS.map(({ tab: value, label }) => (
						<Tab
							key={value}
							label={label}
							active={tab === value}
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
export function TextStyleDock({ layer }: { layer: TextLayer }) {
	const { updateSelectedText } = useStore((state) => state.actions);
	const [, setTextStyle] = useTextStylePreference();
	const [picker, setPicker] = useState<{
		layerId: string;
		key: TextColorKey;
	} | null>(null);
	if (picker && picker.layerId !== layer.id) setPicker(null);

	const style = (patch: TextLayerEdit) => {
		setTextStyle((current) => withTextEdit(current, patch));
		updateSelectedText(patch);
	};

	return (
		<TextStylePanel
			layer={layer}
			onChange={style}
			pickerKey={picker?.key ?? null}
			onOpenPicker={(key) => setPicker({ layerId: layer.id, key })}
			onClosePicker={() => setPicker(null)}
		/>
	);
}

type TextStylePanelProps = {
	layer: TextLayer;
	onChange: (patch: TextLayerEdit) => void;
	onPreview?: (patch: TextLayerEdit) => void;
	pickerKey: TextColorKey | null;
	onOpenPicker: (key: TextColorKey) => void;
	onClosePicker: () => void;
};

function TextStylePanel({
	layer,
	onChange,
	onPreview,
	pickerKey,
	onOpenPicker,
	onClosePicker,
}: TextStylePanelProps) {
	const { customColor } = useEditorContext();
	const [tab, setTab] = useState<Tab>("font");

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
				<View style={styles.tabs} accessibilityRole="tablist">
					{TABS.map(({ tab: value, label }) => (
						<Tab
							key={value}
							label={label}
							active={tab === value}
							onPress={() => setTab(value)}
						/>
					))}
				</View>
				<View style={styles.headerActions}>
					<DockBoldButton
						font={layer.font}
						fontWeight={layer.fontWeight}
						onChange={(fontWeight) => onChange({ fontWeight })}
					/>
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
					layer={layer}
					customColor={customColor}
					onChange={onChange}
					onOpenPicker={onOpenPicker}
				/>
			</View>
		</View>
	);
}

function TabContent({
	tab,
	layer,
	customColor,
	onChange,
	onOpenPicker,
}: {
	tab: Tab;
	layer: TextLayer;
	customColor: string | null;
	onChange: (patch: TextLayerEdit) => void;
	onOpenPicker: (key: TextColorKey) => void;
}) {
	const custom = (key: TextColorKey) =>
		customSwatch(
			layer[key],
			customColor,
			(color) => onChange({ [key]: color }),
			() => onOpenPicker(key),
		);
	switch (tab) {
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
		case "outline":
			return (
				<SwatchRow>
					<ColorSwatches
						value={layer.outlineColor}
						noneLabel="No outline"
						custom={custom("outlineColor")}
						onPick={(outlineColor) => onChange({ outlineColor })}
					/>
				</SwatchRow>
			);
		case "background":
			return (
				<SwatchRow>
					<ColorSwatches
						value={layer.backgroundColor}
						noneLabel="No background"
						custom={custom("backgroundColor")}
						onPick={(backgroundColor) => onChange({ backgroundColor })}
					/>
				</SwatchRow>
			);
	}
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
					size={20}
					color={colors.textPrimary}
				/>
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
					size={20}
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
	onPress,
}: {
	label: string;
	active: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="tab"
			accessibilityState={{ selected: active }}
			aria-selected={active}
			style={(state) => [
				styles.target,
				styles.tab,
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
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	tabs: {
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
		width: 36,
		height: 36,
		borderRadius: 18,
		alignItems: "center",
		justifyContent: "center",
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
		height: TARGET,
		borderRadius: TARGET / 2,
		justifyContent: "center",
	},
	// Grows from its label's width, so "Outline" isn't squeezed to that of "Box".
	tab: {
		flexGrow: 1,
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
	// Fixed height across tabs so switching never shifts the row above.
	content: {
		height: TARGET,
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
