/// <reference types="node" />
import assert from "node:assert/strict";
import { afterEach, describe, jest, test } from "@jest/globals";
import { createBlankDocument, type EditorDocument } from "@/editor/core";
import {
	AUTOSAVE_DELAY_MS,
	AUTOSAVE_MAX_WAIT_MS,
	createAutosaveQueue,
} from "../autosaveQueue";
import { addText, tick } from "./testStorage";

// `tick` waits on the real `setImmediate`.
const fakeTimeouts = () => jest.useFakeTimers({ doNotFake: ["setImmediate"] });

const baseDoc = createBlankDocument(800, 600, "#ffffff");
const docWith = (label: string): EditorDocument => addText(baseDoc, label);

afterEach(() => {
	jest.useRealTimers();
	jest.restoreAllMocks();
});

describe("createAutosaveQueue", () => {
	test("continuous edits every 100ms save at AUTOSAVE_MAX_WAIT_MS and repeat", async () => {
		fakeTimeouts();
		const saved: Array<{ id: string; text: string }> = [];
		const queue = createAutosaveQueue({
			save: async (id, document) => {
				const layer = document.layers[0];
				saved.push({ id, text: layer?.type === "text" ? layer.text : "" });
			},
			isOpen: () => true,
		});

		const stepMs = 100;
		const totalSteps = Math.floor((AUTOSAVE_MAX_WAIT_MS * 2 + 500) / stepMs);
		for (let step = 0; step < totalSteps; step++) {
			queue.queueAutosave("p1", docWith(`E${step}`));
			jest.advanceTimersByTime(stepMs);
			await tick();
		}

		// First forced save fires at AUTOSAVE_MAX_WAIT_MS, second at 2x + 1 step.
		assert.equal(saved.length, 2);
		assert.equal(saved[0]?.id, "p1");
		assert.equal(saved[0]?.text, `E${AUTOSAVE_MAX_WAIT_MS / stepMs - 1}`);
		assert.equal(saved[1]?.text, `E${(AUTOSAVE_MAX_WAIT_MS / stepMs) * 2 - 1}`);

		// Pausing after the burst flushes the remaining unsaved edit at 500ms.
		jest.advanceTimersByTime(AUTOSAVE_DELAY_MS);
		await tick();
		assert.equal(saved.length, 3);
		assert.equal(saved[2]?.text, `E${totalSteps - 1}`);
	});

	test("a pause still saves after 500ms and clears the max-wait timer", async () => {
		fakeTimeouts();
		const saved: string[] = [];
		const queue = createAutosaveQueue({
			save: async (_id, document) => {
				const layer = document.layers[0];
				saved.push(layer?.type === "text" ? layer.text : "");
			},
			isOpen: () => true,
		});

		queue.queueAutosave("p1", docWith("ONE"));
		jest.advanceTimersByTime(300);
		queue.queueAutosave("p1", docWith("TWO"));
		jest.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1);
		await tick();
		assert.equal(saved.length, 0);

		jest.advanceTimersByTime(1);
		await tick();
		assert.deepEqual(saved, ["TWO"]);

		// Advancing past max-wait must not trigger a duplicate save.
		jest.advanceTimersByTime(AUTOSAVE_MAX_WAIT_MS * 2);
		await tick();
		assert.deepEqual(saved, ["TWO"]);
	});

	test("flushAutosave saves immediately and cancels both debounce and max-wait timers", async () => {
		fakeTimeouts();
		const saved: string[] = [];
		const queue = createAutosaveQueue({
			save: async (_id, document) => {
				const layer = document.layers[0];
				saved.push(layer?.type === "text" ? layer.text : "");
			},
			isOpen: () => true,
		});

		queue.queueAutosave("p1", docWith("IMMEDIATE"));
		jest.advanceTimersByTime(200);
		queue.flushAutosave();
		await tick();
		assert.deepEqual(saved, ["IMMEDIATE"]);

		jest.advanceTimersByTime(AUTOSAVE_MAX_WAIT_MS * 2);
		await tick();
		assert.deepEqual(saved, ["IMMEDIATE"]);
	});

	test("cancelPending clears both debounce and max-wait timers for that project only", async () => {
		fakeTimeouts();
		const saved: string[] = [];
		const queue = createAutosaveQueue({
			save: async (id) => {
				saved.push(id);
			},
			isOpen: () => true,
		});

		queue.queueAutosave("p1", docWith("ONE"));
		queue.cancelPending("p2");
		jest.advanceTimersByTime(AUTOSAVE_DELAY_MS);
		await tick();
		assert.deepEqual(saved, ["p1"]);

		queue.queueAutosave("p1", docWith("TWO"));
		queue.cancelPending("p1");
		jest.advanceTimersByTime(AUTOSAVE_MAX_WAIT_MS * 2);
		await tick();
		assert.deepEqual(saved, ["p1"]);
	});

	test("failure during continuous edits sets error and a later periodic save clears it", async () => {
		fakeTimeouts();
		jest.spyOn(console, "warn").mockImplementation(() => {});
		let fail = true;
		let attempts = 0;
		const saved: string[] = [];
		const queue = createAutosaveQueue({
			save: async (_id, document) => {
				attempts++;
				if (fail) throw new Error("Disk full");
				const layer = document.layers[0];
				saved.push(layer?.type === "text" ? layer.text : "");
			},
			isOpen: () => true,
		});

		// Continuous edits up to the first max-wait: first save fails.
		const stepsPerWindow = AUTOSAVE_MAX_WAIT_MS / 100;
		for (let i = 0; i < stepsPerWindow; i++) {
			queue.queueAutosave("p1", docWith(`A${i}`));
			jest.advanceTimersByTime(100);
			await tick();
		}
		assert.equal(attempts, 1);
		assert.equal(
			queue.getAutosaveError(),
			"Your latest edits couldn't be saved.",
		);

		// Storage recovers while continuous edits keep arriving; next window saves and clears error.
		fail = false;
		for (let i = 0; i < stepsPerWindow; i++) {
			queue.queueAutosave("p1", docWith(`B${i}`));
			jest.advanceTimersByTime(100);
			await tick();
		}
		assert.equal(attempts, 2);
		assert.deepEqual(saved, [`B${stepsPerWindow - 1}`]);
		assert.equal(queue.getAutosaveError(), null);
	});

	test("switching projects resets the max-wait window for the new project", async () => {
		fakeTimeouts();
		const saved: string[] = [];
		const queue = createAutosaveQueue({
			save: async (id) => {
				saved.push(id);
			},
			isOpen: () => true,
		});

		// Edit project A almost up to max-wait.
		const almost = AUTOSAVE_MAX_WAIT_MS - 200;
		for (let elapsed = 0; elapsed < almost; elapsed += 100) {
			queue.queueAutosave("a", docWith(`A${elapsed}`));
			jest.advanceTimersByTime(100);
			await tick();
		}
		assert.deepEqual(saved, []);

		// Switch to project B: A's elapsed max-wait must not fire early for B.
		queue.queueAutosave("b", docWith("B0"));
		jest.advanceTimersByTime(300);
		await tick();
		assert.deepEqual(saved, []);

		// B saves after its own 500ms pause.
		jest.advanceTimersByTime(200);
		await tick();
		assert.deepEqual(saved, ["b"]);
	});

	test("never overlaps writes when storage is slower than the max-wait interval", async () => {
		fakeTimeouts();
		let active = 0;
		let maxActive = 0;
		const releases: Array<() => void> = [];
		const saved: string[] = [];
		const queue = createAutosaveQueue({
			save: async (_id, document) => {
				active++;
				maxActive = Math.max(maxActive, active);
				const layer = document.layers[0];
				const text = layer?.type === "text" ? layer.text : "";
				await new Promise<void>((resolve) => {
					releases.push(() => {
						active--;
						saved.push(text);
						resolve();
					});
				});
			},
			isOpen: () => true,
		});

		// Trigger first write at max-wait.
		const stepsPerWindow = AUTOSAVE_MAX_WAIT_MS / 100;
		for (let i = 0; i < stepsPerWindow; i++) {
			queue.queueAutosave("p1", docWith(`W1-${i}`));
			jest.advanceTimersByTime(100);
			await tick();
		}
		assert.equal(releases.length, 1);

		// Keep editing past a second max-wait while the first write is still in flight.
		for (let i = 0; i < stepsPerWindow + 5; i++) {
			queue.queueAutosave("p1", docWith(`W2-${i}`));
			jest.advanceTimersByTime(100);
			await tick();
		}
		assert.equal(releases.length, 1);
		assert.equal(maxActive, 1);

		// Finishing write 1 immediately starts write 2 with the latest edit only.
		releases[0]?.();
		await tick();
		assert.equal(releases.length, 2);
		assert.equal(maxActive, 1);

		releases[1]?.();
		await tick();
		assert.deepEqual(saved, [
			`W1-${stepsPerWindow - 1}`,
			`W2-${stepsPerWindow + 4}`,
		]);
	});

	test("wall-clock jumps do not delay or break the max-wait timer", async () => {
		fakeTimeouts();
		const saved: string[] = [];
		let wallClock = 1_700_000_000_000;
		jest.spyOn(Date, "now").mockImplementation(() => wallClock);
		const queue = createAutosaveQueue({
			save: async (_id, document) => {
				const layer = document.layers[0];
				saved.push(layer?.type === "text" ? layer.text : "");
			},
			isOpen: () => true,
		});

		const stepsPerWindow = AUTOSAVE_MAX_WAIT_MS / 100;
		for (let i = 0; i < stepsPerWindow; i++) {
			// Jump wall clock backward by 2 hours mid-burst.
			if (i === 10) wallClock -= 2 * 60 * 60 * 1000;
			if (i === 20) wallClock += 5 * 60 * 60 * 1000;
			queue.queueAutosave("p1", docWith(`C${i}`));
			jest.advanceTimersByTime(100);
			await tick();
		}
		assert.deepEqual(saved, [`C${stepsPerWindow - 1}`]);
	});
});
