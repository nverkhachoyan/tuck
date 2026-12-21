/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { boundingBox } from "@/editor/document/geometry";
import {
	connectorPortPoint,
	defaultLayerBox,
	isConnectableTarget,
	lineEndpoints,
	recomputeBoundLines,
} from "@/editor/layers/shape/connectorBindings";
import { imageFiles, PROJECT_VERSION, parseSavedProject } from "../projectFile";
import { STARTER_TEMPLATES } from "../starterTemplates";

function assertClose(actual: number, expected: number, label: string) {
	assert.ok(
		Math.abs(actual - expected) <= 1e-6,
		`${label}: ${actual} != ${expected}`,
	);
}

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

	test("Step-by-Step Guide bound arrows match their target ports and need no recompute", () => {
		const template = STARTER_TEMPLATES.find(
			(candidate) => candidate.id === "step-by-step",
		);
		assert.ok(template);
		const document = template.createDocument();
		const byId = new Map(document.layers.map((layer) => [layer.id, layer]));
		const cards: string[] = [];
		for (const layer of document.layers) {
			if (layer.type !== "shape" || layer.shape !== "arrow") continue;
			assert.ok(layer.startBinding);
			assert.ok(layer.endBinding);
			const startTarget = byId.get(layer.startBinding.layerId);
			const endTarget = byId.get(layer.endBinding.layerId);
			assert.ok(startTarget);
			assert.ok(endTarget);
			const ends = lineEndpoints(layer);
			const expectedStart = connectorPortPoint(
				startTarget,
				layer.startBinding.anchor,
			);
			const expectedEnd = connectorPortPoint(
				endTarget,
				layer.endBinding.anchor,
			);
			assertClose(ends.start.x, expectedStart.x, `${layer.id} start x`);
			assertClose(ends.start.y, expectedStart.y, `${layer.id} start y`);
			assertClose(ends.end.x, expectedEnd.x, `${layer.id} end x`);
			assertClose(ends.end.y, expectedEnd.y, `${layer.id} end y`);
			cards.push(startTarget.id, endTarget.id);
		}
		const next = recomputeBoundLines(document, [...new Set(cards)]);
		assert.equal(next, document);
	});

	test("every template layer stays inside its canvas bounds", () => {
		for (const template of STARTER_TEMPLATES) {
			const document = template.createDocument();
			for (const layer of document.layers) {
				const box = boundingBox(layer.transform, defaultLayerBox(layer));
				const left = layer.transform.x - box.halfWidth;
				const right = layer.transform.x + box.halfWidth;
				const top = layer.transform.y - box.halfHeight;
				const bottom = layer.transform.y + box.halfHeight;
				assert.ok(left >= -1e-6, `${template.id} ${layer.id} left ${left}`);
				assert.ok(
					right <= document.width + 1e-6,
					`${template.id} ${layer.id} right ${right}`,
				);
				assert.ok(top >= -1e-6, `${template.id} ${layer.id} top ${top}`);
				assert.ok(
					bottom <= document.height + 1e-6,
					`${template.id} ${layer.id} bottom ${bottom}`,
				);
			}
		}
	});

	test("every connector binding targets a connectable, unlocked layer", () => {
		for (const template of STARTER_TEMPLATES) {
			const document = template.createDocument();
			const byId = new Map(document.layers.map((layer) => [layer.id, layer]));
			for (const layer of document.layers) {
				if (layer.type !== "shape" || layer.shape !== "arrow") continue;
				for (const binding of [layer.startBinding, layer.endBinding]) {
					if (!binding) continue;
					const target = byId.get(binding.layerId);
					assert.ok(target, `${template.id} ${binding.layerId}`);
					assert.equal(
						isConnectableTarget(target),
						true,
						`${template.id} ${layer.id} -> ${target.id}`,
					);
				}
			}
		}
	});
});
