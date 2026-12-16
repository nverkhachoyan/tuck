/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { variedOutline } from "../variedOutline.ts";

function polygonOf(points: number[], widths: number[], width: number) {
	const outline = variedOutline(points, widths, width);
	assert.ok("polygon" in outline);
	return outline.polygon;
}

// 0 outside, and how many times the edge goes around a point inside.
function winding(polygon: number[], x: number, y: number): number {
	let turns = 0;
	const { length } = polygon;
	for (let i = 0; i < length; i += 2) {
		const x0 = polygon[i];
		const y0 = polygon[i + 1];
		const x1 = polygon[(i + 2) % length];
		const y1 = polygon[(i + 3) % length];
		const side = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
		if (y0 <= y && y1 > y && side > 0) turns++;
		if (y0 > y && y1 <= y && side < 0) turns--;
	}
	return turns;
}

function seeded(seed: number) {
	let state = seed;
	return () => {
		state = (state * 16807) % 2147483647;
		return state / 2147483647;
	};
}

describe("variedOutline", () => {
	test("is a circle for a dot", () => {
		assert.deepEqual(variedOutline([5, 7], [100], 12), {
			circle: { x: 5, y: 7, radius: 6 },
		});
		assert.deepEqual(variedOutline([5, 7, 5, 7], [50, 100], 12), {
			circle: { x: 5, y: 7, radius: 6 },
		});
	});

	test("is as wide as each end of a straight line", () => {
		const polygon = polygonOf([0, 0, 100, 0], [50, 100], 20);
		const half = (x: number) =>
			Math.max(
				...polygon.flatMap((value, i) =>
					i % 2 === 1 && Math.abs(polygon[i - 1] - x) < 0.01
						? [Math.abs(value)]
						: [],
				),
			);
		assert.ok(Math.abs(half(0) - 5) < 1e-9);
		assert.ok(Math.abs(half(100) - 10) < 1e-9);
		const along = polygon.filter((_, i) => i % 2 === 0);
		assert.ok(Math.abs(Math.min(...along) + 5) < 1e-9);
		assert.ok(Math.abs(Math.max(...along) - 110) < 1e-9);
	});

	test("rounds the outside of a sharp turn, and leaves no hole inside it", () => {
		const polygon = polygonOf(
			[0, 0, 60, 0, 120, 0, 60, 2, 0, 4],
			[100, 100, 100, 100, 100],
			30,
		);
		for (let x = 0; x <= 80; x += 2) {
			for (let y = -12; y <= 16; y += 2) {
				assert.notEqual(winding(polygon, x, y), 0, `hole at ${x}, ${y}`);
			}
		}
	});

	test("covers all of a scribble and nothing past its width", () => {
		const random = seeded(7);
		for (let round = 0; round < 180; round++) {
			const step = [2, 8, 40][round % 3];
			const width = [6, 20, 70][Math.floor(round / 3) % 3];
			const points = [0, 0];
			const widths = [100];
			let angle = random() * 6;
			for (let i = 1; i < 30; i++) {
				angle += (random() - 0.5) * (round % 2 ? 6.2 : 1.4);
				const length = step * (0.4 + random());
				points.push(
					points[i * 2 - 2] + Math.cos(angle) * length,
					points[i * 2 - 1] + Math.sin(angle) * length,
				);
				const change = (random() - 0.5) * Math.min(50, (50 * length) / width);
				widths.push(Math.min(100, Math.max(30, widths[i - 1] + change)));
			}
			const polygon = polygonOf(points, widths, width);
			// The curve passes halfway between each two points.
			for (let i = 1; i < widths.length; i++) {
				const x = (points[i * 2] + points[i * 2 - 2]) / 2;
				const y = (points[i * 2 + 1] + points[i * 2 - 1]) / 2;
				const radius = ((widths[i] + widths[i - 1]) / 400) * width;
				for (let turn = 0; turn < 8; turn++) {
					const a = (turn / 8) * 2 * Math.PI;
					const reach = radius * 0.6;
					const turns = winding(
						polygon,
						x + Math.cos(a) * reach,
						y + Math.sin(a) * reach,
					);
					assert.notEqual(turns, 0, `hole in scribble ${round}`);
				}
			}
			const xs = points.filter((_, i) => i % 2 === 0);
			const left = Math.min(...xs) - width / 2 - 0.2;
			const right = Math.max(...xs) + width / 2 + 0.2;
			assert.ok(
				polygon.every((x, i) => i % 2 === 1 || (x > left && x < right)),
			);
		}
	});

	test("stretches of a line meet, and together are the whole of it", () => {
		const points = Array.from({ length: 80 }, (_, i) => [
			i * 6,
			40 * Math.sin(i / 4),
		]).flat();
		const widths = Array.from({ length: 80 }, (_, i) => 60 + (i % 40));
		const whole = polygonOf(points, widths, 16);
		const parts = [
			[0, 30],
			[31, 60],
			[61, 79],
		].map(([first, last]) => {
			const part = variedOutline(points, widths, 16, first, last);
			assert.ok("polygon" in part);
			return part.polygon;
		});
		const random = seeded(3);
		for (let i = 0; i < 4000; i++) {
			const x = random() * 500 - 10;
			const y = random() * 100 - 50;
			const turns = parts.map((part) => winding(part, x, y));
			// Opposite ones would cancel where they overlap.
			assert.ok(turns.every((each) => each >= 0));
			const inside = turns.some((each) => each > 0);
			if (inside !== winding(whole, x, y) > 0) {
				const near = (dx: number, dy: number) =>
					winding(whole, x + dx, y + dy) > 0 !== winding(whole, x, y) > 0;
				const edge = [-0.1, 0, 0.1].some((dx) =>
					[-0.1, 0, 0.1].some((dy) => near(dx, dy)),
				);
				assert.ok(edge, `differs at ${x}, ${y}`);
			}
		}
	});
});
