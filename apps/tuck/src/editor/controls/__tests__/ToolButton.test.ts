/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { railOverflowFades } from "../ToolButton";

describe("railOverflowFades", () => {
	test("hides both fades when everything fits or before layout", () => {
		assert.deepEqual(
			railOverflowFades({ viewportHeight: 0, contentHeight: 600, scrollY: 0 }),
			{ top: false, bottom: false },
		);
		assert.deepEqual(
			railOverflowFades({
				viewportHeight: 640,
				contentHeight: 640,
				scrollY: 0,
			}),
			{ top: false, bottom: false },
		);
	});

	test("shows bottom fade at top, both in the middle, and top fade at the bottom", () => {
		assert.deepEqual(
			railOverflowFades({
				viewportHeight: 500,
				contentHeight: 650,
				scrollY: 0,
			}),
			{ top: false, bottom: true },
		);
		assert.deepEqual(
			railOverflowFades({
				viewportHeight: 500,
				contentHeight: 650,
				scrollY: 60,
			}),
			{ top: true, bottom: true },
		);
		assert.deepEqual(
			railOverflowFades({
				viewportHeight: 500,
				contentHeight: 650,
				scrollY: 150,
			}),
			{ top: true, bottom: false },
		);
	});
});
