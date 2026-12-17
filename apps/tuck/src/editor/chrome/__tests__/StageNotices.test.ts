/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { saveErrorRight } from "../StageNotices";

describe("saveErrorRight", () => {
	test("keeps the 12-point margin when no sidebar is open", () => {
		assert.equal(saveErrorRight(), 12);
		assert.equal(saveErrorRight(0), 12);
	});

	test("uses the sidebar inset when the Layers sidebar is open", () => {
		assert.equal(saveErrorRight(364), 364);
	});
});
