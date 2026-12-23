/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "@jest/globals";
import type { ProjectSummary } from "@/projects/projectFile";
import {
	allShownSelected,
	deleteConfirmation,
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

describe("deleteConfirmation", () => {
	const saved = (id: string, template = false): ProjectSummary => ({
		status: "ready",
		id,
		createdAt: 0,
		updatedAt: 0,
		width: 100,
		height: 100,
		thumbnail: null,
		label: id,
		kind: "Canvas",
		layerCount: 1,
		thumbnailOutdated: false,
		...(template && { template: true }),
	});
	const library: ProjectSummary[] = [
		saved("a"),
		saved("b"),
		saved("t", true),
		saved("u", true),
		{ status: "unavailable", id: "x" },
	];
	const ask = (...ids: string[]) => deleteConfirmation(ids, library);

	it("names one project, and one template as a template", () => {
		assert.deepEqual(ask("a"), {
			title: "Delete project?",
			message: "Photos and edits in this project will be deleted.",
		});
		assert.deepEqual(ask("t"), {
			title: "Delete template?",
			message: "Photos and edits in this template will be deleted.",
		});
		assert.equal(ask("x").title, "Delete project?");
	});

	it("says how many of several are templates", () => {
		assert.deepEqual(ask("a", "b"), {
			title: "Delete 2 projects?",
			message: "Photos and edits in these projects will be deleted.",
		});
		assert.deepEqual(ask("a", "t", "x"), {
			title: "Delete 3 projects?",
			message:
				"Photos and edits in these projects will be deleted. 1 of them is a template.",
		});
		assert.deepEqual(ask("a", "t", "u"), {
			title: "Delete 3 projects?",
			message:
				"Photos and edits in these projects will be deleted. 2 of them are templates.",
		});
	});

	it("calls a selection of only templates templates", () => {
		assert.deepEqual(ask("t", "u"), {
			title: "Delete 2 templates?",
			message: "Photos and edits in these templates will be deleted.",
		});
	});
});
