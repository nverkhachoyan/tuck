import { useCallback, useEffect, useMemo } from "react";
import type { EditorDocument } from "../../document/document";
import type { Size } from "../../document/geometry";
import type { DrawingLayer } from "../../layers/drawing/drawing";
import { restyleDrawing as restyledDocument } from "../../layers/drawing/drawingEdits";
import { ColorChip } from "../../shell/ColorOptions";
import { OptionSegments } from "../../shell/OptionSegments";
import { PropertyRow, PropertyRows } from "../../shell/PropertyRow";
import { useStore } from "../../store";
import { useColorTarget } from "../editorContext";
import {
	ENDS,
	PenOpacitySlider,
	PenSizeOptions,
	type PenStyle,
	TIPS,
} from "./PenPanel";
import {
	markPatch,
	type PenSettings,
	penColor,
	penEndsOf,
	penOpacity,
	withPenColor,
	withPenEnds,
	withSelectedMark,
} from "./penSettings";
import { usePenSettings } from "./usePenTool";

export function PenProperties({
	layer,
	documentSize,
	onRestylePreview,
}: {
	layer: DrawingLayer;
	documentSize: Size;
	onRestylePreview: (document: EditorDocument | null) => void;
}) {
	const { restyleDrawing } = useStore((state) => state.actions);
	const [penSettings, setPenSettings] = usePenSettings();
	const settings = useMemo(
		() => withSelectedMark(penSettings, layer, documentSize),
		[penSettings, layer, documentSize],
	);
	const change = (next: PenSettings) => {
		setPenSettings(next);
		restyleDrawing(layer.id, markPatch(settings, next, documentSize));
	};
	const preview = (next: PenSettings) => {
		const document = useStore.getState().document;
		if (!document) return;
		onRestylePreview(
			restyledDocument(
				document,
				layer.id,
				markPatch(settings, next, documentSize),
			),
		);
	};
	const endPreview = useCallback(
		() => onRestylePreview(null),
		[onRestylePreview],
	);
	useEffect(() => () => onRestylePreview(null), [onRestylePreview]);

	const style: PenStyle = {
		settings,
		change,
		preview,
		endPreview,
		shortSide: Math.min(documentSize.width, documentSize.height),
	};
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
