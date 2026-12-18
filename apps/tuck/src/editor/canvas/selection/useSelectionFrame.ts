import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { type EditorDocument, findLayer } from "../../document/document";
import {
	type Box,
	type GroupTransformChange,
	groupBounds,
	normalizeAngle,
	type Transform,
	transformAbout,
} from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import { groupsSelectedWhole } from "../../layers/layerEdits";
import {
	textCaseOf,
	textLetterSpacing,
	textMaxWidthFromHalfWidth,
	textSelectionPadding,
} from "../../layers/text/text";
import {
	layoutTextLayer,
	textLayerBounds,
} from "../../layers/text/textLayerLayout";
import { getTextTypeface } from "../../render/fonts";
import type { LiveTextMetrics } from "../../render/liveText";
import type { InputRules } from "../input/canvasInput";
import type { GroupFrame } from "./groupSelection";
import { layerBounds } from "./layerBounds";
import {
	layerControl,
	layerEndpointHalfLength,
	resizeMode,
} from "./layerTargets";
import {
	type LiveLayerState,
	type LiveTransform,
	SELECTION_GROUP_ID,
	syncLiveTransform,
} from "./liveTransform";
import { anchorTopEdge, type GroupMember } from "./transformGestureMath";

export const NO_LAYERS: readonly Layer[] = [];
export const NO_IDS: readonly string[] = [];
const NO_MEMBERS: readonly GroupMember[] = [];
const NO_FRAME = {
	id: null,
	state: undefined,
	groupIds: NO_IDS,
	groupMembers: NO_MEMBERS,
};

type GroupTurn = { rotation: number; members: ReadonlyMap<string, number> };

function groupFrame(
	layers: readonly Layer[],
	turn: GroupTurn | null,
): GroupFrame | null {
	const turned =
		turn !== null &&
		turn.members.size === layers.length &&
		layers.every(
			(layer) => turn.members.get(layer.id) === layer.transform.rotation,
		);
	const members = layers.map((layer) => ({
		transform: layer.transform,
		box: layerBounds(layer),
		resizeMode: resizeMode(layer),
	}));
	const bounds = groupBounds(members, turned ? turn.rotation : 0);
	return (
		bounds && {
			ids: layers.map((layer) => layer.id),
			members,
			state: { ...bounds, resizeMode: "none" },
		}
	);
}

export function useSelectionFrame({
	document,
	selectionRule,
	selectedLayer,
	selectedLayers,
	live,
	onCommitGroupTransform,
	onResizeBox,
}: {
	document: EditorDocument;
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
	const groupTurn = useRef<GroupTurn | null>(null);

	const selectionFrame = useMemo((): {
		id: string | null;
		state: LiveLayerState | undefined;
		groupIds: readonly string[];
		groupMembers: readonly GroupMember[];
	} => {
		if (movableLayers.length === 0) {
			return NO_FRAME;
		}
		if (movableLayers.length === 1) {
			const only = movableLayers[0];
			const control = layerControl(only);
			const mode = resizeMode(only);
			let textMetrics: LiveTextMetrics | null = null;
			if (only.type === "text" && mode === "textWidth") {
				const layout = layoutTextLayer(only);
				const pad = textSelectionPadding(
					only.fontSize,
					only.backgroundColor !== null,
				);
				textMetrics = {
					text: only.text,
					fontSize: only.fontSize,
					padX: pad.x,
					padY: pad.y,
					lineHeight: layout.lineHeight,
					lineCount: layout.lineCount,
					restingHeight: layout.height,
					letterSpacing: textLetterSpacing(only),
					textCase: textCaseOf(only),
					typeface: getTextTypeface(only.font, only.fontWeight),
				};
			}
			return {
				id: only.id,
				state: {
					transform: only.transform,
					box: layerBounds(only),
					resizeMode: mode,
					controlMode: control.mode,
					control: control.point,
					endpointHalfLength: layerEndpointHalfLength(only),
					textMetrics,
				},
				groupIds: NO_IDS,
				groupMembers: NO_MEMBERS,
			};
		}
		const frame = groupFrame(movableLayers, groupTurn.current);
		return frame
			? {
					id: SELECTION_GROUP_ID,
					state: frame.state,
					groupIds: frame.ids,
					groupMembers: frame.members,
				}
			: NO_FRAME;
	}, [movableLayers]);

	// The groups a tap or drag selects whole, framed as the selection will be.
	const groups = useMemo(
		() =>
			groupsSelectedWhole(document).flatMap(
				(layers) => groupFrame(layers, groupTurn.current) ?? [],
			),
		[document],
	);

	useLayoutEffect(() => {
		syncLiveTransform(
			live,
			selectionFrame.id,
			selectionFrame.state,
			selectionFrame.groupIds,
			selectionFrame.groupMembers,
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
		(id: string, transform: Transform, box: Box) => {
			const layer = findLayer(document, id);
			if (layer?.type === "text" && resizeMode(layer) === "textWidth") {
				const maxWidth = textMaxWidthFromHalfWidth(
					box.halfWidth,
					layer.fontSize,
					layer.backgroundColor !== null,
				);
				const committedBox = textLayerBounds({
					...layer,
					maxWidth,
					widthMode: "fixed",
				});
				const committedTransform = anchorTopEdge(
					transform,
					box.halfHeight,
					committedBox.halfHeight,
				);
				onResizeBox?.(
					id,
					committedTransform,
					maxWidth,
					committedBox.halfHeight * 2,
				);
				return;
			}
			onResizeBox?.(id, transform, box.halfWidth * 2, box.halfHeight * 2);
		},
		[document, onResizeBox],
	);

	return {
		movableLayers,
		selectionFrame,
		groups,
		handleCommitGroup,
		handleResize,
	};
}
