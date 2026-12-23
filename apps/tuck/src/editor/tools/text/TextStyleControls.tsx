import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type RefObject, useEffect, useRef } from "react";
import {
	Platform,
	Pressable,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import { Chip } from "@/ui/controls/Chip";
import { FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import {
	BAR_ITEM_HEIGHT,
	BAR_ITEM_SLOP,
	barItemStyles,
} from "../../controls/BarControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { RangeSlider } from "../../controls/SizeControls";
import {
	TEXT_BG_OPACITY_RANGE,
	TEXT_BG_RADIUS_RANGE,
	TEXT_LETTER_SPACING_RANGE,
	TEXT_LINE_HEIGHT_RANGE,
	TEXT_OUTLINE_WIDTH_RANGE,
	type TextLayer,
	type TextLayerEdit,
	textBackgroundOpacity,
	textBackgroundRadius,
	textBackgroundStyle,
	textCaseOf,
	textFontFamily,
	textLetterSpacing,
	textLineHeight,
	textOutlineWidth,
} from "../../layers/text/text";
import {
	matchingTextPreset,
	TEXT_PRESETS,
	type TextPreset,
	type TextPresetId,
} from "./textPresets";

const MENU_ROW_HEIGHT = compactControls ? 32 : 36;
const DEFAULT_LINE_HEIGHT_DISPLAY = 1.2;
const PADDING = 16;

const BOX_STYLE_OPTIONS = [{ title: "Lines" }, { title: "Block" }] as const;

/**
 * Prevents mouse clicks inside a web popover from blurring `HiddenTextInput`
 * while editing text.
 */
export function useHoldWebFocus(
	ref: RefObject<ViewInstance | null>,
	enabled: boolean,
) {
	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) return;
		const node = ref.current as unknown as HTMLElement | null;
		const holdFocus = (event: MouseEvent) => event.preventDefault();
		node?.addEventListener("mousedown", holdFocus, true);
		return () => node?.removeEventListener("mousedown", holdFocus, true);
	}, [ref, enabled]);
}

function PresetSwatch({ preset }: { preset: TextPreset }) {
	const { style } = preset;
	const hasBox = style.backgroundColor !== null;
	const boxRadius = hasBox
		? Math.max(3, Math.min(10, Math.round(textBackgroundRadius(style) * 20)))
		: 4;
	const boxOpacity = hasBox ? textBackgroundOpacity(style) : 1;
	const textShadowStyle = style.outlineColor
		? {
				textShadowColor: style.outlineColor,
				textShadowOffset: { width: 0, height: 0 },
				textShadowRadius: 2,
			}
		: style.shadow
			? {
					textShadowColor: style.shadow.color,
					textShadowOffset: { width: 0, height: 1 },
					textShadowRadius: 3,
				}
			: undefined;

	return (
		<View style={[styles.presetSwatch, { borderRadius: boxRadius }]}>
			<View
				style={[
					StyleSheet.absoluteFill,
					{
						backgroundColor: hasBox
							? (style.backgroundColor ?? colors.canvasWell)
							: colors.canvasWell,
						opacity: boxOpacity,
						borderRadius: boxRadius,
					},
				]}
			/>
			<Text
				numberOfLines={1}
				style={[
					styles.presetSwatchText,
					{
						fontFamily: textFontFamily(style.font, style.fontWeight),
						color: style.color,
					},
					textShadowStyle,
				]}
			>
				Aa
			</Text>
		</View>
	);
}

/** Compact 1-tap preset chips for the wide inspector or phone dock. */
export function TextPresetStrip({
	layer,
	layout = "grid",
	onPick,
}: {
	layer: TextLayer;
	layout?: "grid" | "dock";
	onPick: (preset: TextPresetId) => void;
}) {
	const active = matchingTextPreset(layer);
	if (layout === "dock") {
		return (
			<FadeRow style={styles.dockBleed} contentStyle={styles.dockPresetRow}>
				{TEXT_PRESETS.map((preset) => {
					const selected = active === preset.id;
					return (
						<MeasuredItem key={preset.id} chosen={selected}>
							<Chip
								selected={selected}
								onPress={() => onPick(preset.id)}
								accessibilityLabel={`Preset: ${preset.label}`}
								hitSlop={4}
								style={styles.dockChipTarget}
								frameStyle={styles.dockPresetChip}
							>
								<View style={styles.presetChipInner}>
									<PresetSwatch preset={preset} />
									<Text numberOfLines={1} style={styles.presetLabel}>
										{preset.label}
									</Text>
								</View>
							</Chip>
						</MeasuredItem>
					);
				})}
			</FadeRow>
		);
	}
	return (
		<View
			accessibilityRole="radiogroup"
			accessibilityLabel="Text presets"
			style={styles.inspectorPresetGrid}
		>
			{TEXT_PRESETS.map((preset) => {
				const selected = active === preset.id;
				return (
					<Pressable
						key={preset.id}
						accessibilityRole="radio"
						accessibilityLabel={`Preset: ${preset.label}`}
						accessibilityState={{ checked: selected }}
						aria-checked={selected}
						onPress={() => onPick(preset.id)}
						style={(state) => {
							const { hovered, pressed } = interaction(state);
							return [
								styles.inspectorPresetChip,
								webTransition,
								selected && styles.inspectorPresetSelected,
								!selected && hovered && styles.inspectorPresetHovered,
								pressed &&
									(selected
										? styles.inspectorPresetSelectedPressed
										: styles.inspectorPresetPressed),
							];
						}}
					>
						<PresetSwatch preset={preset} />
						<Text numberOfLines={1} style={styles.presetLabel}>
							{preset.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

/** Vertical preset picker for `TextToolBar`'s Preset `BarChip` popover. */
export function TextPresetMenu({
	layer,
	keepFocus,
	onPick,
}: {
	layer: TextLayer;
	keepFocus: boolean;
	onPick: (preset: TextPresetId) => void;
}) {
	const menuRef = useRef<ViewInstance>(null);
	useHoldWebFocus(menuRef, keepFocus);
	const active = matchingTextPreset(layer);
	return (
		<View
			ref={menuRef}
			accessibilityRole="radiogroup"
			accessibilityLabel="Text presets"
			style={styles.menu}
		>
			{TEXT_PRESETS.map((preset) => {
				const selected = active === preset.id;
				return (
					<Pressable
						key={preset.id}
						accessibilityRole="radio"
						accessibilityLabel={`Preset: ${preset.label}`}
						accessibilityState={{ checked: selected }}
						aria-checked={selected}
						onPress={() => onPick(preset.id)}
						style={(state) => {
							const { hovered, pressed } = interaction(state);
							return [
								styles.menuRow,
								webTransition,
								selected && styles.menuRowSelected,
								!selected && hovered && styles.menuRowHovered,
								pressed &&
									(selected
										? styles.menuRowSelectedPressed
										: styles.menuRowPressed),
							];
						}}
					>
						<View style={styles.menuRowStart}>
							<PresetSwatch preset={preset} />
							<Text numberOfLines={1} style={styles.menuLabel}>
								{preset.label}
							</Text>
						</View>
						{selected ? (
							<MaterialCommunityIcons
								name="check"
								size={16}
								color={colors.textPrimary}
							/>
						) : (
							<View style={styles.checkSpacer} />
						)}
					</Pressable>
				);
			})}
		</View>
	);
}

/** `AA` uppercase toggle button for inspector rows and bar popovers. */
export function UppercaseButton({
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
				hitSlop={{ top: BAR_ITEM_SLOP, bottom: BAR_ITEM_SLOP }}
				onPress={() =>
					onChange({ textCase: isUppercase ? "none" : "uppercase" })
				}
				style={(state) => {
					const { hovered, pressed } = interaction(state);
					return [
						styles.caseButton,
						webTransition,
						isUppercase && styles.caseButtonActive,
						hovered &&
							(isUppercase
								? styles.caseButtonActiveHovered
								: barItemStyles.hovered),
						pressed &&
							(isUppercase
								? styles.caseButtonActivePressed
								: barItemStyles.pressed),
					];
				}}
			>
				<Text style={styles.caseLabel}>AA</Text>
			</Pressable>
			{tooltip}
		</>
	);
}

/** `Lines` / `Block` background box style switcher. */
export function BoxStyleSegments({
	layer,
	onChange,
}: {
	layer: Pick<TextLayer, "backgroundStyle">;
	onChange: (patch: TextLayerEdit) => void;
}) {
	const selected = textBackgroundStyle(layer) === "block" ? 1 : 0;
	return (
		<OptionSegments
			label="Box style"
			variant="track"
			options={BOX_STYLE_OPTIONS}
			selected={selected}
			onSelect={(index) =>
				onChange({ backgroundStyle: index === 1 ? "block" : "lines" })
			}
		/>
	);
}

type TextSliderCallbacks = {
	layer: TextLayer;
	showLabel?: boolean;
	onChange: (patch: TextLayerEdit) => void;
	onPreview: (patch: TextLayerEdit) => void;
	onEndPreview: () => void;
};

export function OutlineWidthSlider({
	layer,
	showLabel,
	onChange,
	onPreview,
	onEndPreview,
}: TextSliderCallbacks) {
	return (
		<RangeSlider
			label="Outline width"
			showLabel={showLabel}
			value={textOutlineWidth(layer)}
			min={TEXT_OUTLINE_WIDTH_RANGE.min}
			max={TEXT_OUTLINE_WIDTH_RANGE.max}
			step={0.01}
			formatValue={(v) => `${Math.round(v * 100)}%`}
			onPreview={(outlineWidth) => onPreview({ outlineWidth })}
			onEndPreview={onEndPreview}
			onCommit={(outlineWidth) => onChange({ outlineWidth })}
		/>
	);
}

export function LineHeightSlider({
	layer,
	showLabel,
	onChange,
	onPreview,
	onEndPreview,
}: TextSliderCallbacks) {
	const resolved = textLineHeight(layer);
	const isAuto = resolved === undefined;
	return (
		<RangeSlider
			label="Line height"
			showLabel={showLabel}
			value={resolved ?? DEFAULT_LINE_HEIGHT_DISPLAY}
			min={TEXT_LINE_HEIGHT_RANGE.min}
			max={TEXT_LINE_HEIGHT_RANGE.max}
			step={0.05}
			formatValue={(v, isDraft) =>
				isAuto && !isDraft ? "Auto" : `${v.toFixed(2)}×`
			}
			onPreview={(lineHeight) => onPreview({ lineHeight })}
			onEndPreview={onEndPreview}
			onCommit={(lineHeight) => onChange({ lineHeight })}
		/>
	);
}

export function LetterSpacingSlider({
	layer,
	showLabel,
	onChange,
	onPreview,
	onEndPreview,
}: TextSliderCallbacks) {
	return (
		<RangeSlider
			label="Tracking"
			showLabel={showLabel}
			value={textLetterSpacing(layer)}
			min={TEXT_LETTER_SPACING_RANGE.min}
			max={TEXT_LETTER_SPACING_RANGE.max}
			step={0.01}
			formatValue={(v) => {
				const pct = Math.round(v * 100);
				if (pct === 0) return "0%";
				return pct > 0 ? `+${pct}%` : `${pct}%`;
			}}
			onPreview={(letterSpacing) => onPreview({ letterSpacing })}
			onEndPreview={onEndPreview}
			onCommit={(letterSpacing) => onChange({ letterSpacing })}
		/>
	);
}

export function BoxRadiusSlider({
	layer,
	showLabel,
	onChange,
	onPreview,
	onEndPreview,
}: TextSliderCallbacks) {
	return (
		<RangeSlider
			label="Radius"
			showLabel={showLabel}
			value={textBackgroundRadius(layer)}
			min={TEXT_BG_RADIUS_RANGE.min}
			max={TEXT_BG_RADIUS_RANGE.max}
			step={0.02}
			formatValue={(v) =>
				`${Math.round((v / TEXT_BG_RADIUS_RANGE.max) * 100)}%`
			}
			onPreview={(backgroundRadius) => onPreview({ backgroundRadius })}
			onEndPreview={onEndPreview}
			onCommit={(backgroundRadius) => onChange({ backgroundRadius })}
		/>
	);
}

export function BoxOpacitySlider({
	layer,
	showLabel,
	onChange,
	onPreview,
	onEndPreview,
}: TextSliderCallbacks) {
	return (
		<RangeSlider
			label="Opacity"
			showLabel={showLabel}
			value={textBackgroundOpacity(layer)}
			min={TEXT_BG_OPACITY_RANGE.min}
			max={TEXT_BG_OPACITY_RANGE.max}
			step={0.05}
			formatValue={(v) => `${Math.round(v * 100)}%`}
			onPreview={(backgroundOpacity) => onPreview({ backgroundOpacity })}
			onEndPreview={onEndPreview}
			onCommit={(backgroundOpacity) => onChange({ backgroundOpacity })}
		/>
	);
}

const styles = StyleSheet.create({
	presetSwatch: {
		width: 24,
		height: 20,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.swatchRing,
	},
	presetSwatchText: {
		fontSize: 11,
		lineHeight: 14,
	},
	presetChipInner: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
	},
	presetLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	dockBleed: {
		marginHorizontal: -PADDING,
	},
	dockPresetRow: {
		gap: space.xs,
		paddingHorizontal: PADDING,
		alignItems: "center",
	},
	dockChipTarget: {
		height: 44,
		borderRadius: 22,
		justifyContent: "center",
	},
	dockPresetChip: {
		height: 34,
		paddingHorizontal: 10,
	},
	inspectorPresetGrid: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.xxs,
	},
	inspectorPresetChip: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		height: BAR_ITEM_HEIGHT,
		paddingHorizontal: 8,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
		borderWidth: 1,
		borderColor: "transparent",
	},
	inspectorPresetSelected: {
		backgroundColor: colors.selectedFill,
		borderColor: colors.chosen,
	},
	inspectorPresetHovered: {
		backgroundColor: colors.controlFillHover,
	},
	inspectorPresetPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	inspectorPresetSelectedPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	menu: {
		minWidth: 176,
		gap: 2,
	},
	menuRow: {
		height: MENU_ROW_HEIGHT,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.sm,
	},
	menuRowStart: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	menuRowSelected: {
		backgroundColor: colors.selectedFill,
	},
	menuRowSelectedPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	menuRowHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	menuRowPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	menuLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	checkSpacer: {
		width: 16,
		height: 16,
	},
	caseButton: {
		height: BAR_ITEM_HEIGHT,
		minWidth: BAR_ITEM_HEIGHT,
		paddingHorizontal: 8,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	caseButtonActive: {
		backgroundColor: colors.selectedFill,
	},
	caseButtonActiveHovered: {
		backgroundColor: colors.controlFillHover,
	},
	caseButtonActivePressed: {
		backgroundColor: colors.controlFillPressed,
	},
	caseLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
});
