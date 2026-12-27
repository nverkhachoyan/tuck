/// <reference types="node" />
import assert from "node:assert/strict";
import { afterEach, describe, jest, test } from "@jest/globals";
import {
	createImageLayer,
	type EditorDocument,
	THUMBNAIL_DRAWING_VERSION,
	withMask,
} from "@/editor/core";
import { formatCreatedAt, isImageFile, PHOTO_FILE } from "../projectFile";
import {
	addPhoto,
	addRedaction,
	addText,
	canvas,
	createHarness,
	createSavedProject,
	imageLayers,
	photo,
	saveAsOlderBuild,
	savedProject,
	tick,
} from "./testStorage";

// `tick` waits on the real `setImmediate`.
const fakeTimeouts = () => jest.useFakeTimers({ doNotFake: ["setImmediate"] });

afterEach(() => {
	jest.useRealTimers();
});

describe("autosave", () => {
	test("a failed autosave stays pending and a retry saves it", async () => {
		jest.spyOn(console, "warn").mockImplementation(() => {});
		let fail = true;
		const harness = createHarness(async (id, json, files) => {
			if (fail) throw new Error("Storage unavailable");
			files.set(id, json);
		});
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);
		projects.queueAutosave(id, addText(document, "FIRST"));
		projects.flushAutosave();
		await tick();
		assert.equal(harness.files.size, 0);
		assert.equal(
			projects.getAutosaveError(),
			"Your latest edits couldn't be saved.",
		);

		fail = false;
		projects.flushAutosave();
		await tick();
		assert.equal(harness.writes, 2);
		assert.equal(savedProject(harness, id).document.layers.length, 2);
		assert.equal(projects.getAutosaveError(), null);
	});

	test("a failed older write cannot overwrite a newer saved edit", async () => {
		jest.spyOn(console, "warn").mockImplementation(() => {});
		let rejectFirst: ((reason: Error) => void) | undefined;
		const harness = createHarness(async (id, json, files) => {
			if (!rejectFirst) {
				await new Promise<void>((_resolve, reject) => {
					rejectFirst = reject;
				});
				return;
			}
			files.set(id, json);
		});
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);
		const first = addText(document, "FIRST");
		projects.queueAutosave(id, first);
		projects.flushAutosave();
		await tick();
		assert.ok(rejectFirst);
		const textLayer = first.layers[1];
		assert.ok(textLayer.type === "text");

		const second: EditorDocument = {
			...first,
			layers: [first.layers[0], { ...textLayer, text: "SECOND" }],
		};
		projects.queueAutosave(id, second);
		projects.flushAutosave();
		rejectFirst(new Error("First write failed"));
		await tick();
		await tick();
		projects.flushAutosave();
		await tick();
		assert.equal(harness.writes, 2);
		const savedLayer = savedProject(harness, id).document.layers[1];
		assert.ok(savedLayer.type === "text");
		assert.equal(savedLayer.text, "SECOND");
		assert.equal(projects.getAutosaveError(), null);
	});

	test("queueAutosave debounces 500ms, restarts the timer, and shares one slot across projects", async () => {
		fakeTimeouts();
		const harness = createHarness();
		const { projects } = harness;
		const a = await projects.createProject(photo);
		const b = await projects.createProject(photo);

		projects.queueAutosave(a.id, addText(a.document, "A1"));
		jest.advanceTimersByTime(400);
		await tick();
		assert.equal(harness.writes, 0);

		projects.queueAutosave(a.id, addText(a.document, "A2"));
		jest.advanceTimersByTime(400);
		await tick();
		assert.equal(harness.writes, 0);

		projects.queueAutosave(b.id, addText(b.document, "B1"));
		jest.advanceTimersByTime(499);
		await tick();
		assert.equal(harness.writes, 0);

		jest.advanceTimersByTime(1);
		await tick();
		assert.equal(harness.writes, 1);
		assert.equal(harness.files.has(a.id), false);
		assert.equal(harness.files.has(b.id), true);
	});

	test("flushAutosave clears the timer and keeps an error while a newer save is pending", async () => {
		fakeTimeouts();
		jest.spyOn(console, "warn").mockImplementation(() => {});
		let mode: "fail" | "pause" | "ok" = "fail";
		let resolvePaused: (() => void) | undefined;
		const harness = createHarness(async (id, json, files) => {
			if (mode === "fail") throw new Error("Storage unavailable");
			if (mode === "pause") {
				await new Promise<void>((resolve) => {
					resolvePaused = resolve;
				});
			}
			files.set(id, json);
		});
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);

		projects.queueAutosave(id, addText(document, "FAIL"));
		projects.flushAutosave();
		await tick();
		assert.equal(
			projects.getAutosaveError(),
			"Your latest edits couldn't be saved.",
		);

		mode = "pause";
		projects.queueAutosave(id, addText(document, "FIRST"));
		projects.flushAutosave();
		jest.advanceTimersByTime(1000);
		await tick();
		assert.equal(harness.writes, 2);
		assert.ok(resolvePaused);

		projects.queueAutosave(id, addText(document, "SECOND"));
		resolvePaused();
		await tick();
		assert.equal(
			projects.getAutosaveError(),
			"Your latest edits couldn't be saved.",
		);

		mode = "ok";
		projects.flushAutosave();
		await tick();
		assert.equal(projects.getAutosaveError(), null);
	});

	test("a re-queued failed autosave does not schedule a timer", async () => {
		fakeTimeouts();
		jest.spyOn(console, "warn").mockImplementation(() => {});
		const harness = createHarness(async () => {
			throw new Error("Storage unavailable");
		});
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);

		projects.queueAutosave(id, addText(document, "FIRST"));
		projects.flushAutosave();
		await tick();
		assert.equal(harness.writes, 1);

		jest.advanceTimersByTime(5000);
		await tick();
		assert.equal(harness.writes, 1);
	});

	test("a failed autosave on a closed project logs no warning and sets no error", async () => {
		const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
		let rejectWrite: ((error: Error) => void) | undefined;
		const harness = createHarness(async () => {
			await new Promise<void>((_resolve, reject) => {
				rejectWrite = reject;
			});
		});
		const { projects } = harness;
		const { id, document } = await projects.createBlankProject(canvas);

		projects.queueAutosave(id, addText(document, "EDITED"));
		projects.flushAutosave();
		await tick();
		assert.ok(rejectWrite);

		const closing = projects.closeProject(id, document);
		rejectWrite(new Error("Storage unavailable"));
		await closing;
		await tick();
		assert.equal(warn.mock.calls.length, 0);
		assert.equal(projects.getAutosaveError(), null);
	});

	test("closeProject cancels its own pending autosave synchronously without affecting another project", async () => {
		fakeTimeouts();
		const harness = createHarness();
		const { projects } = harness;

		const a = await projects.createBlankProject(canvas);
		projects.queueAutosave(a.id, addText(a.document, "A"));
		const closeA = projects.closeProject(a.id, a.document);
		jest.advanceTimersByTime(1000);
		await closeA;
		await tick();
		assert.equal(harness.writes, 0);

		const b = await projects.createBlankProject(canvas);
		const c = await projects.createProject(photo);
		projects.queueAutosave(c.id, addText(c.document, "C"));
		await projects.closeProject(b.id, b.document);
		jest.advanceTimersByTime(500);
		await tick();
		assert.equal(harness.writes, 1);
		assert.equal(harness.files.has(c.id), true);
	});

	test("successful close drops pending autosave and clears error; failed close keeps state for retry", async () => {
		jest.spyOn(console, "warn").mockImplementation(() => {});
		let fail = true;
		const harness = createHarness(async (id, json, files) => {
			if (fail) throw new Error("Storage unavailable");
			files.set(id, json);
		});
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);
		const edited = addText(document, "EDITED");

		projects.queueAutosave(id, edited);
		projects.flushAutosave();
		await tick();
		assert.equal(
			projects.getAutosaveError(),
			"Your latest edits couldn't be saved.",
		);

		await assert.rejects(
			projects.closeProject(id, edited),
			/Storage unavailable/,
		);
		assert.equal(
			projects.getAutosaveError(),
			"Your latest edits couldn't be saved.",
		);
		assert.equal(projects.hasUnsavedChanges(id, edited), true);

		fail = false;
		await projects.closeProject(id, edited);
		assert.equal(projects.getAutosaveError(), null);
		const writesAfterClose = harness.writes;
		projects.flushAutosave();
		await tick();
		assert.equal(harness.writes, writesAfterClose);
	});

	test("starting or opening a project clears the error and listeners fire only on changes", async () => {
		jest.spyOn(console, "warn").mockImplementation(() => {});
		let fail = false;
		const harness = createHarness(async (id, json, files) => {
			if (fail) throw new Error("Storage unavailable");
			files.set(id, json);
		});
		const { projects } = harness;
		const savedId = await createSavedProject(harness);

		let notifications = 0;
		const unsubscribe = projects.subscribeAutosave(() => {
			notifications++;
		});

		fail = true;
		const first = await projects.createProject(photo);
		projects.queueAutosave(first.id, addText(first.document, "ONE"));
		projects.flushAutosave();
		await tick();
		assert.equal(notifications, 1);

		projects.flushAutosave();
		await tick();
		assert.equal(notifications, 1);

		await projects.createBlankProject(canvas);
		assert.equal(projects.getAutosaveError(), null);
		assert.equal(notifications, 2);

		projects.queueAutosave(first.id, addText(first.document, "TWO"));
		projects.flushAutosave();
		await tick();
		assert.equal(notifications, 3);

		await projects.createProject(photo);
		assert.equal(projects.getAutosaveError(), null);
		assert.equal(notifications, 4);

		projects.queueAutosave(first.id, addText(first.document, "THREE"));
		projects.flushAutosave();
		await tick();
		assert.equal(notifications, 5);

		await projects.openProject(savedId);
		assert.equal(projects.getAutosaveError(), null);
		assert.equal(notifications, 6);

		await projects.createBlankProject(canvas);
		assert.equal(notifications, 6);

		unsubscribe();
		projects.queueAutosave(first.id, addText(first.document, "FOUR"));
		projects.flushAutosave();
		await tick();
		assert.equal(notifications, 6);
	});
});

describe("closing and reopening", () => {
	test("a photo closed without an edit is a project, with a thumbnail", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(
			id,
			document,
			async () => "data:image/a",
		);
		assert.equal(harness.images.get(id)?.has(PHOTO_FILE), true);
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.equal(listed.thumbnail, "data:image/a");
	});

	test("a photo is kept over a reload, and its thumbnail drawn later", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		harness.projects.queueAutosave(id, document);
		harness.projects.flushAutosave();
		await tick();
		harness.restart();

		const [listed] = await harness.projects.listProjects();
		assert.ok(listed?.status === "ready");
		assert.equal(listed.thumbnail, null);
		assert.equal(listed.thumbnailOutdated, true);
		assert.equal(
			await harness.projects.updateThumbnail(id, async () => "data:image/a"),
			"data:image/a",
		);
	});

	test("a photo undone back to how it started is kept", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		harness.projects.queueAutosave(id, addText(document, "UNDONE"));
		harness.projects.flushAutosave();
		await tick();
		await harness.projects.closeProject(id, document);
		assert.equal(savedProject(harness, id).document.layers.length, 1);
	});

	test("a new photo is unsaved until its first save", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		assert.equal(harness.projects.hasUnsavedChanges(id, document), true);
		harness.projects.queueAutosave(id, document);
		harness.projects.flushAutosave();
		await tick();
		assert.equal(harness.projects.hasUnsavedChanges(id, document), false);
	});

	test("closing saves the last edits, and the project is listed", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const [listed] = await harness.projects.listProjects();
		assert.equal(listed.id, id);
		assert.ok(listed.status === "ready");
		assert.equal(listed.label, "CAPTION");
	});

	test("reopening and closing unchanged doesn't save again", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const { updatedAt } = savedProject(harness, id);
		const document = await harness.projects.openProject(id);
		assert.ok(document);
		await harness.projects.closeProject(id, document);
		assert.equal(harness.writes, 1);
		assert.equal(savedProject(harness, id).updatedAt, updatedAt);
	});

	test("a reopened project is kept when its edits are removed", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const document = await harness.projects.openProject(id);
		assert.ok(document);
		await harness.projects.closeProject(id, {
			...document,
			layers: [document.layers[0]],
		});
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		const saved = savedProject(harness, id);
		assert.equal(listed.label, `Photo · ${formatCreatedAt(saved.createdAt)}`);
	});

	test("a blank canvas is a project once edited, with no photo", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createBlankProject(canvas);
		assert.deepEqual(document.layers, []);
		await harness.projects.closeProject(id, addText(document, "CAPTION"));
		assert.equal(harness.images.size, 0);
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.equal(listed.label, "CAPTION");

		const reopened = await harness.projects.openProject(id);
		assert.equal(reopened?.layers.length, 1);
		assert.equal(reopened?.background, "#FFFFFF");
	});

	test("an untouched empty canvas is never stored, and closing drops it", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createBlankProject(canvas);
		assert.equal(harness.projects.hasUnsavedChanges(id, document), false);
		harness.projects.queueAutosave(id, document);
		harness.projects.flushAutosave();
		await tick();
		assert.equal(harness.writes, 0);
		await harness.projects.closeProject(id, document);
		assert.deepEqual(await harness.projects.listProjects(), []);
	});

	for (const [change, changed] of [
		["background", { background: "#000000" }],
		["size", { width: 500 }],
	] as const) {
		test(`an empty canvas with a new ${change} is kept`, async () => {
			const harness = createHarness();
			const { id, document } =
				await harness.projects.createBlankProject(canvas);
			const edited = { ...document, ...changed };
			assert.equal(harness.projects.hasUnsavedChanges(id, edited), true);
			await harness.projects.closeProject(id, edited);
			assert.deepEqual(savedProject(harness, id).document, edited);
		});
	}

	test("a canvas emptied again is dropped, with what autosave stored", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createBlankProject(canvas);
		const url = await harness.projects.addImage(id, "picked", true);
		harness.projects.queueAutosave(id, addPhoto(document, url));
		harness.projects.flushAutosave();
		await tick();
		assert.equal(harness.files.has(id), true);

		await harness.projects.closeProject(id, document);
		assert.equal(harness.files.has(id), false);
		assert.equal(harness.images.has(id), false);
		assert.deepEqual(await harness.projects.listProjects(), []);
	});

	for (const [name, start] of [
		[
			"photo",
			(harness: ReturnType<typeof createHarness>) =>
				harness.projects.createProject(photo),
		],
		[
			"canvas",
			(harness: ReturnType<typeof createHarness>) =>
				harness.projects.createBlankProject(canvas),
		],
	] as const) {
		test(`a reopened ${name} is kept when emptied`, async () => {
			const harness = createHarness();
			const { id, document } = await start(harness);
			await harness.projects.closeProject(id, addText(document, "CAPTION"));
			const reopened = await harness.projects.openProject(id);
			assert.ok(reopened);
			await harness.projects.closeProject(id, { ...reopened, layers: [] });
			assert.deepEqual(savedProject(harness, id).document.layers, []);
		});
	}

	test("a new photo project is kept when its photo is deleted", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(id, { ...document, layers: [] });
		assert.deepEqual(savedProject(harness, id).document.layers, []);
	});

	test("a deleted photo's file goes once the project closes", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		const withoutPhoto = addText({ ...document, layers: [] }, "CAPTION");
		harness.projects.queueAutosave(id, withoutPhoto);
		harness.projects.flushAutosave();
		await tick();
		assert.ok(
			harness.images.get(id)?.has(PHOTO_FILE),
			"undo can bring it back",
		);

		await harness.projects.closeProject(id, withoutPhoto);
		assert.equal(harness.images.has(id), false);
		const reopened = await harness.projects.openProject(id);
		assert.equal(reopened?.layers.length, 1);
	});

	test("a transparent photo is kept as a PNG, not in the photo's file", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject({
			...photo,
			opaque: false,
		});
		assert.equal(imageLayers(document)[0].opaque, false);
		await harness.projects.closeProject(id, addText(document, "CAPTION"));

		const [saved] = imageLayers(savedProject(harness, id).document);
		assert.notEqual(saved.uri, PHOTO_FILE);
		assert.match(saved.uri, /\.png$/);
		assert.deepEqual([...(harness.images.get(id) ?? [])], [saved.uri]);
		const [reopened] = imageLayers(await harness.projects.openProject(id));
		assert.equal(reopened.opaque, false);
	});

	test("opening a project that no longer exists fails", async () => {
		const harness = createHarness();
		await assert.rejects(
			harness.projects.openProject("missing"),
			/no longer exists/,
		);
	});

	test("a photo's preview is kept with it, and found while it's open", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject({
			...photo,
			preview: "picked-preview",
		});
		const [layer] = imageLayers(document);
		assert.equal(
			harness.projects.previewUri(id, layer.uri),
			`preview:${id}/${PHOTO_FILE}`,
		);
		const added = await harness.projects.addImage(
			id,
			"picked",
			true,
			"picked-preview",
		);
		const mask = await harness.projects.addImage(id, "mask", false);
		assert.equal(
			harness.projects.previewUri(id, added),
			added.replace("blob:", "preview:"),
		);
		assert.equal(harness.projects.previewUri(id, mask), null);
		await harness.projects.closeProject(id, addPhoto(document, added));
		assert.equal(harness.projects.previewUri(id, layer.uri), null);
		assert.deepEqual(
			[...(harness.previews.get(id) ?? [])].sort(),
			[PHOTO_FILE, added.slice(`blob:${id}/`.length)].sort(),
		);
	});

	test("reopening finds a kept preview, or makes one that's missing", async () => {
		const made: string[] = [];
		const harness = createHarness(undefined, undefined, async (url, size) => {
			made.push(`${url}:${size.width}x${size.height}`);
			return "made-preview";
		});
		const { id, document } = await harness.projects.createProject({
			...photo,
			preview: "picked-preview",
		});
		await harness.projects.closeProject(id, addText(document, "CAPTION"));

		const kept = await harness.projects.openProject(id);
		const url = imageLayers(kept)[0].uri;
		assert.equal(
			harness.projects.previewUri(id, url),
			`preview:${id}/${PHOTO_FILE}`,
		);
		assert.deepEqual(made, []);
		assert.ok(kept);
		await harness.projects.closeProject(id, kept);

		// Purged, or saved before previews were kept.
		harness.previews.delete(id);
		const rebuilt = await harness.projects.openProject(id);
		assert.deepEqual(made, [`${url}:400x300`]);
		assert.equal(
			harness.projects.previewUri(id, url),
			`preview:${id}/${PHOTO_FILE}`,
		);
		assert.equal(harness.previews.get(id)?.has(PHOTO_FILE), true);
		assert.ok(rebuilt);
		await harness.projects.closeProject(id, rebuilt);
	});

	test("missing previews are made one at a time, once for layers sharing a file", async () => {
		let active = 0;
		let mostActive = 0;
		const made: string[] = [];
		const harness = createHarness(undefined, undefined, async (url) => {
			active += 1;
			mostActive = Math.max(mostActive, active);
			await new Promise((resolve) => setTimeout(resolve, 0));
			active -= 1;
			made.push(url);
			return "made-preview";
		});
		const { id, document } = await harness.projects.createProject(photo);
		let edited = document;
		for (let i = 0; i < 3; i++) {
			const url = await harness.projects.addImage(id, `picked-${i}`, true);
			edited = addPhoto(addPhoto(edited, url), url);
		}
		await harness.projects.closeProject(id, edited);

		await harness.projects.openProject(id);
		assert.equal(made.length, 4);
		assert.equal(new Set(made).size, 4);
		assert.equal(mostActive, 1);
	});

	test("an image too small for a preview, or one that fails, opens without", async () => {
		const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
		let fail = false;
		const harness = createHarness(undefined, undefined, async () => {
			if (fail) throw new Error("Couldn't read the photo.");
			return null;
		});
		const id = await createSavedProject(harness);
		const small = await harness.projects.openProject(id);
		assert.ok(small);
		assert.equal(
			harness.projects.previewUri(id, imageLayers(small)[0].uri),
			null,
		);
		assert.equal(warn.mock.calls.length, 0);
		await harness.projects.closeProject(id, small);

		fail = true;
		const failed = await harness.projects.openProject(id);
		assert.ok(failed);
		assert.equal(
			harness.projects.previewUri(id, imageLayers(failed)[0].uri),
			null,
		);
		assert.equal(warn.mock.calls.length, 1);
	});

	test("a closed project holds no URLs", async () => {
		const harness = createHarness(
			undefined,
			undefined,
			async () => "made-preview",
		);
		const { id, document } = await harness.projects.createProject({
			...photo,
			preview: "picked-preview",
		});
		const added = await harness.projects.addImage(
			id,
			"picked",
			true,
			"picked-preview",
		);
		await harness.projects.closeProject(id, addPhoto(document, added));
		const reopened = await harness.projects.openProject(id);
		assert.ok(reopened);
		await harness.projects.closeProject(id, reopened);

		// Two images and their previews, twice over.
		assert.equal(harness.issued.length, 8);
		assert.deepEqual([...harness.released].sort(), [...harness.issued].sort());
	});

	test("an image no layer uses goes with its preview", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.addImage(id, "picked", true, "picked-preview");
		assert.equal(harness.previews.get(id)?.size, 1);
		await harness.projects.closeProject(id, addText(document, "CAPTION"));
		assert.equal(harness.previews.has(id), false);
	});

	test("deleting a project leaves none of its previews", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject({
			...photo,
			preview: "preview",
		});
		await harness.projects.closeProject(id, addText(document, "TEXT"));
		assert.equal(harness.previews.has(id), true);

		await harness.projects.deleteProject(id);
		assert.equal(harness.previews.has(id), false);
	});
});

describe("renaming the open project", () => {
	test("a saved project takes the name now and keeps its place in the list", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const { updatedAt } = savedProject(harness, id);
		await harness.projects.openProject(id);
		await harness.projects.renameOpenProject(id, "  Trip\n to   Rome ");
		assert.equal(harness.projects.openProjectName(id), "Trip to Rome");
		assert.equal(savedProject(harness, id).name, "Trip to Rome");
		assert.equal(savedProject(harness, id).updatedAt, updatedAt);
	});

	test("naming an untouched empty canvas stores it without moving it", async () => {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const harness = createHarness();
		const { id, document } = await harness.projects.createBlankProject(canvas);
		await harness.projects.renameOpenProject(id, "Keeper");
		const saved = savedProject(harness, id);
		assert.equal(saved.name, "Keeper");
		assert.equal(saved.updatedAt, saved.createdAt);
		assert.equal(harness.projects.hasUnsavedChanges(id, document), false);

		await harness.projects.closeProject(id, document);
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.equal(listed.label, "Keeper");
		assert.equal(listed.updatedAt, saved.createdAt);
	});

	test("an empty canvas whose name is cleared again is dropped", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createBlankProject(canvas);
		await harness.projects.renameOpenProject(id, "Keeper");
		await harness.projects.renameOpenProject(id, "  ");
		await harness.projects.closeProject(id, document);
		assert.equal(harness.files.has(id), false);
	});

	test("a blank name doesn't store an untouched empty canvas", async () => {
		const harness = createHarness();
		const { id } = await harness.projects.createBlankProject(canvas);
		await harness.projects.renameOpenProject(id, "  ");
		assert.equal(harness.writes, 0);
	});

	test("a blank name clears it", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		await harness.projects.openProject(id);
		await harness.projects.renameOpenProject(id, "Named");
		await harness.projects.renameOpenProject(id, "  ");
		assert.equal(harness.projects.openProjectName(id), null);
		assert.equal(savedProject(harness, id).name, undefined);
	});
});

describe("added photos", () => {
	test("each is saved as a file of its own, and reopens", async () => {
		const harness = createHarness();
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);
		const url = await projects.addImage(id, "picked-2", true);
		await projects.closeProject(id, addPhoto(document, url));

		const files = imageLayers(savedProject(harness, id).document).map(
			(layer) => layer.uri,
		);
		assert.equal(files[0], PHOTO_FILE);
		assert.notEqual(files[1], PHOTO_FILE);
		assert.ok(isImageFile(files[1]), files[1]);
		assert.deepEqual([...(harness.images.get(id) ?? [])], files);

		const reopened = await projects.openProject(id);
		assert.deepEqual(
			imageLayers(reopened).map((layer) => layer.uri),
			files.map((file) => `blob:${id}/${file}`),
		);
	});

	test("a transparent one is saved as a PNG, and reopens as one", async () => {
		const harness = createHarness();
		const { projects } = harness;
		const { id, document } = await projects.createBlankProject(canvas);
		const url = await projects.addImage(id, "picked", false);
		await projects.closeProject(id, {
			...document,
			layers: [createImageLayer(document, url, 400, 300, false)],
		});

		const [saved] = imageLayers(savedProject(harness, id).document);
		assert.match(saved.uri, /\.png$/);
		assert.ok(isImageFile(saved.uri), saved.uri);
		const [reopened] = imageLayers(await projects.openProject(id));
		assert.equal(reopened.opaque, false);
	});

	test("a blank canvas can hold several", async () => {
		const harness = createHarness();
		const { projects } = harness;
		const { id, document } = await projects.createBlankProject(canvas);
		const first = await projects.addImage(id, "picked-1", true);
		const second = await projects.addImage(id, "picked-2", true);
		assert.notEqual(first, second);
		await projects.closeProject(
			id,
			addPhoto(addPhoto(document, first), second),
		);
		assert.equal(harness.images.get(id)?.size, 2);
		const reopened = await projects.openProject(id);
		assert.equal(imageLayers(reopened).length, 2);
	});

	test("a file stays while any layer uses it, until the project closes", async () => {
		const harness = createHarness();
		const { projects } = harness;
		const { id, document } = await projects.createBlankProject(canvas);
		const url = await projects.addImage(id, "picked", true);
		// A duplicate shares its original's file.
		const copies = addPhoto(addPhoto(document, url), url);
		await projects.closeProject(id, {
			...copies,
			layers: copies.layers.slice(1),
		});
		assert.equal(harness.images.get(id)?.size, 1);

		const reopened = await projects.openProject(id);
		assert.ok(reopened);
		const withoutPhoto = addText({ ...reopened, layers: [] }, "CAPTION");
		projects.queueAutosave(id, withoutPhoto);
		projects.flushAutosave();
		await tick();
		assert.equal(harness.images.get(id)?.size, 1, "undo can bring it back");

		await projects.closeProject(id, withoutPhoto);
		assert.equal(harness.images.has(id), false);
	});

	test("a mask is kept with the project while its layer uses it", async () => {
		const harness = createHarness();
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);
		const mask = await projects.addImage(id, "mask", false);
		const [layer] = imageLayers(document);
		const cut = { ...document, layers: [withMask(layer, mask)] };
		await projects.closeProject(id, cut);

		const [saved] = imageLayers(savedProject(harness, id).document);
		assert.ok(saved.mask && isImageFile(saved.mask), saved.mask);
		assert.equal(harness.images.get(id)?.size, 2);
		const [reopened] = imageLayers(await projects.openProject(id));
		assert.equal(reopened.mask, `blob:${id}/${saved.mask}`);

		// Taken back off, the mask's file goes once the project closes.
		await projects.closeProject(id, {
			...cut,
			layers: [withMask(reopened, null)],
		});
		assert.deepEqual([...(harness.images.get(id) ?? [])], [PHOTO_FILE]);
	});

	test("closing removes files an earlier session left behind", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		harness.images.get(id)?.add("image-leftover.jpg");
		const document = await harness.projects.openProject(id);
		assert.ok(document);
		await harness.projects.closeProject(id, document);
		assert.deepEqual([...(harness.images.get(id) ?? [])], [PHOTO_FILE]);
	});

	test("closing frees every image's URL", async () => {
		const harness = createHarness();
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);
		const url = await projects.addImage(id, "picked", true);
		await projects.closeProject(id, addPhoto(document, url));
		assert.deepEqual(
			harness.released.toSorted(),
			[`blob:${id}/${PHOTO_FILE}`, url].toSorted(),
		);
	});

	test("opening fails when an image is missing, and frees the others", async () => {
		const harness = createHarness();
		const { projects } = harness;
		const { id, document } = await projects.createProject(photo);
		const url = await projects.addImage(id, "picked", true);
		await projects.closeProject(id, addPhoto(document, url));
		harness.released.length = 0;
		harness.images.get(id)?.delete(url.slice(`blob:${id}/`.length));

		await assert.rejects(projects.openProject(id), /Missing image/);
		assert.deepEqual(harness.released, [`blob:${id}/${PHOTO_FILE}`]);
	});

	test("a photo from outside the project can't be saved", async () => {
		jest.spyOn(console, "warn").mockImplementation(() => {});
		const harness = createHarness();
		const { projects } = harness;
		const { id, document } = await projects.createBlankProject(canvas);
		projects.queueAutosave(id, addPhoto(document, "file:///elsewhere.jpg"));
		projects.flushAutosave();
		await tick();
		assert.equal(harness.files.size, 0);
		assert.equal(
			projects.getAutosaveError(),
			"Your latest edits couldn't be saved.",
		);
	});

	test("adding to a project that isn't open fails", async () => {
		const harness = createHarness();
		const { projects } = harness;
		await assert.rejects(
			projects.addImage("missing", "picked", true),
			/isn't open/,
		);
		const { id, document } = await projects.createBlankProject(canvas);
		await projects.closeProject(id, document);
		await assert.rejects(projects.addImage(id, "picked", true), /isn't open/);
	});

	test("a project naming image files this version doesn't write is unavailable", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const saved = savedProject(harness, id);
		const [photoLayer] = imageLayers(saved.document);
		const sticker = { ...photoLayer, id: "sticker", uri: "stickers/cat.png" };
		harness.files.set(
			id,
			JSON.stringify({
				...saved,
				document: {
					...saved.document,
					layers: [...saved.document.layers, sticker],
				},
			}),
		);
		assert.deepEqual(await harness.projects.listProjects(), [
			{ id, status: "unavailable" },
		]);
		assert.equal(await harness.projects.openProject(id), null);
	});
});

describe("thumbnails", () => {
	const render =
		(url: string, drawn: EditorDocument[] = []) =>
		async (document: EditorDocument) => {
			drawn.push(document);
			return url;
		};

	test("closing renders the saved edits, and the list shows them", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		const edited = addText(document, "CAPTION");
		const drawn: EditorDocument[] = [];
		await harness.projects.closeProject(
			id,
			edited,
			render("data:image/a", drawn),
		);

		assert.deepEqual(drawn, [edited]);
		const saved = savedProject(harness, id);
		assert.deepEqual(saved.thumbnail, {
			url: "data:image/a",
			updatedAt: saved.updatedAt,
			drawingVersion: THUMBNAIL_DRAWING_VERSION,
		});
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.equal(listed.thumbnail, "data:image/a");
	});

	test("an up-to-date thumbnail isn't rendered again", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(
			id,
			addText(document, "CAPTION"),
			render("data:image/a"),
		);
		const reopened = await harness.projects.openProject(id);
		assert.ok(reopened);
		const drawn: EditorDocument[] = [];
		await harness.projects.closeProject(
			id,
			reopened,
			render("data:image/b", drawn),
		);
		assert.equal(drawn.length, 0);
	});

	for (const [name, redact, expected] of [
		["an old one over a redaction is redrawn", true, "data:image/b"],
		["an old one with nothing redacted is kept", false, "data:image/a"],
	] as const) {
		test(`closing without an edit: ${name}`, async () => {
			const harness = createHarness();
			const { id, document } = await harness.projects.createProject(photo);
			const edited = addText(document, "SECRET");
			await harness.projects.closeProject(
				id,
				redact ? addRedaction(edited) : edited,
				render("data:image/a"),
			);
			saveAsOlderBuild(harness, id);
			const reopened = await harness.projects.openProject(id);
			assert.ok(reopened);
			await harness.projects.closeProject(id, reopened, render("data:image/b"));
			assert.equal(savedProject(harness, id).thumbnail?.url, expected);
			const [listed] = await harness.projects.listProjects();
			assert.ok(listed.status === "ready");
			assert.equal(listed.thumbnail, expected);
			assert.equal(listed.thumbnailOutdated, false);
		});
	}

	test("saves keep the old thumbnail until closing replaces it", async () => {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(
			id,
			addText(document, "FIRST"),
			render("data:image/a"),
		);
		const reopened = await harness.projects.openProject(id);
		assert.ok(reopened);
		const edited = addText(reopened, "SECOND");
		harness.projects.queueAutosave(id, edited);
		harness.projects.flushAutosave();
		await tick();
		const autosaved = savedProject(harness, id);
		assert.equal(autosaved.thumbnail?.url, "data:image/a");
		assert.notEqual(autosaved.thumbnail?.updatedAt, autosaved.updatedAt);

		await harness.projects.closeProject(id, edited, render("data:image/b"));
		const closed = savedProject(harness, id);
		assert.deepEqual(closed.thumbnail, {
			url: "data:image/b",
			updatedAt: closed.updatedAt,
			drawingVersion: THUMBNAIL_DRAWING_VERSION,
		});
	});

	test("a save in the same millisecond as the old thumbnail still withholds it", async () => {
		const fixedNow = 1_700_000_000_000;
		jest.spyOn(Date, "now").mockReturnValue(fixedNow);
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(id, document, render("data:image/old"));
		const reopened = await harness.projects.openProject(id);
		assert.ok(reopened);

		const redacted = addRedaction(reopened);
		harness.projects.queueAutosave(id, redacted);
		harness.projects.flushAutosave();
		await tick();

		const autosaved = savedProject(harness, id);
		assert.notEqual(autosaved.updatedAt, autosaved.thumbnail?.updatedAt);
		const listed = await harness.projects.listProject(id);
		assert.ok(listed?.status === "ready");
		assert.equal(listed.thumbnail, null);
		assert.equal(listed.thumbnailOutdated, true);
	});

	test("a thumbnail that fails to render doesn't stop closing", async () => {
		jest.spyOn(console, "warn").mockImplementation(() => {});
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(
			id,
			addText(document, "CAPTION"),
			async () => {
				throw new Error("Couldn't draw");
			},
		);
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.equal(listed.label, "CAPTION");
		assert.equal(listed.thumbnail, null);
	});
});
