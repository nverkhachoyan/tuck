/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { dragRow, moveItem } from "../reorderStack";

describe("moveItem", () => {
	test("moves an item down or up, leaving the input alone", () => {
		const items = ["a", "b", "c", "d"];
		assert.deepEqual(moveItem(items, 0, 2), ["b", "c", "a", "d"]);
		assert.deepEqual(moveItem(items, 3, 1), ["a", "d", "b", "c"]);
		assert.deepEqual(items, ["a", "b", "c", "d"]);
	});
});

describe("dragRow", () => {
	const equal = [50, 50, 50, 50];

	test("follows the drag and drops into the nearest slot", () => {
		assert.deepEqual(dragRow(equal, 1, 20), { top: 70, slot: 1 });
		assert.deepEqual(dragRow(equal, 1, 30), { top: 80, slot: 2 });
		assert.deepEqual(dragRow(equal, 2, -80), { top: 20, slot: 0 });
	});

	test("stays within the list", () => {
		assert.deepEqual(dragRow(equal, 0, -40), { top: 0, slot: 0 });
		assert.deepEqual(dragRow(equal, 2, 500), { top: 150, slot: 3 });
	});

	test("passes a taller block halfway along it", () => {
		const heights = [50, 200, 50];
		assert.deepEqual(dragRow(heights, 0, 99), { top: 99, slot: 0 });
		assert.deepEqual(dragRow(heights, 0, 101), { top: 101, slot: 1 });
		assert.deepEqual(dragRow(heights, 0, 226), { top: 226, slot: 2 });
		assert.deepEqual(dragRow(heights, 2, -99), { top: 151, slot: 2 });
		assert.deepEqual(dragRow(heights, 2, -101), { top: 149, slot: 1 });
	});

	test("drags a taller block past single rows", () => {
		const heights = [50, 200, 50, 50];
		assert.deepEqual(dragRow(heights, 1, 24), { top: 74, slot: 1 });
		assert.deepEqual(dragRow(heights, 1, 26), { top: 76, slot: 2 });
		assert.deepEqual(dragRow(heights, 1, 500), { top: 150, slot: 3 });
		assert.deepEqual(dragRow(heights, 1, -26), { top: 24, slot: 0 });
	});
});
