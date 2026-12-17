/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "@jest/globals";
import {
	allShownSelected,
	pruneSelectedProjects,
	selectProjectRange,
	toggleProjectSelection,
} from "../projectSelection";

describe("projectSelection", () => {
	const ordered = ["a", "b", "c", "d", "e"];

	it("toggles individual project ids and updates the anchor", () => {
		const first = toggleProjectSelection([], "b");
		assert.deepEqual(first, { selectedIds: ["b"], anchorId: "b" });

		const second = toggleProjectSelection(first.selectedIds, "d");
		assert.deepEqual(second, { selectedIds: ["b", "d"], anchorId: "d" });

		const removed = toggleProjectSelection(second.selectedIds, "b");
		assert.deepEqual(removed, { selectedIds: ["d"], anchorId: "b" });
	});

	it("selects contiguous ranges in either direction while keeping the anchor", () => {
		const forward = selectProjectRange(ordered, ["b"], "b", "d");
		assert.deepEqual(forward, { selectedIds: ["b", "c", "d"], anchorId: "b" });

		const backward = selectProjectRange(ordered, ["d"], "d", "b");
		assert.deepEqual(backward, {
			selectedIds: ["b", "c", "d"],
			anchorId: "d",
		});
	});

	it("supports additive range selection and falls back when anchor is missing", () => {
		const additive = selectProjectRange(ordered, ["a"], "c", "e", true);
		assert.deepEqual(additive, {
			selectedIds: ["a", "c", "d", "e"],
			anchorId: "c",
		});

		const noAnchor = selectProjectRange(ordered, [], null, "c");
		assert.deepEqual(noAnchor, { selectedIds: ["c"], anchorId: "c" });
	});

	it("prunes deleted ids and checks whether all shown items are selected", () => {
		assert.deepEqual(pruneSelectedProjects(["a", "c", "z"], ["a", "b", "c"]), [
			"a",
			"c",
		]);
		assert.equal(allShownSelected(["a", "b"], ["a", "b"]), true);
		assert.equal(allShownSelected(["a"], ["a", "b"]), false);
		assert.equal(allShownSelected([], []), false);
	});
});
