/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { type Layer, transformLayerAbout } from "../../../layers/layer";
import {
	createRedactionBox,
	createRedactionStrokes,
	effectSize,
	type RedactionEffect,
	type RedactionLayer,
} from "../../../layers/redaction/redaction";
import type { GroupFrame } from "../groupSelection";
import { layerBounds } from "../layerBounds";
import { resizeMode } from "../layerTargets";
import {
	holdGroup,
	holdLayer,
	type LiveTransform,
	liveEffectSizeOf,
	liveGroupChange,
	noteGroupCommitted,
	useLiveTransform,
} from "../liveTransform";
import { changeSince } from "../transformGestureMath";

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
				scaleTo(live, end);
				const shown = liveEffectSizeOf(live, start.id, start.effect);
				const { members } = frameOf([saved]);
				saved = transformLayerAbout(
					saved,
					changeSince(liveGroupChange(live), before.members[0], members[0]),
				);
				noteGroupCommitted(live);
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

	test("stays as it is for a redaction resized alone", async () => {
		const layer = shapes.strokes({ type: "blur", radius: 8 });
		const { result } = await renderHook(() => useLiveTransform());
		const [state] = frameOf([layer]).members;
		holdLayer(result.current, layer.id, state);
		scaleTo(result.current, 4);
		assert.equal(liveEffectSizeOf(result.current, layer.id, layer.effect), 8);
	});
});
