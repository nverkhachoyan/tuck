import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Fragment, type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import { colors, space, typography, webTransition } from "@/ui/theme";
import { ColorSwatches, customSwatch } from "../../controls/ColorControls";
import { ShadowSegments } from "../../controls/ShadowControls";
import { FontPicker } from "../../controls/TextControls";
import type { EditorDocument } from "../../document/document";
import {
	resolveTextFontWeight,
	supportsFontWeight,
	type TextAlign,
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
import { useSelectedTextStyle } from "./useTextTool";

// Fixed heights keep every tab within the dock's 100 pt content budget
// (38 + 2 + 58 = 98 pt) so switching tabs or modes never shifts the canvas.
const HEADER_HEIGHT = 38;
const CONTENT_HEIGHT = 58;
const TAB_HEIGHT = 28;
const PADDING = 16;

type Tab = "preset" | "font" | "color" | "style" | "box";
type StyleSubTab = "shadow" | "outline" | "width" | "line" | "track";
type BoxSubTab = "color" | "style" | "radius" | "opacity";

const TABS: { tab: Tab; label: string }[] = [
	{ tab: "preset", label: "Preset" },
	{ tab: "font", label: "Font" },
	{ tab: "color", label: "Color" },
	{ tab: "style", label: "Style" },
	{ tab: "box", label: "Box" },
];

const noop = () => {};

type TextStylePanelProps = {
	layer: TextLayer;
	onChange: (patch: TextLayerEdit) => void;
	onPreview: (patch: TextLayerEdit) => void;
	onEndPreview?: () => void;
	pickerKey: TextPickerKey | null;
	onOpenPicker: (key: TextPickerKey) => void;
	onClosePicker: () => void;
};

export function TextDock(props: TextStylePanelProps) {
	return <TextStylePanel {...props} onEndPreview={noop} />;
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

function TextStylePanel({
	layer,
	onChange,
	onPreview,
	onEndPreview = noop,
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

	const custom = (key: TextColorKey) =>
		customSwatch(
			layer[key],
			customColor,
			(color) => onChange({ [key]: color }),
			() => onOpenPicker(key),
		);
	const sliderProps = { layer, onChange, onPreview, onEndPreview };
	const canBold = supportsFontWeight(layer.font);
	const isBold = resolveTextFontWeight(layer.font, layer.fontWeight) === "bold";
	const isUppercase = textCaseOf(layer) === "uppercase";

	const renderTab = () => {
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
					<SubTabPanel
						options={pills}
						active={activeSub}
						onSelect={setStyleSub}
					>
						{activeSub === "shadow" && (
							<View style={styles.shadowRow}>
								<ShadowSegments
									value={layer.shadow}
									stretch={false}
									onChange={(shadow) => onChange({ shadow })}
								/>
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
								<OutlineWidthSlider {...sliderProps} />
							</View>
						)}
						{activeSub === "line" && (
							<View style={styles.sliderFill}>
								<LineHeightSlider {...sliderProps} />
							</View>
						)}
						{activeSub === "track" && (
							<View style={styles.sliderFill}>
								<LetterSpacingSlider {...sliderProps} />
							</View>
						)}
					</SubTabPanel>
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
					<SubTabPanel options={pills} active={activeSub} onSelect={setBoxSub}>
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
								<BoxRadiusSlider {...sliderProps} />
							</View>
						)}
						{activeSub === "opacity" && hasBox && (
							<View style={styles.sliderFill}>
								<BoxOpacitySlider {...sliderProps} />
							</View>
						)}
					</SubTabPanel>
				);
			}
		}
	};

	return (
		<DockShell
			header={
				<View style={styles.tabsScroll} accessibilityRole="tablist">
					<FadeRow style={styles.tabsScroll} contentStyle={styles.tabs}>
						{TABS.map(({ tab: value, label }) => (
							<MeasuredItem key={value} chosen={tab === value}>
								<DockTab
									label={label}
									active={tab === value}
									onPress={() => setTab(value)}
								/>
							</MeasuredItem>
						))}
					</FadeRow>
				</View>
			}
			actions={
				<>
					<DockHeaderButton
						label="Bold"
						role="switch"
						checked={isBold}
						disabled={!canBold}
						onPress={() =>
							onChange({ fontWeight: isBold ? undefined : "bold" })
						}
					>
						<MaterialCommunityIcons
							name="format-bold"
							size={18}
							color={colors.textPrimary}
						/>
					</DockHeaderButton>
					<DockHeaderButton
						label="Uppercase"
						role="switch"
						checked={isUppercase}
						onPress={() =>
							onChange({ textCase: isUppercase ? "none" : "uppercase" })
						}
					>
						<Text style={styles.headerCaseLabel}>AA</Text>
					</DockHeaderButton>
					<AlignButton
						align={layer.align}
						onPress={() => onChange({ align: NEXT_ALIGN[layer.align] })}
					/>
				</>
			}
		>
			{/* A fresh subtree for each tab: on web, a swatch that only moves
			    doesn't report its new place to the fade. */}
			<Fragment key={tab}>{renderTab()}</Fragment>
		</DockShell>
	);
}

export function DockShell({
	header,
	actions,
	children,
}: {
	header: ReactNode;
	actions: ReactNode;
	children: ReactNode;
}) {
	return (
		<View style={styles.container}>
			<View style={styles.tabsHeader}>
				{header}
				<View style={styles.headerActions}>{actions}</View>
			</View>
			<View style={styles.content}>{children}</View>
		</View>
	);
}

function SubTabPanel<T extends string>({
	options,
	active,
	onSelect,
	children,
}: {
	options: readonly { id: T; label: string }[];
	active: T;
	onSelect: (id: T) => void;
	children: ReactNode;
}) {
	return (
		<View style={styles.subTabStack}>
			<FadeRow style={styles.bleed} contentStyle={styles.subPills}>
				{options.map(({ id, label }) => {
					const selected = id === active;
					return (
						<MeasuredItem key={id} chosen={selected}>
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
			<View style={styles.subControlRow}>{children}</View>
		</View>
	);
}

export function SwatchRow({ children }: { children: ReactNode }) {
	return (
		<FadeRow style={styles.bleed} contentStyle={styles.swatches}>
			{children}
		</FadeRow>
	);
}

function DockHeaderButton({
	label,
	role = "button",
	checked,
	disabled,
	onPress,
	children,
}: {
	label: string;
	role?: "button" | "switch";
	checked?: boolean;
	disabled?: boolean;
	onPress: () => void;
	children: ReactNode;
}) {
	const { anchor, tooltip } = useTooltip(label);
	const isDisabled = disabled === true;
	const active = !isDisabled && checked === true;
	return (
		<>
			<Pressable
				{...anchor}
				accessibilityRole={role}
				accessibilityLabel={label}
				accessibilityState={
					role === "switch"
						? {
								...(disabled !== undefined ? { disabled } : {}),
								checked: Boolean(checked),
							}
						: undefined
				}
				aria-checked={role === "switch" ? Boolean(checked) : undefined}
				hitSlop={4}
				disabled={isDisabled}
				onPress={onPress}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.headerIconButton,
						webTransition,
						active && styles.headerIconActive,
						isDisabled && styles.headerIconDisabled,
						!isDisabled &&
							hovered &&
							(active ? styles.headerIconActiveHovered : styles.tabHovered),
						!isDisabled &&
							pressed &&
							(active ? styles.headerIconActivePressed : styles.tabPressed),
					];
				}}
			>
				{children}
			</Pressable>
			{tooltip}
		</>
	);
}

export function AlignButton({
	align,
	onPress,
}: {
	align: TextAlign;
	onPress: () => void;
}) {
	return (
		<DockHeaderButton label={alignLabel(align)} onPress={onPress}>
			<MaterialCommunityIcons
				name={ALIGN_ICONS[align]}
				size={18}
				color={colors.textPrimary}
			/>
		</DockHeaderButton>
	);
}

export function DockTab({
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
	bleed: {
		marginHorizontal: -PADDING,
	},
	swatches: {
		paddingHorizontal: PADDING,
	},
});
