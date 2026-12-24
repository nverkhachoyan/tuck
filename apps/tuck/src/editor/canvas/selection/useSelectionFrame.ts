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
	redactionCovers,
	resizeMode,
} from "./layerTargets";
import { liveElbowOf } from "./liveElbow";
import {
	type LiveCover,
	NO_COVERS,
	SELECTION_GROUP_ID,
	type SelectionFrame,
} from "./liveTransform";
import {
	anchorTopEdge,
	changeSince,
	type GroupMember,
} from "./transformGestureMath";

export const NO_LAYERS: readonly Layer[] = [];
export const NO_IDS: readonly string[] = [];
const NO_MEMBERS: readonly GroupMember[] = [];
const NO_FRAME: SelectionFrame = {
	id: null,
	state: undefined,
	groupIds: NO_IDS,
	groupMembers: NO_MEMBERS,
};

type GroupTurn = { rotation: number; members: ReadonlyMap<string, number> };

function groupFrame(
	layers: readonly Layer[],
	turn: GroupTurn | null,
	covers: readonly LiveCover[],
): GroupFrame | null {
	const turned =
		turn !== null &&
		turn.members.size === layers.length &&
		layers.every(
			(layer) => turn.members.get(layer.id) === layer.transform.rotation,
		);
	const ids = layers.map((layer) => layer.id);
	const members = layers.map((layer) => ({
		transform: layer.transform,
		box: layerBounds(layer),
		resizeMode: resizeMode(layer),
		endpointHalfLength: layerEndpointHalfLength(layer),
		control: layerControl(layer).point,
		elbow: liveElbowOf(layer, ids),
		effect: layer.type === "redaction" ? layer.effect : undefined,
	}));
	const bounds = groupBounds(members, turned ? turn.rotation : 0);
	return (
		bounds && {
			ids,
			members,
			state: { ...bounds, resizeMode: "none", covers },
		}
	);
}

export function useSelectionFrame({
	document,
	selectionRule,
	selectedLayer,
	selectedLayers,
	onCommitGroupTransform,
	onDuplicateLayersAt,
	onResizeBox,
}: {
	document: EditorDocument;
	selectionRule: InputRules["selection"];
	selectedLayer: Layer | undefined;
	selectedLayers: readonly Layer[];
	onCommitGroupTransform?: (change: GroupTransformChange) => void;
	onDuplicateLayersAt?: (
		ids: readonly string[],
		change: GroupTransformChange,
	) => void;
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

	// Apart from the frame, which stays the same without any as the document changes.
	const covers = useMemo(
		() =>
			movableLayers.length === 0
				? NO_COVERS
				: redactionCovers(document, movableLayers),
		[document, movableLayers],
	);

	const selectionFrame = useMemo((): SelectionFrame => {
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
					elbow: liveElbowOf(only),
					textMetrics,
					covers,
				},
				groupIds: NO_IDS,
				groupMembers: NO_MEMBERS,
			};
		}
		const frame = groupFrame(movableLayers, groupTurn.current, covers);
		return frame
			? {
					id: SELECTION_GROUP_ID,
					state: frame.state,
					groupIds: frame.ids,
					groupMembers: frame.members,
				}
			: NO_FRAME;
	}, [movableLayers, covers]);

	// The groups a tap or drag selects whole, framed as the selection will be.
	const groups = useMemo(
		() =>
			groupsSelectedWhole(document).flatMap(
				(layers) =>
					groupFrame(
						layers,
						groupTurn.current,
						redactionCovers(document, layers),
					) ?? [],
			),
		[document],
	);

	// A drag can end with handlers from before the last commit.
	const latest = useRef({ movableLayers, selectionFrame });
	useLayoutEffect(() => {
		latest.current = { movableLayers, selectionFrame };
	}, [movableLayers, selectionFrame]);

	const handleCommitGroup = useCallback(
		(measured: GroupTransformChange, from: readonly GroupMember[]) => {
			const { movableLayers, selectionFrame } = latest.current;
			const { groupMembers } = selectionFrame;
			const change =
				from.length === groupMembers.length && from.length > 0
					? changeSince(measured, from[0], groupMembers[0])
					: measured;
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
		[onCommitGroupTransform],
	);

	const handleDuplicate = useCallback(
		(
			ids: readonly string[],
			change: GroupTransformChange,
			from: readonly GroupMember[],
		) => {
			const { groupIds, groupMembers } = latest.current.selectionFrame;
			const index = groupIds.indexOf(ids[0]);
			onDuplicateLayersAt?.(
				ids,
				index >= 0 && from.length > 0
					? changeSince(change, from[0], groupMembers[index])
					: change,
			);
		},
		[onDuplicateLayersAt],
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
		handleDuplicate,
		handleResize,
	};
}
