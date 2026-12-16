/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { isOwnTool, TOOLS } from "../toolList.ts";

describe("isOwnTool", () => {
	test("recognizes the editor's own entries", () => {
		for (const id of Object.keys(TOOLS)) {
			assert.equal(isOwnTool(id), true);
		}
	});

	test("rejects tool ids and unknown names", () => {
		for (const id of ["pen", "crop", "select", "", "unknown"]) {
			assert.equal(isOwnTool(id), false);
		}
	});
});
