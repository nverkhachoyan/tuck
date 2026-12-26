import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, numerals, space, typography } from "@/ui/theme";
import { BarChip, BarGroup, BarSections } from "../../controls/BarControls";
import { ColorChip } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PenGlyph } from "../../controls/PenGlyph";
import { dotSizeFor, SizeDot } from "../../controls/SizeControls";
import { PEN_SIZES } from "../../layers/drawing/drawing";
import { useColorTarget } from "../editorContext";
import {
	ENDS,
	LINE_TITLES,
	metaOf,
	PenOpacitySlider,
	PenSizeOptions,
	SMOOTHING_TITLES,
	TIPS,
} from "./PenPanel";
import {
	type PenTipChoice,
	penColor,
	penEndsOf,
	penLineOf,
	penLines,
	penOpacity,
	penSizePx,
	sizeToSlider,
	smoothings,
	withPenColor,
	withPenEnds,
} from "./penSettings";
import type { PenController } from "./usePenTool";

function penDotSize(tip: PenTipChoice, share: number): number {
	return dotSizeFor(
		sizeToSlider(tip, share),
		sizeToSlider(tip, PEN_SIZES[tip][0]),
		sizeToSlider(tip, PEN_SIZES[tip][PEN_SIZES[tip].length - 1]),
	);
}

export function PenBar({ controller }: { controller: PenController }) {
	const { settings, change, shortSide } = controller;
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change((current) => withPenColor(current, color)),
	);
	const tip = metaOf(settings.tip);
	const color = penColor(settings);
	const opacity = penOpacity(settings);
	const ends = penEndsOf(settings);
	const line = penLineOf(settings);
	const endsMeta = ENDS.find((each) => each.ends === ends);
	const px = penSizePx(settings.sizes[settings.tip], shortSide);

	return (
		<BarSections>
			<BarGroup>
				<BarChip
					label={tip.title}
					glyph={
						<PenGlyph
							icon={settings.tip}
							color={color}
							ink={colors.textPrimary}
							size={20}
						/>
					}
					text={tip.title}
				>
					{(close) => (
						<OptionSegments
							label="Pen tip"
							variant="track"
							options={TIPS.map(({ tip: choice, title }) => ({
								title,
								glyph: (ink) => (
									<PenGlyph
										icon={choice}
										color={settings.colors[choice]}
										ink={ink}
										size={20}
									/>
								),
							}))}
							selected={TIPS.findIndex((item) => item.tip === settings.tip)}
							onSelect={(index) => {
								const next = TIPS[index]?.tip;
								if (next) {
									change((current) => ({ ...current, tip: next }));
								}
								close();
							}}
						/>
					)}
				</BarChip>
				<ColorChip
					label="Color"
					value={color}
					customColor={customColor}
					onPick={(c) => c && change((current) => withPenColor(current, c))}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
				<BarChip
					label="Size"
					text={`${px} px`}
					textStyle={numerals}
					shortcut="[ ]"
					glyph={
						<SizeDot
							size={penDotSize(settings.tip, settings.sizes[settings.tip])}
							color={colors.textPrimary}
						/>
					}
				>
					{(close) => (
						<PenSizeOptions
							controller={controller}
							nowrap
							onPickPreset={close}
						/>
					)}
				</BarChip>
				{opacity !== null && (
					<BarChip
						label="Opacity"
						icon="circle-opacity"
						text={`${Math.round(opacity * 100)}%`}
						textStyle={numerals}
					>
						<PenOpacitySlider controller={controller} />
					</BarChip>
				)}
			</BarGroup>
			<BarGroup>
				<BarChip label="More stroke options" text="More">
					<View style={styles.more}>
						{endsMeta && (
							<View style={styles.moreRow}>
								<Text style={styles.moreLabel}>Ends</Text>
								<OptionSegments
									label="Ends"
									variant="track"
									options={ENDS.map(({ title, icon }) => ({ title, icon }))}
									selected={ENDS.indexOf(endsMeta)}
									onSelect={(index) => {
										const next = ENDS[index]?.ends;
										if (next) change((current) => withPenEnds(current, next));
									}}
								/>
							</View>
						)}
						<View style={styles.moreRow}>
							<Text style={styles.moreLabel}>Smoothing</Text>
							<OptionSegments
								label="Smoothing"
								variant="track"
								options={smoothings.map((each) => ({
									title: SMOOTHING_TITLES[each],
								}))}
								selected={smoothings.indexOf(settings.smoothing)}
								onSelect={(index) => {
									const next = smoothings[index];
									if (next)
										change((current) => ({ ...current, smoothing: next }));
								}}
							/>
						</View>
						{line !== null && (
							<View style={styles.moreRow}>
								<Text style={styles.moreLabel}>Line</Text>
								<OptionSegments
									label="Line"
									variant="track"
									options={penLines.map((each) => ({
										title: LINE_TITLES[each],
									}))}
									selected={penLines.indexOf(line)}
									onSelect={(index) => {
										const next = penLines[index];
										if (next) change((current) => ({ ...current, line: next }));
									}}
								/>
							</View>
						)}
					</View>
				</BarChip>
			</BarGroup>
		</BarSections>
	);
}

const styles = StyleSheet.create({
	more: {
		gap: space.sm,
	},
	moreRow: {
		gap: space.xxs,
		alignItems: "flex-start",
	},
	moreLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
});
