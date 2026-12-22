/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createDocumentFromImage } from "../../../document/document";
import { createDrawingLayer } from "../../../layers/drawing/drawing";
import { createLoupeLayer } from "../../../layers/loupe/loupe";
import { createShapeLayer } from "../../../layers/shape/shape";
import { createSpotlightLayer } from "../../../layers/spotlight/spotlight";
import { createTextLayer } from "../../../layers/text/text";
import {
	dragRow,
	layerIndexForSlot,
	moveItem,
	rowActionVisibility,
} from "../LayerRow";
import { layerLabel } from "../LayerThumbnail";

describe("rowActionVisibility", () => {
	const base = {
		revealOnHover: false,
		compact: true,
		selected: false,
		hovered: false,
		focused: false,
		hidden: false,
		locked: false,
	};

	test("keeps Eye and Lock subtly accessible on unselected touch inspector rows while Delete holds its room until selection", () => {
		assert.deepEqual(rowActionVisibility(base), {
			eye: "subtle",
			lock: "subtle",
			delete: "reserved",
		});
		assert.deepEqual(rowActionVisibility({ ...base, hidden: true }), {
			eye: "shown",
			lock: "subtle",
			delete: "reserved",
		});
		assert.deepEqual(rowActionVisibility({ ...base, locked: true }), {
			eye: "subtle",
			lock: "shown",
			delete: "reserved",
		});
		assert.deepEqual(rowActionVisibility({ ...base, selected: true }), {
			eye: "shown",
			lock: "shown",
			delete: "shown",
		});
	});

	test("preserves phone bottom-sheet full visibility when not compact", () => {
		assert.deepEqual(rowActionVisibility({ ...base, compact: false }), {
			eye: "shown",
			lock: "shown",
			delete: "shown",
		});
	});

	const combinations = [
		{ hidden: false, locked: false, rest: ["quiet", "quiet", "quiet"] },
		{ hidden: true, locked: false, rest: ["shown", "reserved", "reserved"] },
		{ hidden: false, locked: true, rest: ["quiet", "shown", "reserved"] },
		{ hidden: true, locked: true, rest: ["shown", "shown", "reserved"] },
	] as const;

	for (const { hidden, locked, rest } of combinations) {
		const name = `hidden: ${hidden}, locked: ${locked}`;
		const desktop = { ...base, revealOnHover: true, hidden, locked };

		test(`keeps room at rest right of a shown button, ${name}`, () => {
			const [eye, lock, remove] = rest;
			assert.deepEqual(rowActionVisibility(desktop), {
				eye,
				lock,
				delete: remove,
			});
		});

		test(`shows every button under a mouse or focus, ${name}`, () => {
			const all = { eye: "shown", lock: "shown", delete: "shown" };
			assert.deepEqual(rowActionVisibility({ ...desktop, hovered: true }), all);
			assert.deepEqual(rowActionVisibility({ ...desktop, focused: true }), all);
		});

		test(`keeps every touch button in its place, ${name}`, () => {
			const touch = { ...base, hidden, locked };
			const all = { eye: "shown", lock: "shown", delete: "shown" };
			assert.deepEqual(rowActionVisibility(touch), {
				eye: hidden ? "shown" : "subtle",
				lock: locked ? "shown" : "subtle",
				delete: "reserved",
			});
			assert.deepEqual(rowActionVisibility({ ...touch, focused: true }), all);
			assert.deepEqual(rowActionVisibility({ ...touch, compact: false }), all);
		});
	}
});

describe("moveItem", () => {
	test("moves an item down or up, leaving the input alone", () => {
		const items = ["a", "b", "c", "d"];
		assert.deepEqual(moveItem(items, 0, 2), ["b", "c", "a", "d"]);
		assert.deepEqual(moveItem(items, 3, 1), ["a", "d", "b", "c"]);
		assert.deepEqual(items, ["a", "b", "c", "d"]);
	});
});

describe("dragRow", () => {
	test("follows the drag and drops into the nearest slot", () => {
		assert.deepEqual(dragRow(1, 20, 50, 4), { top: 70, slot: 1 });
		assert.deepEqual(dragRow(1, 30, 50, 4), { top: 80, slot: 2 });
		assert.deepEqual(dragRow(2, -80, 50, 4), { top: 20, slot: 0 });
	});

	test("stays within the list", () => {
		assert.deepEqual(dragRow(0, -40, 50, 4), { top: 0, slot: 0 });
		assert.deepEqual(dragRow(2, 500, 50, 4), { top: 150, slot: 3 });
	});
});

describe("layerIndexForSlot", () => {
	test("maps the top row to the last layer and the bottom row to the first", () => {
		// Three layers: slots 0..2 are layers 2..0.
		assert.equal(layerIndexForSlot(0, 3), 2);
		assert.equal(layerIndexForSlot(2, 3), 0);
	});
});

describe("layerLabel", () => {
	test("returns custom layer.name when set and falls back to derived label", () => {
		const doc = createDocumentFromImage("file:///photo.jpg", 800, 600, true);
		const photo = doc.layers[0];
		const text = createTextLayer(doc, "Hello\nworld");
		const shape = createShapeLayer(
			"callout",
			{ x: 100, y: 100, rotation: 0, width: 120, height: 80 },
			{ color: "#FF3B30", strokeWidth: 6 },
		);
		const draw = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 8,
			points: [0, 0, 20, 20],
		});
		const spotlight = createSpotlightLayer({
			x: 0,
			y: 0,
			width: 100,
			height: 100,
		});
		const loupe = createLoupeLayer({ x: 0, y: 0, width: 100, height: 100 });

		assert.equal(layerLabel(photo), "Photo");
		assert.equal(
			layerLabel({ ...photo, name: "Hero backdrop" }),
			"Hero backdrop",
		);
		assert.equal(layerLabel(text), "Hello world");
		assert.equal(layerLabel({ ...text, name: "Headline" }), "Headline");
		assert.equal(layerLabel(shape), "Callout");
		assert.equal(layerLabel({ ...shape, name: "Note bubble" }), "Note bubble");
		assert.equal(layerLabel({ ...draw, name: "Signature" }), "Signature");
		assert.equal(layerLabel(spotlight), "Spotlight");
		assert.equal(layerLabel(loupe), "Loupe");
		// Whitespace-only custom name safely falls back to derived label.
		assert.equal(layerLabel({ ...shape, name: "   " }), "Callout");
	});
});
