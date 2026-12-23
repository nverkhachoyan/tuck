/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { STARTER_TEMPLATES } from "@/projects/starterTemplates";
import { templatePreview } from "../templatePreview";

// A card on a wide window, and one too narrow for a 16:9 canvas at full height.
const SIZES = [
	{ width: 240, height: 80 },
	{ width: 100, height: 80 },
];

function starter(id: string) {
	const template = STARTER_TEMPLATES.find((candidate) => candidate.id === id);
	assert.ok(template, id);
	return template.createDocument();
}

describe("templatePreview", () => {
	test("draws one box per rectangle, badge and text layer, inside the preview", () => {
		for (const template of STARTER_TEMPLATES) {
			const document = template.createDocument();
			const drawn = document.layers.filter(
				(layer) =>
					layer.type === "text" ||
					(layer.type === "shape" &&
						(layer.shape === "rectangle" || layer.shape === "badge")),
			);
			for (const size of SIZES) {
				const { canvas, boxes } = templatePreview(document, size);
				assert.equal(boxes.length, drawn.length, template.id);
				for (const box of [canvas, ...boxes]) {
					assert.ok(box.x >= -1e-6 && box.y >= -1e-6, template.id);
					assert.ok(box.x + box.width <= size.width + 1e-6, template.id);
					assert.ok(box.y + box.height <= size.height + 1e-6, template.id);
				}
			}
		}
	});

	test("fits the canvas inside the preview and centers it", () => {
		const document = starter("social-card");
		assert.deepEqual(
			templatePreview(document, { width: 240, height: 80 }).canvas,
			{
				x: 80,
				y: 0,
				width: 80,
				height: 80,
			},
		);
		assert.deepEqual(
			templatePreview(document, { width: 40, height: 80 }).canvas,
			{
				x: 0,
				y: 20,
				width: 40,
				height: 40,
			},
		);
	});

	test("takes its colors from the document", () => {
		const document = starter("before-after");
		const { background, boxes } = templatePreview(document, {
			width: 160,
			height: 90,
		});
		assert.equal(background, document.background);
		assert.deepEqual(
			boxes.map((box) => box.color),
			["#FFFFFF", "#FFFFFF", "#18191A", "#2F6BFF"],
		);
		assert.equal(boxes[0].border?.color, "#D1D5DB");
	});

	test("scales a rectangle's frame and corners with the canvas", () => {
		const { boxes } = templatePreview(starter("before-after"), {
			width: 160,
			height: 90,
		});
		const [slot] = boxes;
		const drawn = [slot.x, slot.y, slot.width, slot.height, slot.radius];
		for (const [index, value] of [7, 22, 70, 60, 2.8].entries()) {
			assert.ok(Math.abs(drawn[index] - value) <= 1e-6, `${drawn}`);
		}
	});

	test("wraps long text into a taller bar no wider than its column", () => {
		const document = starter("step-by-step");
		const { boxes } = templatePreview(document, { width: 144, height: 108 });
		const bar = (text: string) => {
			const index = document.layers
				.filter((layer) => layer.type !== "shape" || layer.shape !== "arrow")
				.findIndex((layer) => layer.type === "text" && layer.text === text);
			assert.ok(index >= 0, text);
			return boxes[index];
		};
		const oneLine = bar("Add your photo");
		const twoLines = bar("Drop in a photo or start from a blank canvas.");
		assert.ok(twoLines.width <= 27 + 1e-6);
		assert.ok(twoLines.height / oneLine.height > 1.3);
	});
});
