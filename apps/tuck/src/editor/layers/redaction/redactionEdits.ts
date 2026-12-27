import {
	addLayerOnTop,
	createLayerGroup,
	type EditorDocument,
	findLayer,
	replaceLayer,
	withLayers,
} from "../../document/document";
import {
	type Box,
	boxCorners,
	liesOver,
	type Rect,
	scaleGrowth,
} from "../../document/geometry";
import type { Layer } from "../layer";
import { addStroke, type MaskStroke } from "../strokes";
import {
	appendedStrokeEffect,
	createMaskedRedaction,
	createPlacedRedactionBox,
	createRedactionBox,
	createRedactionStrokes,
	effectSize,
	effectStrengthFor,
	effectsEqual,
	type RedactionBoxPlacement,
	type RedactionEffect,
	redactionFeatureSize,
	resizedEffectSize,
	strengthenedEffectSize,
	withEffectSize,
} from "./redaction";

/** A box in document space, on top. */
export function addRedactionBox(
	document: EditorDocument,
	rect: Rect,
	effect: RedactionEffect,
): EditorDocument {
	if (rect.width <= 0 || rect.height <= 0) return document;
	return addLayerOnTop(document, createRedactionBox(rect, effect));
}

/**
 * Detector proposals, on top together. Their group is metadata over the flat
 * paint order, so a large result stays one compact row without adding a
 * canvas compositing layer.
 */
export function addRedactionBoxes(
	document: EditorDocument,
	placements: readonly RedactionBoxPlacement[],
	effect:
		| RedactionEffect
		| ((placement: RedactionBoxPlacement) => RedactionEffect),
	groupName = "Find results",
): EditorDocument {
	const boxes = placements
		.filter(({ width, height }) => width > 0 && height > 0)
		.map((placement) =>
			createPlacedRedactionBox(
				placement,
				typeof effect === "function" ? effect(placement) : effect,
			),
		);
	if (boxes.length === 0) return document;
	return {
		...document,
		layers: [...document.layers, ...boxes],
		groups: [
			...(document.groups ?? []),
			createLayerGroup(
				groupName,
				boxes.map((box) => box.id),
				"find",
			),
		],
	};
}

/** Over the image it was selected on, on top. */
export function addMaskedRedaction(
	document: EditorDocument,
	imageId: string,
	mask: string,
	rect: Rect,
	effect: RedactionEffect,
): EditorDocument {
	const image = findLayer(document, imageId);
	if (image?.type !== "image" || rect.width <= 0 || rect.height <= 0) {
		return document;
	}
	return addLayerOnTop(
		document,
		createMaskedRedaction(image, mask, rect, effect),
	);
}

/**
 * A stroke joins the selected brushed redaction, or a pen starts a new one
 * with `effect` on top.
 */
export function paintRedaction(
	document: EditorDocument,
	selectedLayerId: string | null,
	stroke: MaskStroke,
	effect: RedactionEffect,
): EditorDocument {
	if (stroke.points.length < 2) return document;
	const selected = findLayer(document, selectedLayerId);
	if (
		selected?.type === "redaction" &&
		selected.shape === "strokes" &&
		!selected.locked
	) {
		const updated = addStroke(selected, stroke);
		const nextEffect = appendedStrokeEffect(
			updated.effect,
			stroke.type,
			effect,
		);
		const strengthened =
			nextEffect === updated.effect
				? updated
				: { ...updated, effect: nextEffect };
		return replaceLayer(document, selected, strengthened);
	}
	if (stroke.type !== "pen") return document;
	return addLayerOnTop(
		document,
		createRedactionStrokes({ ...stroke, type: "pen" }, effect),
	);
}

export function setRedactionEffect(
	document: EditorDocument,
	id: string,
	effect: RedactionEffect,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "redaction" || effectsEqual(target.effect, effect)) {
		return document;
	}
	return replaceLayer(document, target, { ...target, effect });
}

/**
 * `after` with each redaction as much stronger as the layers it covered in
 * `before` grew, so enlarging one without its redaction doesn't make what was
 * hidden readable. Locked and hidden redactions too.
 */
export function strengthenRedactions(
	before: EditorDocument,
	after: EditorDocument,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const next = new Map(after.layers.map((layer) => [layer.id, layer]));
	const grown = before.layers.flatMap((layer, index) => {
		const to = next.get(layer.id);
		if (layer.type === "redaction" || !to) return [];
		const growth = scaleGrowth(layer.transform, to.transform);
		return growth > 1 ? [{ layer, index, growth }] : [];
	});
	const beforeById = new Map(
		before.layers.map((layer, index) => [layer.id, { layer, index }]),
	);
	const beforeCanvas = { width: before.width, height: before.height };
	let changed = false;
	const layers = after.layers.map((layer) => {
		if (layer.type !== "redaction") return layer;
		const prior = beforeById.get(layer.id);
		const was = prior?.layer;
		if (!prior || was?.type !== "redaction") return layer;
		let size = effectSize(layer.effect);
		if (grown.length > 0) {
			const corners = boxCorners(was.transform, boxOf(was));
			const growth = Math.max(
				1,
				...grown
					.filter(
						(under) =>
							under.index < prior.index &&
							liesOver(corners, under.layer.transform, boxOf(under.layer)),
					)
					.map((under) => under.growth),
			);
			size = strengthenedEffectSize(effectSize(was.effect), size, growth);
		}
		if (was.effect.type !== "solid" && layer.effect.type === was.effect.type) {
			const wasFeature = redactionFeatureSize(was);
			const nowFeature = redactionFeatureSize(layer);
			if (nowFeature > wasFeature * (1 + 1e-9)) {
				const strength = effectStrengthFor(
					was.effect,
					beforeCanvas,
					wasFeature,
				);
				size = resizedEffectSize(
					was.effect.type,
					size,
					wasFeature,
					nowFeature,
					strength,
				);
			}
		}
		if (size === effectSize(layer.effect)) return layer;
		changed = true;
		return { ...layer, effect: withEffectSize(layer.effect, size) };
	});
	return changed ? withLayers(after, layers) : after;
}
