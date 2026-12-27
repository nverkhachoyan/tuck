import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { type EditorDocument, findLayer } from "../../document/document";
import {
	type Box,
	type GroupTransformChange,
	groupBounds,
	normalizeAngle,
	type Size,
	type Transform,
	transformAbout,
} from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import { groupsSelectedWhole, layersToMove } from "../../layers/layerEdits";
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
import { carryGroupChange, type DragPose } from "./carryDrag";
import type { GroupFrame } from "./groupSelection";
import { layerBounds } from "./layerBounds";
import {
	effectFloorOf,
	layerControl,
	layerEndpointHalfLength,
	redactionCovers,
	resizeMode,
} from "./layerTargets";
import { bendPoint, elbowHandle, liveElbowOf } from "./liveElbow";
import {
	type LiveCover,
	NO_COVERS,
	SELECTION_GROUP_ID,
	type SelectionFrame,
} from "./liveTransform";
import { anchorTopEdge, type GroupMember } from "./transformGestureMath";

export const NO_LAYERS: readonly Layer[] = [];
export const NO_IDS: readonly string[] = [];
const NO_MEMBERS: readonly GroupMember[] = [];
const NO_FRAME: SelectionFrame = {
	id: null,
	state: undefined,
	groupIds: NO_IDS,
	groupMembers: NO_MEMBERS,
};

function groupMember(
	layer: Layer,
	ids: readonly string[],
	canvasSize: Size,
): GroupMember {
	const effectFloor = effectFloorOf(layer, canvasSize);
	return {
		transform: layer.transform,
		box: layerBounds(layer),
		resizeMode: resizeMode(layer),
		endpointHalfLength: layerEndpointHalfLength(layer),
		control: layerControl(layer).point,
		elbow: liveElbowOf(layer, ids),
		effect: layer.type === "redaction" ? layer.effect : undefined,
		...(effectFloor ? { effectFloor } : undefined),
	};
}

// As `readDragPose` has it while the layer is dragged.
function dragPose(layer: Layer): DragPose {
	const box = layerBounds(layer);
	const endpointHalfLength = layerEndpointHalfLength(layer) ?? box.halfWidth;
	const elbow = liveElbowOf(layer);
	const { transform } = layer;
	return {
		transform,
		box,
		endpointHalfLength,
		control: elbow
			? bendPoint(
					elbow.bend,
					elbowHandle(elbow, endpointHalfLength, elbow.bend, {
						rotation: transform.rotation,
						...elbow.sides,
					}).bendAxis,
				)
			: layerControl(layer).point,
	};
}

type GroupTurn = { rotation: number; members: ReadonlyMap<string, number> };

function groupFrame(
	layers: readonly Layer[],
	turn: GroupTurn | null,
	covers: readonly LiveCover[],
	canvasSize: Size,
	selectedIds?: readonly string[],
): GroupFrame | null {
	const turned =
		turn !== null &&
		turn.members.size === layers.length &&
		layers.every(
			(layer) => turn.members.get(layer.id) === layer.transform.rotation,
		);
	const ids = layers.map((layer) => layer.id);
	const members = layers.map((layer) => groupMember(layer, ids, canvasSize));
	const bounds = groupBounds(members, turned ? turn.rotation : 0);
	return (
		bounds && {
			ids,
			...(selectedIds ? { selectedIds } : undefined),
			members,
			state: { ...bounds, resizeMode: "none", covers },
		}
	);
}

function visibleLayers(layers: readonly Layer[]): readonly Layer[] {
	return layers.some((layer) => layer.hidden)
		? layers.filter((layer) => !layer.hidden)
		: layers;
}

export function useSelectionFrame({
	document,
	selectionRule,
	selectedLayer,
	selectedLayers,
	onSelectLayers,
	onCommitGroupTransform,
	onResizeBox,
}: {
	document: EditorDocument;
	selectionRule: InputRules["selection"];
	selectedLayer: Layer | undefined;
	selectedLayers: readonly Layer[];
	onSelectLayers?: (ids: readonly string[]) => void;
	// Changes what's selected.
	onCommitGroupTransform?: (change: GroupTransformChange) => void;
	onResizeBox?: (
		id: string,
		transform: Transform,
		width: number,
		height: number,
	) => void;
}) {
	const movedLayers = useMemo(() => {
		if (selectionRule === "still") return NO_LAYERS;
		if (selectionRule === "drags") {
			return selectedLayer
				? layersToMove(document, [selectedLayer.id], layerBounds)
				: NO_LAYERS;
		}
		if (selectedLayers.length === 0) return NO_LAYERS;
		return layersToMove(
			document,
			selectedLayers.map((layer) => layer.id),
			layerBounds,
		);
	}, [document, selectionRule, selectedLayer, selectedLayers]);

	const movableLayers = useMemo(
		() => visibleLayers(movedLayers),
		[movedLayers],
	);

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
		if (movedLayers.length === 0 || movableLayers.length === 0) {
			return NO_FRAME;
		}
		if (movedLayers.length === 1) {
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
			const canvasSize = { width: document.width, height: document.height };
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
					effectFloor: effectFloorOf(only, canvasSize),
				},
				groupIds: NO_IDS,
				groupMembers: NO_MEMBERS,
			};
		}
		const canvasSize = { width: document.width, height: document.height };
		const frame = groupFrame(
			movableLayers,
			groupTurn.current,
			covers,
			canvasSize,
		);
		return frame
			? {
					id: SELECTION_GROUP_ID,
					state: frame.state,
					groupIds: frame.ids,
					groupMembers: frame.members,
				}
			: NO_FRAME;
	}, [
		document.width,
		document.height,
		movedLayers.length,
		movableLayers,
		covers,
	]);

	// The groups a tap or drag picks up together, framed as the selection will be:
	// every whole-selected group, plus single-unlocked groups whose locked
	// redactions move along so the very first drag moves them live.
	const groups = useMemo(() => {
		const framed: GroupFrame[] = [];
		const covered = new Set<string>();
		const push = (unlocked: readonly Layer[]) => {
			const selectedIds = visibleLayers(unlocked).map((layer) => layer.id);
			if (selectedIds.length === 0) return;
			const moved = layersToMove(document, selectedIds, layerBounds);
			const visible = visibleLayers(moved);
			if (visible.length === 0) return;
			const frame = groupFrame(
				visible,
				groupTurn.current,
				redactionCovers(document, visible),
				{ width: document.width, height: document.height },
				selectedIds,
			);
			if (!frame) return;
			framed.push(frame);
			for (const id of selectedIds) covered.add(id);
		};
		for (const unlocked of groupsSelectedWhole(document)) {
			push(unlocked);
		}
		for (const group of document.groups ?? []) {
			const memberIds = new Set(group.layerIds);
			const unlocked = document.layers.filter(
				(layer) => !layer.locked && !layer.hidden && memberIds.has(layer.id),
			);
			if (unlocked.length !== 1 || covered.has(unlocked[0].id)) continue;
			if (layersToMove(document, [unlocked[0].id], layerBounds).length >= 2) {
				push(unlocked);
			}
		}
		return framed;
	}, [document]);

	// A drag can end with handlers from before the last commit.
	const latest = useRef({ document, selectionFrame });
	useLayoutEffect(() => {
		latest.current = { document, selectionFrame };
	}, [document, selectionFrame]);

	const poseInDocument = useCallback((id: string) => {
		const layer = findLayer(latest.current.document, id);
		return layer ? dragPose(layer) : null;
	}, []);

	const reselect = useCallback(
		(ids: readonly string[]) => {
			const { document } = latest.current;
			const kept = ids.filter((id) => {
				const layer = findLayer(document, id);
				return layer !== undefined && !layer.locked;
			});
			if (kept.length > 0) onSelectLayers?.(kept);
		},
		[onSelectLayers],
	);

	const handleCommitGroup = useCallback(
		(
			ids: readonly string[],
			measured: GroupTransformChange,
			members: readonly GroupMember[],
			before: GroupTransformChange,
		) => {
			const { document, selectionFrame } = latest.current;
			const layers = ids.flatMap((id) => findLayer(document, id) ?? []);
			if (layers.length === 0) return;
			const change = carryGroupChange(
				measured,
				members[ids.indexOf(layers[0].id)],
				before,
				groupMember(layers[0], ids, {
					width: document.width,
					height: document.height,
				}),
			);
			if (change.rotation !== 0) {
				groupTurn.current = {
					rotation: normalizeAngle(
						(selectionFrame.state?.transform.rotation ?? 0) + change.rotation,
					),
					members: new Map(
						layers.map((layer) => [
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
		poseInDocument,
		reselect,
		handleCommitGroup,
		handleResize,
	};
}
