/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, jest, test } from "@jest/globals";
import {
	createImageLayer,
	createTextLayer,
	type EditorDocument,
} from "@/editor/core";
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

type TestEditor = SessionEditor & {
	edit(document: EditorDocument): void;
};

function createHarness(options?: {
	shouldFailWrite?: (id: string) => boolean;
	shouldFailClaim?: (id: string) => boolean;
	beforeOpenRead?: (id: string) => Promise<void>;
	shouldFailStore?: (file: string, uri: string) => boolean;
	finishOpenTools?: (editor: TestEditor) => void;
	gesturesLanded?: (editor: TestEditor) => Promise<void>;
}) {
	const files = new Map<string, string>();
	const images = new Map<string, Set<string>>();
	const deletedTemps: string[] = [];
	const thumbnails: Array<{ id: string | undefined; uri: string }> = [];

	const additions: string[][] = [];

	let openDoc: {
		document: EditorDocument | null;
		key: string | null;
	} = {
		document: null,
		key: null,
	};

	const editor: TestEditor = {
		getOpenDocument: () => openDoc,
		openDocument(document, key) {
			openDoc = { document, key };
		},
		gesturesLanded: async () => options?.gesturesLanded?.(editor),
		finishOpenTools: () => options?.finishOpenTools?.(editor),
		closeDocument() {
			openDoc = { document: null, key: null };
		},
		addImageLayers(added) {
			const { document } = openDoc;
			if (!document || added.length === 0) return;
			additions.push(added.map((image) => image.uri));
			const layers = added.map(({ uri, width, height, opaque }) =>
				createImageLayer(document, uri, width, height, opaque),
			);
			editor.edit({ ...document, layers: [...document.layers, ...layers] });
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
		async storeImage(id, file, uri) {
			if (options?.shouldFailStore?.(file, uri)) throw new Error("Disk full");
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
		announceSaving() {},
		subscribeElsewhere() {
			return () => {};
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
					? (previewUri(first.uri) ?? first.uri)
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
		additions,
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
	test("save writes pending edits, so a later import stays the newest project", async () => {
		let now = 1000;
		jest.spyOn(Date, "now").mockImplementation(() => ++now);
		const { session, editor, projects } = createHarness();
		const started = await session.startFromPhoto(photo);
		assert.ok(started?.id);
		editor.edit(addText(started.document, "HELLO"));

		await session.save();
		const { bytes } = await projects.exportProjectArchive(started.id);
		const imported = await projects.importProjectArchive(bytes);
		await session.end();

		const listed = await projects.listProjects();
		assert.deepEqual(
			listed.map((project) => project.id),
			[imported, started.id],
		);
	});

	test("save leaves an untouched empty canvas unwritten", async () => {
		const { session, files } = createHarness();
		await session.startBlank(canvas);
		await session.save();
		assert.equal(files.size, 0);
	});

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

	test("opening another project keeps the work of a tool left open", async () => {
		const { session, files } = createHarness({
			finishOpenTools: (editor) => {
				const { document } = editor.getOpenDocument();
				if (document) editor.edit(addText(document, "Typed"));
			},
		});
		const first = await session.startFromPhoto(photo);
		assert(first?.id);

		await assert.rejects(() => session.open("missing"));

		const saved = parseSavedProject(files.get(first.id) ?? "");
		assert.equal(saved?.document.layers.length, 2);
	});

	test("ending waits for a late stroke, saves it, and draws it on Home's picture", async () => {
		const order: string[] = [];
		const { session, editor, files, thumbnails } = createHarness({
			gesturesLanded: async (open) => {
				await Promise.resolve();
				const { document } = open.getOpenDocument();
				if (document) open.edit(addText(document, "Late"));
				order.push("landed");
			},
			finishOpenTools: () => order.push("finished tools"),
		});
		const started = await session.startFromPhoto(photo);
		assert(started?.id);

		await session.end();

		const saved = parseSavedProject(files.get(started.id) ?? "");
		assert.equal(saved?.document.layers.length, 2);
		assert.equal(saved?.thumbnail?.updatedAt, saved?.updatedAt);
		assert.equal(thumbnails.length, 1);
		assert.deepEqual(order, ["landed", "finished tools"]);
		assert.equal(editor.getOpenDocument().document, null);
	});

	test("ending twice leaves a project opened after the first alone", async () => {
		const waits: Array<() => void> = [];
		const { session, editor } = createHarness({
			gesturesLanded: () => new Promise((resolve) => waits.push(resolve)),
		});
		await session.startFromPhoto(photo);
		const first = session.end();
		const second = session.end();
		waits[0]?.();
		await first;
		const next = await session.startFromPhoto(photo);
		waits[1]?.();
		await second;

		assert.equal(editor.getOpenDocument().document, next?.document);
	});

	test("ending with no project open waits for nothing", async () => {
		const gesturesLanded = jest.fn(async () => {});
		const { session } = createHarness({ gesturesLanded });
		await session.end();
		assert.equal(gesturesLanded.mock.calls.length, 0);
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

	test("two quick links in succession skip the superseded project and save the previous editor once", async () => {
		const reads: string[] = [];
		let pauseGesture = false;
		let enteredGesture: (() => void) | null = null;
		let releaseGesture: (() => void) | null = null;
		const gestureEntered = new Promise<void>((resolve) => {
			enteredGesture = resolve;
		});
		const { session, editor, files } = createHarness({
			beforeOpenRead: async (id) => {
				reads.push(id);
			},
			gesturesLanded: async () => {
				if (!pauseGesture) return;
				enteredGesture?.();
				await new Promise<void>((resolve) => {
					releaseGesture = resolve;
				});
			},
		});

		const alpha = await session.startFromPhoto(photo);
		assert.ok(alpha?.id);
		editor.edit(addText(alpha.document, "ALPHA"));
		await session.end();

		const beta = await session.startBlank(canvas);
		assert.ok(beta?.id);
		editor.edit(addText(beta.document, "BETA"));
		await session.end();

		const active = await session.startBlank(canvas);
		assert.ok(active?.id);
		editor.edit(addText(active.document, "ACTIVE"));

		// First link pauses inside `end()` while saving `active`.
		pauseGesture = true;
		let wantAlpha = true;
		const first = session.open(alpha.id, () => wantAlpha);
		await gestureEntered;

		// Second link arrives before `first` finishes closing `active`.
		wantAlpha = false;
		const second = session.open(beta.id, () => true);
		pauseGesture = false;
		(releaseGesture as (() => void) | null)?.();

		const [firstResult, secondResult] = await Promise.all([first, second]);
		assert.equal(firstResult, null);
		assert.equal(secondResult?.id, beta.id);
		assert.equal(editor.getOpenDocument().key, beta.id);
		assert.deepEqual(reads, [beta.id]);

		const savedActive = parseSavedProject(files.get(active.id) ?? "");
		assert.equal(savedActive?.document.layers.length, 1);
	});

	test("reopening a project while an abandoned open is still reading it waits instead of failing with open-elsewhere", async () => {
		const claimed = new Set<string>();
		let enteredFirstRead: (() => void) | null = null;
		let releaseFirstRead: (() => void) | null = null;
		const firstReadEntered = new Promise<void>((resolve) => {
			enteredFirstRead = resolve;
		});
		let readCount = 0;
		const { session, editor } = createHarness({
			shouldFailClaim: (id) => {
				if (claimed.has(id)) return true;
				claimed.add(id);
				return false;
			},
			beforeOpenRead: async () => {
				if (++readCount === 1) {
					enteredFirstRead?.();
					await new Promise<void>((resolve) => {
						releaseFirstRead = resolve;
					});
				}
			},
		});

		const created = await session.startFromPhoto(photo);
		assert.ok(created?.id);
		await session.end();
		claimed.clear();

		let wantFirst = true;
		const first = session.open(created.id, () => wantFirst);
		await firstReadEntered;

		wantFirst = false;
		const second = session.open(created.id, () => true);
		// Simulate `releaseProject` clearing the lock when `first` closes it.
		claimed.clear();
		(releaseFirstRead as (() => void) | null)?.();

		const [firstResult, secondResult] = await Promise.all([first, second]);
		assert.equal(firstResult, null);
		assert.equal(secondResult?.id, created.id);
		assert.equal(editor.getOpenDocument().key, created.id);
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

	describe("startFromPhotos", () => {
		const uris = ["blob:a", "blob:b", "blob:c"];

		// A photo per URI, except the ones that can't be read.
		function reader(unreadable: string[] = []) {
			const reads: Array<[string, number | undefined]> = [];
			const read = async (uri: string, options?: { maxShortSide?: number }) => {
				reads.push([uri, options?.maxShortSide]);
				if (unreadable.includes(uri)) throw new Error(`Can't read ${uri}`);
				return {
					...photo,
					uri: `${uri}.jpg`,
					preview: `${uri}-preview.jpg`,
				};
			};
			return { reads, read };
		}

		function skipped() {
			const messages: string[] = [];
			return {
				messages,
				onSkip: (error: unknown) => messages.push((error as Error).message),
			};
		}

		function imageUris(document: EditorDocument | null) {
			return document?.layers.map((layer) =>
				layer.type === "image" ? layer.uri : layer.type,
			);
		}

		test("one photo starts a project as startFromPhoto does", async () => {
			const { session, editor, additions } = createHarness();
			const { reads, read } = reader();
			const { messages, onSkip } = skipped();

			const started = await session.startFromPhotos(["blob:a"], read, onSkip);

			assert.ok(started?.id);
			assert.deepEqual(reads, [["blob:a", undefined]]);
			assert.equal(editor.getOpenDocument().document, started.document);
			assert.deepEqual(imageUris(started.document), [
				`blob:${started.id}/original.jpg`,
			]);
			assert.deepEqual(additions, []);
			assert.deepEqual(messages, []);
		});

		test("three photos make one project, the later two added in one step at the editor's size", async () => {
			const { session, editor, additions } = createHarness();
			const { reads, read } = reader();
			const { messages, onSkip } = skipped();

			const started = await session.startFromPhotos(uris, read, onSkip);

			assert.ok(started?.id);
			assert.deepEqual(reads, [
				["blob:a", undefined],
				["blob:b", 600],
				["blob:c", 600],
			]);
			assert.equal(additions.length, 1);
			assert.equal(additions[0]?.length, 2);
			const layers = editor.getOpenDocument().document?.layers ?? [];
			assert.equal(layers.length, 3);
			assert.equal(layers[0]?.id, "photo");
			assert.equal(layers.filter((layer) => layer.id === "photo").length, 1);
			assert.deepEqual(messages, []);

			await session.end();
			const reopened = await session.open(started.id);
			assert.equal(reopened?.document.layers.length, 3);
		});

		test("when the first photo can't be read, the next one starts the project", async () => {
			const { session, editor } = createHarness();
			const { reads, read } = reader(["blob:a"]);
			const { messages, onSkip } = skipped();

			const started = await session.startFromPhotos(uris, read, onSkip);

			assert.ok(started?.id);
			assert.deepEqual(reads, [
				["blob:a", undefined],
				["blob:b", undefined],
				["blob:c", 600],
			]);
			assert.equal(editor.getOpenDocument().document?.layers.length, 2);
			assert.equal(editor.getOpenDocument().document?.layers[0]?.id, "photo");
			assert.deepEqual(messages, ["Can't read blob:a"]);
		});

		test("a later photo that can't be read is left out", async () => {
			const { session, editor } = createHarness();
			const { read } = reader(["blob:b"]);
			const { messages, onSkip } = skipped();

			await session.startFromPhotos(uris, read, onSkip);

			assert.equal(editor.getOpenDocument().document?.layers.length, 2);
			assert.deepEqual(messages, ["Can't read blob:b"]);
		});

		test("a later photo that can't be stored is left out and its temporary files deleted", async () => {
			const { session, editor, deletedTemps } = createHarness({
				shouldFailStore: (_file, uri) => uri === "blob:b.jpg",
			});
			const { read } = reader();
			const { messages, onSkip } = skipped();

			const started = await session.startFromPhotos(uris, read, onSkip);

			assert.ok(started?.id);
			assert.equal(editor.getOpenDocument().document?.layers.length, 2);
			assert.deepEqual(messages, ["Disk full"]);
			assert.deepEqual(deletedTemps, ["blob:b.jpg", "blob:b-preview.jpg"]);
		});

		test("when none can be read, nothing opens and the last failure is thrown", async () => {
			const { session, files } = createHarness();
			const { read } = reader(uris);
			const { messages, onSkip } = skipped();

			await assert.rejects(
				() => session.startFromPhotos(uris, read, onSkip),
				/Can't read blob:c/,
			);
			assert.equal(session.hasOpenSession(), false);
			assert.equal(files.size, 0);
			assert.deepEqual(messages, ["Can't read blob:a", "Can't read blob:b"]);
		});

		test("a project that can't be saved still opens with every photo", async () => {
			jest.spyOn(console, "warn").mockImplementation(() => {});
			const { session, editor, deletedTemps } = createHarness({
				shouldFailClaim: () => true,
			});
			const { read } = reader();
			const { messages, onSkip } = skipped();

			const started = await session.startFromPhotos(uris, read, onSkip);

			assert.equal(started?.id, null);
			assert.deepEqual(imageUris(editor.getOpenDocument().document), [
				"blob:a.jpg",
				"blob:b.jpg",
				"blob:c.jpg",
			]);
			assert.deepEqual(deletedTemps, [
				"blob:a-preview.jpg",
				"blob:b-preview.jpg",
				"blob:c-preview.jpg",
			]);
			assert.deepEqual(messages, []);
		});

		test("nothing is read while a session is open", async () => {
			const { session } = createHarness();
			await session.startBlank(canvas);
			const { reads, read } = reader();

			assert.equal(
				await session.startFromPhotos(uris, read, skipped().onSkip),
				null,
			);
			assert.deepEqual(reads, []);
		});
	});
});
