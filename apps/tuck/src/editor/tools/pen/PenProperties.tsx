import { useCallback, useEffect, useMemo } from "react";
import { ColorChip } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PenGlyph } from "../../controls/PenGlyph";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import type { EditorDocument } from "../../document/document";
import { type Size, shortSide } from "../../document/geometry";
import type { DrawingLayer } from "../../layers/drawing/drawing";
import { restyleDrawing as restyledDocument } from "../../layers/drawing/drawingEdits";
import { useStore } from "../../store";
import { useColorTarget } from "../editorContext";
import { newestLayer } from "../newestLayer";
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
	withSelectedMark,
} from "./penSettings";
import { editedMark, type PenSettingsEdit, usePenSettings } from "./usePenTool";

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
	const [penSettings, setPenSettings, readPenSettings] = usePenSettings();
	const settings = useMemo(
		() => withSelectedMark(penSettings, layer, documentSize),
		[penSettings, layer, documentSize],
	);
	const applyEdit = (edit: PenSettingsEdit) =>
		editedMark(
			readPenSettings(),
			newestLayer(layer.id, "drawing"),
			documentSize,
			edit,
		);
	const change = (edit: PenSettingsEdit) => {
		const { next, patch } = applyEdit(edit);
		setPenSettings(next);
		restyleDrawing(layer.id, patch);
	};
	const preview = (edit: PenSettingsEdit) => {
		const document = useStore.getState().document;
		if (!document) return;
		onRestylePreview(
			restyledDocument(document, layer.id, applyEdit(edit).patch),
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
		shortSide: shortSide(documentSize),
	};
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change((current) => withPenColor(current, color)),
	);
	const ends = penEndsOf(settings);
	return (
		<PropertyRows>
			<PropertyRow label="Tip">
				<OptionSegments
					label="Pen tip"
					iconsOnly
					variant="track"
					options={TIPS.map(({ tip, title }) => ({
						title,
						glyph: (ink) => (
							<PenGlyph
								icon={tip}
								color={settings.colors[tip]}
								ink={ink}
								size={20}
							/>
						),
					}))}
					selected={TIPS.findIndex(({ tip }) => tip === settings.tip)}
					onSelect={(index) => {
						const tip = TIPS[index]?.tip;
						if (tip) change((current) => ({ ...current, tip }));
					}}
				/>
			</PropertyRow>
			<PropertyRow label="Color">
				<ColorChip
					label="Color"
					value={penColor(settings)}
					customColor={customColor}
					onPick={(color) =>
						color && change((current) => withPenColor(current, color))
					}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
			</PropertyRow>
			{ends !== null && (
				<PropertyRow label="Ends">
					<OptionSegments
						label="Ends"
						iconsOnly
						variant="track"
						options={ENDS.map(({ title, icon }) => ({ title, icon }))}
						selected={ENDS.findIndex((each) => each.ends === ends)}
						onSelect={(index) => {
							const next = ENDS[index]?.ends;
							if (next) change((current) => withPenEnds(current, next));
						}}
					/>
				</PropertyRow>
			)}
			<PropertyRow label="Size" stacked>
				<PenSizeOptions controller={style} showPresets={false} />
			</PropertyRow>
			{penOpacity(settings) !== null && (
				<PropertyRow label="Opacity" stacked>
					<PenOpacitySlider controller={style} />
				</PropertyRow>
			)}
		</PropertyRows>
	);
}
