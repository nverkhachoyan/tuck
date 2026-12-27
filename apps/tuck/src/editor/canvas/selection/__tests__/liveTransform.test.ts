/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import {
	createBlankDocument,
	type EditorDocument,
	findLayer,
} from "../../../document/document";
import { createImageLayer } from "../../../layers/image/image";
import { type Layer, transformLayerAbout } from "../../../layers/layer";
import {
	resizeBox,
	transformLayer,
	transformLayers,
} from "../../../layers/layerEdits";
import {
	createRedactionBox,
	createRedactionStrokes,
	effectSize,
	type RedactionEffect,
	type RedactionLayer,
} from "../../../layers/redaction/redaction";
import { carryGroupChange } from "../carryDrag";
import type { GroupFrame } from "../groupSelection";
import { layerBounds } from "../layerBounds";
import { effectFloorOf, redactionCovers, resizeMode } from "../layerTargets";
import {
	holdGroup,
	holdLayer,
	type LiveTransform,
	liveDragChange,
	liveEffectSizeOf,
	noteCommitted,
	readDragStart,
	readLiveTransform,
	useLiveTransform,
} from "../liveTransform";

const box = (effect: RedactionEffect) =>
	createRedactionBox({ x: 0, y: 0, width: 100, height: 60 }, effect);
const shapes: Record<
	RedactionLayer["shape"],
	(effect: RedactionEffect) => RedactionLayer
> = {
	box,
	strokes: (effect) =>
		createRedactionStrokes(
			{ type: "pen", width: 60, points: [0, 0, 100, 0] },
			effect,
		),
	mask: (effect) => ({ ...box(effect), shape: "mask", mask: "mask.png" }),
};

function frameOf(layers: readonly Layer[]): GroupFrame {
	return {
		ids: layers.map(({ id }) => id),
		members: layers.map((layer) => ({
			transform: layer.transform,
			box: layerBounds(layer),
			resizeMode: resizeMode(layer),
			effect: layer.type === "redaction" ? layer.effect : undefined,
		})),
		state: {
			transform: { x: 50, y: 30, scaleX: 1, scaleY: 1, rotation: 0 },
			box: { halfWidth: 50, halfHeight: 30 },
			resizeMode: "none",
		},
	};
}

function scaleTo(live: LiveTransform, scale: number) {
	live.scaleX.value = scale;
	live.scaleY.value = scale;
}

// What the document is sent for a drag to `end`.
function dragTo(
	live: LiveTransform,
	end: number,
	from: GroupFrame,
	now: readonly Layer[],
) {
	live.dragFrom.value = readDragStart(live);
	scaleTo(live, end);
	const { change, before } = liveDragChange(live);
	return carryGroupChange(
		change,
		from.members[0],
		before,
		frameOf(now).members[0],
	);
}

describe("liveEffectSizeOf", () => {
	const cases = (["box", "strokes", "mask"] as const).flatMap((shape) =>
		(
			[
				{ type: "blur", radius: 8 },
				{ type: "pixelate", size: 20 },
			] as const
		).flatMap((effect) =>
			// Where each drag ends, measured from before the first.
			[[4], [0.5], [4, 2], [2, 4, 1, 2], [0.5, 1]].map(
				(ends) => [shape, effect, ends] as const,
			),
		),
	);

	test.each(cases)(
		"is what a %s with %j is saved with after drags to %j, none drawn yet",
		async (shape, effect, ends) => {
			const start = shapes[shape](effect);
			const { result } = await renderHook(() => useLiveTransform());
			const live = result.current;
			const before = frameOf([start]);
			holdGroup(live, before);
			let saved: Layer = start;
			for (const end of ends) {
				const change = dragTo(live, end, before, [saved]);
				const shown = liveEffectSizeOf(live, start.id, start.effect);
				saved = transformLayerAbout(saved, change);
				noteCommitted(live);
				assert.ok(saved.type === "redaction");
				assert.ok(Math.abs(shown - effectSize(saved.effect)) < 1e-9);
				assert.equal(liveEffectSizeOf(live, start.id, start.effect), shown);
			}
			assert.ok(saved.type === "redaction");
			holdGroup(live, frameOf([saved]));
			assert.equal(
				liveEffectSizeOf(live, start.id, start.effect),
				effectSize(saved.effect),
			);
		},
	);

	test("stays as it is for a redaction resized alone without a floor", async () => {
		const layer = shapes.strokes({ type: "blur", radius: 8 });
		const { result } = await renderHook(() => useLiveTransform());
		const [state] = frameOf([layer]).members;
		holdLayer(result.current, layer.id, state);
		scaleTo(result.current, 4);
		assert.equal(liveEffectSizeOf(result.current, layer.id, layer.effect), 8);
	});

	test.each<[string, RedactionEffect]>([
		["blur", { type: "blur", radius: 16 }],
		["pixelate", { type: "pixelate", size: 35 }],
	])(
		"matches committed %s size across single-box drags and shrinks",
		async (_, startEffect) => {
			const canvas = { width: 1600, height: 1000 };
			const start = createRedactionBox(
				{ x: 400, y: 490, width: 200, height: 20 },
				startEffect,
			);
			const { result } = await renderHook(() => useLiveTransform());
			const live = result.current;
			holdLayer(live, start.id, {
				transform: start.transform,
				box: layerBounds(start),
				resizeMode: "box",
				effectFloor: effectFloorOf(start, canvas),
			});
			let saved: EditorDocument = {
				...createBlankDocument(canvas.width, canvas.height, "#ffffff"),
				layers: [start],
			};
			for (const height of [150, 40, 220]) {
				live.halfWidth.value = 200;
				live.halfHeight.value = height / 2;
				const shown = liveEffectSizeOf(live, start.id, start.effect);
				saved = resizeBox(
					saved,
					start.id,
					start.transform,
					400,
					height,
					layerBounds,
				);
				noteCommitted(live);
				const current = findLayer(saved, start.id);
				assert.ok(current?.type === "redaction");
				assert.equal(shown, effectSize(current.effect));
				assert.equal(liveEffectSizeOf(live, start.id, start.effect), shown);
			}
		},
	);

	test.each<[string, RedactionEffect]>([
		["blur", { type: "blur", radius: 16 }],
		["pixelate", { type: "pixelate", size: 35 }],
	])(
		"matches committed %s size for a brushed redaction scaled alone and in a group",
		async (_, startEffect) => {
			const canvas = { width: 1600, height: 1000 };
			const start = createRedactionStrokes(
				{ type: "pen", width: 20, points: [450, 500, 550, 500] },
				startEffect,
			);
			const { result } = await renderHook(() => useLiveTransform());
			const live = result.current;
			holdLayer(live, start.id, {
				transform: start.transform,
				box: layerBounds(start),
				resizeMode: "none",
				effectFloor: effectFloorOf(start, canvas),
			});
			let saved: EditorDocument = {
				...createBlankDocument(canvas.width, canvas.height, "#ffffff"),
				layers: [start],
			};
			for (const scale of [4, 2, 6]) {
				scaleTo(live, scale);
				const shown = liveEffectSizeOf(live, start.id, start.effect);
				saved = transformLayer(
					saved,
					start.id,
					readLiveTransform(live),
					layerBounds,
				);
				noteCommitted(live);
				const current = findLayer(saved, start.id);
				assert.ok(current?.type === "redaction");
				assert.equal(shown, effectSize(current.effect));
			}

			// Group resize of an old saved redaction with a floor.
			const oldBox = createRedactionBox(
				{ x: 400, y: 460, width: 300, height: 80 },
				startEffect,
			);
			const group: GroupFrame = {
				...frameOf([oldBox]),
				members: [
					{
						...frameOf([oldBox]).members[0],
						effectFloor: effectFloorOf(oldBox, canvas) ?? undefined,
					},
				],
			};
			holdGroup(live, group);
			let groupSaved: EditorDocument = {
				...createBlankDocument(canvas.width, canvas.height, "#ffffff"),
				layers: [oldBox],
			};
			for (const end of [2, 1, 3]) {
				const now = findLayer(groupSaved, oldBox.id) as Layer;
				const change = dragTo(live, end, group, [now]);
				const shown = liveEffectSizeOf(live, oldBox.id, oldBox.effect);
				groupSaved = transformLayers(
					groupSaved,
					[oldBox.id],
					change,
					layerBounds,
				);
				noteCommitted(live);
				const current = findLayer(groupSaved, oldBox.id);
				assert.ok(current?.type === "redaction");
				assert.ok(Math.abs(shown - effectSize(current.effect)) < 1e-9);
			}
		},
	);
});

describe("liveEffectSizeOf for a redaction over what's dragged", () => {
	const blank = createBlankDocument(1000, 1000, "#ffffff");
	// 100 × 100 in the middle of the canvas.
	const photoAt = (id: string): Layer => ({
		...createImageLayer(blank, "file:///p.png", 400, 400, true),
		id,
		transform: { x: 500, y: 500, scaleX: 0.25, scaleY: 0.25, rotation: 0 },
	});
	const photo = photoAt("photo");
	const near = createRedactionBox(
		{ x: 450, y: 450, width: 100, height: 100 },
		{ type: "blur", radius: 8 },
	);
	// Under it only once the photo has grown.
	const far = createRedactionBox(
		{ x: 560, y: 450, width: 100, height: 100 },
		{ type: "pixelate", size: 20 },
	);
	const documentOf = (...layers: Layer[]): EditorDocument => ({
		...blank,
		layers,
	});
	const redactionIn = (document: EditorDocument, id: string) => {
		const layer = findLayer(document, id);
		assert.ok(layer?.type === "redaction");
		return layer;
	};

	function hold(live: LiveTransform, document: EditorDocument) {
		holdLayer(live, photo.id, {
			transform: photo.transform,
			box: layerBounds(photo),
			resizeMode: "none",
			covers: redactionCovers(document, [photo]),
		});
	}

	test.each([[[4]], [[0.5]], [[4, 2]], [[2, 4, 1, 2]], [[0.5, 1]], [[4, 8]]])(
		"is what's saved after drags of a photo to %j, none drawn yet",
		async (ends) => {
			const start = documentOf(photo, near, far);
			const { result } = await renderHook(() => useLiveTransform());
			const live = result.current;
			hold(live, start);
			let saved = start;
			const check = () => {
				for (const { id } of [near, far]) {
					const resting = redactionIn(start, id).effect;
					assert.equal(
						liveEffectSizeOf(live, id, resting),
						effectSize(redactionIn(saved, id).effect),
					);
				}
			};
			for (const end of ends) {
				scaleTo(live, 0.25 * end);
				const shown = [near, far].map((layer) =>
					liveEffectSizeOf(live, layer.id, layer.effect),
				);
				saved = transformLayer(
					saved,
					photo.id,
					readLiveTransform(live),
					layerBounds,
				);
				noteCommitted(live);
				assert.deepEqual(
					shown,
					[near, far].map(({ id }) =>
						effectSize(redactionIn(saved, id).effect),
					),
				);
				check();
			}
			// Drawn: the next sync writes the document's redactions.
			hold(live, saved);
			assert.equal(
				liveEffectSizeOf(live, near.id, near.effect),
				effectSize(redactionIn(saved, near.id).effect),
			);
		},
	);

	test("shows the start strength again as a drag shrinks back", async () => {
		const { result } = await renderHook(() => useLiveTransform());
		const live = result.current;
		hold(live, documentOf(photo, near));
		for (const [scale, size] of [
			[1, 32],
			[0.5, 16],
			[0.125, 8],
		]) {
			scaleTo(live, scale);
			assert.equal(liveEffectSizeOf(live, near.id, near.effect), size);
		}
	});

	test("follows the axis that's stretched most", async () => {
		const { result } = await renderHook(() => useLiveTransform());
		const live = result.current;
		hold(live, documentOf(photo, near));
		live.scaleX.value = 0.75;
		assert.equal(liveEffectSizeOf(live, near.id, near.effect), 24);
	});

	test.each([
		["left out of it", [near]],
		["locked in it", [{ ...near, locked: true }]],
	])("is what's saved for a group with the redaction %s", async (_, rest) => {
		const other = photoAt("other");
		const start = documentOf(photo, other, ...rest);
		const members = [photo, other];
		const { result } = await renderHook(() => useLiveTransform());
		const live = result.current;
		const frame = frameOf(members);
		holdGroup(live, {
			...frame,
			state: { ...frame.state, covers: redactionCovers(start, members) },
		});
		let saved = start;
		for (const end of [4, 8, 2]) {
			const now = frame.ids.map((id) => findLayer(saved, id) as Layer);
			const change = dragTo(live, end, frame, now);
			const shown = liveEffectSizeOf(live, near.id, near.effect);
			saved = transformLayers(saved, [...frame.ids], change, layerBounds);
			noteCommitted(live);
			const size = effectSize(redactionIn(saved, near.id).effect);
			assert.ok(Math.abs(shown - size) < 1e-9);
			assert.equal(liveEffectSizeOf(live, near.id, near.effect), shown);
		}
	});
});
