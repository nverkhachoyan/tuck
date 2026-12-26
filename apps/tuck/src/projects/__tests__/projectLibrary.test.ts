/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, jest, test } from "@jest/globals";
import { type EditorDocument, THUMBNAIL_DRAWING_VERSION } from "@/editor/core";
import { isProjectOpenElsewhere } from "../projectContract";
import { PHOTO_FILE, PROJECT_VERSION, type SavedProject } from "../projectFile";
import { decodeUtf8, unpackZip } from "../storedZip";
import {
	TUCK_ARCHIVE_FORMAT,
	TUCK_ARCHIVE_VERSION,
	type TuckArchiveManifest,
	unpackTuckArchive,
} from "../tuckArchive";
import {
	addPhoto,
	addRedaction,
	addText,
	createHarness,
	createSavedProject,
	imageLayers,
	photo,
	saveAsOlderBuild,
	savedProject,
	tick,
} from "./testStorage";

describe("thumbnails after a session that ended without closing", () => {
	const render =
		(url: string, drawn: EditorDocument[] = []) =>
		async (document: EditorDocument) => {
			drawn.push(document);
			return url;
		};

	// A project whose latest edit was autosaved, in a session that then ended.
	async function autosaveAndRestart(
		harness: ReturnType<typeof createHarness>,
		id: string,
		document: EditorDocument,
	) {
		harness.projects.queueAutosave(id, document);
		harness.projects.flushAutosave();
		await tick();
		harness.restart();
	}

	async function listedProject(harness: ReturnType<typeof createHarness>) {
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		return listed;
	}

	test("a missing one is listed as outdated, then rendered and kept", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await autosaveAndRestart(harness, id, addText(document, "CAPTION"));
		const before = savedProject(harness, id);
		const listed = await listedProject(harness);
		assert.equal(listed.thumbnail, null);
		assert.equal(listed.thumbnailOutdated, true);

		const drawn: EditorDocument[] = [];
		assert.equal(
			await harness.projects.updateThumbnail(id, render("data:image/a", drawn)),
			"data:image/a",
		);
		const photoUrl = `blob:${id}/${PHOTO_FILE}`;
		assert.deepEqual(
			imageLayers(drawn[0]).map((layer) => layer.uri),
			[photoUrl],
		);
		assert.ok(harness.released.includes(photoUrl));
		const after = savedProject(harness, id);
		assert.deepEqual(after, {
			...before,
			thumbnail: {
				url: "data:image/a",
				updatedAt: before.updatedAt,
				drawingVersion: THUMBNAIL_DRAWING_VERSION,
			},
		});
		const updated = await listedProject(harness);
		assert.equal(updated.thumbnail, "data:image/a");
		assert.equal(updated.thumbnailOutdated, false);
	});

	test("an older one is replaced", async () => {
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
		await autosaveAndRestart(harness, id, addText(reopened, "SECOND"));
		const listed = await listedProject(harness);
		assert.equal(listed.thumbnail, null);
		assert.equal(listed.thumbnailOutdated, true);

		await harness.projects.updateThumbnail(id, render("data:image/b"));
		const saved = savedProject(harness, id);
		assert.deepEqual(saved.thumbnail, {
			url: "data:image/b",
			updatedAt: saved.updatedAt,
			drawingVersion: THUMBNAIL_DRAWING_VERSION,
		});
	});

	test("an up-to-date one isn't rendered again", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(
			id,
			addText(document, "CAPTION"),
			render("data:image/a"),
		);
		const writes = harness.writes;
		const drawn: EditorDocument[] = [];
		assert.equal(
			await harness.projects.updateThumbnail(id, render("data:image/b", drawn)),
			null,
		);
		assert.equal(drawn.length, 0);
		assert.equal(harness.writes, writes);
	});

	test("a project open here or in another tab is left alone", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await autosaveAndRestart(harness, id, addText(document, "CAPTION"));
		const before = harness.files.get(id);

		harness.openElsewhere.add(id);
		assert.equal(
			await harness.projects.updateThumbnail(id, render("data:image/a")),
			null,
		);
		harness.openElsewhere.delete(id);

		assert.ok(await harness.projects.openProject(id));
		const drawn: EditorDocument[] = [];
		assert.equal(
			await harness.projects.updateThumbnail(id, render("data:image/a", drawn)),
			null,
		);
		assert.equal(drawn.length, 0);
		assert.equal(harness.files.get(id), before);
	});

	test("a project saved again while rendering keeps that save", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await autosaveAndRestart(harness, id, addText(document, "CAPTION"));
		const saved = savedProject(harness, id);
		const newer = JSON.stringify({ ...saved, updatedAt: saved.updatedAt + 1 });

		const thumbnail = await harness.projects.updateThumbnail(id, async () => {
			harness.files.set(id, newer);
			return "data:image/a";
		});
		assert.equal(thumbnail, null);
		assert.equal(harness.files.get(id), newer);
	});

	test("a failure is logged, frees the images, and changes nothing", async () => {
		const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await autosaveAndRestart(harness, id, addText(document, "CAPTION"));
		const before = harness.files.get(id);

		const thumbnail = await harness.projects.updateThumbnail(id, async () => {
			throw new Error("Couldn't draw");
		});
		assert.equal(thumbnail, null);
		assert.equal(warn.mock.calls.length, 1);
		assert.ok(harness.released.includes(`blob:${id}/${PHOTO_FILE}`));
		assert.equal(harness.files.get(id), before);
	});
});

describe("thumbnails drawn before a redaction fix", () => {
	async function saveOld(harness: ReturnType<typeof createHarness>) {
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(
			id,
			addRedaction(addText(document, "SECRET")),
			async () => "data:image/old",
		);
		saveAsOlderBuild(harness, id);
		return id;
	}

	test("isn't listed, is drawn once more, and then stays", async () => {
		const harness = createHarness();
		const id = await saveOld(harness);
		const [before] = await harness.projects.listProjects();
		assert.ok(before.status === "ready");
		assert.equal(before.thumbnail, null);
		assert.equal(before.thumbnailOutdated, true);

		assert.equal(
			await harness.projects.updateThumbnail(id, async () => "data:image/new"),
			"data:image/new",
		);
		assert.equal(
			savedProject(harness, id).thumbnail?.drawingVersion,
			THUMBNAIL_DRAWING_VERSION,
		);
		const [after] = await harness.projects.listProjects();
		assert.ok(after.status === "ready");
		assert.equal(after.thumbnail, "data:image/new");
		assert.equal(after.thumbnailOutdated, false);
		assert.equal(
			await harness.projects.updateThumbnail(id, async () => "data:image/b"),
			null,
		);
	});

	test("stays unlisted in a copy", async () => {
		const harness = createHarness();
		const id = await saveOld(harness);
		await harness.projects.duplicateProject(id, "Copy");
		const projects = await harness.projects.listProjects();
		assert.equal(projects.length, 2);
		for (const project of projects) {
			assert.ok(project.status === "ready");
			assert.equal(project.thumbnail, null);
			assert.equal(project.thumbnailOutdated, true);
		}
	});

	test("a copy of a redrawn one keeps its drawing version", async () => {
		const harness = createHarness();
		const id = await saveOld(harness);
		await harness.projects.updateThumbnail(id, async () => "data:image/new");
		await harness.projects.duplicateProject(id, "Copy");
		const projects = await harness.projects.listProjects();
		for (const project of projects) {
			assert.ok(project.status === "ready");
			assert.equal(project.thumbnail, "data:image/new");
			assert.equal(project.thumbnailOutdated, false);
		}
	});
});

describe("pictures older than the last edit", () => {
	const deleteTopLayer = (document: EditorDocument): EditorDocument => ({
		...document,
		layers: document.layers.slice(0, -1),
	});

	// A project with a picture, then edited by a session that never closed it.
	async function editAndRestart(
		harness: ReturnType<typeof createHarness>,
		edit = deleteTopLayer,
	) {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const { id, document } = await harness.projects.createProject(photo);
		const captioned = addText(document, "SECRET");
		await harness.projects.closeProject(
			id,
			captioned,
			async () => "data:image/bare",
		);
		const reopened = await harness.projects.openProject(id);
		assert.ok(reopened);
		const withheld: string[] = [];
		harness.projects.subscribeThumbnailWithheld((from) => withheld.push(from));
		harness.projects.queueAutosave(id, edit(reopened));
		harness.projects.flushAutosave();
		await tick();
		harness.restart();
		return { id, withheld };
	}

	async function onlyProject(harness: ReturnType<typeof createHarness>) {
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		return listed;
	}

	for (const [name, edit] of [
		["a redaction", addRedaction],
		["a deleted layer", deleteTopLayer],
	] as const) {
		test(`isn't listed once ${name} is saved, and is drawn again`, async () => {
			const harness = createHarness();
			const { id, withheld } = await editAndRestart(harness, edit);
			assert.deepEqual(withheld, [id]);
			const listed = await onlyProject(harness);
			assert.equal(listed.thumbnail, null);
			assert.equal(listed.thumbnailOutdated, true);

			assert.equal(
				await harness.projects.updateThumbnail(
					id,
					async () => "data:image/new",
				),
				"data:image/new",
			);
			assert.equal((await onlyProject(harness)).thumbnail, "data:image/new");
		});
	}

	test("is announced to other tabs before the edit is saved", async () => {
		const harness = createHarness();
		const { id } = await editAndRestart(harness);
		assert.deepEqual(harness.announced.slice(-2), [
			{ type: "saving", id },
			{ type: "saved", id },
		]);

		harness.announced.length = 0;
		await harness.projects.updateThumbnail(id, async () => "data:image/new");
		await harness.projects.renameProject(id, "Named");
		assert.deepEqual(harness.announced, [
			{ type: "saved", id },
			{ type: "saved", id },
		]);
	});

	test("stays unlisted when drawing it again fails", async () => {
		jest.spyOn(console, "warn").mockImplementation(() => {});
		const harness = createHarness();
		const { id } = await editAndRestart(harness);
		assert.equal(
			await harness.projects.updateThumbnail(id, async () => {
				throw new Error("Couldn't draw");
			}),
			null,
		);
		assert.equal((await onlyProject(harness)).thumbnail, null);
	});

	test("isn't listed from a summary an earlier build kept", async () => {
		const harness = createHarness();
		const { id } = await editAndRestart(harness);
		const kept = harness.summaries.get(id);
		assert.ok(kept);
		const { thumbnail } = savedProject(harness, id);
		assert.equal(thumbnail?.url, "data:image/bare");
		harness.summaries.set(id, {
			json: kept.json,
			summary: JSON.stringify({
				...JSON.parse(kept.summary),
				version: `6.6.${THUMBNAIL_DRAWING_VERSION}`,
				thumbnail,
			}),
		});

		assert.equal((await onlyProject(harness)).thumbnail, null);
	});

	for (const [name, change] of [
		[
			"a rename",
			async (harness: ReturnType<typeof createHarness>, id: string) => {
				await harness.projects.renameProject(id, "Renamed");
			},
		],
		[
			"a copy",
			async (harness: ReturnType<typeof createHarness>, id: string) => {
				await harness.projects.duplicateProject(id, "Copy");
			},
		],
		[
			"a change of template",
			async (harness: ReturnType<typeof createHarness>, id: string) => {
				await harness.projects.setProjectTemplate(id, true);
			},
		],
	] as const) {
		test(`stays unlisted after ${name}`, async () => {
			const harness = createHarness();
			const { id } = await editAndRestart(harness);
			await change(harness, id);
			for (const listed of await harness.projects.listProjects()) {
				assert.ok(listed.status === "ready");
				assert.equal(listed.thumbnail, null);
				assert.equal(listed.thumbnailOutdated, true);
			}
		});
	}
});

describe("listing and deleting", () => {
	test("listing removes never-saved projects and keeps unreadable ones", async () => {
		const harness = createHarness();
		harness.images.set("abandoned", new Set([PHOTO_FILE, "image-a.jpg"]));
		const newer: Partial<SavedProject> = { version: PROJECT_VERSION + 1 };
		harness.files.set("newer", JSON.stringify(newer));
		harness.images.set("newer", new Set([PHOTO_FILE]));
		assert.deepEqual(await harness.projects.listProjects(), [
			{ id: "newer", status: "unavailable" },
		]);
		assert.equal(harness.images.has("abandoned"), false);
	});

	test("lists each project's size and creation time", async () => {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(id, addText(document, "CAPTION"));
		const { createdAt } = savedProject(harness, id);
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.deepEqual(
			[listed.width, listed.height, listed.createdAt],
			[photo.width, photo.height, createdAt],
		);
		assert.ok(listed.updatedAt > createdAt);
	});

	test("deleting removes a saved project", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		await harness.projects.deleteProject(id);
		assert.equal(harness.files.has(id), false);
		assert.deepEqual(await harness.projects.listProjects(), []);
	});
});

describe("listing from summaries", () => {
	const only = async (harness: ReturnType<typeof createHarness>) => {
		const listed = await harness.projects.listProjects();
		assert.equal(listed.length, 1);
		return listed[0];
	};

	test("saved projects are listed without reading their files", async () => {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(
			id,
			addText(document, "CAPTION"),
			async () => "data:image/a",
		);
		await harness.projects.renameProject(id, "Trip");
		await harness.projects.duplicateProject(id, "Trip copy");
		harness.reads.length = 0;
		const listed = await harness.projects.listProjects();
		assert.deepEqual(harness.reads, []);

		// The same list as one made from the files.
		harness.summaries.clear();
		assert.deepEqual(await harness.projects.listProjects(), listed);
		assert.equal(harness.reads.length, 2);
		assert.deepEqual(
			listed.map((project) =>
				project.status === "ready" ? project.label : null,
			),
			["Trip copy", "Trip"],
		);
	});

	test("every save of an open project updates its summary", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const reopened = await harness.projects.openProject(id);
		assert.ok(reopened);
		harness.projects.queueAutosave(id, addText(reopened, "NEWER"));
		harness.projects.flushAutosave();
		await tick();
		harness.restart();
		harness.reads.length = 0;
		let listed = await only(harness);
		assert.ok(listed.status === "ready");
		assert.equal(listed.label, "NEWER");
		assert.equal(listed.updatedAt, savedProject(harness, id).updatedAt);

		await harness.projects.openProject(id);
		await harness.projects.renameOpenProject(id, "Trip");
		harness.restart();
		harness.reads.length = 0;
		listed = await only(harness);
		assert.ok(listed.status === "ready");
		assert.equal(listed.label, "Trip");
		assert.deepEqual(harness.reads, []);
	});

	for (const [name, spoil] of [
		["missing", () => null],
		["cut short", (summary: string) => summary.slice(0, -10)],
		["not a summary", () => "[]"],
		[
			"another version's",
			(summary: string) =>
				JSON.stringify({ ...JSON.parse(summary), version: "999.1" }),
		],
	] as [string, (summary: string) => string | null][]) {
		test(`a summary that's ${name} is made again, once`, async () => {
			const harness = createHarness();
			const id = await createSavedProject(harness);
			const before = await only(harness);
			const kept = harness.summaries.get(id);
			assert.ok(kept);
			const summary = spoil(kept.summary);
			if (summary === null) harness.summaries.delete(id);
			else harness.summaries.set(id, { ...kept, summary });
			harness.reads.length = 0;
			assert.deepEqual(await only(harness), before);
			assert.deepEqual(harness.reads, [id]);
			assert.deepEqual(await only(harness), before);
			assert.deepEqual(harness.reads, [id]);
			assert.deepEqual(harness.summaries.get(id), kept);
		});
	}

	test("a save that stopped before its summary is still listed as saved", async () => {
		let stop = false;
		const harness = createHarness(async (id, json, files) => {
			files.set(id, json);
			if (stop) throw new Error("Stopped");
		});
		const id = await createSavedProject(harness);
		stop = true;
		await assert.rejects(harness.projects.renameProject(id, "Trip"));
		harness.restart();
		const listed = await only(harness);
		assert.ok(listed.status === "ready");
		assert.equal(listed.label, "Trip");
	});

	test("a newer version's project is unavailable, whatever its summary", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const kept = harness.summaries.get(id);
		assert.ok(kept);
		const json = JSON.stringify({
			...savedProject(harness, id),
			version: PROJECT_VERSION + 1,
		});
		const summary = JSON.stringify({
			...JSON.parse(kept.summary),
			version: `${PROJECT_VERSION + 1}.1`,
		});
		harness.files.set(id, json);
		harness.summaries.set(id, { json, summary });
		assert.deepEqual(await only(harness), { id, status: "unavailable" });
		assert.equal(harness.files.get(id), json);
	});

	test("an unnamed project without text is dated when it's listed", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		const url = await harness.projects.addImage(id, "added", true);
		await harness.projects.closeProject(id, addPhoto(document, url));
		jest
			.spyOn(Date.prototype, "toLocaleString")
			.mockImplementation(() => "24 okt. 15:15");
		const listed = await only(harness);
		assert.ok(listed.status === "ready");
		assert.equal(listed.label, "Photo · 24 okt. 15:15");
	});
});

describe("renaming and duplicating", () => {
	async function listed(harness: ReturnType<typeof createHarness>) {
		return (await harness.projects.listProjects()).map((project) =>
			project.status === "ready" ? project.label : project.status,
		);
	}

	test("a renamed project is listed by its name, in its place", async () => {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const harness = createHarness();
		const first = await createSavedProject(harness);
		await createSavedProject(harness);
		const { updatedAt } = savedProject(harness, first);
		await harness.projects.renameProject(first, "  Trip\n  to   Rome ");
		assert.equal(savedProject(harness, first).name, "Trip to Rome");
		assert.equal(savedProject(harness, first).updatedAt, updatedAt);
		assert.deepEqual(await listed(harness), ["CAPTION", "Trip to Rome"]);
	});

	test("a blank name lists it by its text again", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		await harness.projects.renameProject(id, "Named");
		await harness.projects.renameProject(id, "   ");
		assert.equal(savedProject(harness, id).name, undefined);
		assert.deepEqual(await listed(harness), ["CAPTION"]);
	});

	test("a name outlasts reopening, autosaving, and closing", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		await harness.projects.renameProject(id, "Keeper");
		const reopened = await harness.projects.openProject(id);
		assert.ok(reopened);
		const edited = addText(reopened, "MORE");
		harness.projects.queueAutosave(id, edited);
		harness.projects.flushAutosave();
		await tick();
		assert.equal(savedProject(harness, id).name, "Keeper");
		await harness.projects.closeProject(id, edited, async () => "data:image/a");
		assert.equal(savedProject(harness, id).name, "Keeper");
		assert.equal(savedProject(harness, id).thumbnail?.url, "data:image/a");
	});

	test("an open project gives its name, and an unnamed one none", async () => {
		const harness = createHarness();
		const named = await createSavedProject(harness);
		const unnamed = await createSavedProject(harness);
		await harness.projects.renameProject(named, "Keeper");
		assert.equal(harness.projects.openProjectName(named), null);
		await harness.projects.openProject(named);
		await harness.projects.openProject(unnamed);
		assert.equal(harness.projects.openProjectName(named), "Keeper");
		assert.equal(harness.projects.openProjectName(unnamed), null);
		assert.equal(
			harness.projects.openProjectCreatedAt(named),
			savedProject(harness, named).createdAt,
		);
		assert.equal(harness.projects.openProjectCreatedAt("missing"), null);
	});

	test("a copy has the document and the images it uses, on top", async () => {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		await harness.projects.closeProject(
			id,
			addText(document, "CAPTION"),
			async () => "data:image/a",
		);
		await createSavedProject(harness);
		// Left behind by an earlier session; no layer uses it.
		harness.images.get(id)?.add("image-old.jpg");

		await harness.projects.duplicateProject(id, "CAPTION copy");
		assert.deepEqual(await listed(harness), [
			"CAPTION copy",
			"CAPTION",
			"CAPTION",
		]);
		const [copy] = await harness.projects.listProjects();
		assert.notEqual(copy.id, id);
		const original = savedProject(harness, id);
		const copied = savedProject(harness, copy.id);
		assert.deepEqual(copied.document, original.document);
		assert.deepEqual([...(harness.images.get(copy.id) ?? [])], [PHOTO_FILE]);
		// Its thumbnail shows it as it is, so closing it won't draw another.
		assert.deepEqual(copied.thumbnail, {
			url: "data:image/a",
			updatedAt: copied.updatedAt,
			drawingVersion: THUMBNAIL_DRAWING_VERSION,
		});
		const reopened = await harness.projects.openProject(copy.id);
		assert.deepEqual(
			imageLayers(reopened)[0].uri,
			`blob:${copy.id}/${PHOTO_FILE}`,
		);
	});

	test("a copy of an out-of-date thumbnail is still out of date", async () => {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const saved = savedProject(harness, id);
		harness.files.set(
			id,
			JSON.stringify({
				...saved,
				thumbnail: { url: "data:image/a", updatedAt: saved.updatedAt - 1 },
			}),
		);
		await harness.projects.duplicateProject(id, "Copy");
		const [copy] = await harness.projects.listProjects();
		const copied = savedProject(harness, copy.id);
		assert.notEqual(copied.thumbnail?.updatedAt, copied.updatedAt);
	});

	test("a copy that fails partway leaves nothing behind", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		const url = await harness.projects.addImage(id, "added", true);
		await harness.projects.closeProject(id, addPhoto(document, url));
		let copies = 0;
		harness.copyImage = async (_fromId, file, toId) => {
			if (++copies > 1) throw new Error("Disk full");
			harness.images.set(toId, new Set([file]));
		};
		await assert.rejects(harness.projects.duplicateProject(id, "Copy"), {
			message: "Disk full",
		});
		assert.deepEqual([...harness.images.keys()], [id]);
		assert.deepEqual([...harness.files.keys()], [id]);
	});

	test("a copy has its images' previews", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject({
			...photo,
			preview: "picked-preview",
		});
		await harness.projects.closeProject(id, addText(document, "CAPTION"));
		await harness.projects.duplicateProject(id, "Copy");
		const copies = (await harness.projects.listProjects()).filter(
			(listed) => listed.id !== id,
		);
		assert.equal(copies.length, 1);
		assert.deepEqual(
			[...(harness.previews.get(copies[0].id) ?? [])],
			[PHOTO_FILE],
		);
	});

	test("a project that's open, here or in another tab, is left alone", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const before = harness.files.get(id);
		harness.openElsewhere.add(id);
		await assert.rejects(harness.projects.renameProject(id, "Name"));
		await assert.rejects(harness.projects.duplicateProject(id, "Copy"));
		harness.openElsewhere.delete(id);

		assert.ok(await harness.projects.openProject(id));
		await assert.rejects(harness.projects.renameProject(id, "Name"));
		assert.equal(harness.files.get(id), before);
		assert.equal(harness.files.size, 1);
	});

	test("a project open elsewhere can be copied without claiming it", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const saved = harness.files.get(id);
		harness.openElsewhere.add(id);
		await assert.rejects(harness.projects.openProject(id), (error: unknown) => {
			assert.equal(isProjectOpenElsewhere(error), true);
			assert.equal(
				error instanceof Error && error.message,
				"This project is open in another tab. Close it there, then try again.",
			);
			return true;
		});

		const copyId = await harness.projects.copyOpenProject(id);
		const copy = savedProject(harness, copyId);
		assert.equal(
			JSON.stringify(copy.document),
			JSON.stringify(savedProject(harness, id).document),
		);
		assert.equal(copy.name, "CAPTION copy");
		assert.ok(harness.images.get(copyId)?.has(PHOTO_FILE));
		assert.equal(harness.files.get(id), saved);
		await assert.rejects(
			harness.projects.openProject(id),
			isProjectOpenElsewhere,
		);
	});

	test("a copy raced with a save is one whole file, the old or the new", async () => {
		let reads = 0;
		let markWaiting: () => void = () => {};
		const retryWaiting = new Promise<void>((resolve) => {
			markWaiting = resolve;
		});
		let releaseRetry: () => void = () => {};
		const retryGate = new Promise<void>((resolve) => {
			releaseRetry = resolve;
		});
		const harness = createHarness(undefined, async (id, files) => {
			reads += 1;
			if (reads === 1) return "{torn";
			if (reads === 2) {
				markWaiting();
				await retryGate;
			}
			return files.get(id) ?? null;
		});
		const id = await createSavedProject(harness);
		const older = savedProject(harness, id);
		harness.openElsewhere.add(id);
		const pending = harness.projects.copyOpenProject(id);
		await retryWaiting;
		const newerDocument = addText(older.document, "NEWER");
		harness.files.set(
			id,
			JSON.stringify({ ...older, document: newerDocument }),
		);
		releaseRetry();
		const copyId = await pending;
		const copy = savedProject(harness, copyId);
		assert.deepEqual(copy.document, newerDocument);
		assert.equal(
			copy.document.layers.filter((layer) => layer.type === "text").length,
			2,
		);
	});

	test("a project this version can't open can't be renamed or copied", async () => {
		const harness = createHarness();
		const newer = JSON.stringify({ version: PROJECT_VERSION + 1 });
		harness.files.set("newer", newer);
		await assert.rejects(harness.projects.renameProject("newer", "Name"));
		await assert.rejects(harness.projects.duplicateProject("newer", "Copy"));
		assert.equal(harness.files.get("newer"), newer);
		assert.equal(harness.files.size, 1);
	});
});

describe("templates", () => {
	test("setting a project's template flag preserves updatedAt and updates its summary", async () => {
		let now = 0;
		jest.spyOn(Date, "now").mockImplementation(() => (now += 1000));
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const before = savedProject(harness, id);

		await harness.projects.setProjectTemplate(id, true);
		const marked = savedProject(harness, id);
		assert.equal(marked.template, true);
		assert.equal(marked.updatedAt, before.updatedAt);
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.equal(listed.template, true);

		await harness.projects.setProjectTemplate(id, false);
		const cleared = savedProject(harness, id);
		assert.equal("template" in cleared, false);
		assert.equal(cleared.updatedAt, before.updatedAt);
		const [listedCleared] = await harness.projects.listProjects();
		assert.ok(listedCleared.status === "ready");
		assert.equal("template" in listedCleared, false);
	});

	test("duplicating or copying a template produces a regular project", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		await harness.projects.setProjectTemplate(id, true);
		await harness.projects.duplicateProject(id, "Template copy");
		const duplicate = (await harness.projects.listProjects()).find(
			(project) => project.id !== id,
		);
		assert.ok(duplicate);
		assert.equal("template" in savedProject(harness, duplicate.id), false);
		assert.equal("template" in duplicate, false);

		const copyId = await harness.projects.copyOpenProject(id);
		assert.equal("template" in savedProject(harness, copyId), false);
	});

	test("importing a template archive keeps it marked as a template", async () => {
		const source = createHarness();
		const id = await createSavedProject(source);
		await source.projects.setProjectTemplate(id, true);
		const archive = await source.projects.exportProjectArchive(id);

		const harness = createHarness();
		const importedId = await harness.projects.importProjectArchive(
			archive.bytes,
		);
		const imported = savedProject(harness, importedId);
		assert.equal(imported.template, true);
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.equal(listed.template, true);
	});

	test("editing an open template keeps its template flag through autosave, export, and close", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		await harness.projects.setProjectTemplate(id, true);
		const reopened = await harness.projects.openProject(id);
		assert.ok(reopened);
		const edited = addText(reopened, "TEMPLATE EDIT");

		harness.projects.queueAutosave(id, edited);
		harness.projects.flushAutosave();
		await tick();
		assert.equal(savedProject(harness, id).template, true);

		const archive = await harness.projects.exportOpenProjectArchive(id, edited);
		assert.equal(unpackTuckArchive(archive.bytes).project.template, true);

		await harness.projects.closeProject(id, edited);
		assert.equal(savedProject(harness, id).template, true);
		const [listed] = await harness.projects.listProjects();
		assert.ok(listed.status === "ready");
		assert.equal(listed.template, true);
	});
});

describe("exporting and importing archives", () => {
	async function archivedProject() {
		const source = createHarness();
		const { id, document } = await source.projects.createProject(photo);
		const added = await source.projects.addImage(id, "added", true);
		await source.projects.closeProject(
			id,
			addPhoto(addText(document, "CAPTION"), added),
			async () => "data:image/a",
		);
		await source.projects.renameProject(id, "Trip");
		const saved = savedProject(source, id);
		const bytes = new Map<string, Uint8Array>();
		const files = imageLayers(saved.document).map((layer) => layer.uri);
		files.forEach((file, index) => {
			const data = new Uint8Array([index + 1, 2, 3, 4]);
			source.imageBytes.get(id)?.set(file, data);
			bytes.set(file, data);
		});
		const archive = await source.projects.exportProjectArchive(id);
		return { source, id, saved, bytes, archive };
	}

	test("an exported project imports as a new project with its layers, photos, and name", async () => {
		const { source, id, saved, bytes, archive } = await archivedProject();
		assert.equal(archive.fileName, "Trip.tuck");
		const manifestBytes = unpackZip(archive.bytes).get("manifest.json");
		assert.ok(manifestBytes);
		const manifest: TuckArchiveManifest = JSON.parse(decodeUtf8(manifestBytes));
		assert.deepEqual(manifest, {
			format: TUCK_ARCHIVE_FORMAT,
			archiveVersion: TUCK_ARCHIVE_VERSION,
			projectVersion: PROJECT_VERSION,
		});

		const harness = createHarness();
		const importedId = await harness.projects.importProjectArchive(
			archive.bytes,
		);
		assert.notEqual(importedId, id);
		const imported = savedProject(harness, importedId);
		assert.deepEqual(imported.document, saved.document);
		assert.equal(imported.name, "Trip");
		assert.equal(imported.createdAt, saved.createdAt);
		assert.equal(imported.thumbnail, undefined);
		for (const [file, data] of bytes) {
			assert.deepEqual(source.imageBytes.get(id)?.get(file), data);
			assert.deepEqual(harness.imageBytes.get(importedId)?.get(file), data);
		}

		// The original is untouched, and the import has a fresh readable summary.
		assert.ok(source.files.has(id));
		const listed = await harness.projects.listProjects();
		assert.equal(listed.length, 1);
		assert.ok(listed[0].status === "ready");
		assert.equal(listed[0].id, importedId);
		assert.equal(listed[0].label, "Trip");
		assert.equal(listed[0].thumbnail, null);
	});

	test("an import that fails while writing photos leaves nothing behind", async () => {
		const { archive } = await archivedProject();
		const harness = createHarness();
		let written = 0;
		harness.writeImageBytes = async (id, file, bytes) => {
			if (++written > 1) throw new Error("Disk full");
			harness.images.set(id, new Set([file]));
			harness.imageBytes.set(id, new Map([[file, bytes]]));
		};
		await assert.rejects(harness.projects.importProjectArchive(archive.bytes), {
			message: "Disk full",
		});
		assert.deepEqual([...harness.files.keys()], []);
		assert.deepEqual([...harness.images.keys()], []);
		assert.deepEqual([...harness.imageBytes.keys()], []);
		assert.deepEqual(await harness.projects.listProjects(), []);
	});

	test("an import that fails while writing the project leaves nothing behind", async () => {
		const { archive } = await archivedProject();
		const harness = createHarness(async () => {
			throw new Error("Disk full");
		});
		await assert.rejects(harness.projects.importProjectArchive(archive.bytes), {
			message: "Disk full",
		});
		assert.deepEqual([...harness.files.keys()], []);
		assert.deepEqual([...harness.images.keys()], []);
		assert.deepEqual([...harness.imageBytes.keys()], []);
		assert.deepEqual(await harness.projects.listProjects(), []);
	});

	test("a corrupt archive is rejected without creating a project", async () => {
		const harness = createHarness();
		const id = await createSavedProject(harness);
		const writes = harness.writes;
		await assert.rejects(
			harness.projects.importProjectArchive(new Uint8Array([1, 2, 3, 4])),
			/isn't a valid Tuck project/,
		);
		assert.equal(harness.writes, writes);
		assert.deepEqual([...harness.files.keys()], [id]);
		assert.deepEqual([...harness.images.keys()], [id]);
		const listed = await harness.projects.listProjects();
		assert.equal(listed.length, 1);
		assert.equal(listed[0].id, id);
	});

	test("an open project exports its latest edits before it's closed", async () => {
		const harness = createHarness();
		const { id, document } = await harness.projects.createProject(photo);
		const edited = addText(document, "LATEST");
		const { fileName, bytes } = await harness.projects.exportOpenProjectArchive(
			id,
			edited,
		);
		assert.equal(fileName, "LATEST.tuck");
		assert.equal(harness.files.has(id), false);
		const { project, files } = unpackTuckArchive(bytes);
		assert.equal(project.document.layers.length, 2);
		const [layer] = imageLayers(project.document);
		assert.equal(layer.uri, PHOTO_FILE);
		const text = project.document.layers[1];
		assert.ok(text.type === "text");
		assert.equal(text.text, "LATEST");
		assert.equal(project.createdAt, harness.projects.openProjectCreatedAt(id));
		assert.deepEqual(files.get(PHOTO_FILE), new Uint8Array([0xff, 0xd8, 0xff]));
	});
});
