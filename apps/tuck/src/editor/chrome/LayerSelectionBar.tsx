import { useCallback, useMemo } from "react";
import { layerBounds } from "../canvas/selection/layerBounds";
import { BarGroup } from "../controls/BarControls";
import type { LayerAction } from "../controls/toolList";
import type { EditorDocument } from "../document/document";
import { framingAnchor } from "../document/framing";
import { shortSide } from "../document/geometry";
import {
	type LayerBlendMode,
	layerBlendMode,
	supportsBlendMode,
} from "../layers/base";
import { hasMultipleDrawingPieces } from "../layers/drawing/drawingEdits";
import { canCropImage } from "../layers/image/image";
import { canStretch, isFlippableLayer, type Layer } from "../layers/layer";
import { canArrangeLayers, groupOfLayers } from "../layers/layerEdits";
import {
	type Alignment,
	countLayoutItems,
	type DistributeAxis,
	defaultTidyGap,
	MAX_TIDY_GAP_SHARE,
	type TidyOptions,
	tidyLayers,
} from "../layers/layerLayout";
import { isPhotoSlot } from "../layers/shape/shape";
import { useStore } from "../store";
import { stylingToolFor } from "../tools/toolSpecs";
import {
	QueuedBarButton,
	SelectionBar,
	SelectionBarItems,
} from "./SelectionBar";
import type { TidyControlsProps } from "./TidyControls";
import { useSharedStyle } from "./useSharedStyle";

export function useLayoutItemCount(layers: readonly Layer[]): number {
	const document = useStore((state) => state.document);
	return useMemo(
		() =>
			document
				? countLayoutItems(
						document,
						layers.map((layer) => layer.id),
						layerBounds,
					)
				: 0,
		[document, layers],
	);
}

export function useAlignSelected(itemCount: number) {
	const { alignSelectedLayers, distributeSelectedLayers } = useStore(
		(state) => state.actions,
	);
	return {
		onAlign:
			itemCount >= 2
				? (alignment: Alignment) => alignSelectedLayers(alignment, layerBounds)
				: undefined,
		onDistribute:
			itemCount >= 3
				? (axis: DistributeAxis) => distributeSelectedLayers(axis, layerBounds)
				: undefined,
	};
}

// `inBar` gives the wide header's group instead of the phone's dock-anchored
// strip, without Style, Align, and Free resize, which are in Properties there.
export function LayerSelectionBar({
	document,
	layers,
	inBar = false,
	onEdit,
	onCopy,
	onPaste,
	onDuplicate,
	onCopyStyle,
	onPasteStyle,
	onDelete,
	onFillSlot,
	onReplaceImage,
	onRestylePreview,
	saveToKit,
}: {
	document: EditorDocument;
	layers: readonly Layer[];
	inBar?: boolean;
	onEdit?: () => void;
	onCopy: () => void;
	onPaste?: () => void;
	onDuplicate?: () => void;
	onCopyStyle?: () => void;
	onPasteStyle?: () => void;
	onDelete: () => void;
	onFillSlot?: (slotId: string) => void;
	onReplaceImage?: (layerId: string) => void;
	onRestylePreview?: (document: EditorDocument | null) => void;
	saveToKit?: LayerAction | null;
}) {
	const {
		arrangeSelectedLayers,
		duplicateSelectedLayers,
		separateSelectedDrawing,
		groupSelectedLayers,
		ungroupSelection,
		setLayerResizable,
		setLayersBlend,
		flipLayer,
		unlockSelectedLayers,
		tidySelectedLayers,
	} = useStore((state) => state.actions);
	const style = useSharedStyle(layers);
	const itemCount = useLayoutItemCount(layers);
	const align = useAlignSelected(itemCount);
	const endRestylePreview = useCallback(
		() => onRestylePreview?.(null),
		[onRestylePreview],
	);
	const grouped = useStore(
		(state) =>
			state.document !== null &&
			groupOfLayers(
				state.document,
				layers.map((layer) => layer.id),
			) !== undefined,
	);
	const ids = layers.map((layer) => layer.id);
	const movable = layers.filter((layer) => !layer.locked).length;
	const single = layers.length === 1 ? layers[0] : undefined;
	const anchorId = framingAnchor(document).layer?.id;
	const canFlip =
		single !== undefined &&
		isFlippableLayer(single) &&
		(!single.locked || single.id === anchorId);
	const inPieces =
		single?.type === "drawing" &&
		!single.locked &&
		hasMultipleDrawingPieces(single);
	const fillSlot =
		single !== undefined &&
		isPhotoSlot(single) &&
		!single.locked &&
		!single.hidden &&
		onFillSlot
			? () => onFillSlot(single.id)
			: undefined;
	const replaceImage =
		single?.type === "image" &&
		!single.hidden &&
		canCropImage(single) &&
		onReplaceImage
			? () => onReplaceImage(single.id)
			: undefined;
	const actions = {
		// Locked layers keep their places, so the others move around them.
		canMoveForward: canArrangeLayers(document.layers, ids, "forward"),
		canMoveBackward: canArrangeLayers(document.layers, ids, "backward"),
		onEdit: single ? onEdit : undefined,
		onFillSlot: fillSlot,
		onReplaceImage: replaceImage,
		onSeparate: inPieces ? separateSelectedDrawing : undefined,
		onArrange: arrangeSelectedLayers,
		onGroup: movable >= 2 && !grouped ? groupSelectedLayers : undefined,
		onUngroup: grouped ? ungroupSelection : undefined,
		onDuplicate: onDuplicate ?? duplicateSelectedLayers,
		onDelete,
	};
	if (inBar && movable === 0) {
		return (
			<BarGroup>
				<QueuedBarButton
					icon="lock-outline"
					label="Unlock"
					onPress={unlockSelectedLayers}
				/>
			</BarGroup>
		);
	}
	const copyStyle = single ? onCopyStyle : undefined;
	const pasteStyle = movable > 0 ? onPasteStyle : undefined;
	const tidy: TidyControlsProps | undefined =
		itemCount >= 2
			? {
					itemCount,
					defaultGap: defaultTidyGap(document),
					maxGap: Math.round(shortSide(document) * MAX_TIDY_GAP_SHARE),
					onTidy: (options: TidyOptions) => {
						onRestylePreview?.(null);
						tidySelectedLayers(options, layerBounds);
					},
					onPreviewTidy: onRestylePreview
						? (options: TidyOptions) => {
								const current = useStore.getState().document;
								if (!current) return;
								onRestylePreview(
									tidyLayers(current, ids, options, layerBounds),
								);
							}
						: undefined,
					onEndPreviewTidy: onRestylePreview ? endRestylePreview : undefined,
				}
			: undefined;
	const unlockedBlendable = layers.filter(
		(layer) => !layer.locked && supportsBlendMode(layer.type),
	);
	const blends = new Set(unlockedBlendable.map(layerBlendMode));
	const blend =
		unlockedBlendable.length > 0
			? {
					value: blends.size === 1 ? ([...blends][0] ?? null) : null,
					onPick: (next: LayerBlendMode) =>
						setLayersBlend(
							unlockedBlendable.map((layer) => layer.id),
							next,
						),
				}
			: undefined;
	return inBar ? (
		<SelectionBarItems
			{...actions}
			onCopy={onCopy}
			onCopyStyle={copyStyle}
			onPasteStyle={pasteStyle}
			saveToKit={saveToKit}
			tidy={tidy}
		/>
	) : (
		<SelectionBar
			selectionKey={ids.join(",")}
			{...actions}
			{...align}
			saveToKit={saveToKit}
			tidy={tidy}
			stretched={single?.resizable === true}
			onToggleStretch={
				single && canStretch(single)
					? () => setLayerResizable(single.id, !single.resizable)
					: undefined
			}
			onFlipHorizontal={
				canFlip && single
					? () => flipLayer(single.id, "horizontal", layerBounds)
					: undefined
			}
			onFlipVertical={
				canFlip && single
					? () => flipLayer(single.id, "vertical", layerBounds)
					: undefined
			}
			imageFrame={single?.type === "image" ? single : undefined}
			blend={blend}
			onRestylePreview={onRestylePreview}
			// A tool's dock already restyles these layers in place.
			{...(stylingToolFor(single) ? undefined : style)}
			onCopy={onCopy}
			onPaste={onPaste}
			onCopyStyle={copyStyle}
			onPasteStyle={pasteStyle}
		/>
	);
}
