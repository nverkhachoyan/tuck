/// <reference types="node" />

import assert from "node:assert/strict";
import { describe, it } from "@jest/globals";
import type { ProjectSummary } from "../../../projects/projectFile.ts";
import {
	displayLabel,
	formatDate,
	GRID_GAP,
	GRID_PADDING,
	gridLayout,
	queryProjects,
	START_PANEL_WIDTH,
} from "../projectGrid.ts";

describe("gridLayout", () => {
	it("never exceeds the inner grid width across integer and fractional widths", () => {
		for (const width of [
			240, 320, 375, 390, 560, 742.4, 820, 1009, 1065, 1080, 1440,
		]) {
			const { columns, cardWidth } = gridLayout(width);
			const inner = width - GRID_PADDING * 2;
			const rowWidth = columns * cardWidth + GRID_GAP * (columns - 1);
			assert.ok(
				rowWidth <= inner,
				`rowWidth ${rowWidth} exceeded inner ${inner} at width ${width}`,
			);
			assert.ok(columns >= 1 && columns <= 8);
		}
	});

	it("six columns in the wide main column at 1280", () => {
		assert.equal(gridLayout(1280 - START_PANEL_WIDTH).columns, 6);
	});

	it("two columns at 390", () => {
		assert.equal(gridLayout(390).columns, 2);
	});

	it("keeps to four columns under 768", () => {
		assert.equal(gridLayout(767).columns, 4);
	});
});

describe("queryProjects", () => {
	const ready = (
		id: string,
		label: string,
		createdAt: number,
		updatedAt: number,
	): ProjectSummary => ({
		id,
		status: "ready",
		label,
		createdAt,
		updatedAt,
		width: 1080,
		height: 1080,
		thumbnail: null,
		thumbnailOutdated: false,
	});
	const projects: ProjectSummary[] = [
		{ id: "old", status: "unavailable" },
		ready("cafe", "Café menu", 1, 50),
		ready("trip", "TRIP TO ROME", 3, 10),
		ready("beach", "beach day 10", 2, 30),
		ready("beach2", "Beach day 9", 4, 20),
	];
	const ids = (search: string, sort: "edited" | "created" | "name") =>
		queryProjects(projects, { search, sort }).map((project) => project.id);

	it("search ignores case and accents", () => {
		assert.deepEqual(ids("CAFE", "edited"), ["cafe"]);
		assert.deepEqual(ids("  café ", "edited"), ["cafe"]);
		assert.deepEqual(ids("trip to", "edited"), ["trip"]);
		assert.deepEqual(ids("nothing", "edited"), []);
	});

	it("sorts by last edited, created, or name", () => {
		assert.deepEqual(ids("", "edited"), [
			"cafe",
			"beach",
			"beach2",
			"trip",
			"old",
		]);
		assert.deepEqual(ids("", "created"), [
			"beach2",
			"trip",
			"beach",
			"cafe",
			"old",
		]);
		assert.deepEqual(ids("", "name"), [
			"beach2",
			"beach",
			"cafe",
			"trip",
			"old",
		]);
	});

	it("unavailable projects sort last", () => {
		for (const sort of ["edited", "created", "name"] as const) {
			assert.equal(ids("", sort).at(-1), "old");
		}
		assert.ok(!ids("day", "edited").includes("old"));
	});
});

describe("displayLabel", () => {
	it("converts all-caps captions to sentence case while keeping mixed case", () => {
		assert.equal(displayLabel("WHEN CODE WORKS"), "When code works");
		assert.equal(displayLabel("iPhone 16 screenshot"), "iPhone 16 screenshot");
		assert.equal(displayLabel("2026-10-31"), "2026-10-31");
	});
});

describe("formatDate", () => {
	const now = new Date(2026, 9, 31, 15, 30);

	it("formats today, yesterday, same year, and prior years", () => {
		assert.match(
			formatDate(new Date(2026, 9, 31, 9, 15).getTime(), now),
			/^Today, /,
		);
		assert.equal(
			formatDate(new Date(2026, 9, 30, 22, 0).getTime(), now),
			"Yesterday",
		);
		const sameYear = formatDate(new Date(2026, 4, 12, 12, 0).getTime(), now);
		assert.doesNotMatch(sameYear, /2026/);
		const lastYear = formatDate(new Date(2025, 11, 25, 12, 0).getTime(), now);
		assert.match(lastYear, /2025/);
	});
});
