import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { clampHue, useHsvColor } from "@/ui/color/ColorPicker";
import { ColorSliderBar } from "@/ui/color/ColorSliderBar";
import {
	gradientBackground,
	HUE_GRADIENT,
	toneGradient,
} from "@/ui/color/gradient";
import { hsvToHex, hsvToTone, toneToHsv } from "@/ui/color/hsv";
import { IconButton } from "@/ui/controls/IconButton";
import { interaction } from "@/ui/interaction";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import type { TextLayer, TextLayerEdit } from "../../layers/text/text";
import { useColorTarget } from "../editorContext";
import { COLOR_NAMES, type TextColorKey } from "./textSettings";

// Inside the panel's rounded corners.
const PADDING = 16;

const HUE_STEP = 10;
const TONE_STEP = 0.05;

/**
 * In-place color picker inside the 100pt dock when a custom swatch is tapped.
 * Keeps the virtual keyboard open while typing text by avoiding overlays.
 */
export function InlineTextColorPicker({
	layer,
	colorKey,
	onChange,
	onPreview,
	onClose,
}: {
	layer: TextLayer;
	colorKey: TextColorKey;
	onChange: (patch: TextLayerEdit) => void;
	onPreview?: (patch: TextLayerEdit) => void;
	onClose: () => void;
}) {
	const value = layer[colorKey] ?? layer.color;
	const { onPickCustom, onEyedropper } = useColorTarget((color) =>
		onChange({ [colorKey]: color }),
	);
	const { hsv, latest, change, end, nudge } = useHsvColor(
		value,
		onPreview && ((color) => onPreview({ [colorKey]: color })),
		onPickCustom,
	);

	const pureHex = hsvToHex({ hue: hsv.hue, saturation: 1, value: 1 });
	const currentHex = hsvToHex(hsv);
	const tone = hsvToTone(hsv);

	const changeHue = (fraction: number) =>
		change({ ...latest.current, hue: clampHue(fraction * 360) });
	const changeTone = (fraction: number) =>
		change(toneToHsv(latest.current.hue, fraction));
	const stepHue = (step: 1 | -1) =>
		nudge({
			...latest.current,
			hue: clampHue(latest.current.hue + step * HUE_STEP),
		});
	const stepTone = (step: 1 | -1) =>
		nudge(
			toneToHsv(
				latest.current.hue,
				hsvToTone(latest.current) + step * TONE_STEP,
			),
		);

	return (
		<View style={styles.inlinePickerContainer}>
			<View style={styles.inlinePickerHeader}>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Back to text style tabs"
					onPress={onClose}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.inlineHeaderBack,
							webTransition,
							hovered && styles.tabHovered,
							pressed && styles.tabPressed,
						];
					}}
				>
					<Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
					<Text style={styles.inlineHeaderBackText}>Back</Text>
				</Pressable>
				<Text style={styles.inlineHeaderTitle}>{COLOR_NAMES[colorKey]}</Text>
				<View style={styles.inlineHeaderRight}>
					{onEyedropper && (
						<IconButton
							icon="eyedrop-outline"
							label="Pick a color from canvas"
							onPress={() => {
								onClose();
								onEyedropper();
							}}
						/>
					)}
					<View style={styles.inlineHexBadge}>
						<Text style={styles.inlineHexText}>{currentHex}</Text>
					</View>
				</View>
			</View>
			<View style={styles.inlineSliders}>
				<ColorSliderBar
					value={hsv.hue / 360}
					thumbColor={pureHex}
					background={styles.hues}
					onMove={changeHue}
					onEnd={end}
					accessibilityLabel="Hue"
					accessibilityValue={{ min: 0, max: 360, now: Math.round(hsv.hue) }}
					onStep={stepHue}
				/>
				<ColorSliderBar
					value={tone}
					thumbColor={currentHex}
					background={toneGradient(pureHex)}
					onMove={changeTone}
					onEnd={end}
					accessibilityLabel="Tone"
					accessibilityValue={{
						min: 0,
						max: 100,
						now: Math.round(tone * 100),
					}}
					onStep={stepTone}
				/>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	tabHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	tabPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	inlinePickerContainer: {
		flex: 1,
		justifyContent: "center",
		paddingHorizontal: PADDING,
		gap: 6,
	},
	inlinePickerHeader: {
		height: 30,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	inlineHeaderBack: {
		flexDirection: "row",
		alignItems: "center",
		height: 30,
		paddingRight: 6,
		borderRadius: radii.small,
		gap: 2,
	},
	inlineHeaderBackText: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	inlineHeaderTitle: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	inlineHeaderRight: {
		flexDirection: "row",
		alignItems: "center",
		gap: 8,
	},
	inlineHexBadge: {
		paddingHorizontal: 6,
		paddingVertical: 2,
		borderRadius: radii.small,
		backgroundColor: colors.surfaceHover,
	},
	inlineHexText: {
		...typography.caption,
		color: colors.textPrimary,
		fontVariant: ["tabular-nums"],
	},
	inlineSliders: {
		gap: 6,
	},
	hues: gradientBackground(HUE_GRADIENT),
});
