import { ColorChip } from "../../shell/ColorOptions";
import { OptionSegments } from "../../shell/OptionSegments";
import { PropertyRow, PropertyRows } from "../../shell/PropertyRow";
import { useColorTarget } from "../editorContext";
import {
	ENDS,
	PenOpacitySlider,
	PenSizeOptions,
	type PenStyle,
	TIPS,
} from "./PenPanel";
import {
	penColor,
	penEndsOf,
	penOpacity,
	withPenColor,
	withPenEnds,
} from "./penSettings";
import type { PenController } from "./usePenTool";

export function PenProperties({
	controller: {
		selectedSettings,
		restyleSelected,
		previewSelected,
		endPreview,
		shortSide,
	},
}: {
	controller: PenController;
}) {
	return (
		selectedSettings && (
			<MarkProperties
				settings={selectedSettings}
				change={restyleSelected}
				preview={previewSelected}
				endPreview={endPreview}
				shortSide={shortSide}
			/>
		)
	);
}

function MarkProperties(style: PenStyle) {
	const { settings, change } = style;
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change(withPenColor(settings, color)),
	);
	const ends = penEndsOf(settings);
	return (
		<PropertyRows>
			<PropertyRow label="Tip">
				<OptionSegments
					label="Pen tip"
					iconsOnly
					options={TIPS.map(({ title, icon }) => ({ title, icon }))}
					selected={TIPS.findIndex(({ tip }) => tip === settings.tip)}
					onSelect={(index) => {
						const tip = TIPS[index]?.tip;
						if (tip && tip !== settings.tip) change({ ...settings, tip });
					}}
				/>
			</PropertyRow>
			<PropertyRow label="Color">
				<ColorChip
					label="Color"
					value={penColor(settings)}
					customColor={customColor}
					onPick={(color) => color && change(withPenColor(settings, color))}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
			</PropertyRow>
			{ends !== null && (
				<PropertyRow label="Ends">
					<OptionSegments
						label="Ends"
						iconsOnly
						options={ENDS.map(({ title, icon }) => ({ title, icon }))}
						selected={ENDS.findIndex((each) => each.ends === ends)}
						onSelect={(index) => {
							const next = ENDS[index]?.ends;
							if (next) change(withPenEnds(settings, next));
						}}
					/>
				</PropertyRow>
			)}
			<PropertyRow label="Size" stacked>
				<PenSizeOptions controller={style} />
			</PropertyRow>
			{penOpacity(settings) !== null && (
				<PropertyRow label="Stroke opacity" stacked>
					<PenOpacitySlider controller={style} />
				</PropertyRow>
			)}
		</PropertyRows>
	);
}
