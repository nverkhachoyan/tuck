import { layerBounds } from "../canvas/selection/layerBounds";
import type { EditorDocument } from "../document/document";
import { drawingPieces } from "../layers/drawing/drawingEdits";
import { type Layer, sharedStyle } from "../layers/layer";
import {
	type Alignment,
	type ArrangeMove,
	canArrangeLayers,
	type DistributeAxis,
	groupOfLayers,
} from "../layers/layerEdits";
import {
	type RedactLook,
	redactionEffect,
	withEffect,
} from "../shell/redactLook";
import { useRedactLook } from "../shell/useRedactLook";
import { useStore } from "../store";
import { useColorTarget } from "../tools/editorContext";
import { SelectionBar, SelectionBarItems } from "./SelectionBar";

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

// `inBar` gives the wide header's group instead of the bar that floats by the
// selection. A tool's options already restyle a `toolStyled` layer: no Style.
export function LayerSelectionBar({
	layers,
	inBar = false,
	toolStyled = false,
	canMoveForward,
	canMoveBackward,
	onEdit,
	onSetResizable,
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
	onSetResizable: (id: string, resizable: boolean) => void;
	onArrange: (move: ArrangeMove) => void;
	onDuplicate: () => void;
	onCopy: () => void;
	onDelete: () => void;
}) {
	const {
		separateSelectedDrawing,
		alignSelectedLayers,
		distributeSelectedLayers,
		groupSelectedLayers,
		ungroupSelection,
		restyleSelectedLayers,
	} = useStore((state) => state.actions);
	const width = useStore((state) => state.document?.width ?? 1);
	const height = useStore((state) => state.document?.height ?? 1);
	const size = { width, height };
	const style = sharedStyle(layers, size);
	const { look } = useRedactLook();
	const shownLook = style.effect ? withEffect(look, style.effect, size) : null;
	const colorTarget = useColorTarget((color) =>
		restyleSelectedLayers({ color }),
	);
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
	const resizable =
		single !== undefined &&
		(single.type === "text" || (single.type === "image" && !single.sticker));
	const inPieces =
		single?.type === "drawing" &&
		!single.locked &&
		drawingPieces(single).length > 1;
	const actions = {
		color:
			toolStyled || style.color === undefined
				? undefined
				: {
						...colorTarget,
						value: style.color,
						onPick: (color: string) => restyleSelectedLayers({ color }),
					},
		effect:
			toolStyled || style.effect === undefined
				? undefined
				: {
						value: shownLook,
						onPick: (change: Partial<RedactLook>) =>
							restyleSelectedLayers({
								effect: redactionEffect(
									{ ...(shownLook ?? look), ...change },
									size,
								),
							}),
					},
		width:
			toolStyled || style.width === undefined
				? undefined
				: {
						value: style.width,
						onPick: (width: number) => restyleSelectedLayers({ width }),
					},
		canMoveForward,
		canMoveBackward,
		onEdit: single ? onEdit : undefined,
		stretched: single?.resizable === true,
		onToggleStretch:
			single && resizable
				? () => onSetResizable(single.id, !single.resizable)
				: undefined,
		onSeparate: inPieces ? separateSelectedDrawing : undefined,
		onArrange,
		onAlign:
			movable >= 2
				? (alignment: Alignment) => alignSelectedLayers(alignment, layerBounds)
				: undefined,
		onDistribute:
			movable >= 3
				? (axis: DistributeAxis) => distributeSelectedLayers(axis, layerBounds)
				: undefined,
		onGroup: movable >= 2 && !grouped ? groupSelectedLayers : undefined,
		onUngroup: grouped ? ungroupSelection : undefined,
		onDuplicate,
		onDelete,
	};
	return inBar ? (
		<SelectionBarItems {...actions} />
	) : (
		<SelectionBar {...actions} onCopy={onCopy} />
	);
}
