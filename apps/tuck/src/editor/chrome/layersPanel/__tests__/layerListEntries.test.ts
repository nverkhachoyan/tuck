/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { swatchName } from "../../../controls/ColorControls";
import {
	createBlankDocument,
	type EditorDocument,
	type LayerGroup,
} from "../../../document/document";
import {
	createDrawingLayer,
	type DrawingLayer,
	type Stroke,
} from "../../../layers/drawing/drawing";
import { type Layer, reorderLayer } from "../../../layers/layer";
import { moveLayerEntry, moveLayerInGroup } from "../../../layers/layerEdits";
import { createTextLayer } from "../../../layers/text/text";
import {
	layerListEntries,
	layerRange,
	markName,
	markTile,
} from "../layerListEntries";
import { moveItem } from "../reorderStack";

// Bottom first, as the document holds them.
const layers: Layer[] = ["a", "b", "c", "d"].map((id) => ({
	...createTextLayer({ width: 100, height: 100 }, id),
	id,
}));

const group = (id: string, layerIds: string[]): LayerGroup => ({
	id,
	name: id,
	layerIds,
});

// Each row as a layer's id, or a group's id with its layers' ids.
const rows = (groups: LayerGroup[]) =>
	layerListEntries(layers, groups).map((entry) =>
		entry.type === "layer"
			? entry.layer.id
			: [entry.group.id, entry.layers.map((layer) => layer.id)],
	);

describe("layerListEntries", () => {
	test("lists the layers top first without groups", () => {
		assert.deepEqual(rows([]), ["d", "c", "b", "a"]);
	});

	test("shows a group once, where its top layer is", () => {
		assert.deepEqual(rows([group("g", ["a", "c"])]), [
			"d",
			["g", ["c", "a"]],
			"b",
		]);
	});

	test("leaves out a layer the document no longer has", () => {
		assert.deepEqual(rows([group("g", ["b", "gone"])]), [
			"d",
			"c",
			["g", ["b"]],
			"a",
		]);
		assert.deepEqual(rows([group("empty", ["gone"])]), ["d", "c", "b", "a"]);
	});
});

describe("moving a row", () => {
	// Repeatable, so a failure can be run again.
	const randomFrom = (seed: number) => {
		let state = seed;
		return (below: number) => {
			state = (state * 48271) % 2147483647;
			return state % below;
		};
	};
	const randomDocument = (seed: number, groupCount: number) => {
		const random = randomFrom(seed);
		const blank = createBlankDocument(100, 100, null);
		const ids = Array.from({ length: 2 + random(8) }, (_, i) => `layer${i}`);
		const members = Array.from({ length: groupCount }, () => [] as string[]);
		// Runs of layers in one group are together. Others are spread out.
		let place = random(groupCount + 1);
		for (const id of ids) {
			if (random(2) === 0) place = random(groupCount + 1);
			members[place]?.push(id);
		}
		const document: EditorDocument = {
			...blank,
			layers: ids.map((id) => ({ ...createTextLayer(blank, id), id })),
			groups: members
				.map((layerIds, i) => group(`group${i}`, layerIds))
				.filter(({ layerIds }) => layerIds.length > 0),
		};
		return { document, random };
	};
	const entriesOf = (document: EditorDocument) =>
		layerListEntries(document.layers, document.groups ?? []).map((entry) =>
			entry.type === "layer"
				? { id: entry.layer.id, layerIds: [entry.layer.id] }
				: {
						id: entry.group.id,
						layerIds: entry.layers.map((layer) => layer.id),
					},
		);
	const seeds = Array.from({ length: 300 }, (_, i) => i + 1);

	test("lists the rows as the drag showed them", () => {
		for (const seed of seeds) {
			const { document, random } = randomDocument(seed, 3);
			const before = entriesOf(document);
			const from = random(before.length);
			const to = random(before.length);
			if (from === to) continue;
			const shown = moveItem(before, from, to);
			const moved = moveLayerEntry(
				document,
				before[from].id,
				shown[to + 1]?.id ?? null,
			);
			assert.deepEqual(entriesOf(moved), shown, `seed ${seed}`);
		}
	});

	test("without groups, moves the layer to the slot's place in the stack", () => {
		for (const seed of seeds) {
			const { document, random } = randomDocument(seed, 0);
			const topFirst = entriesOf(document);
			const from = random(topFirst.length);
			const to = random(topFirst.length);
			const below = moveItem(topFirst, from, to)[to + 1]?.id ?? null;
			const moved = moveLayerEntry(document, topFirst[from].id, below);
			assert.deepEqual(
				moved.layers,
				reorderLayer(
					document.layers,
					topFirst[from].id,
					topFirst.length - 1 - to,
				),
				`seed ${seed}`,
			);
		}
	});

	test("inside a group, moves no layer outside it", () => {
		for (const seed of seeds) {
			const { document, random } = randomDocument(seed, 2);
			const groups = document.groups ?? [];
			if (groups.length === 0) continue;
			const { id, layerIds } = groups[random(groups.length)];
			const before =
				entriesOf(document).find((entry) => entry.id === id)?.layerIds ?? [];
			const from = random(before.length);
			const to = random(before.length);
			const shown = moveItem(before, from, to);
			const moved = moveLayerInGroup(
				document,
				before[from],
				shown[to + 1] ?? null,
			);
			assert.deepEqual(
				entriesOf(moved).find((entry) => entry.id === id)?.layerIds,
				shown,
				`seed ${seed}`,
			);
			document.layers.forEach((layer, index) => {
				if (layerIds.includes(layer.id)) {
					assert.ok(layerIds.includes(moved.layers[index].id));
				} else {
					assert.equal(moved.layers[index], layer);
				}
			});
		}
	});
});

describe("layerRange", () => {
	const range = (
		anchorIds: string[],
		targetIds: string[],
		{
			selected = anchorIds,
			groups = [],
			among = layers,
		}: { selected?: string[]; groups?: LayerGroup[]; among?: Layer[] } = {},
	) => layerRange(among, groups, selected, anchorIds, targetIds);

	test("runs either way from the anchor, top first", () => {
		const expected = ["d", "c", "b"];
		assert.deepEqual(range(["d"], ["b"]), {
			anchorIds: ["d"],
			layerIds: expected,
		});
		assert.deepEqual(range(["b"], ["d"]), {
			anchorIds: ["b"],
			layerIds: expected,
		});
	});

	test("keeps the anchor as the far end moves", () => {
		assert.deepEqual(range(["c"], ["d"], { selected: ["a", "b", "c"] }), {
			anchorIds: ["c"],
			layerIds: ["d", "c"],
		});
	});

	test("skips locked and hidden layers", () => {
		const among = layers.map((layer) => ({
			...layer,
			locked: layer.id === "b",
			hidden: layer.id === "c",
		}));
		assert.deepEqual(range(["d"], ["a"], { among }).layerIds, ["d", "a"]);
	});

	test("takes in a whole group it passes, wherever its layers are stacked", () => {
		const groups = [group("g", ["a", "c"])];
		assert.deepEqual(range(["d"], ["b"], { groups }).layerIds, [
			"d",
			"c",
			"a",
			"b",
		]);
	});

	test("starts or ends partway through an expanded group", () => {
		const groups = [group("g", ["a", "c"])];
		assert.deepEqual(range(["d"], ["c"], { groups }).layerIds, ["d", "c"]);
		assert.deepEqual(range(["b"], ["a"], { groups }).layerIds, ["a", "b"]);
	});

	test("takes in a whole group whose row it starts or ends at", () => {
		const groups = [group("g", ["a", "c"])];
		const g = ["c", "a"];
		assert.deepEqual(range(["d"], g, { groups }).layerIds, ["d", "c", "a"]);
		assert.deepEqual(range(g, ["b"], { groups }), {
			anchorIds: g,
			layerIds: ["c", "a", "b"],
		});
		assert.deepEqual(range(g, ["d"], { groups }).layerIds, ["d", "c", "a"]);
		assert.deepEqual(range(["a"], g, { groups }).layerIds, g);
	});

	test("anchors on what's still selected of a group", () => {
		const groups = [group("g", ["a", "c"])];
		assert.deepEqual(range(["c", "a"], ["b"], { groups, selected: ["a"] }), {
			anchorIds: ["a"],
			layerIds: ["a", "b"],
		});
	});

	test("starts from the topmost selected layer without a selected anchor", () => {
		const expected = { anchorIds: ["c"], layerIds: ["c", "b", "a"] };
		const selected = ["b", "c"];
		assert.deepEqual(range([], ["a"], { selected }), expected);
		assert.deepEqual(range(["d"], ["a"], { selected }), expected);
		assert.deepEqual(range(["gone"], ["a"], { selected }), expected);
	});

	test("selects only the target with nothing selected", () => {
		const expected = { anchorIds: ["b"], layerIds: ["b"] };
		assert.deepEqual(range([], ["b"]), expected);
		assert.deepEqual(range(["d"], ["b"], { selected: [] }), expected);
	});
});

describe("markName", () => {
	const mark = (...strokes: Stroke[]): DrawingLayer => ({
		...createDrawingLayer(strokes[0] as Stroke & { type: "pen" }),
		strokes,
	});
	const pen = (
		color: string,
		tip?: "marker" | "ink" | "neon",
	): Stroke & { type: "pen" } =>
		tip
			? { type: "pen", color, width: 4, points: [0, 0, 10, 0], tip }
			: { type: "pen", color, width: 4, points: [0, 0, 10, 0] };

	test("names the kind after the swatch's color", () => {
		assert.equal(markName(mark(pen("#FF3B30"))), "Red pen");
		assert.equal(markName(mark(pen("#ffd60a", "marker"))), "Yellow highlight");
		assert.equal(markName(mark(pen("#0A84FF", "ink"))), "Blue marker");
		assert.equal(markName(mark(pen("#34C759", "neon"))), "Green neon");
	});

	test("a color that isn't a swatch leaves the kind alone", () => {
		assert.equal(markName(mark(pen("#123456"))), "Pen");
		assert.equal(markName(mark(pen("#123456", "marker"))), "Highlight");
	});

	test("strokes that differ in tip or color, or none, are a Drawing", () => {
		assert.equal(markName(mark(pen("#FF3B30"), pen("#0A84FF"))), "Drawing");
		assert.equal(
			markName(mark(pen("#FF3B30"), pen("#FF3B30", "neon"))),
			"Drawing",
		);
		assert.equal(
			markName({
				...mark(pen("#FF3B30")),
				strokes: [{ type: "eraser", width: 4, points: [0, 0] }],
			}),
			"Drawing",
		);
		assert.equal(
			markName(
				mark(pen("#FF3B30"), { type: "eraser", width: 4, points: [0, 0] }),
			),
			"Red pen",
		);
	});
});

describe("swatchName", () => {
	test("names a swatch whatever its case, and nothing else", () => {
		assert.equal(swatchName("#0a84ff"), "Blue");
		assert.equal(swatchName("#0A84FE"), null);
	});
});

describe("markTile", () => {
	const night = ["#2A2B30", "#F3F3F1"];
	const day = ["#F2F3F5", "#000000"];
	const mark = (...colors: string[]): DrawingLayer => {
		const strokes: Stroke[] = colors.map((color) => ({
			type: "pen",
			color,
			width: 4,
			points: [0, 0, 10, 0],
		}));
		return {
			...createDrawingLayer(strokes[0] as Stroke & { type: "pen" }),
			strokes,
		};
	};

	test("keeps the usual tile for ink that shows on it", () => {
		assert.equal(markTile(mark("#FF3B30"), night), "#2A2B30");
		assert.equal(markTile(mark("#000000"), day), "#F2F3F5");
	});

	test("turns to the other tile for ink that would vanish", () => {
		assert.equal(markTile(mark("#000000"), night), "#F3F3F1");
		assert.equal(markTile(mark("#FFFFFF"), day), "#000000");
		assert.equal(markTile(mark("#FFD60A"), day), "#000000");
	});

	test("judges mixed ink by its faintest color", () => {
		// Red shows on both; black only on the light tile.
		assert.equal(markTile(mark("#FF3B30", "#000000"), night), "#F3F3F1");
	});

	test("keeps the first tile when there's no pen", () => {
		const erased: DrawingLayer = {
			...mark("#000000"),
			strokes: [{ type: "eraser", width: 4, points: [0, 0, 10, 0] }],
		};
		assert.equal(markTile(erased, night), "#2A2B30");
	});
});
