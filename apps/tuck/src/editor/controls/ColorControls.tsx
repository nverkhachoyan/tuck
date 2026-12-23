import {
	createContext,
	type RefObject,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { ColorPicker } from "@/ui/color/ColorPicker";
import { gradientBackground } from "@/ui/color/gradient";
import { SwatchChip } from "@/ui/color/SwatchChip";
import { FadeGroup, FadeRow } from "@/ui/controls/FadeRow";
import { RING_TARGET, RingChoice } from "@/ui/controls/RingChoice";
import { Popover } from "@/ui/overlays/Popover";
import { Text } from "@/ui/Text";
import { colors, compactControls, space, typography } from "@/ui/theme";
import {
	BUILT_IN_SWATCH_COLORS,
	isBuiltInSwatchColor,
} from "../document/documentColors";
import { visibleRecentColors } from "./recentColors";

const SWATCH_NAMES: Record<(typeof BUILT_IN_SWATCH_COLORS)[number], string> = {
	"#FFFFFF": "White",
	"#000000": "Black",
	"#FF3B30": "Red",
	"#FFD60A": "Yellow",
	"#34C759": "Green",
	"#0A84FF": "Blue",
};

/** The colors every color picker offers first, with their names. */
const SWATCHES = BUILT_IN_SWATCH_COLORS.map((color) => ({
	color,
	name: SWATCH_NAMES[color],
}));

export type ColorPalette = {
	documentColors: readonly string[];
	recentColors: readonly string[];
};

const EMPTY_PALETTE: ColorPalette = {
	documentColors: [],
	recentColors: [],
};

// Provided by `EditorWorkspace` so every color control gets live document and
// recent swatches without importing `tools/` or prop-drilling through tools.
export const ColorPaletteContext = createContext<ColorPalette>(EMPTY_PALETTE);

/** The name of the swatch `color` is, whatever its case, or null. */
export function swatchName(color: string): string | null {
	const upper = color.toUpperCase();
	return SWATCHES.find((swatch) => swatch.color === upper)?.name ?? null;
}

const SWATCH_SIZE = compactControls ? 22 : 26;
// The custom color's dot, inside the custom swatch's rainbow.
const CUSTOM_DOT = compactControls ? 12 : 14;

export function isCustomColor(value: string | null): value is string {
	return value !== null && !isBuiltInSwatchColor(value);
}

type CustomSwatch = {
	color: string | null;
	onPress: () => void;
	anchorRef?: RefObject<ViewInstance | null>;
};

// A press picks `customColor` again unless `value` is already custom, then
// opens the picker.
export function customSwatch(
	value: string | null,
	customColor: string | null,
	pickCustom: (color: string) => void,
	open: () => void,
): CustomSwatch {
	return {
		color: isCustomColor(value) ? value : customColor,
		onPress: () => {
			if (customColor && !isCustomColor(value)) pickCustom(customColor);
			open();
		},
	};
}

// In a `FadeRow`, each swatch is an option the fade stops between.
export function ColorSwatches({
	value,
	noneLabel,
	custom,
	spread = false,
	onPick,
}: {
	value: string | null;
	noneLabel?: string;
	custom?: CustomSwatch;
	// Fills the width, the first and last swatches at its ends.
	spread?: boolean;
	onPick: (color: string | null) => void;
}) {
	// The key of the swatch shown as chosen.
	let chosenKey = value?.toUpperCase() ?? (noneLabel ? "none" : null);
	if (custom && isCustomColor(value)) chosenKey = "custom";
	return (
		<FadeGroup
			style={[styles.swatches, spread && styles.spread]}
			chosenKey={chosenKey}
		>
			{noneLabel && (
				<RingChoice
					key="none"
					label={noneLabel}
					selected={value === null}
					onPress={() => onPick(null)}
				>
					<View style={styles.swatch}>
						<View style={styles.swatchSlash} />
					</View>
				</RingChoice>
			)}
			{SWATCHES.map(({ color, name }) => (
				<RingChoice
					key={color}
					label={name}
					selected={value?.toUpperCase() === color}
					onPress={() => onPick(color)}
				>
					<View style={[styles.swatch, { backgroundColor: color }]} />
				</RingChoice>
			))}
			{custom && (
				<View key="custom" ref={custom.anchorRef} collapsable={false}>
					<RingChoice
						label="Custom color"
						selected={isCustomColor(value)}
						onPress={custom.onPress}
					>
						<View style={[styles.swatch, styles.rainbow]}>
							{custom.color && (
								<View
									style={[styles.customDot, { backgroundColor: custom.color }]}
								/>
							)}
						</View>
					</RingChoice>
				</View>
			)}
		</FadeGroup>
	);
}

function SwatchSection({
	title,
	labelPrefix,
	swatches,
	value,
	onPick,
}: {
	title: string;
	labelPrefix: string;
	swatches: readonly string[];
	value: string | null;
	onPick: (color: string) => void;
}) {
	if (swatches.length === 0) return null;
	const active = value?.toUpperCase() ?? null;
	return (
		<View style={styles.extraSection}>
			<Text style={styles.sectionLabel}>{title}</Text>
			<FadeRow style={styles.extraRow} fadeColor={colors.surface}>
				<FadeGroup style={styles.extraSwatches} chosenKey={active}>
					{swatches.map((color) => (
						<RingChoice
							key={color}
							label={`${labelPrefix} ${color}`}
							selected={active === color}
							onPress={() => onPick(color)}
						>
							<View style={[styles.swatch, { backgroundColor: color }]} />
						</RingChoice>
					))}
				</FadeGroup>
			</FadeRow>
		</View>
	);
}

function ExtraSwatchRows({
	value,
	documentColors,
	recentColors,
	onPick,
}: {
	value: string | null;
	documentColors: readonly string[];
	recentColors: readonly string[];
	onPick: (color: string) => void;
}) {
	const dedupedRecent = visibleRecentColors(recentColors, documentColors);
	if (documentColors.length === 0 && dedupedRecent.length === 0) return null;
	return (
		<>
			<SwatchSection
				title="In this project"
				labelPrefix="Project color"
				swatches={documentColors}
				value={value}
				onPick={onPick}
			/>
			<SwatchSection
				title="Recent"
				labelPrefix="Recent color"
				swatches={dedupedRecent}
				value={value}
				onPick={onPick}
			/>
		</>
	);
}

/**
 * The swatches, and under them a picker for any color, which the custom
 * swatch opens and closes, for a tool's options card. `customColor` is the
 * editor's custom color: the custom swatch shows it, and picks it again
 * when the value isn't custom. A color from the picker goes to
 * `onPickCustom`, which should make it the custom color too, and so should
 * one from the canvas, which `onEyedropper` sets out to pick.
 */
export function ColorOptions({
	value,
	customColor,
	documentColors: documentColorsProp,
	recentColors: recentColorsProp,
	noneLabel,
	spread,
	onPick,
	onPickCustom,
	onPreview,
	onEndPreview,
	onEyedropper,
	onSwatch,
}: {
	value: string | null;
	spread?: boolean;
	customColor: string | null;
	documentColors?: readonly string[];
	recentColors?: readonly string[];
	noneLabel?: string;
	onPick: (color: string | null) => void;
	onPickCustom: (color: string) => void;
	onPreview?: (color: string) => void;
	onEndPreview?: () => void;
	onEyedropper?: () => void;
	// After a swatch's color is picked, not the custom color's.
	onSwatch?: () => void;
}) {
	const palette = useContext(ColorPaletteContext);
	const resolvedDocumentColors = documentColorsProp ?? palette.documentColors;
	const resolvedRecentColors = recentColorsProp ?? palette.recentColors;
	const [pickerOpen, setPickerOpen] = useState(false);
	// The picker's color while it's dragged, before it's picked.
	const [draft, setDraft] = useState<string | null>(null);
	const previewingRef = useRef(false);
	const endPreviewRef = useRef(onEndPreview);
	endPreviewRef.current = onEndPreview;
	const finishPreview = () => {
		if (!previewingRef.current) return;
		previewingRef.current = false;
		endPreviewRef.current?.();
	};
	useEffect(
		() => () => {
			if (!previewingRef.current) return;
			previewingRef.current = false;
			endPreviewRef.current?.();
		},
		[],
	);
	const shown = draft ?? value;
	// Opens the picker, or closes it once it's open.
	const custom = customSwatch(shown, customColor, onPick, () =>
		setPickerOpen(true),
	);
	const pickSwatch = (color: string | null) => {
		finishPreview();
		setDraft(null);
		setPickerOpen(false);
		onPick(color);
		onSwatch?.();
	};
	return (
		<View style={styles.options}>
			<ColorSwatches
				value={shown}
				noneLabel={noneLabel}
				spread={spread}
				custom={
					pickerOpen
						? {
								...custom,
								onPress: () => {
									finishPreview();
									setDraft(null);
									setPickerOpen(false);
								},
							}
						: custom
				}
				onPick={pickSwatch}
			/>
			<ExtraSwatchRows
				value={shown}
				documentColors={resolvedDocumentColors}
				recentColors={resolvedRecentColors}
				onPick={pickSwatch}
			/>
			{pickerOpen && (
				<ColorPicker
					value={shown ?? customColor ?? "#FFFFFF"}
					onChange={(color) => {
						previewingRef.current = true;
						setDraft(color);
						onPreview?.(color);
					}}
					onChangeEnd={(color) => {
						finishPreview();
						setDraft(null);
						onPickCustom(color);
					}}
					onEyedropper={onEyedropper}
				/>
			)}
		</View>
	);
}

/**
 * A single row of swatches for a compact dock panel or bar, where the custom
 * swatch opens `ColorPicker` in a popover rather than expanding inline. A null
 * `value` shows no swatch chosen.
 */
export function ColorSwatchRow({
	value,
	customColor,
	documentColors: documentColorsProp,
	recentColors: recentColorsProp,
	onPick,
	onPickCustom,
	onEyedropper,
}: {
	value: string | null;
	customColor: string | null;
	documentColors?: readonly string[];
	recentColors?: readonly string[];
	onPick: (color: string) => void;
	onPickCustom: (color: string) => void;
	onEyedropper?: () => void;
}) {
	const palette = useContext(ColorPaletteContext);
	const resolvedDocumentColors = documentColorsProp ?? palette.documentColors;
	const resolvedRecentColors = recentColorsProp ?? palette.recentColors;
	const anchor = useRef<ViewInstance>(null);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [draft, setDraft] = useState<string | null>(null);
	const shown = draft ?? value;
	const custom = customSwatch(shown, customColor, onPick, () =>
		setPickerOpen(true),
	);
	return (
		<>
			<ColorSwatches
				value={shown}
				custom={{ ...custom, anchorRef: anchor }}
				onPick={(color) => {
					setPickerOpen(false);
					if (color) onPick(color);
				}}
			/>
			<Popover
				anchor={anchor}
				open={pickerOpen}
				onClose={() => {
					setDraft(null);
					setPickerOpen(false);
				}}
				label="Custom color"
			>
				<View style={styles.options}>
					<ExtraSwatchRows
						value={shown}
						documentColors={resolvedDocumentColors}
						recentColors={resolvedRecentColors}
						onPick={(color) => {
							setDraft(null);
							setPickerOpen(false);
							onPick(color);
						}}
					/>
					<ColorPicker
						value={shown ?? customColor ?? "#FFFFFF"}
						onChange={setDraft}
						onChangeEnd={(color) => {
							setDraft(null);
							onPickCustom(color);
						}}
						onEyedropper={
							onEyedropper &&
							(() => {
								setDraft(null);
								setPickerOpen(false);
								onEyedropper();
							})
						}
					/>
				</View>
			</Popover>
		</>
	);
}

/**
 * The current color, as a swatch that opens `ColorOptions` in a popover: the
 * swatches, the custom color, and the eyedropper. A swatch closes it (see
 * `BarChip`), while the custom color's picker keeps it open to drag. Starting
 * the eyedropper closes it too, as a tray does, so the canvas is in view.
 */
export function ColorChip({
	label,
	title,
	value,
	swatchColor,
	customColor,
	documentColors,
	recentColors,
	noneLabel,
	mixed = false,
	onPick,
	onPickCustom,
	onPreview,
	onEndPreview,
	onEyedropper,
	restoreFocus,
}: {
	label: string;
	title?: string;
	value: string | null;
	// Overrides the button's swatch color when `value` is null (e.g. "Match stroke").
	swatchColor?: string | null;
	// A null `value` is several colors rather than none.
	mixed?: boolean;
	customColor: string | null;
	documentColors?: readonly string[];
	recentColors?: readonly string[];
	noneLabel?: string;
	onPick: (color: string | null) => void;
	onPickCustom: (color: string) => void;
	onPreview?: (color: string) => void;
	onEndPreview?: () => void;
	onEyedropper?: () => void;
	// Where focus goes when the palette closes, instead of back here.
	restoreFocus?: () => void;
}) {
	return (
		<SwatchChip
			label={label}
			title={title}
			value={swatchColor !== undefined ? swatchColor : value}
			empty={mixed ? "mixed" : "none"}
			restoreFocus={restoreFocus}
		>
			{(close) => (
				<ColorOptions
					value={value}
					customColor={customColor}
					documentColors={documentColors}
					recentColors={recentColors}
					noneLabel={noneLabel}
					onPick={onPick}
					onSwatch={close}
					onPickCustom={onPickCustom}
					onPreview={onPreview}
					onEndPreview={onEndPreview}
					onEyedropper={
						onEyedropper &&
						(() => {
							close();
							onEyedropper();
						})
					}
				/>
			)}
		</SwatchChip>
	);
}

const SWATCH_BLEED = -(RING_TARGET - SWATCH_SIZE) / 2;

const styles = StyleSheet.create({
	options: {
		gap: space.xs,
	},
	// Lines the first swatch up with the panel's edge, past its target's margin,
	// and wraps in a narrow row such as a wide window's inspector.
	swatches: {
		flexDirection: "row",
		flexWrap: "wrap",
		marginHorizontal: SWATCH_BLEED,
	},
	spread: {
		justifyContent: "space-between",
	},
	extraSection: {
		gap: 2,
	},
	sectionLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	extraRow: {
		marginHorizontal: SWATCH_BLEED,
	},
	extraSwatches: {
		flexDirection: "row",
		flexWrap: "nowrap",
	},
	swatch: {
		width: SWATCH_SIZE,
		height: SWATCH_SIZE,
		borderRadius: SWATCH_SIZE / 2,
		borderWidth: 1,
		borderColor: colors.swatchRing,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
	},
	// Diagonal, so the small swatch shows every hue.
	rainbow: gradientBackground(
		"linear-gradient(135deg, #FF3B30, #FFD60A, #34C759, #0A84FF, #BF5AF2)",
	),
	customDot: {
		width: CUSTOM_DOT,
		height: CUSTOM_DOT,
		borderRadius: CUSTOM_DOT / 2,
		borderWidth: 1.5,
		borderColor: colors.surface,
	},
	swatchSlash: {
		width: 36,
		height: 2,
		backgroundColor: colors.textSecondary,
		transform: [{ rotate: "-45deg" }],
	},
});
