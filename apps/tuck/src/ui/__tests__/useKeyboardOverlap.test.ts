/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { scrollOffsetForField } from "../useKeyboardOverlap";

describe("scrollOffsetForField", () => {
	test("returns null when the field is already clear of both edges", () => {
		assert.equal(
			scrollOffsetForField({
				scrollY: 120,
				viewportTop: 100,
				viewportHeight: 300,
				fieldTop: 200,
				fieldHeight: 30,
			}),
			null,
		);
	});

	test("scrolls down when shrinking the viewport clips the focused field below", () => {
		// Viewport runs y=12..387 (visible bottom 371 with 16 pt padding);
		// field sits at y=422..452 -> delta +81.
		assert.equal(
			scrollOffsetForField({
				scrollY: 480,
				viewportTop: 12,
				viewportHeight: 375,
				fieldTop: 422,
				fieldHeight: 30,
			}),
			561,
		);
	});

	test("scrolls up when the focused field sits above the visible band", () => {
		assert.equal(
			scrollOffsetForField({
				scrollY: 200,
				viewportTop: 100,
				viewportHeight: 300,
				fieldTop: 90,
				fieldHeight: 30,
			}),
			174,
		);
	});

	test("clamps upward scrolls to 0", () => {
		assert.equal(
			scrollOffsetForField({
				scrollY: 10,
				viewportTop: 100,
				viewportHeight: 300,
				fieldTop: 80,
				fieldHeight: 30,
			}),
			0,
		);
	});

	test("caps padding when the viewport is barely taller than the field", () => {
		// viewportHeight=44, fieldHeight=36 -> effectivePadding=4 (band 104..140).
		assert.equal(
			scrollOffsetForField({
				scrollY: 50,
				viewportTop: 100,
				viewportHeight: 44,
				fieldTop: 104,
				fieldHeight: 36,
			}),
			null,
		);
		assert.equal(
			scrollOffsetForField({
				scrollY: 50,
				viewportTop: 100,
				viewportHeight: 44,
				fieldTop: 120,
				fieldHeight: 36,
			}),
			66,
		);
	});

	test("returns null before the scroll view has height", () => {
		assert.equal(
			scrollOffsetForField({
				scrollY: 0,
				viewportTop: 0,
				viewportHeight: 0,
				fieldTop: 100,
				fieldHeight: 30,
			}),
			null,
		);
	});
});
