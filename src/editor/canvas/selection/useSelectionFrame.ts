import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import {
	type Box,
	type GroupTransformChange,
	groupBounds,
	normalizeAngle,
	type Transform,
	transformAbout,
} from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import type { InputRules } from "../input/canvasInput";
import type { ResizeMode } from "./handleGeometry";
import { layerBounds } from "./layerBounds";
import { resizeMode } from "./layerTargets";
import {
	type LiveLayerState,
	type LiveTransform,
	SELECTION_GROUP_ID,
	syncLiveTransform,
} from "./liveTransform";

const NO_LAYERS: readonly Layer[] = [];
const NO_IDS: readonly string[] = [];
const NO_TRANSFORMS: readonly Transform[] = [];
const NO_RESIZE_MODES: readonly ResizeMode[] = [];
const NO_FRAME = {
	id: null,
	state: undefined,
	groupIds: NO_IDS,
	groupTransforms: NO_TRANSFORMS,
	groupResizeModes: NO_RESIZE_MODES,
};

export function useSelectionFrame({
	selectionRule,
	selectedLayer,
	selectedLayers,
	live,
	onCommitGroupTransform,
	onResizeBox,
}: {
	selectionRule: InputRules["selection"];
	selectedLayer: Layer | undefined;
	selectedLayers: readonly Layer[];
	live: LiveTransform;
	onCommitGroupTransform?: (change: GroupTransformChange) => void;
	onResizeBox?: (
		id: string,
		transform: Transform,
		width: number,
		height: number,
	) => void;
}) {
	const movableLayers =
		selectionRule === "still"
			? NO_LAYERS
			: selectionRule === "drags"
				? selectedLayer
					? [selectedLayer]
					: NO_LAYERS
				: selectedLayers;

	// Keeps a rotated group's box turned until a member's rotation or the selection
	// changes. A ref, so it's turned in the render its committed rotation lands in.
	const groupTurn = useRef<{
		rotation: number;
		members: ReadonlyMap<string, number>;
	} | null>(null);

	const selectionFrame = useMemo((): {
		id: string | null;
		state: LiveLayerState | undefined;
		groupIds: readonly string[];
		groupTransforms: readonly Transform[];
		groupResizeModes: readonly ResizeMode[];
	} => {
		if (movableLayers.length === 0) {
			return NO_FRAME;
		}
		if (movableLayers.length === 1) {
			const only = movableLayers[0];
			return {
				id: only.id,
				state: {
					transform: only.transform,
					box: layerBounds(only),
					resizeMode: resizeMode(only),
				},
				groupIds: NO_IDS,
				groupTransforms: NO_TRANSFORMS,
				groupResizeModes: NO_RESIZE_MODES,
			};
		}
		const turn = groupTurn.current;
		const turned =
			turn !== null &&
			turn.members.size === movableLayers.length &&
			movableLayers.every(
				(layer) => turn.members.get(layer.id) === layer.transform.rotation,
			);
		const bounds = groupBounds(
			movableLayers.map((layer) => ({
				transform: layer.transform,
				box: layerBounds(layer),
			})),
			turned ? turn.rotation : 0,
		);
		return bounds
			? {
					id: SELECTION_GROUP_ID,
					state: { ...bounds, resizeMode: "none" },
					groupIds: movableLayers.map((layer) => layer.id),
					groupTransforms: movableLayers.map((layer) => layer.transform),
					groupResizeModes: movableLayers.map(resizeMode),
				}
			: NO_FRAME;
	}, [movableLayers]);

	useLayoutEffect(() => {
		syncLiveTransform(
			live,
			selectionFrame.id,
			selectionFrame.state,
			selectionFrame.groupIds,
			selectionFrame.groupTransforms,
			selectionFrame.groupResizeModes,
		);
	}, [live, selectionFrame]);

	const handleCommitGroup = useCallback(
		(change: GroupTransformChange) => {
			if (change.rotation !== 0) {
				groupTurn.current = {
					rotation: normalizeAngle(
						(selectionFrame.state?.transform.rotation ?? 0) + change.rotation,
					),
					members: new Map(
						movableLayers.map((layer) => [
							layer.id,
							transformAbout(layer.transform, change).rotation,
						]),
					),
				};
			}
			onCommitGroupTransform?.(change);
		},
		[movableLayers, onCommitGroupTransform, selectionFrame.state],
	);

	const handleResize = useCallback(
		(id: string, transform: Transform, box: Box) =>
			onResizeBox?.(id, transform, box.halfWidth * 2, box.halfHeight * 2),
		[onResizeBox],
	);

	return {
		movableLayers,
		selectionFrame,
		handleCommitGroup,
		handleResize,
	};
}
