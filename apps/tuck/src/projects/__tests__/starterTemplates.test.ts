/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { imageFiles, PROJECT_VERSION, parseSavedProject } from "../projectFile";
import { STARTER_TEMPLATES } from "../starterTemplates";

describe("STARTER_TEMPLATES", () => {
	test("every template produces a valid, image-free document", () => {
		for (const template of STARTER_TEMPLATES) {
			const document = template.createDocument();
			assert.equal(document.width, template.width, template.id);
			assert.equal(document.height, template.height, template.id);
			assert.deepEqual(document.groups, [], template.id);
			assert.ok(document.layers.length > 0, template.id);
			assert.equal(imageFiles(document).size, 0, template.id);
			const parsed = parseSavedProject(
				JSON.stringify({
					version: PROJECT_VERSION,
					createdAt: 1,
					updatedAt: 1,
					document,
				}),
			);
			assert.ok(parsed, template.id);
		}
	});

	test("every template has distinct metadata and a two-color accent", () => {
		const ids = new Set<string>();
		for (const template of STARTER_TEMPLATES) {
			assert.equal(ids.has(template.id), false, template.id);
			ids.add(template.id);
			assert.ok(template.name.length > 0, template.id);
			assert.ok(template.description.length > 0, template.id);
			assert.equal(template.accent.length, 2, template.id);
			for (const color of template.accent) {
				assert.match(color, /^#[0-9a-f]{6}$/i, template.id);
			}
		}
		assert.deepEqual(
			STARTER_TEMPLATES.map((template) => template.id),
			["social-card", "changelog-banner", "step-by-step", "before-after"],
		);
	});

	test("each call creates fresh unique layer ids", () => {
		const seen = new Set<string>();
		for (const template of STARTER_TEMPLATES) {
			const first = template.createDocument();
			const second = template.createDocument();
			for (const layer of [...first.layers, ...second.layers]) {
				assert.equal(seen.has(layer.id), false, `${template.id}: ${layer.id}`);
				seen.add(layer.id);
			}
		}
	});

	test("Step-by-Step Guide has three badges and connectors bound to existing step layers", () => {
		const template = STARTER_TEMPLATES.find(
			(candidate) => candidate.id === "step-by-step",
		);
		assert.ok(template);
		const document = template.createDocument();
		const ids = new Set(document.layers.map((layer) => layer.id));
		const badges = document.layers.filter(
			(layer) => layer.type === "shape" && layer.shape === "badge",
		);
		assert.equal(badges.length, 3);

		const bindings: { start: string; end: string }[] = [];
		for (const layer of document.layers) {
			if (layer.type !== "shape" || layer.shape !== "arrow") continue;
			assert.ok(layer.startBinding, layer.id);
			assert.ok(layer.endBinding, layer.id);
			assert.equal(ids.has(layer.startBinding.layerId), true, layer.id);
			assert.equal(ids.has(layer.endBinding.layerId), true, layer.id);
			assert.equal(layer.startBinding.anchor, "right", layer.id);
			assert.equal(layer.endBinding.anchor, "left", layer.id);
			bindings.push({
				start: layer.startBinding.layerId,
				end: layer.endBinding.layerId,
			});
		}
		assert.equal(bindings.length, 2);
		assert.equal(bindings[0].end, bindings[1].start);
	});
});
