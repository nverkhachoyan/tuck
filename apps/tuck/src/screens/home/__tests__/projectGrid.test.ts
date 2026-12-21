/// <reference types="node" />

import assert from "node:assert/strict";
import { describe, it } from "@jest/globals";
import type {
	ProjectKind,
	ProjectSummary,
} from "../../../projects/projectFile";
import {
	displayLabel,
	formatDate,
	GRID_GAP,
	GRID_PADDING,
	gridLayout,
	type HomeFilter,
	MAX_PRINT_ASPECT,
	MIN_PRINT_ASPECT,
	masonryCardWidth,
	masonryColumns,
	masonryLayout,
	printAspectRatio,
	printHeight,
	queryProjects,
} from "../projectGrid";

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

	it("eight columns across a full-width 1280 window", () => {
		assert.equal(gridLayout(1280).columns, 8);
	});

	it("two columns at 390", () => {
		assert.equal(gridLayout(390).columns, 2);
	});

	it("fits 4 columns at 744 pt iPad mini portrait", () => {
		assert.equal(gridLayout(744).columns, 4);
	});
});

describe("queryProjects", () => {
	const ready = (
		id: string,
		label: string,
		createdAt: number,
		updatedAt: number,
		kind: ProjectKind = "Photo",
		size: { width: number; height: number } = { width: 1080, height: 1080 },
		template = false,
	): ProjectSummary => ({
		id,
		status: "ready",
		label,
		createdAt,
		updatedAt,
		width: size.width,
		height: size.height,
		kind,
		layerCount: 1,
		thumbnail: null,
		thumbnailOutdated: false,
		...(template && { template: true }),
	});
	const projects: ProjectSummary[] = [
		{ id: "old", status: "unavailable" },
		ready("cafe", "Café menu", 1, 50, "Canvas", undefined, true),
		ready("trip", "TRIP TO ROME", 3, 10, "Photo"),
		ready("beach", "beach day 10", 2, 30, "Photo", undefined, true),
		ready("beach2", "Beach day 9", 4, 20, "Canvas"),
	];
	const ids = (
		search: string,
		sort: "edited" | "created" | "name",
		filter: HomeFilter = "all",
	) =>
		queryProjects(projects, { search, sort, filter }).map(
			(project) => project.id,
		);

	it("search ignores case and accents", () => {
		assert.deepEqual(ids("CAFE", "edited"), ["cafe"]);
		assert.deepEqual(ids("  café ", "edited"), ["cafe"]);
		assert.deepEqual(ids("trip to", "edited"), ["trip"]);
		assert.deepEqual(ids("nothing", "edited"), []);
	});

	it("filters by kind and excludes unavailable projects when filtered", () => {
		assert.deepEqual(ids("", "edited", "photo"), ["beach", "trip"]);
		assert.deepEqual(ids("", "edited", "canvas"), ["cafe", "beach2"]);
		assert.deepEqual(ids("beach", "edited", "photo"), ["beach"]);
		assert.deepEqual(ids("beach", "edited", "canvas"), ["beach2"]);
	});

	it("filters templates only from ready projects and combines with search and sort", () => {
		assert.deepEqual(ids("", "edited", "template"), ["cafe", "beach"]);
		assert.deepEqual(ids("", "name", "template"), ["beach", "cafe"]);
		assert.deepEqual(ids("CASES", "edited", "template"), []);
		assert.deepEqual(ids("BEACH", "edited", "template"), ["beach"]);
		assert.ok(!ids("", "edited", "template").includes("old"));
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

describe("masonry layout", () => {
	const sized = (
		id: string,
		width: number,
		height: number,
	): ProjectSummary => ({
		id,
		status: "ready",
		label: id,
		createdAt: 1,
		updatedAt: 1,
		width,
		height,
		kind: "Photo",
		layerCount: 1,
		thumbnail: null,
		thumbnailOutdated: false,
	});

	it("clamps extreme aspect ratios and falls back to square for unavailable", () => {
		assert.equal(printAspectRatio(sized("tall", 1179, 2556)), MIN_PRINT_ASPECT);
		assert.equal(printAspectRatio(sized("wide", 3840, 1080)), MAX_PRINT_ASPECT);
		assert.equal(printAspectRatio(sized("portrait", 300, 400)), 0.75);
		assert.equal(printAspectRatio({ id: "u", status: "unavailable" }), 1);
		assert.equal(printHeight(sized("portrait", 300, 400), 150), 200);
	});

	it("fits 2 columns within container width and balances column heights", () => {
		const cardWidth = masonryCardWidth(390);
		assert.ok(cardWidth * 2 + GRID_GAP <= 390 - GRID_PADDING * 2);

		// First item is tall, second is short, so the third should join the shorter column 2.
		const items = [
			sized("tall", 1000, 2000),
			sized("wide", 1600, 1000),
			sized("square", 1000, 1000),
		];
		const [left, right] = masonryColumns(items, cardWidth);
		assert.deepEqual(
			left.map((item) => item.id),
			["tall"],
		);
		assert.deepEqual(
			right.map((item) => item.id),
			["wide", "square"],
		);
	});

	it("keeps 2 columns on phone and scales responsively up to 8 columns on wide", () => {
		assert.equal(masonryLayout(390, false).columns, 2);
		assert.equal(masonryLayout(743, false).columns, 2);
		assert.equal(masonryLayout(744, true).columns, 4);
		assert.equal(masonryLayout(820, true).columns, 5);
		assert.equal(masonryLayout(1024, true).columns, 6);
		assert.equal(masonryLayout(1133, true).columns, 7);
		assert.equal(masonryLayout(1280, true).columns, 8);
		assert.equal(masonryLayout(1600, true).columns, 8);

		for (const width of [744, 820, 1024, 1133, 1280, 1440]) {
			const { columns, cardWidth } = masonryLayout(width, true);
			const inner = width - GRID_PADDING * 2;
			assert.ok(columns * cardWidth + GRID_GAP * (columns - 1) <= inner);
		}

		// 4-column wide masonry places the 5th item in the shortest column (wide print).
		const { columns: wideCount, cardWidth: wideWidth } = masonryLayout(
			744,
			true,
		);
		const wideItems = [
			sized("a", 1000, 1800),
			sized("b", 1600, 1000),
			sized("c", 1000, 1200),
			sized("d", 1000, 1400),
			sized("e", 1000, 1000),
		];
		const placed = masonryColumns(wideItems, wideWidth, wideCount);
		assert.equal(placed.length, 4);
		assert.deepEqual(
			placed.map((column) => column.map((item) => item.id)),
			[["a"], ["b", "e"], ["c"], ["d"]],
		);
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
