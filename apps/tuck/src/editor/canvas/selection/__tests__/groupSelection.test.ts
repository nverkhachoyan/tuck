/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	groupAt,
	groupSelectedIds,
	idsToToggle,
	isInSelectedGroup,
} from "../groupSelection";

const logo = { ids: ["circle", "star", "name"] };
const footer = { ids: ["line", "date"] };
const singleWithCover = {
	ids: ["photo", "cover"],
	selectedIds: ["photo"],
};
const multiWithCover = {
	ids: ["card", "caption", "blur"],
	selectedIds: ["card", "caption"],
};
const groups = [logo, footer, singleWithCover, multiWithCover];

describe("groupSelectedIds", () => {
	test("defaults to ids and uses selectedIds when set", () => {
		assert.deepEqual(groupSelectedIds(logo), logo.ids);
		assert.deepEqual(groupSelectedIds(singleWithCover), ["photo"]);
		assert.deepEqual(groupSelectedIds(multiWithCover), ["card", "caption"]);
	});
});

describe("groupAt", () => {
	test("is the layer's group, from outside it or when the whole group is selected", () => {
		assert.equal(groupAt(groups, "star", []), logo);
		assert.equal(groupAt(groups, "star", ["other"]), logo);
		assert.equal(groupAt(groups, "date", logo.ids), footer);
		// Single-tapping a member of an already-selected group keeps the whole group selected.
		assert.equal(groupAt(groups, "star", logo.ids), logo);
		assert.equal(groupAt(groups, "photo", []), singleWithCover);
		assert.equal(groupAt(groups, "photo", ["photo"]), singleWithCover);
		assert.equal(groupAt(groups, "card", []), multiWithCover);
		assert.equal(groupAt(groups, "card", ["card", "caption"]), multiWithCover);
	});

	test("is the layer alone once drilled into a strict subset of its group", () => {
		assert.equal(groupAt(groups, "star", ["star"]), null);
		assert.equal(groupAt(groups, "name", ["star"]), null);
		assert.equal(groupAt(groups, "caption", ["card"]), null);
	});

	test("is the group again when more than it is selected", () => {
		assert.equal(groupAt(groups, "star", [...logo.ids, "other"]), logo);
	});

	test("is the layer alone in no group or for a locked member id", () => {
		assert.equal(groupAt(groups, "other", []), null);
		assert.equal(groupAt(groups, "cover", []), null);
	});
});

describe("isInSelectedGroup", () => {
	test("is true only when the member's entire group is currently selected", () => {
		assert.equal(isInSelectedGroup(groups, "star", logo.ids), true);
		assert.equal(isInSelectedGroup(groups, "name", logo.ids), true);
		assert.equal(isInSelectedGroup(groups, "star", []), false);
		assert.equal(isInSelectedGroup(groups, "star", ["star"]), false);
		assert.equal(
			isInSelectedGroup(groups, "star", [...logo.ids, "other"]),
			false,
		);
		assert.equal(isInSelectedGroup(groups, "other", ["other"]), false);
		// A group with only one unlocked member cannot drill down further.
		assert.equal(isInSelectedGroup(groups, "photo", ["photo"]), false);
		assert.equal(isInSelectedGroup(groups, "card", ["card", "caption"]), true);
		assert.equal(isInSelectedGroup(groups, "card", ["card"]), false);
	});
});

describe("idsToToggle", () => {
	test("is the whole group from outside it, or with all of it selected", () => {
		assert.deepEqual(idsToToggle(groups, "line", []), footer.ids);
		assert.deepEqual(idsToToggle(groups, "line", logo.ids), footer.ids);
		assert.deepEqual(idsToToggle(groups, "line", footer.ids), footer.ids);
		assert.deepEqual(idsToToggle(groups, "photo", []), ["photo"]);
		assert.deepEqual(idsToToggle(groups, "card", []), ["card", "caption"]);
	});

	test("is the layer alone with only some of its group selected", () => {
		assert.deepEqual(idsToToggle(groups, "name", ["star"]), ["name"]);
		assert.deepEqual(idsToToggle(groups, "star", ["star"]), ["star"]);
		assert.deepEqual(idsToToggle(groups, "caption", ["card"]), ["caption"]);
	});

	test("is the layer alone in no group", () => {
		assert.deepEqual(idsToToggle(groups, "other", logo.ids), ["other"]);
	});
});
