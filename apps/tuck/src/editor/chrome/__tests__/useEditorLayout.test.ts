/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { editorFrame } from "../useEditorLayout";

describe("editorFrame", () => {
	test("a phone keeps the dock", () => {
		assert.deepEqual(editorFrame(390), { layersBeside: false, wide: false });
	});

	test("a medium window puts the layers beside the canvas and keeps the dock", () => {
		assert.deepEqual(editorFrame(900), { layersBeside: true, wide: false });
	});

	test("a window 1024 points wide or more takes the wide layout, whatever its height", () => {
		// A 13-inch laptop's browser, an iPad Pro 13-inch in landscape, and a
		// desktop window.
		for (const width of [1024, 1280, 1376, 1470, 1680]) {
			assert.equal(editorFrame(width).wide, true, `${width}`);
		}
	});
});
