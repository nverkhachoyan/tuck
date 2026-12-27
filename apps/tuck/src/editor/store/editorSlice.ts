import type { StateCreator } from "zustand";
// Registers the "zustand/devtools" mutator that `SliceCreator` names.
import type {} from "zustand/middleware";
import {
	addLayerOnTop,
	type EditorDocument,
	findLayer,
	replaceLayer,
	withLayers,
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
import type { Framing } from "../document/framing";
import type { Box, GroupTransformChange, Rect } from "../document/geometry";
import { boundingBox } from "../document/geometry";
import { canvasArea, createLayerId } from "../layers/base";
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
	createImageLayers,
	createStickerLayer,
	type ImageFill,
	type ImageLayer,
	imageFrameBounds,
	type PickedImageRef,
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
import { replaceImage, type SlotImage } from "../layers/image/photoSlots";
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
	fillSlots,
	groupLayers,
	groupOfLayers,
	pasteLayers as insertCopiedLayers,
	type LayerRestyle,
	moveLayerEntry,
	moveLayerInGroup,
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
	defaultTidyGap,
	distributeLayers,
	fitCanvasToLayers,
	type TidyOptions,
	tidyLayers,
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
	followRemeasuredLayers,
	recomputeBoundLines,
	remapBindingsOnDuplicate,
	renumberCopiedBadges,
	resequenceStepBadges,
} from "../layers/shape/connectorBindings";
import { isPhotoSlot } from "../layers/shape/shape";
import {
	addShape,
	setLineEndpoints,
	setShapePhotoSlot,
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
import {
	type EditorSnapshot,
	editBeforeSession,
	MAX_HISTORY,
	type ToolSession,
} from "./history";
import {
	NO_IDS,
	normalizeSelection,
	sameIds,
	selectSelectedLayer,
	selectSelectedLayerId,
	selectSelectedLayers,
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
	// Counts undos and redos, so a drag under way can tell one from an edit.
	undos: number;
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

	const placeImageLayers = (
		document: EditorDocument,
		layers: readonly ImageLayer[],
		area?: Rect,
	): EditorDocument => {
		if (layers.length === 0) return document;
		const addedIds = layers.map((layer) => layer.id);
		const addedSet = new Set(addedIds);
		const imageBoxOf = (layer: Layer): Box => {
			if (layer.type === "image") {
				const { width, height } = imageFrameBounds(layer);
				return { halfWidth: width / 2, halfHeight: height / 2 };
			}
			return { halfWidth: 0, halfHeight: 0 };
		};
		const addedBounds = (current: EditorDocument) => {
			let minX = Number.POSITIVE_INFINITY;
			let minY = Number.POSITIVE_INFINITY;
			let maxX = Number.NEGATIVE_INFINITY;
			let maxY = Number.NEGATIVE_INFINITY;
			for (const layer of current.layers) {
				if (!addedSet.has(layer.id)) continue;
				const { halfWidth, halfHeight } = boundingBox(
					layer.transform,
					imageBoxOf(layer),
				);
				minX = Math.min(minX, layer.transform.x - halfWidth);
				maxX = Math.max(maxX, layer.transform.x + halfWidth);
				minY = Math.min(minY, layer.transform.y - halfHeight);
				maxY = Math.max(maxY, layer.transform.y + halfHeight);
			}
			return { minX, minY, maxX, maxY };
		};
		let next = withLayers(document, [...document.layers, ...layers]);
		if (layers.length === 1) return next;
		const targetArea = area ?? canvasArea(document);
		const gap = defaultTidyGap(document);
		const options: TidyOptions = {
			layout: layers.length <= 3 ? "row" : "grid",
			gap,
			columns: null,
		};
		next = tidyLayers(next, addedIds, options, imageBoxOf);
		const first = addedBounds(next);
		const groupWidth = first.maxX - first.minX;
		const groupHeight = first.maxY - first.minY;
		const cols =
			layers.length <= 3 ? layers.length : Math.ceil(Math.sqrt(layers.length));
		const rows = Math.ceil(layers.length / cols);
		const contentW = groupWidth - (cols - 1) * gap;
		const contentH = groupHeight - (rows - 1) * gap;
		const maxW = Math.max(1, targetArea.width * 0.9 - (cols - 1) * gap);
		const maxH = Math.max(1, targetArea.height * 0.9 - (rows - 1) * gap);
		const fit = Math.min(
			1,
			contentW > 0 ? maxW / contentW : 1,
			contentH > 0 ? maxH / contentH : 1,
		);
		if (fit < 1) {
			next = withLayers(
				next,
				next.layers.map((layer) =>
					addedSet.has(layer.id)
						? {
								...layer,
								transform: {
									...layer.transform,
									scaleX: layer.transform.scaleX * fit,
									scaleY: layer.transform.scaleY * fit,
								},
							}
						: layer,
				),
			);
			next = tidyLayers(next, addedIds, options, imageBoxOf);
		}
		const finalBounds = addedBounds(next);
		const groupCx = (finalBounds.minX + finalBounds.maxX) / 2;
		const groupCy = (finalBounds.minY + finalBounds.maxY) / 2;
		const tx = targetArea.x + targetArea.width / 2 - groupCx;
		const ty = targetArea.y + targetArea.height / 2 - groupCy;
		return withLayers(
			next,
			next.layers.map((layer) =>
				addedSet.has(layer.id)
					? {
							...layer,
							transform: {
								...layer.transform,
								x: layer.transform.x + tx,
								y: layer.transform.y + ty,
							},
						}
					: layer,
			),
		);
	};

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
		setShapePhotoSlot: edit("editor/setShapePhotoSlot", setShapePhotoSlot),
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
		reframe: (
			framing: Framing,
			turnLayers: boolean,
			boxOf: (layer: Layer) => Box,
		) =>
			setDocument("editor/reframe", (document) =>
				reframe(document, framing, turnLayers, undefined, boxOf),
			),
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
		moveLayerEntry: edit("editor/moveLayerEntry", moveLayerEntry),
		moveLayerInGroup: edit("editor/moveLayerInGroup", moveLayerInGroup),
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

		addImageLayers: (images: readonly PickedImageRef[], area?: Rect) => {
			const { document } = get();
			if (!document || images.length === 0) return;
			const layers = createImageLayers(document, images, area);
			const addedIds = layers.map((layer) => layer.id);
			setDocument(
				"editor/addImageLayers",
				(current) => placeImageLayers(current, layers, area),
				addedIds,
			);
		},

		fillPhotoSlots: (
			startSlotId: string,
			images: readonly SlotImage[],
			boxOf: (layer: Layer) => Box,
			area?: Rect,
		) => {
			const { document } = get();
			if (!document) return;
			const { document: filled, rest } = fillSlots(
				document,
				startSlotId,
				images,
				boxOf,
			);
			const beforeById = new Map<string, Layer>(
				document.layers.map((layer) => [layer.id, layer]),
			);
			const filledIds = filled.layers
				.filter((layer) => {
					const before = beforeById.get(layer.id);
					return (
						layer.type === "image" &&
						before?.type === "shape" &&
						isPhotoSlot(before)
					);
				})
				.map((layer) => layer.id);
			const addedLayers =
				rest.length > 0 ? createImageLayers(filled, rest, area) : [];
			const next =
				addedLayers.length > 0
					? placeImageLayers(filled, addedLayers, area)
					: filled;
			if (next === document) return;
			const addedIds = addedLayers.map((layer) => layer.id);
			setDocument(
				"editor/fillPhotoSlots",
				() => next,
				normalizeSelection(next, [...filledIds, ...addedIds]),
			);
		},

		replaceImageLayer: (
			id: string,
			image: SlotImage,
			boxOf: (layer: Layer) => Box,
		) => {
			const { document } = get();
			if (!document) return;
			const layer = findLayer(document, id);
			if (layer?.type !== "image") return;
			const replaced = replaceImage(layer, image);
			const next = recomputeBoundLines(
				replaceLayer(document, layer, replaced),
				[id],
				boxOf,
			);
			setDocument(
				"editor/replaceImage",
				() => next,
				normalizeSelection(next, [id]),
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
			const { document } = get();
			const layer = selectSelectedLayer(get());
			if (!document || !layer) return;
			const copy = duplicateLayer(layer);
			const [prepared = copy] = renumberCopiedBadges(
				document,
				remapBindingsOnDuplicate([copy], new Map([[layer.id, copy.id]])),
			);
			addOnTop("editor/duplicateSelectedLayer", prepared);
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
			boxOf: (layer: Layer) => Box,
		) => {
			const { document } = get();
			if (!document || ids.length === 0) return;
			// A drag has only the unlocked layers of the selection.
			const locked = selectSelectedLayers(get()).filter(
				(layer) => layer.locked,
			);
			const { document: next, copyIds } = duplicateLayersAt(
				document,
				[...ids, ...locked.map((layer) => layer.id)],
				change,
				boxOf,
			);
			if (next === document) return;
			setDocument("editor/duplicateLayersAt", () => next, copyIds);
		},

		// Amends the last edit in place without adding a second undo step, only if
		// the project, document, and top history entry still match what was amended.
		replaceLastDocument: (
			expectedKey: string | null,
			expectedBefore: EditorDocument,
			expectedAfter: EditorDocument,
			next: EditorDocument,
			nextSelectedLayerIds: readonly string[],
		): boolean => {
			const { key, document, past } = get();
			if (
				key !== expectedKey ||
				document !== expectedAfter ||
				past.at(-1)?.document !== expectedBefore
			) {
				return false;
			}
			set(
				{
					document: next,
					selectedLayerIds: nextSelectedLayerIds,
					future: [],
				},
				false,
				"editor/replaceLastDocument",
			);
			return true;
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

		tidySelectedLayers: (
			options: TidyOptions,
			boxOf: (layer: Layer) => Box,
		) => {
			const { selectedLayerIds } = get();
			setDocument("editor/tidySelectedLayers", (document) =>
				tidyLayers(document, selectedLayerIds, options, boxOf),
			);
		},

		fitCanvasToContent: (padding: number, boxOf: (layer: Layer) => Box) => {
			setDocument("editor/fitCanvasToContent", (document) =>
				fitCanvasToLayers(document, padding, boxOf),
			);
		},

		restyleSelectedLayers: (
			patch: LayerRestyle,
			boxOf: (layer: Layer) => Box,
		) => {
			const { selectedLayerIds } = get();
			setDocument("editor/restyleSelectedLayers", (document) =>
				restyleLayers(document, selectedLayerIds, patch, boxOf),
			);
		},

		pasteLayerStyle: (
			style: CopiedLayerStyle,
			boxOf: (layer: Layer) => Box,
		) => {
			const { selectedLayerIds } = get();
			if (selectedLayerIds.length === 0) return;
			setDocument("editor/pasteLayerStyle", (document) =>
				applyCopiedLayerStyle(document, selectedLayerIds, style, boxOf),
			);
		},

		transformSelectedLayers: (
			change: GroupTransformChange,
			boxOf: (layer: Layer) => Box,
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

		// Not an edit of its own: it's no undo step, and an open tool's session
		// doesn't take it for one.
		followRemeasuredLayers: (
			measured: ReadonlyMap<Layer, Box>,
			boxOf: (layer: Layer) => Box,
		) => {
			const { document, toolSession } = get();
			if (!document) return;
			const next = followRemeasuredLayers(document, measured, boxOf);
			if (next === document) return;
			const moved = (held: EditorDocument) => (held === document ? next : held);
			set(
				{
					document: next,
					toolSession: toolSession && {
						...toolSession,
						document: moved(toolSession.document),
						opened: moved(toolSession.opened),
					},
				},
				false,
				"editor/followRemeasuredLayers",
			);
		},

		// A session that keeps its steps takes the fill as one more. One that ends as
		// a single step, or cancels, would swallow or drop it.
		applyBackgroundFill: (
			id: string,
			fill: ImageFill,
			mask: string | null | undefined,
		) => {
			const { document, past, future, toolSession } = get();
			if (!document) return;
			if (toolSession?.steps !== "one") {
				setDocument("editor/applyBackgroundFill", (current) =>
					addFill(current, id, fill, mask),
				);
				return;
			}
			set(
				editBeforeSession(
					{ document, past, future },
					toolSession,
					// A preview's mask is the selection being made.
					(held, previewed) =>
						addFill(held, id, fill, previewed ? undefined : mask),
				),
				false,
				"editor/applyBackgroundFill",
			);
		},

		updateSelectedText: (
			patch: TextLayerEdit,
			boxOf: (layer: Layer) => Box,
		) => {
			const selected = selectSelectedTextLayer(get());
			if (selected) updateTextLayer(selected.id, patch, boxOf);
		},

		nudgeLayer: (
			id: string,
			dx: number,
			dy: number,
			boxOf: (layer: Layer) => Box,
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
			boxOf: (layer: Layer) => Box,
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
	undos: 0,
	toolSession: null,
	actions: createEditorActions(set, get),
});
