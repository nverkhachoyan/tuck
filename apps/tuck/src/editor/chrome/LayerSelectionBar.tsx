import { layerBounds } from "../canvas/selection/layerBounds";
import type { EditorDocument } from "../document/document";
import { drawingPieces } from "../layers/drawing/drawingEdits";
import { canStretch, type Layer } from "../layers/layer";
import {
	type Alignment,
	type ArrangeMove,
	canArrangeLayers,
	type DistributeAxis,
	groupOfLayers,
} from "../layers/layerEdits";
import { BarButton, BarGroup } from "../shell/ContextBar";
import { useStore } from "../store";
import { SelectionBar, SelectionBarItems } from "./SelectionBar";
import { useSharedStyle } from "./useSharedStyle";

// Locked layers keep their places, so the others move around them.
export function useArrangeSelected(
	document: EditorDocument,
	selectedLayers: readonly Layer[],
) {
	const { arrangeSelectedLayers } = useStore((state) => state.actions);
	const ids = selectedLayers.map((layer) => layer.id);
	return {
		canMoveForward: canArrangeLayers(document.layers, ids, "forward"),
		canMoveBackward: canArrangeLayers(document.layers, ids, "backward"),
		arrange: arrangeSelectedLayers,
	};
}

export function useAlignSelected(layers: readonly Layer[]) {
	const { alignSelectedLayers, distributeSelectedLayers } = useStore(
		(state) => state.actions,
	);
	const movable = layers.filter((layer) => !layer.locked).length;
	return {
		onAlign:
			movable >= 2
				? (alignment: Alignment) => alignSelectedLayers(alignment, layerBounds)
				: undefined,
		onDistribute:
			movable >= 3
				? (axis: DistributeAxis) => distributeSelectedLayers(axis, layerBounds)
				: undefined,
	};
}

// `inBar` gives the wide header's group instead of the bar that floats by the
// selection, without Style, Align, and Free resize, which are in Properties there. On a phone, a tool's dock
// already restyles a `toolStyled` layer.
export function LayerSelectionBar({
	layers,
	inBar = false,
	toolStyled = false,
	canMoveForward,
	canMoveBackward,
	onEdit,
	onArrange,
	onDuplicate,
	onCopy,
	onDelete,
}: {
	layers: readonly Layer[];
	inBar?: boolean;
	toolStyled?: boolean;
	canMoveForward: boolean;
	canMoveBackward: boolean;
	onEdit?: () => void;
	onArrange: (move: ArrangeMove) => void;
	onDuplicate: () => void;
	onCopy: () => void;
	onDelete: () => void;
}) {
	const {
		separateSelectedDrawing,
		groupSelectedLayers,
		ungroupSelection,
		setLayerResizable,
		setLayerLocked,
	} = useStore((state) => state.actions);
	const style = useSharedStyle(layers);
	const align = useAlignSelected(layers);
	const grouped = useStore(
		(state) =>
			state.document !== null &&
			groupOfLayers(
				state.document,
				layers.map((layer) => layer.id),
			) !== undefined,
	);
	const movable = layers.filter((layer) => !layer.locked).length;
	const single = layers.length === 1 ? layers[0] : undefined;
	const inPieces =
		single?.type === "drawing" &&
		!single.locked &&
		drawingPieces(single).length > 1;
	const actions = {
		canMoveForward,
		canMoveBackward,
		onEdit: single ? onEdit : undefined,
		onSeparate: inPieces ? separateSelectedDrawing : undefined,
		onArrange,
		onGroup: movable >= 2 && !grouped ? groupSelectedLayers : undefined,
		onUngroup: grouped ? ungroupSelection : undefined,
		onDuplicate,
		onDelete,
	};
	if (inBar && movable === 0) {
		return (
			<BarGroup>
				<BarButton
					icon="lock-outline"
					label="Unlock"
					onPress={() => {
						for (const { id } of layers) setLayerLocked(id, false);
					}}
				/>
			</BarGroup>
		);
	}
	return inBar ? (
		<SelectionBarItems {...actions} />
	) : (
		<SelectionBar
			{...actions}
			{...align}
			stretched={single?.resizable === true}
			onToggleStretch={
				single && canStretch(single)
					? () => setLayerResizable(single.id, !single.resizable)
					: undefined
			}
			{...(toolStyled ? undefined : style)}
			onCopy={onCopy}
		/>
	);
}
