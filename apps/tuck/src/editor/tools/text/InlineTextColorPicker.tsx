import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef } from "react";
import {
	Platform,
	Pressable,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import { clampHue, useHsvColor } from "@/ui/color/ColorPicker";
import { ColorSliderBar } from "@/ui/color/ColorSliderBar";
import { hsvToHex, hsvToTone, toneToHsv } from "@/ui/color/color";
import {
	gradientBackground,
	HUE_GRADIENT,
	toneGradient,
} from "@/ui/color/gradient";
import { FadeGroup, FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { IconButton } from "@/ui/controls/IconButton";
import { RingChoice } from "@/ui/controls/RingChoice";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import { colors, numerals, radii, typography, webTransition } from "@/ui/theme";
import { isKeyboardModality } from "@/ui/webFocus";
import { visibleRecentColors } from "../../controls/recentColors";
import { softShadow } from "../../layers/shadow";
import type { TextLayer, TextLayerEdit } from "../../layers/text/text";
import { useColorTarget } from "../editorContext";
import { PICKER_NAMES, type TextPickerKey } from "./textSettings";

const PADDING = 16;
const COMPACT_SWATCH_SIZE = 18;

const HUE_STEP = 10;
const TONE_STEP = 0.05;

// In the dock rather than an overlay, so the keyboard stays open while typing.
export function InlineTextColorPicker({
	layer,
	colorKey,
	onChange,
	onPreview,
	onClose,
}: {
	layer: TextLayer;
	colorKey: TextPickerKey;
	onChange: (patch: TextLayerEdit) => void;
	onPreview?: (patch: TextLayerEdit) => void;
	onClose: () => void;
}) {
	const backRef = useRef<ViewInstance>(null);
	useEffect(() => {
		if (Platform.OS !== "web" || !isKeyboardModality()) return;
		(backRef.current as unknown as HTMLElement | null)?.focus();
	}, []);
	const value =
		colorKey === "shadowColor"
			? (layer.shadow?.color ?? "#000000")
			: (layer[colorKey] ?? layer.color);
	const editFor = (color: string): TextLayerEdit =>
		colorKey === "shadowColor"
			? { shadow: { ...(layer.shadow ?? softShadow()), color } }
			: { [colorKey]: color };
	const { documentColors, recentColors, onPickCustom, onEyedropper } =
		useColorTarget((color) => onChange(editFor(color)));
	const { hsv, latest, change, end, nudge } = useHsvColor(
		value,
		onPreview && ((color) => onPreview(editFor(color))),
		onPickCustom,
	);

	const pureHex = hsvToHex({ hue: hsv.hue, saturation: 1, value: 1 });
	const currentHex = hsvToHex(hsv);
	const tone = hsvToTone(hsv);
	const dedupedRecent = visibleRecentColors(recentColors, documentColors);
	const hasSwatches = documentColors.length > 0 || dedupedRecent.length > 0;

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
		<View
			style={[
				styles.inlinePickerContainer,
				hasSwatches && styles.inlinePickerCompact,
			]}
		>
			<View
				style={[
					styles.inlinePickerHeader,
					hasSwatches && styles.inlinePickerHeaderCompact,
				]}
			>
				<Pressable
					ref={backRef}
					accessibilityRole="button"
					accessibilityLabel="Back to text style tabs"
					onPress={onClose}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.inlineHeaderBack,
							hasSwatches && styles.inlineHeaderBackCompact,
							webTransition,
							hovered && styles.tabHovered,
							pressed && styles.tabPressed,
						];
					}}
				>
					<Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
					<Text style={styles.inlineHeaderBackText}>Back</Text>
				</Pressable>
				<Text style={styles.inlineHeaderTitle}>{PICKER_NAMES[colorKey]}</Text>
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
			<View
				style={[
					styles.inlineSliders,
					hasSwatches && styles.inlineSlidersCompact,
				]}
			>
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
			{hasSwatches && (
				<FadeRow
					style={styles.swatchStrip}
					contentStyle={styles.swatchStripContent}
				>
					{documentColors.length > 0 && (
						<>
							<MeasuredItem>
								<Text style={styles.swatchSectionLabel}>In this project</Text>
							</MeasuredItem>
							<FadeGroup
								style={styles.inlineSwatchGroup}
								chosenKey={currentHex}
							>
								{documentColors.map((color) => (
									<RingChoice
										key={color}
										compact
										label={`Project color ${color}`}
										selected={currentHex === color}
										onPress={() => onChange(editFor(color))}
									>
										<View
											style={[styles.compactSwatch, { backgroundColor: color }]}
										/>
									</RingChoice>
								))}
							</FadeGroup>
						</>
					)}
					{documentColors.length > 0 && dedupedRecent.length > 0 && (
						<MeasuredItem>
							<View style={styles.swatchDivider} />
						</MeasuredItem>
					)}
					{dedupedRecent.length > 0 && (
						<>
							<MeasuredItem>
								<Text style={styles.swatchSectionLabel}>Recent</Text>
							</MeasuredItem>
							<FadeGroup
								style={styles.inlineSwatchGroup}
								chosenKey={currentHex}
							>
								{dedupedRecent.map((color) => (
									<RingChoice
										key={color}
										compact
										label={`Recent color ${color}`}
										selected={currentHex === color}
										onPress={() => onChange(editFor(color))}
									>
										<View
											style={[styles.compactSwatch, { backgroundColor: color }]}
										/>
									</RingChoice>
								))}
							</FadeGroup>
						</>
					)}
				</FadeRow>
			)}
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
	inlinePickerCompact: {
		gap: 2,
	},
	inlinePickerHeader: {
		height: 30,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	inlinePickerHeaderCompact: {
		height: 26,
	},
	inlineHeaderBack: {
		flexDirection: "row",
		alignItems: "center",
		height: 30,
		paddingRight: 6,
		borderRadius: radii.small,
		gap: 2,
	},
	inlineHeaderBackCompact: {
		height: 26,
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
		...numerals,
		color: colors.textPrimary,
	},
	inlineSliders: {
		gap: 6,
	},
	inlineSlidersCompact: {
		gap: 5,
	},
	swatchStrip: {
		height: 28,
		marginHorizontal: -PADDING,
	},
	swatchStripContent: {
		paddingHorizontal: PADDING,
		alignItems: "center",
		gap: 4,
	},
	swatchSectionLabel: {
		...typography.caption,
		color: colors.textSecondary,
		marginRight: 2,
	},
	inlineSwatchGroup: {
		flexDirection: "row",
		alignItems: "center",
	},
	swatchDivider: {
		width: StyleSheet.hairlineWidth,
		height: 14,
		backgroundColor: colors.borderStrong,
		marginHorizontal: 4,
	},
	compactSwatch: {
		width: COMPACT_SWATCH_SIZE,
		height: COMPACT_SWATCH_SIZE,
		borderRadius: COMPACT_SWATCH_SIZE / 2,
		borderWidth: 1,
		borderColor: colors.swatchRing,
	},
	hues: gradientBackground(HUE_GRADIENT),
});
