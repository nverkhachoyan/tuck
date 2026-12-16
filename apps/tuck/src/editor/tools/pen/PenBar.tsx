import { colors } from "@/ui/theme";
import { BarChip, BarGroup, BarSections } from "../../controls/BarControls";
import { ColorChip } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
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
	const { settings, change } = controller;
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change(withPenColor(settings, color)),
	);
	const tip = metaOf(settings.tip);
	const color = penColor(settings);
	const opacity = penOpacity(settings);
	const ends = penEndsOf(settings);
	const line = penLineOf(settings);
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
				{line !== null && (
					<BarChip
						label="Line"
						icon="signature-freehand"
						text={LINE_TITLES[line]}
					>
						{(close) => (
							<OptionSegments
								label="Line"
								options={penLines.map((each) => ({ title: LINE_TITLES[each] }))}
								selected={penLines.indexOf(line)}
								onSelect={(index) => {
									const next = penLines[index];
									if (next) change({ ...settings, line: next });
									close();
								}}
							/>
						)}
					</BarChip>
				)}
			</BarGroup>
		</BarSections>
	);
}
