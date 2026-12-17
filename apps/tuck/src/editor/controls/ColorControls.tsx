import { type RefObject, useRef, useState } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { ColorPicker } from "@/ui/color/ColorPicker";
import { gradientBackground } from "@/ui/color/gradient";
import { SwatchChip } from "@/ui/color/SwatchChip";
import { FadeGroup } from "@/ui/controls/FadeRow";
import { RING_TARGET, RingChoice } from "@/ui/controls/RingChoice";
import { Popover } from "@/ui/overlays/Popover";
import { colors, compactControls } from "@/ui/theme";

/** The colors every color picker offers first, with their names. */
const SWATCHES = [
	{ color: "#FFFFFF", name: "White" },
	{ color: "#000000", name: "Black" },
	{ color: "#FF3B30", name: "Red" },
	{ color: "#FFD60A", name: "Yellow" },
	{ color: "#34C759", name: "Green" },
	{ color: "#0A84FF", name: "Blue" },
] as const;

/** The name of the swatch `color` is, whatever its case, or null. */
export function swatchName(color: string): string | null {
	const upper = color.toUpperCase();
	return SWATCHES.find((swatch) => swatch.color === upper)?.name ?? null;
}

const SWATCH_SIZE = compactControls ? 22 : 26;
// The custom color's dot, inside the custom swatch's rainbow.
const CUSTOM_DOT = compactControls ? 12 : 14;

export function isCustomColor(value: string | null): value is string {
	return value !== null && !SWATCHES.some((swatch) => swatch.color === value);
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
	return (
		<FadeGroup style={[styles.swatches, spread && styles.spread]}>
			{noneLabel && (
				<RingChoice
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
					selected={value === color}
					onPress={() => onPick(color)}
				>
					<View style={[styles.swatch, { backgroundColor: color }]} />
				</RingChoice>
			))}
			{custom && (
				<View ref={custom.anchorRef} collapsable={false}>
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
	noneLabel,
	spread,
	onPick,
	onPickCustom,
	onEyedropper,
	onSwatch,
}: {
	value: string | null;
	spread?: boolean;
	customColor: string | null;
	noneLabel?: string;
	onPick: (color: string | null) => void;
	onPickCustom: (color: string) => void;
	onEyedropper?: () => void;
	// After a swatch's color is picked, not the custom color's.
	onSwatch?: () => void;
}) {
	const [pickerOpen, setPickerOpen] = useState(false);
	// The picker's color while it's dragged, before it's picked.
	const [draft, setDraft] = useState<string | null>(null);
	const shown = draft ?? value;
	// Opens the picker, or closes it once it's open.
	const custom = customSwatch(shown, customColor, onPick, () =>
		setPickerOpen(true),
	);
	return (
		<>
			<ColorSwatches
				value={shown}
				noneLabel={noneLabel}
				spread={spread}
				custom={
					pickerOpen
						? { ...custom, onPress: () => setPickerOpen(false) }
						: custom
				}
				onPick={(color) => {
					setPickerOpen(false);
					onPick(color);
					onSwatch?.();
				}}
			/>
			{pickerOpen && (
				<ColorPicker
					value={shown ?? customColor ?? "#FFFFFF"}
					onChange={setDraft}
					onChangeEnd={(color) => {
						setDraft(null);
						onPickCustom(color);
					}}
					onEyedropper={onEyedropper}
				/>
			)}
		</>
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
	onPick,
	onPickCustom,
	onEyedropper,
}: {
	value: string | null;
	customColor: string | null;
	onPick: (color: string) => void;
	onPickCustom: (color: string) => void;
	onEyedropper?: () => void;
}) {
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
	noneLabel,
	mixed = false,
	onPick,
	onPickCustom,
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
	noneLabel?: string;
	onPick: (color: string | null) => void;
	onPickCustom: (color: string) => void;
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
					noneLabel={noneLabel}
					onPick={onPick}
					onSwatch={close}
					onPickCustom={onPickCustom}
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

const styles = StyleSheet.create({
	// Lines the first swatch up with the panel's edge, past its target's margin,
	// and wraps in a narrow row such as a wide window's inspector.
	swatches: {
		flexDirection: "row",
		flexWrap: "wrap",
		marginHorizontal: -(RING_TARGET - SWATCH_SIZE) / 2,
	},
	spread: {
		justifyContent: "space-between",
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
