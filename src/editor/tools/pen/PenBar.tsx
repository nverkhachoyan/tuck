import { colors } from "@/ui/theme";
import { ColorChip } from "../../shell/ColorOptions";
import { BarChip, BarGroup, BarSections } from "../../shell/ContextBar";
import { OptionSegments } from "../../shell/OptionSegments";
import { SIZE_DOTS, SizeDot } from "../../shell/SizeControls";
import { useColorTarget } from "../editorContext";
import {
	ENDS,
	metaOf,
	PenOpacitySlider,
	PenSizeOptions,
	SMOOTHING_TITLES,
	TIPS,
} from "./PenPanel";
import {
	PEN_SIZES,
	type PenTipChoice,
	penColor,
	penEndsOf,
	penOpacity,
	sizeToSlider,
	smoothings,
	withPenColor,
	withPenEnds,
} from "./penSettings";
import type { PenController } from "./usePenTool";

// The size dot's own size for a width: placed between the quick picks' dots
// as the width sits between theirs, on the slider's scale.
function dotSizeFor(tip: PenTipChoice, share: number): number {
	const along = sizeToSlider(tip, share);
	const first = sizeToSlider(tip, PEN_SIZES[tip][0]);
	const last = sizeToSlider(tip, PEN_SIZES[tip][PEN_SIZES[tip].length - 1]);
	const t = Math.min(1.15, Math.max(-0.2, (along - first) / (last - first)));
	const smallest = SIZE_DOTS[0];
	const largest = SIZE_DOTS[SIZE_DOTS.length - 1];
	return Math.max(3, Math.min(26, smallest + t * (largest - smallest)));
}

/**
 * Pen options in the wide editor's header bar:
 * - Tip, Color, and Size (quick picks and a slider; `[` and `]` step it).
 * - Opacity, for every tip but the highlighter.
 * - Ends, for the highlighter and the marker.
 * - Smoothing, how much a stroke evens out the hand's wobble.
 */
export function PenBar({ controller }: { controller: PenController }) {
	const { settings, change } = controller;
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change(withPenColor(settings, color)),
	);
	const tip = metaOf(settings.tip);
	const color = penColor(settings);
	const opacity = penOpacity(settings);
	const ends = penEndsOf(settings);
	const endsMeta = ENDS.find((each) => each.ends === ends);

	return (
		<BarSections>
			<BarGroup>
				<BarChip label={tip.title} icon={tip.icon} text={tip.title}>
					{(close) => (
						<OptionSegments
							label="Pen tip"
							options={TIPS.map(({ title, icon }) => ({ title, icon }))}
							selected={TIPS.findIndex((item) => item.tip === settings.tip)}
							onSelect={(index) => {
								const next = TIPS[index]?.tip;
								if (next && next !== settings.tip) {
									change({ ...settings, tip: next });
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
					onPick={(c) => c && change(withPenColor(settings, c))}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
				<BarChip
					label="Size"
					text="Size"
					shortcut="[ ]"
					glyph={
						<SizeDot
							size={dotSizeFor(settings.tip, settings.sizes[settings.tip])}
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
			</BarGroup>
			<BarGroup>
				{opacity !== null && (
					<BarChip
						label="Opacity"
						icon="circle-opacity"
						text={`${Math.round(opacity * 100)}%`}
					>
						<PenOpacitySlider controller={controller} />
					</BarChip>
				)}
				{endsMeta && (
					<BarChip label="Ends" icon={endsMeta.icon} text={endsMeta.title}>
						{(close) => (
							<OptionSegments
								label="Ends"
								options={ENDS.map(({ title, icon }) => ({ title, icon }))}
								selected={ENDS.indexOf(endsMeta)}
								onSelect={(index) => {
									const next = ENDS[index]?.ends;
									if (next) change(withPenEnds(settings, next));
									close();
								}}
							/>
						)}
					</BarChip>
				)}
				<BarChip
					label="Smoothing"
					icon="vector-curve"
					text={SMOOTHING_TITLES[settings.smoothing]}
				>
					{(close) => (
						<OptionSegments
							label="Smoothing"
							options={smoothings.map((each) => ({
								title: SMOOTHING_TITLES[each],
							}))}
							selected={smoothings.indexOf(settings.smoothing)}
							onSelect={(index) => {
								const next = smoothings[index];
								if (next) change({ ...settings, smoothing: next });
								close();
							}}
						/>
					)}
				</BarChip>
			</BarGroup>
		</BarSections>
	);
}
