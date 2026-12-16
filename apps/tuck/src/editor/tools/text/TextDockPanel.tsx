import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Chip } from "@/ui/controls/Chip";
import { FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, typography, webTransition } from "@/ui/theme";
import {
	type TextAlign,
	type TextFont,
	type TextLayer,
	type TextLayerEdit,
	textFonts,
} from "../../layers/text/text";
import { TEXT_FONTS } from "../../render/fonts";
import { ColorSwatches, customSwatch } from "../../controls/ColorSwatches";
import { useStore } from "../../store";
import { useEditorContext } from "../editorContext";
import { InlineTextColorPicker } from "./InlineTextColorPicker";
import {
	ALIGN_ICONS,
	alignLabel,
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

export const FONT_LABELS: Record<TextFont, string> = {
	classic: "Classic",
	modern: "Modern",
	serif: "Serif",
	marker: "Marker",
	typewriter: "Typewriter",
};

type Tab = "font" | "color" | "outline" | "background";

// Short, so every tab fits across a phone.
const TABS: { tab: Tab; label: string }[] = [
	{ tab: "font", label: "Font" },
	{ tab: "color", label: "Color" },
	{ tab: "outline", label: "Outline" },
	{ tab: "background", label: "Box" },
];

export function TextDock({ controller: text }: { controller: TextController }) {
	return (
		<TextStylePanel
			layer={text.edit.layer}
			onChange={text.style}
			onPreview={text.preview}
			pickerKey={text.picker}
			onOpenPicker={text.openPicker}
			onClosePicker={text.closePicker}
		/>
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
				<AlignButton
					align={layer.align}
					onPress={() => onChange({ align: NEXT_ALIGN[layer.align] })}
				/>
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
				<FontPicker value={layer.font} onPick={(font) => onChange({ font })} />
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
				hitSlop={6}
				onPress={onPress}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.alignCycleButton,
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

export function FontPicker({
	value,
	onPick,
}: {
	value: TextFont;
	onPick: (font: TextFont) => void;
}) {
	return (
		<FadeRow style={styles.bleed} contentStyle={styles.fonts}>
			{textFonts.map((font) => {
				const selected = font === value;
				return (
					<MeasuredItem key={font}>
						<Chip
							selected={selected}
							onPress={() => onPick(font)}
							accessibilityLabel={FONT_LABELS[font]}
							// Half the gap between chips, so neighbors' targets meet.
							hitSlop={4}
							style={styles.target}
							frameStyle={styles.fontChip}
						>
							<Text
								style={[
									styles.fontLabel,
									selected && styles.fontLabelSelected,
									{ fontFamily: TEXT_FONTS[font].family },
								]}
							>
								{FONT_LABELS[font]}
							</Text>
						</Chip>
					</MeasuredItem>
				);
			})}
		</FadeRow>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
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
		flexDirection: "row",
	},
	alignCycleButton: {
		width: 36,
		height: 36,
		borderRadius: 18,
		alignItems: "center",
		justifyContent: "center",
		marginLeft: 4,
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
	bleed: {
		marginHorizontal: -PADDING,
	},
	fonts: {
		gap: 8,
		paddingHorizontal: PADDING,
	},
	swatches: {
		paddingHorizontal: PADDING,
	},
	fontChip: {
		height: 34,
	},
	fontLabel: {
		fontSize: 16,
		color: colors.textPrimary,
	},
	fontLabelSelected: {
		color: colors.onHighlight,
	},
});
