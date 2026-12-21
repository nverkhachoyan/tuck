/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, jest, test } from "@jest/globals";
import { createTextLayer, type EditorDocument } from "@/editor/core";
import { createOpenProjects } from "../../projects/openProjects";
import type { ProjectStorage } from "../../projects/projectContract";
import { parseSavedProject } from "../../projects/projectFile";
import { createProjectLibrary } from "../../projects/projectLibrary";
import { UNSAVED_PROJECT } from "../../projects/projectRoute";
import {
	createProjectSession,
	type SessionEditor,
	UNSAVED_REOPEN_MESSAGE,
} from "../projectSession";

const photo = {
	uri: "file:///picked.jpg",
	width: 400,
	height: 300,
	opaque: true,
	preview: "file:///picked-preview.jpg",
};
const canvas = { width: 1080, height: 1080, background: "#FFFFFF" };

function addText(document: EditorDocument, text: string): EditorDocument {
	return {
		...document,
		layers: [...document.layers, createTextLayer(document, text)],
	};
}

function createHarness(options?: {
	shouldFailWrite?: (id: string) => boolean;
	shouldFailClaim?: (id: string) => boolean;
	beforeOpenRead?: (id: string) => Promise<void>;
}) {
	const files = new Map<string, string>();
	const images = new Map<string, Set<string>>();
	const deletedTemps: string[] = [];
	const thumbnails: Array<{ id: string | undefined; uri: string }> = [];

	let openDoc: {
		document: EditorDocument | null;
		key: string | null;
	} = {
		document: null,
		key: null,
	};

	const editor: SessionEditor & {
		edit(document: EditorDocument): void;
	} = {
		getOpenDocument: () => openDoc,
		openDocument(document, key) {
			openDoc = { document, key };
		},
		closeDocument() {
			openDoc = { document: null, key: null };
		},
		edit(document) {
			openDoc = { ...openDoc, document };
		},
	};

	const storage: ProjectStorage = {
		async claimProject(id) {
			return !options?.shouldFailClaim?.(id);
		},
		async releaseProject() {},
		async storeImage(id, file) {
			images.set(id, new Set(images.get(id)).add(file));
			return `blob:${id}/${file}`;
		},
		async storePreview(id, file) {
			return `preview:${id}/${file}`;
		},
		async copyImage(fromId, file, toId) {
			if (!images.get(fromId)?.has(file)) throw new Error("Missing image");
			images.set(toId, new Set(images.get(toId)).add(file));
		},
		async readImageBytes() {
			return new Uint8Array([0xff, 0xd8, 0xff]);
		},
		async writeImageBytes(id, file) {
			images.set(id, new Set(images.get(id)).add(file));
		},
		async imageUrl(id, file) {
			if (!images.get(id)?.has(file)) throw new Error("Missing image");
			return `blob:${id}/${file}`;
		},
		async previewUrl() {
			return null;
		},
		releaseImage() {},
		async listImages(id) {
			return [...(images.get(id) ?? [])];
		},
		async removeImage(id, file) {
			images.get(id)?.delete(file);
		},
		async readProjectFile(id) {
			await options?.beforeOpenRead?.(id);
			return files.get(id) ?? null;
		},
		async writeProjectFile(id, json) {
			if (options?.shouldFailWrite?.(id)) {
				throw new Error("Disk full");
			}
			files.set(id, json);
		},
		async readSummary() {
			return null;
		},
		async remakeSummary(id, summarize) {
			const json = files.get(id);
			return json === undefined ? null : { summary: summarize(json) };
		},
		async removeProject(id) {
			files.delete(id);
			images.delete(id);
		},
		async removeInactiveProject(id, shouldRemove) {
			if (shouldRemove(files.get(id) ?? null)) {
				files.delete(id);
				images.delete(id);
			}
		},
		async listProjectIds() {
			return [...new Set([...images.keys(), ...files.keys()])];
		},
	};

	const { coordination, ...openProjects } = createOpenProjects(storage);
	const library = createProjectLibrary(storage, coordination);
	const projects = { ...openProjects, ...library };
	const session = createProjectSession({
		projects,
		editor,
		renderThumbnail: async (doc, previewUri) => {
			const first = doc.layers[0];
			const uri =
				first?.type === "image"
					? (previewUri?.(first.uri) ?? first.uri)
					: "blank";
			thumbnails.push({ id: openDoc.key ?? undefined, uri });
			return `data:image/jpeg;base64,${uri}`;
		},
		getPreviewUri: (projectId, uri) => `preview:${projectId}:${uri}`,
		deleteTemporaryFile: (uri) => {
			deletedTemps.push(uri);
		},
	});

	return {
		files,
		images,
		deletedTemps,
		thumbnails,
		editor,
		projects,
		session,
	};
}

describe("projectSession", () => {
	test("closes an edited project with its preview-mapped thumbnail and reopens it", async () => {
		const { session, editor, files } = createHarness();
		const started = await session.startFromPhoto(photo);
		assert.ok(started?.id);
		assert.equal(session.hasOpenSession(), true);
		assert.equal(session.hasSavedSession(), true);

		editor.edit(addText(started.document, "HELLO"));
		await session.end();
		assert.equal(session.hasOpenSession(), false);

		const saved = parseSavedProject(files.get(started.id) ?? "");
		assert.ok(saved);
		assert.equal(
			saved.thumbnail?.url,
			`data:image/jpeg;base64,preview:${started.id}:blob:${started.id}/original.jpg`,
		);

		const reopened = await session.open(started.id);
		assert.ok(reopened);
		assert.equal(reopened.id, started.id);
		assert.equal(reopened.document.layers.length, 2);
		assert.equal(editor.getOpenDocument().key, started.id);
	});

	test("a link to another project while one is open saves and closes the first before opening the second", async () => {
		const { session, editor, files } = createHarness();

		const first = await session.startFromPhoto(photo);
		assert.ok(first?.id);
		editor.edit(addText(first.document, "FIRST"));
		await session.end();

		const second = await session.startBlank(canvas);
		assert.ok(second?.id);
		editor.edit(addText(second.document, "SECOND"));

		// Navigate directly to `first.id` while `second.id` is still open in the editor.
		const switched = await session.open(first.id);
		assert.ok(switched);
		assert.equal(switched.id, first.id);
		assert.equal(editor.getOpenDocument().key, first.id);

		// `second` was saved when `open(first.id)` ended it first.
		const savedSecond = parseSavedProject(files.get(second.id) ?? "");
		assert.ok(savedSecond);
		assert.equal(savedSecond.document.layers.length, 1);
	});

	test("a failed save on close keeps the session open and blocks starting another until retry succeeds", async () => {
		let failWrite = true;
		const { session, editor } = createHarness({
			shouldFailWrite: () => failWrite,
		});

		const started = await session.startFromPhoto(photo);
		assert.ok(started?.id);
		editor.edit(addText(started.document, "KEEP ME"));

		await assert.rejects(() => session.end(), /Disk full/);
		assert.equal(session.hasOpenSession(), true);
		assert.equal(editor.getOpenDocument().key, started.id);

		// Starting a photo or blank canvas while the failed session is still open is refused.
		assert.equal(await session.startFromPhoto(photo), null);
		assert.equal(await session.startBlank(canvas), null);

		failWrite = false;
		await session.end();
		assert.equal(session.hasOpenSession(), false);
	});

	test("leaving before an open finishes closes the project again without populating the editor", async () => {
		let wanted = true;
		let targetId = "";
		const { session, editor, projects } = createHarness({
			beforeOpenRead: async (id) => {
				if (id === targetId) {
					wanted = false;
				}
			},
		});

		const created = await session.startFromPhoto(photo);
		assert.ok(created?.id);
		editor.edit(addText(created.document, "SAVED"));
		await session.end();

		targetId = created.id;
		const opened = await session.open(created.id, () => wanted);
		assert.equal(opened, null);
		assert.equal(session.hasOpenSession(), false);

		// Because the abandoned open closed the project again, the library can rename it.
		await projects.renameProject(created.id, "Renamed after cancel");
		const list = await projects.listProjects();
		assert.equal(
			list[0]?.status === "ready" ? list[0].label : null,
			"Renamed after cancel",
		);
	});

	test("the title follows a rename of the open project, and a blank name gives the date back", async () => {
		const { session } = createHarness();
		const started = await session.startBlank(canvas);
		assert.ok(started?.id);
		const { id, document } = started;
		const dated = session.title(id, document);
		await session.rename(id, "  Trip  to Rome ");
		assert.equal(session.title(id, document), "Trip to Rome");
		await session.rename(id, "   ");
		assert.equal(session.title(id, document), dated);
	});

	test("falls back to an unsaved session when storage cannot create a project", async () => {
		jest.spyOn(console, "warn").mockImplementation(() => {});
		const { session, editor, deletedTemps } = createHarness({
			shouldFailClaim: () => true,
		});

		const fromPhoto = await session.startFromPhoto(photo);
		assert.ok(fromPhoto);
		assert.equal(fromPhoto.id, null);
		assert.equal(session.hasOpenSession(), true);
		assert.equal(session.hasSavedSession(), false);
		assert.deepEqual(deletedTemps, [photo.preview]);

		await session.end();
		assert.equal(session.hasOpenSession(), false);

		const fromBlank = await session.startBlank(canvas);
		assert.ok(fromBlank);
		assert.equal(fromBlank.id, null);
		assert.equal(editor.getOpenDocument().key, null);

		await assert.rejects(
			() => session.open(UNSAVED_PROJECT),
			new RegExp(UNSAVED_REOPEN_MESSAGE),
		);
	});
});
