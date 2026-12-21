/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createBlankDocument } from "../../document/document";
import { type BoxShape, createShapeLayer } from "../../layers/shape/shape";
import {
	emptySlotAtPoint,
	isSlotHintVisible,
	MIN_SLOT_HINT_PX,
} from "../PhotoSlotHints";

const STYLE = { color: "#18191A", strokeWidth: 4, photoSlot: true } as const;

function makeSlot(
	x: number,
	y: number,
	width: number,
	height: number,
	rotation = 0,
): BoxShape {
	return createShapeLayer(
		"rectangle",
		{ x, y, width, height, rotation },
		STYLE,
	) as BoxShape;
}

describe("PhotoSlotHints helpers", () => {
	test("hides hints when either side renders below 48 pt on screen", () => {
		const slot = makeSlot(200, 200, 200, 100);
		assert.equal(isSlotHintVisible(slot, MIN_SLOT_HINT_PX / 100), true);
		assert.equal(isSlotHintVisible(slot, (MIN_SLOT_HINT_PX - 1) / 100), false);
		assert.equal(isSlotHintVisible(slot, 0), false);

		const scaled: BoxShape = {
			...slot,
			transform: { ...slot.transform, scaleX: 0.5, scaleY: 0.5 },
		};
		assert.equal(isSlotHintVisible(scaled, MIN_SLOT_HINT_PX / 50), true);
		assert.equal(isSlotHintVisible(scaled, (MIN_SLOT_HINT_PX - 1) / 50), false);
	});

	test("emptySlotAtPoint finds the topmost visible unlocked slot including rotated slots", () => {
		const bottom = { ...makeSlot(200, 200, 200, 120), id: "bottom" };
		const top = { ...makeSlot(240, 200, 160, 100), id: "top" };
		const hidden = {
			...makeSlot(200, 200, 200, 120),
			id: "hidden",
			hidden: true,
		};
		const locked = {
			...makeSlot(200, 200, 200, 120),
			id: "locked",
			locked: true,
		};
		const plain = {
			...createShapeLayer(
				"rectangle",
				{ x: 200, y: 200, width: 200, height: 120, rotation: 0 },
				{ color: "#18191A", strokeWidth: 4 },
			),
			id: "plain",
		};
		const rotated = {
			...makeSlot(600, 200, 200, 80, Math.PI / 2),
			id: "rotated",
		};
		const document = {
			...createBlankDocument(1000, 600, null),
			layers: [bottom, top, hidden, locked, plain, rotated],
		};

		assert.equal(emptySlotAtPoint(document, { x: 240, y: 200 }), "top");
		assert.equal(emptySlotAtPoint(document, { x: 120, y: 200 }), "bottom");
		assert.equal(emptySlotAtPoint(document, { x: 50, y: 50 }), null);
		// Rotated 90deg: spans x in [560, 640], y in [100, 300].
		assert.equal(emptySlotAtPoint(document, { x: 600, y: 280 }), "rotated");
		assert.equal(emptySlotAtPoint(document, { x: 680, y: 200 }), null);
	});
});
