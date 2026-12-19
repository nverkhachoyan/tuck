/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { type CanvasCursor, cursorForHandle } from "../canvasCursor";
import { applyDuplicateCursor } from "../useCanvasCursor";

describe("applyDuplicateCursor", () => {
	test("upgrades move cursor to copy when duplicating is active", () => {
		assert.equal(applyDuplicateCursor("move", true), "copy");
		assert.equal(applyDuplicateCursor("move", false), "move");
	});

	test("leaves handle, empty-canvas, and tool cursors unchanged while Alt is held", () => {
		const unchanged: CanvasCursor[] = [
			"default",
			"crosshair",
			"grab",
			"ew-resize",
			"nwse-resize",
			"ns-resize",
			"nesw-resize",
			"rotate",
		];
		for (const cursor of unchanged) {
			assert.equal(applyDuplicateCursor(cursor, true), cursor);
		}
		assert.equal(
			applyDuplicateCursor(cursorForHandle("top-left", 0), true),
			"nwse-resize",
		);
		assert.equal(
			applyDuplicateCursor(cursorForHandle("rotate", 0), true),
			"rotate",
		);
	});
});
