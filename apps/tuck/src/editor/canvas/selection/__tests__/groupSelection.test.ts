/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { groupAt, idsToToggle } from "../groupSelection.ts";

const logo = { ids: ["circle", "star", "name"] };
const footer = { ids: ["line", "date"] };
const groups = [logo, footer];

describe("groupAt", () => {
	test("is the layer's group, from outside it", () => {
		assert.equal(groupAt(groups, "star", []), logo);
		assert.equal(groupAt(groups, "star", ["photo"]), logo);
		assert.equal(groupAt(groups, "date", logo.ids), footer);
	});

	test("is the layer alone once the selection is within its group", () => {
		assert.equal(groupAt(groups, "star", logo.ids), null);
		assert.equal(groupAt(groups, "star", ["star"]), null);
		assert.equal(groupAt(groups, "name", ["star"]), null);
	});

	test("is the group again when more than it is selected", () => {
		assert.equal(groupAt(groups, "star", [...logo.ids, "photo"]), logo);
	});

	test("is the layer alone in no group", () => {
		assert.equal(groupAt(groups, "photo", []), null);
	});
});

describe("idsToToggle", () => {
	test("is the whole group from outside it, or with all of it selected", () => {
		assert.deepEqual(idsToToggle(groups, "line", []), footer.ids);
		assert.deepEqual(idsToToggle(groups, "line", logo.ids), footer.ids);
		assert.deepEqual(idsToToggle(groups, "line", footer.ids), footer.ids);
	});

	test("is the layer alone with only some of its group selected", () => {
		assert.deepEqual(idsToToggle(groups, "name", ["star"]), ["name"]);
		assert.deepEqual(idsToToggle(groups, "star", ["star"]), ["star"]);
	});

	test("is the layer alone in no group", () => {
		assert.deepEqual(idsToToggle(groups, "photo", logo.ids), ["photo"]);
	});
});
