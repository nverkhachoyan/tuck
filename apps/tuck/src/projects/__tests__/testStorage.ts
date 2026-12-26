/// <reference types="node" />
import assert from "node:assert/strict";
import {
	createImageLayer,
	createRedactionBox,
	createTextLayer,
	type EditorDocument,
	type ImageLayer,
} from "@/editor/core";
import { createOpenProjects } from "../openProjects";
import type {
	ChangeElsewhere,
	MakePreview,
	ProjectStorage,
} from "../projectContract";
import { parseSavedProject } from "../projectFile";
import { createProjectLibrary } from "../projectLibrary";

export type Write = (
	id: string,
	json: string,
	files: Map<string, string>,
) => Promise<void>;

function createProjectLifecycle(
	storage: ProjectStorage,
	makePreview?: MakePreview,
) {
	const { coordination, ...openProjects } = createOpenProjects(
		storage,
		makePreview,
	);
	const library = createProjectLibrary(storage, coordination);
	return { ...openProjects, ...library };
}

// Storage in memory, with every write going through `write`. An image's URL
// is `blob:<project>/<file>`, and its preview's `preview:<project>/<file>`.
export function createHarness(
	write: Write = async (id, json, files) => {
		files.set(id, json);
	},
	read?: (id: string, files: Map<string, string>) => Promise<string | null>,
	makePreview?: MakePreview,
) {
	const files = new Map<string, string>();
	// With the project file each was made from, as the real ones are matched to it.
	const summaries = new Map<string, { json: string; summary: string }>();
	const images = new Map<string, Set<string>>();
	const previews = new Map<string, Set<string>>();
	const imageBytes = new Map<string, Map<string, Uint8Array>>();
	const issued: string[] = [];
	const released: string[] = [];
	const issue = (url: string) => {
		issued.push(url);
		return url;
	};
	const add = (kept: Map<string, Set<string>>, id: string, file: string) =>
		kept.set(id, new Set(kept.get(id)).add(file));
	const drop = (kept: Map<string, Set<string>>, id: string, file: string) => {
		kept.get(id)?.delete(file);
		if (kept.get(id)?.size === 0) kept.delete(id);
	};
	const defaultBytes = () => new Uint8Array([0xff, 0xd8, 0xff]);
	const setBytes = (id: string, file: string, bytes: Uint8Array) => {
		const byFile = imageBytes.get(id) ?? new Map<string, Uint8Array>();
		byFile.set(file, bytes);
		imageBytes.set(id, byFile);
	};
	const dropBytes = (id: string, file: string) => {
		imageBytes.get(id)?.delete(file);
		if (imageBytes.get(id)?.size === 0) imageBytes.delete(id);
	};
	const openElsewhere = new Set<string>();
	let copyImage: ProjectStorage["copyImage"] = async (fromId, file, toId) => {
		if (!images.get(fromId)?.has(file)) throw new Error("Missing image");
		add(images, toId, file);
		if (previews.get(fromId)?.has(file)) add(previews, toId, file);
		const bytes = imageBytes.get(fromId)?.get(file);
		if (bytes) setBytes(toId, file, bytes.slice());
	};
	let writeImageBytes: ProjectStorage["writeImageBytes"] = async (
		id,
		file,
		bytes,
	) => {
		add(images, id, file);
		setBytes(id, file, bytes.slice());
	};
	let writes = 0;
	const reads: string[] = [];
	const announced: ChangeElsewhere[] = [];
	const remove = (id: string) => {
		files.delete(id);
		summaries.delete(id);
		images.delete(id);
		previews.delete(id);
		imageBytes.delete(id);
	};
	const storage: ProjectStorage = {
		async claimProject(id) {
			return !openElsewhere.has(id);
		},
		async releaseProject() {},
		async storeImage(id, file) {
			add(images, id, file);
			if (!imageBytes.get(id)?.has(file)) setBytes(id, file, defaultBytes());
			return issue(`blob:${id}/${file}`);
		},
		async storePreview(id, file) {
			add(previews, id, file);
			return issue(`preview:${id}/${file}`);
		},
		copyImage: (fromId, file, toId) => copyImage(fromId, file, toId),
		async readImageBytes(id, file) {
			const bytes = imageBytes.get(id)?.get(file);
			if (!images.get(id)?.has(file) || !bytes) {
				throw new Error("Missing image");
			}
			return bytes.slice();
		},
		writeImageBytes: (id, file, bytes) => writeImageBytes(id, file, bytes),
		async imageUrl(id, file) {
			if (!images.get(id)?.has(file)) throw new Error("Missing image");
			return issue(`blob:${id}/${file}`);
		},
		async previewUrl(id, file) {
			return previews.get(id)?.has(file)
				? issue(`preview:${id}/${file}`)
				: null;
		},
		releaseImage(url) {
			released.push(url);
		},
		async listImages(id) {
			return [...(images.get(id) ?? [])];
		},
		async removeImage(id, file) {
			drop(images, id, file);
			drop(previews, id, file);
			dropBytes(id, file);
		},
		async readProjectFile(id) {
			reads.push(id);
			if (read) return read(id, files);
			return files.get(id) ?? null;
		},
		async writeProjectFile(id, json, summary) {
			writes++;
			await write(id, json, files);
			summaries.set(id, { json, summary });
			announced.push({ type: "saved", id });
		},
		async readSummary(id) {
			const kept = summaries.get(id);
			return kept && kept.json === files.get(id) ? kept.summary : null;
		},
		async remakeSummary(id, summarize) {
			const json = await this.readProjectFile(id);
			if (json === null) return null;
			const summary = summarize(json);
			if (summary !== null) summaries.set(id, { json, summary });
			return { summary };
		},
		async removeProject(id) {
			remove(id);
		},
		async removeInactiveProject(id, shouldRemove) {
			if (shouldRemove(files.get(id) ?? null)) remove(id);
		},
		async listProjectIds() {
			return [...new Set([...images.keys(), ...files.keys()])];
		},
		announceSaving(id) {
			announced.push({ type: "saving", id });
		},
		subscribeElsewhere() {
			return () => {};
		},
	};
	return {
		projects: createProjectLifecycle(storage, makePreview),
		// Simulates a reload/crash: whatever was open is never closed.
		restart() {
			this.projects = createProjectLifecycle(storage, makePreview);
		},
		files,
		summaries,
		images,
		previews,
		imageBytes,
		// The projects whose files were read, in order.
		reads,
		// What other tabs were told, in order.
		announced,
		issued,
		released,
		openElsewhere,
		set copyImage(copy: ProjectStorage["copyImage"]) {
			copyImage = copy;
		},
		set writeImageBytes(write: ProjectStorage["writeImageBytes"]) {
			writeImageBytes = write;
		},
		get writes() {
			return writes;
		},
	};
}

export const photo = { uri: "picked", width: 400, height: 300, opaque: true };
export const canvas = { width: 1080, height: 1080, background: "#FFFFFF" };

export const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

export function addText(
	document: EditorDocument,
	text: string,
): EditorDocument {
	return {
		...document,
		layers: [...document.layers, createTextLayer(document, text)],
	};
}

export function addRedaction(document: EditorDocument): EditorDocument {
	const box = createRedactionBox(
		{ x: 0, y: 0, width: 100, height: 50 },
		{ type: "solid", color: "#000000" },
	);
	return { ...document, layers: [...document.layers, box] };
}

export function addPhoto(
	document: EditorDocument,
	url: string,
): EditorDocument {
	return {
		...document,
		layers: [
			...document.layers,
			createImageLayer(document, url, 400, 300, true),
		],
	};
}

export const imageLayers = (document: EditorDocument | null | undefined) =>
	(document?.layers ?? []).filter(
		(layer): layer is ImageLayer => layer.type === "image",
	);

export function savedProject(
	harness: ReturnType<typeof createHarness>,
	id: string,
) {
	const saved = parseSavedProject(harness.files.get(id) ?? "");
	assert.ok(saved);
	return saved;
}

// As a build from before drawing versions left it: no number on the thumbnail,
// and a summary that carries the picture.
export function saveAsOlderBuild(
	harness: ReturnType<typeof createHarness>,
	id: string,
) {
	const saved = savedProject(harness, id);
	assert.ok(saved.thumbnail);
	const { url, updatedAt } = saved.thumbnail;
	const json = JSON.stringify({ ...saved, thumbnail: { url, updatedAt } });
	const kept = harness.summaries.get(id);
	assert.ok(kept);
	const summary = JSON.stringify({
		...JSON.parse(kept.summary),
		version: "6.4",
		thumbnail: { url, updatedAt },
	});
	harness.files.set(id, json);
	harness.summaries.set(id, { json, summary });
}

export async function createSavedProject(
	harness: ReturnType<typeof createHarness>,
) {
	const { id, document } = await harness.projects.createProject(photo);
	await harness.projects.closeProject(id, addText(document, "CAPTION"));
	return id;
}
