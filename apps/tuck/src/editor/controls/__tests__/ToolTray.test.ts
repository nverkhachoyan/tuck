/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { trayLayout } from "../ToolTray";

describe("trayLayout", () => {
	test("keeps resting positions and maxHeight when the keyboard is closed", () => {
		// Flush tray with explicit maxHeight (ShapeTray).
		assert.deepEqual(
			trayLayout({
				bottomInset: 170,
				keyboardOverlap: 0,
				card: false,
				maxHeight: 452,
				stageHeight: 727,
			}),
			{ bottom: 170, maxHeight: 452 },
		);

		// Floating card without maxHeight (PenCard, EraserCard).
		assert.deepEqual(
			trayLayout({
				bottomInset: 170,
				keyboardOverlap: 0,
				card: true,
				stageHeight: 727,
			}),
			{ bottom: 180, maxHeight: undefined },
		);
	});

	test("raises flush trays above the keyboard and shrinks maxHeight to fit the stage", () => {
		assert.deepEqual(
			trayLayout({
				bottomInset: 170,
				keyboardOverlap: 340,
				card: false,
				maxHeight: 452,
				stageHeight: 727,
			}),
			{ bottom: 340, maxHeight: 375 },
		);
	});

	test("raises floating cards above the keyboard with card margin and caps height to the stage", () => {
		assert.deepEqual(
			trayLayout({
				bottomInset: 170,
				keyboardOverlap: 340,
				card: true,
				stageHeight: 727,
			}),
			{ bottom: 350, maxHeight: 365 },
		);
	});

	test("stays above the dock when a short keyboard bar is smaller than bottomInset", () => {
		assert.deepEqual(
			trayLayout({
				bottomInset: 170,
				keyboardOverlap: 55,
				card: true,
				stageHeight: 727,
			}),
			{ bottom: 180, maxHeight: 535 },
		);
	});

	test("keeps a minimum tray height on very tight stages", () => {
		assert.deepEqual(
			trayLayout({
				bottomInset: 154,
				keyboardOverlap: 400,
				card: false,
				maxHeight: 350,
				stageHeight: 440,
			}),
			{ bottom: 400, maxHeight: 80 },
		);
	});

	test("falls back to caller maxHeight before the stage has measured", () => {
		assert.deepEqual(
			trayLayout({
				bottomInset: 170,
				keyboardOverlap: 340,
				card: false,
				maxHeight: 452,
				stageHeight: 0,
			}),
			{ bottom: 340, maxHeight: 452 },
		);
		assert.deepEqual(
			trayLayout({
				bottomInset: 170,
				keyboardOverlap: 340,
				card: true,
				stageHeight: 0,
			}),
			{ bottom: 350, maxHeight: undefined },
		);
	});
});
