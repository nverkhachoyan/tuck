import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	phoneBottomOverlayLayout,
	WIDE_OVERLAY_ROW_MIN_WIDTH,
} from "../phoneBottomOverlays";

describe("phoneBottomOverlayLayout", () => {
	test("places Fit and Original at opposite ends when no selection strip is shown", () => {
		assert.deepEqual(
			phoneBottomOverlayLayout({
				availableWidth: 351,
				hasSelectionBar: false,
				hasFit: true,
				hasOriginal: true,
			}),
			{ fitPlacement: "inline", rowMode: "ends" },
		);
		assert.deepEqual(
			phoneBottomOverlayLayout({
				availableWidth: 351,
				hasSelectionBar: false,
				hasFit: false,
				hasOriginal: true,
			}),
			{ fitPlacement: "none", rowMode: "ends" },
		);
	});

	test("splits selection strip and Original cleanly on 375 pt phones and stacks Fit above", () => {
		assert.deepEqual(
			phoneBottomOverlayLayout({
				availableWidth: 351,
				hasSelectionBar: true,
				hasFit: false,
				hasOriginal: true,
			}),
			{ fitPlacement: "none", rowMode: "split" },
		);
		assert.deepEqual(
			phoneBottomOverlayLayout({
				availableWidth: 351,
				hasSelectionBar: true,
				hasFit: true,
				hasOriginal: true,
			}),
			{ fitPlacement: "above", rowMode: "split" },
		);
	});

	test("centers the selection strip on narrow phones when Original is absent", () => {
		assert.deepEqual(
			phoneBottomOverlayLayout({
				availableWidth: 351,
				hasSelectionBar: true,
				hasFit: false,
				hasOriginal: false,
			}),
			{ fitPlacement: "none", rowMode: "centered" },
		);
		assert.deepEqual(
			phoneBottomOverlayLayout({
				availableWidth: 351,
				hasSelectionBar: true,
				hasFit: true,
				hasOriginal: false,
			}),
			{ fitPlacement: "above", rowMode: "centered" },
		);
	});

	test("uses a single centered 3-slot row on wider tablets and sidebar widths", () => {
		assert.deepEqual(
			phoneBottomOverlayLayout({
				availableWidth: WIDE_OVERLAY_ROW_MIN_WIDTH,
				hasSelectionBar: true,
				hasFit: true,
				hasOriginal: true,
			}),
			{ fitPlacement: "inline", rowMode: "three-slot" },
		);
		assert.deepEqual(
			phoneBottomOverlayLayout({
				availableWidth: 584,
				hasSelectionBar: true,
				hasFit: false,
				hasOriginal: true,
			}),
			{ fitPlacement: "none", rowMode: "three-slot" },
		);
	});
});
