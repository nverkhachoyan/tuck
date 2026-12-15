/// <reference types="node" />
import assert from "node:assert/strict";
import {
	createImageLayer,
	createTextLayer,
	type EditorDocument,
	type ImageLayer,
} from "../../editor/core.ts";
import { createOpenProjects } from "../openProjects.ts";
import type { MakePreview, ProjectStorage } from "../projectContract.ts";
import { parseSavedProject } from "../projectFile.ts";
import { createProjectLibrary } from "../projectLibrary.ts";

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
	const openElsewhere = new Set<string>();
	let copyImage: ProjectStorage["copyImage"] = async (fromId, file, toId) => {
		if (!images.get(fromId)?.has(file)) throw new Error("Missing image");
		add(images, toId, file);
		if (previews.get(fromId)?.has(file)) add(previews, toId, file);
	};
	let writes = 0;
	const reads: string[] = [];
	const remove = (id: string) => {
		files.delete(id);
		summaries.delete(id);
		images.delete(id);
		previews.delete(id);
	};
	const storage: ProjectStorage = {
		async claimProject(id) {
			return !openElsewhere.has(id);
		},
		async releaseProject() {},
		async storeImage(id, file) {
			add(images, id, file);
			return issue(`blob:${id}/${file}`);
		},
		async storePreview(id, file) {
			add(previews, id, file);
			return issue(`preview:${id}/${file}`);
		},
		copyImage: (fromId, file, toId) => copyImage(fromId, file, toId),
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
		// The projects whose files were read, in order.
		reads,
		issued,
		released,
		openElsewhere,
		set copyImage(copy: ProjectStorage["copyImage"]) {
			copyImage = copy;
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

export async function createSavedProject(
	harness: ReturnType<typeof createHarness>,
) {
	const { id, document } = await harness.projects.createProject(photo);
	await harness.projects.closeProject(id, addText(document, "CAPTION"));
	return id;
}
