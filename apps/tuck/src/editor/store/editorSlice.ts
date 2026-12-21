import type { StateCreator } from "zustand";
// Registers the "zustand/devtools" mutator that `SliceCreator` names.
import type {} from "zustand/middleware";
import {
	addLayerOnTop,
	type EditorDocument,
	findLayer,
} from "../document/document";
import {
	applyCanvasFrame,
	flipDocumentLayer,
	flipImage,
	padCanvas,
	reframe,
	resizeCanvas,
	setBackground,
} from "../document/documentEdits";
import type { Box, GroupTransformChange, Rect } from "../document/geometry";
import { createLayerId } from "../layers/base";
import type { Stroke } from "../layers/drawing/drawing";
import {
	drawStroke,
	eraseStroke,
	eraseWholeStrokes,
	restyleDrawing,
	separateDrawing,
} from "../layers/drawing/drawingEdits";
import {
	createImageLayer,
	createStickerLayer,
	type ImageLayer,
} from "../layers/image/image";
import {
	addCutCopy,
	addFill,
	cropImage,
	invertMask,
	paintMask,
	removeFills,
	setAdjustments,
	setImageStyle,
	setMask,
} from "../layers/image/imageEdits";
import { duplicateLayer, type Layer } from "../layers/layer";
import {
	type ArrangeMove,
	pasteLayerStyle as applyCopiedLayerStyle,
	arrangeLayers,
	type CopiedLayers,
	deleteLayer,
	deleteLayerGroup,
	deleteLayers,
	duplicateLayers,
	duplicateLayersAt,
	groupLayers,
	groupOfLayers,
	pasteLayers as insertCopiedLayers,
	type LayerRestyle,
	moveLayer,
	nudgeLayer,
	nudgeLayers,
	renameLayer,
	renameLayerGroup,
	resizeBox,
	restyleLayers,
	setControlPoint,
	setLayerFlag,
	setLayerGroupFlag,
	setLayerResizable,
	setLayersBlend,
	setLayersFlag,
	setLayersOpacity,
	transformLayer,
	transformLayers,
	ungroupLayers,
} from "../layers/layerEdits";
import {
	type Alignment,
	alignLayers,
	type DistributeAxis,
	distributeLayers,
} from "../layers/layerLayout";
import type { CopiedLayerStyle } from "../layers/layerStyle";
import { addLoupe, setLoupeStyle } from "../layers/loupe/loupeEdits";
import type { RedactionEffect } from "../layers/redaction/redaction";
import {
	addMaskedRedaction,
	addRedactionBox,
	addRedactionBoxes,
	paintRedaction,
	setRedactionEffect,
} from "../layers/redaction/redactionEdits";
import {
	remapBindingsOnDuplicate,
	resequenceStepBadges,
} from "../layers/shape/connectorBindings";
import {
	addShape,
	setLineEndpoints,
	setShapeStyle,
} from "../layers/shape/shapeEdits";
import {
	addSpotlight,
	setSpotlightStyle,
} from "../layers/spotlight/spotlightEdits";
import type { FlipAxis, MaskStroke } from "../layers/strokes";
import type { TextLayerEdit } from "../layers/text/text";
import {
	updateTextLayer as editTextLayer,
	addTextLayer as placeTextLayer,
} from "../layers/text/textEdits";
import { type EditorSnapshot, MAX_HISTORY, type ToolSession } from "./history";
import {
	NO_IDS,
	normalizeSelection,
	sameIds,
	selectSelectedLayer,
	selectSelectedLayerId,
	selectSelectedTextLayer,
} from "./selectors";
import { createSessionActions } from "./sessionActions";

export type EditorState = {
	document: EditorDocument | null;
	// Session key from the app (e.g. project id), used only to key editor caches.
	key: string | null;
	// Bottom-to-top document order, no duplicates.
	selectedLayerIds: readonly string[];
	past: EditorSnapshot[];
	future: EditorSnapshot[];
	toolSession: ToolSession | null;
};

export type EditorSet = (
	partial: Partial<EditorState>,
	replace?: false,
	action?: string,
) => void;

// Actions call each other directly; reading get().actions widens the return type to any.
function createEditorActions(set: EditorSet, get: () => EditorState) {
	// Selects a newly added top layer, or keeps selected layers not newly hidden/locked.
	const selectionAfter = (
		document: EditorDocument,
		next: EditorDocument,
	): readonly string[] => {
		const top = next.layers.at(-1);
		if (top && !findLayer(document, top.id)) return [top.id];
		const { selectedLayerIds } = get();
		if (selectedLayerIds.length === 0) return NO_IDS;
		const selected = new Set(selectedLayerIds);
		const kept = next.layers
			.filter((after) => {
				if (!selected.has(after.id)) return false;
				const before = findLayer(document, after.id);
				return !(
					(after.hidden && !before?.hidden) ||
					(after.locked && !before?.locked)
				);
			})
			.map((layer) => layer.id);
		if (kept.length === 0) return NO_IDS;
		return sameIds(selectedLayerIds, kept) ? selectedLayerIds : kept;
	};

	// Identity check skips no-op edits without recording history.
	const setDocument = (
		action: string,
		update: (document: EditorDocument) => EditorDocument,
		nextSelectedLayerIds?: readonly string[],
	) => {
		const { document, selectedLayerIds, past } = get();
		if (!document) return;
		const next = update(document);
		if (next === document) return;
		set(
			{
				document: next,
				selectedLayerIds:
					nextSelectedLayerIds === undefined
						? selectionAfter(document, next)
						: nextSelectedLayerIds,
				past: [...past, { document, selectedLayerIds }].slice(-MAX_HISTORY),
				future: [],
			},
			false,
			action,
		);
	};

	const edit =
		<Args extends unknown[]>(
			action: string,
			fn: (document: EditorDocument, ...args: Args) => EditorDocument,
			nextSelectedLayerIds?: readonly string[],
		) =>
		(...args: Args) =>
			setDocument(
				action,
				(document) => fn(document, ...args),
				nextSelectedLayerIds,
			);

	const toggleFlag =
		(
			onAction: string,
			offAction: string,
			fn: (
				document: EditorDocument,
				id: string,
				value: boolean,
			) => EditorDocument,
		) =>
		(id: string, value: boolean) =>
			setDocument(value ? onAction : offAction, (document) =>
				fn(document, id, value),
			);

	const addOnTop = (action: string, layer: Layer) =>
		setDocument(action, (document) => addLayerOnTop(document, layer), [
			layer.id,
		]);

	// Consecutive nudges to the same target coalesce into one undo step.
	let lastNudge: { document: EditorDocument; ids: readonly string[] } | null =
		null;

	const updateTextLayer = edit("editor/updateTextLayer", editTextLayer);

	return {
		openDocument: (document: EditorDocument, key: string | null) =>
			set(
				{
					document,
					key,
					selectedLayerIds: NO_IDS,
					past: [],
					future: [],
					toolSession: null,
				},
				false,
				"editor/openDocument",
			),

		closeDocument: () =>
			set(
				{
					document: null,
					key: null,
					selectedLayerIds: NO_IDS,
					past: [],
					future: [],
					toolSession: null,
				},
				false,
				"editor/closeDocument",
			),

		addTextLayer: edit("editor/addTextLayer", placeTextLayer),
		eraseStroke: edit("editor/eraseStroke", eraseStroke),
		eraseWholeStrokes: edit("editor/eraseWholeStrokes", eraseWholeStrokes),
		addRedactionBox: edit("editor/addRedactionBox", addRedactionBox),
		addRedactionBoxes: edit(
			"editor/addRedactionBoxes",
			addRedactionBoxes,
			NO_IDS,
		),
		addMaskedRedaction: edit("editor/addMaskedRedaction", addMaskedRedaction),
		setRedactionEffect: edit("editor/setRedactionEffect", setRedactionEffect),
		addShape: edit("editor/addShape", addShape),
		setShapeStyle: edit("editor/setShapeStyle", setShapeStyle),
		setLineEndpoints: edit("editor/setLineEndpoints", setLineEndpoints),
		resequenceBadges: edit("editor/resequenceBadges", resequenceStepBadges),
		addSpotlight: edit("editor/addSpotlight", addSpotlight),
		setSpotlightStyle: edit("editor/setSpotlightStyle", setSpotlightStyle),
		addLoupe: edit("editor/addLoupe", addLoupe),
		setLoupeStyle: edit("editor/setLoupeStyle", setLoupeStyle),
		restyleDrawing: edit("editor/restyleDrawing", restyleDrawing),
		setAdjustments: edit("editor/setAdjustments", setAdjustments),
		setImageStyle: edit("editor/setImageStyle", setImageStyle),
		cropImage: edit("editor/cropImage", cropImage),
		setMask: edit("editor/setMask", setMask),
		invertMask: edit("editor/invertMask", invertMask),
		paintMask: edit("editor/paintMask", paintMask),
		addFill: edit("editor/addFill", addFill),
		removeFills: edit("editor/removeFills", removeFills),
		updateTextLayer,
		transformLayer: edit("editor/transformLayer", transformLayer),
		resizeBox: edit("editor/resizeBox", resizeBox),
		setControlPoint: edit("editor/setControlPoint", setControlPoint),
		setLayerResizable: edit("editor/setLayerResizable", setLayerResizable),
		setLayersOpacity: edit("editor/setLayersOpacity", setLayersOpacity),
		setLayersBlend: edit("editor/setLayersBlend", setLayersBlend),
		reframe: edit("editor/reframe", reframe),
		flipImage: (id: string, boxOf: (layer: Layer) => Box) =>
			setDocument(
				"editor/flipImage",
				(document) => flipImage(document, id, boxOf),
				get().selectedLayerIds,
			),
		flipLayer: (id: string, axis: FlipAxis, boxOf: (layer: Layer) => Box) =>
			setDocument(
				"editor/flipLayer",
				(document) => flipDocumentLayer(document, id, axis, boxOf),
				get().selectedLayerIds,
			),
		resizeCanvas: edit("editor/resizeCanvas", resizeCanvas),
		padCanvas: edit("editor/padCanvas", padCanvas),
		applyCanvasFrame: edit("editor/applyCanvasFrame", applyCanvasFrame),
		setBackground: edit("editor/setBackground", setBackground),
		moveLayer: edit("editor/moveLayer", moveLayer),
		deleteLayer: edit("editor/deleteLayer", deleteLayer),
		deleteLayers: edit("editor/deleteLayers", deleteLayers),
		renameLayer: edit("editor/renameLayer", renameLayer),
		deleteLayerGroup: edit("editor/deleteLayerGroup", deleteLayerGroup),
		renameLayerGroup: edit("editor/renameLayerGroup", renameLayerGroup),
		setLayerHidden: toggleFlag(
			"editor/hideLayer",
			"editor/showLayer",
			(document, id, hidden) => setLayerFlag(document, id, "hidden", hidden),
		),
		setLayerLocked: toggleFlag(
			"editor/lockLayer",
			"editor/unlockLayer",
			(document, id, locked) => setLayerFlag(document, id, "locked", locked),
		),
		lockSelectedLayers: () =>
			setDocument("editor/lockSelectedLayers", (document) =>
				setLayersFlag(document, get().selectedLayerIds, "locked", true),
			),
		unlockSelectedLayers: () =>
			setDocument("editor/unlockSelectedLayers", (document) =>
				setLayersFlag(document, get().selectedLayerIds, "locked", false),
			),
		hideSelectedLayers: () =>
			setDocument("editor/hideSelectedLayers", (document) =>
				setLayersFlag(document, get().selectedLayerIds, "hidden", true),
			),
		setLayerGroupHidden: toggleFlag(
			"editor/hideLayerGroup",
			"editor/showLayerGroup",
			(document, id, hidden) =>
				setLayerGroupFlag(document, id, "hidden", hidden),
		),
		setLayerGroupLocked: toggleFlag(
			"editor/lockLayerGroup",
			"editor/unlockLayerGroup",
			(document, id, locked) =>
				setLayerGroupFlag(document, id, "locked", locked),
		),

		addImageLayer: (
			uri: string,
			width: number,
			height: number,
			opaque: boolean,
			area?: Rect,
		) => {
			const { document } = get();
			if (!document) return;
			addOnTop(
				"editor/addImageLayer",
				createImageLayer(document, uri, width, height, opaque, area),
			);
		},

		addStickerLayer: (
			uri: string,
			width: number,
			height: number,
			opaque: boolean,
			area?: Rect,
		) => {
			const { document } = get();
			if (!document) return;
			addOnTop(
				"editor/addStickerLayer",
				createStickerLayer(document, uri, width, height, opaque, area),
			);
		},

		duplicateSelectedLayer: () => {
			const layer = selectSelectedLayer(get());
			if (!layer) return;
			const copy = duplicateLayer(layer);
			const remapped =
				remapBindingsOnDuplicate([copy], new Map([[layer.id, copy.id]]))[0] ??
				copy;
			addOnTop("editor/duplicateSelectedLayer", remapped);
		},

		deleteSelectedLayers: () => {
			const { selectedLayerIds } = get();
			if (selectedLayerIds.length === 0) return;
			setDocument(
				"editor/deleteSelectedLayers",
				(document) => deleteLayers(document, selectedLayerIds),
				NO_IDS,
			);
		},

		duplicateSelectedLayers: () => {
			const { document, selectedLayerIds } = get();
			if (!document || selectedLayerIds.length === 0) return;
			const { document: next, copyIds } = duplicateLayers(
				document,
				selectedLayerIds,
			);
			if (next === document) return;
			setDocument("editor/duplicateSelectedLayers", () => next, copyIds);
		},

		duplicateLayersAt: (
			ids: readonly string[],
			change: GroupTransformChange,
		) => {
			const { document } = get();
			if (!document || ids.length === 0) return;
			const { document: next, copyIds } = duplicateLayersAt(
				document,
				ids,
				change,
			);
			if (next === document) return;
			setDocument("editor/duplicateLayersAt", () => next, copyIds);
		},

		pasteLayers: (copied: CopiedLayers, boxOf: (layer: Layer) => Box) => {
			const { document, selectedLayerIds } = get();
			if (!document) return;
			const { document: next, pastedIds } = insertCopiedLayers(
				document,
				copied,
				selectedLayerIds,
				boxOf,
			);
			setDocument("editor/pasteLayers", () => next, pastedIds);
		},

		groupSelectedLayers: () => {
			const { document, selectedLayerIds } = get();
			if (!document) return;
			const { document: next } = groupLayers(document, selectedLayerIds);
			setDocument(
				"editor/groupSelectedLayers",
				() => next,
				normalizeSelection(next, selectedLayerIds),
			);
		},

		ungroupSelection: () => {
			const { document, selectedLayerIds } = get();
			const group = document && groupOfLayers(document, selectedLayerIds);
			if (!group) return;
			setDocument(
				"editor/ungroupSelection",
				(document) => ungroupLayers(document, group.id),
				selectedLayerIds,
			);
		},

		arrangeSelectedLayers: (move: ArrangeMove) => {
			const { selectedLayerIds } = get();
			if (selectedLayerIds.length === 0) return;
			setDocument("editor/arrangeSelectedLayers", (document) =>
				arrangeLayers(document, selectedLayerIds, move),
			);
		},

		alignSelectedLayers: (
			alignment: Alignment,
			boxOf: (layer: Layer) => Box,
		) => {
			const { selectedLayerIds } = get();
			setDocument("editor/alignSelectedLayers", (document) =>
				alignLayers(document, selectedLayerIds, alignment, boxOf),
			);
		},

		distributeSelectedLayers: (
			axis: DistributeAxis,
			boxOf: (layer: Layer) => Box,
		) => {
			const { selectedLayerIds } = get();
			setDocument("editor/distributeSelectedLayers", (document) =>
				distributeLayers(document, selectedLayerIds, axis, boxOf),
			);
		},

		restyleSelectedLayers: (patch: LayerRestyle) => {
			const { selectedLayerIds } = get();
			setDocument("editor/restyleSelectedLayers", (document) =>
				restyleLayers(document, selectedLayerIds, patch),
			);
		},

		pasteLayerStyle: (style: CopiedLayerStyle) => {
			const { selectedLayerIds } = get();
			if (selectedLayerIds.length === 0) return;
			setDocument("editor/pasteLayerStyle", (document) =>
				applyCopiedLayerStyle(document, selectedLayerIds, style),
			);
		},

		transformSelectedLayers: (
			change: GroupTransformChange,
			boxOf?: (layer: Layer) => Box,
		) => {
			const { selectedLayerIds } = get();
			if (selectedLayerIds.length === 0) return;
			setDocument("editor/transformSelectedLayers", (document) =>
				transformLayers(document, selectedLayerIds, change, boxOf),
			);
		},

		drawStroke: (
			stroke: Stroke & { type: "pen" },
			joinId: string | null = null,
		) =>
			setDocument("editor/drawStroke", (document) =>
				drawStroke(document, joinId, stroke),
			),

		paintRedaction: (stroke: MaskStroke, effect: RedactionEffect) =>
			setDocument("editor/paintRedaction", (document) =>
				paintRedaction(document, selectSelectedLayerId(get()), stroke, effect),
			),

		separateSelectedDrawing: () => {
			const id = selectSelectedLayerId(get());
			if (!id) return;
			setDocument(
				"editor/separateSelectedDrawing",
				(document) => separateDrawing(document, id),
				[id],
			);
		},

		// Selects the inserted copy even though it isn't on top.
		addCutCopy: (
			id: string,
			selection: Pick<ImageLayer, "mask" | "maskStrokes">,
		) => {
			const copyId = createLayerId("image");
			setDocument(
				"editor/addCutCopy",
				(document) => addCutCopy(document, id, selection, copyId),
				[copyId],
			);
		},

		updateSelectedText: (patch: TextLayerEdit) => {
			const selected = selectSelectedTextLayer(get());
			if (selected) updateTextLayer(selected.id, patch);
		},

		nudgeLayer: (
			id: string,
			dx: number,
			dy: number,
			boxOf?: (layer: Layer) => Box,
		) => {
			const { document } = get();
			if (!document) return;
			const next = nudgeLayer(document, id, dx, dy, boxOf);
			if (next === document) return;
			const ids = [id];
			if (lastNudge?.document === document && sameIds(lastNudge.ids, ids)) {
				set({ document: next, future: [] }, false, "editor/nudgeLayer");
			} else {
				setDocument("editor/nudgeLayer", () => next);
			}
			lastNudge = { document: next, ids };
		},

		nudgeSelectedLayers: (
			dx: number,
			dy: number,
			boxOf?: (layer: Layer) => Box,
		) => {
			const { document, selectedLayerIds } = get();
			if (!document || selectedLayerIds.length === 0) return;
			const next = nudgeLayers(document, selectedLayerIds, dx, dy, boxOf);
			if (next === document) return;
			if (
				lastNudge?.document === document &&
				sameIds(lastNudge.ids, selectedLayerIds)
			) {
				set(
					{ document: next, future: [] },
					false,
					"editor/nudgeSelectedLayers",
				);
			} else {
				setDocument("editor/nudgeSelectedLayers", () => next);
			}
			lastNudge = { document: next, ids: selectedLayerIds };
		},

		selectLayer: (id: string | null) => {
			const { document, selectedLayerIds } = get();
			const next =
				id === null
					? NO_IDS
					: document
						? normalizeSelection(document, [id])
						: [id];
			if (sameIds(selectedLayerIds, next)) return;
			set({ selectedLayerIds: next }, false, "editor/selectLayer");
		},

		selectLayers: (ids: readonly string[]) => {
			const { document, selectedLayerIds } = get();
			const next = normalizeSelection(document, ids);
			if (sameIds(selectedLayerIds, next)) return;
			set({ selectedLayerIds: next }, false, "editor/selectLayers");
		},

		// Takes `ids` out if they're all selected, and otherwise adds them.
		toggleLayersSelected: (ids: readonly string[]) => {
			const { document, selectedLayerIds } = get();
			if (!document) return;
			const next = ids.every((id) => selectedLayerIds.includes(id))
				? selectedLayerIds.filter((selectedId) => !ids.includes(selectedId))
				: normalizeSelection(document, [...selectedLayerIds, ...ids]);
			if (sameIds(selectedLayerIds, next)) return;
			set(
				{ selectedLayerIds: next.length === 0 ? NO_IDS : next },
				false,
				"editor/toggleLayersSelected",
			);
		},

		selectAll: () => {
			const { document, selectedLayerIds } = get();
			if (!document) return;
			const next = document.layers
				.filter((layer) => !layer.hidden && !layer.locked)
				.map((layer) => layer.id);
			if (sameIds(selectedLayerIds, next)) return;
			set(
				{ selectedLayerIds: next.length === 0 ? NO_IDS : next },
				false,
				"editor/selectAll",
			);
		},

		...createSessionActions(set, get),
	};
}

export type EditorStoreActions = ReturnType<typeof createEditorActions>;

export type EditorSlice = EditorState & {
	actions: EditorStoreActions;
};

type SliceCreator<Slice> = StateCreator<
	EditorSlice,
	[["zustand/devtools", never]],
	[],
	Slice
>;

export const createEditorSlice: SliceCreator<EditorSlice> = (set, get) => ({
	document: null,
	key: null,
	selectedLayerIds: NO_IDS,
	past: [],
	future: [],
	toolSession: null,
	actions: createEditorActions(set, get),
});
