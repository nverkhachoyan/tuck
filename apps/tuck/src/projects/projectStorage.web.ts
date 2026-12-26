import { createIndexedDatabase } from "@/platform/indexedDb";
import {
	type ChangeElsewhere,
	MISSING_IMAGE_MESSAGE,
	type ProjectStorage,
} from "./projectContract";
import { PHOTO_FILE } from "./projectFile";

const DATABASE = "tuck";
const PROJECTS = "projects";
const PHOTOS = "photos";

// PHOTO_FILE is keyed by id for backwards compatibility; added images use [id, file].
function imageKey(id: string, file: string): IDBValidKey {
	return file === PHOTO_FILE ? id : [id, file];
}

function previewKey(id: string, file: string): IDBValidKey {
	return [id, file, "preview"];
}

// In PROJECTS beside the project, so both are written in one transaction.
function summaryKey(id: string): IDBValidKey {
	return [id, "summary"];
}

// Arrays sort after strings in IDB, so [id, []] bounds all [id, ...] keys.
function addedImageKeys(id: string): IDBKeyRange {
	return IDBKeyRange.bound([id], [id, []]);
}

let askedToPersist = false;
const heldLocks = new Map<
	string,
	{ release: () => void; finished: Promise<void> }
>();
const lockName = (id: string) => `tuck-project-${id}`;

async function claimProject(id: string): Promise<boolean> {
	if (!navigator.locks) return true;
	if (heldLocks.has(id)) return false;
	return new Promise<boolean>((resolve, reject) => {
		const request = navigator.locks.request(
			lockName(id),
			{ ifAvailable: true },
			async (lock) => {
				if (!lock) {
					resolve(false);
					return;
				}
				await new Promise<void>((release) => {
					heldLocks.set(id, {
						release,
						finished: request.then(
							() => {},
							() => {},
						),
					});
					resolve(true);
				});
			},
		);
		void request.catch(reject);
	});
}

async function releaseProject(id: string) {
	const held = heldLocks.get(id);
	if (!held) return;
	heldLocks.delete(id);
	held.release();
	await held.finished;
}

// Made when first used: one open in Node would keep the web build from ending.
let otherTabs: BroadcastChannel | null = null;

function openChannel(): BroadcastChannel | null {
	if (typeof BroadcastChannel === "undefined") return null;
	otherTabs ??= new BroadcastChannel("tuck-projects");
	return otherTabs;
}

function announce(type: "saving" | "saved", id: string) {
	openChannel()?.postMessage({ type, id } satisfies ChangeElsewhere);
}

function announceSaving(id: string) {
	announce("saving", id);
}

function subscribeElsewhere(listener: (change: ChangeElsewhere) => void) {
	const channel = openChannel();
	const onMessage = (event: MessageEvent<ChangeElsewhere>) =>
		listener(event.data);
	// A tab that was asleep or in the back/forward cache may have missed some.
	const onVisibility = () => {
		if (document.visibilityState === "visible") listener({ type: "missed" });
	};
	channel?.addEventListener("message", onMessage);
	document.addEventListener("visibilitychange", onVisibility);
	return () => {
		channel?.removeEventListener("message", onMessage);
		document.removeEventListener("visibilitychange", onVisibility);
	};
}

const { run } = createIndexedDatabase({
	name: DATABASE,
	version: 1,
	upgrade: (db) => {
		db.createObjectStore(PROJECTS);
		db.createObjectStore(PHOTOS);
	},
	onOpened: () => {
		// Drop legacy separate previews DB from older builds; missing previews rebuild on open.
		indexedDB.deleteDatabase("tuck-previews");
	},
});

async function storeImage(
	id: string,
	file: string,
	uri: string,
): Promise<string> {
	const blob = await (await fetch(uri)).blob();
	await run([PHOTOS], "readwrite", (t) =>
		t.objectStore(PHOTOS).put(blob, imageKey(id, file)),
	);
	// Revoke the picker's blob URL so it doesn't leak after copying into IDB.
	if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
	return URL.createObjectURL(blob);
}

async function storePreview(
	id: string,
	file: string,
	uri: string,
): Promise<string> {
	const blob = await (await fetch(uri)).blob();
	await run([PHOTOS], "readwrite", (t) =>
		t.objectStore(PHOTOS).put(blob, previewKey(id, file)),
	);
	if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
	return URL.createObjectURL(blob);
}

async function copyImage(fromId: string, file: string, toId: string) {
	const [blob, preview] = await Promise.all(
		[imageKey(fromId, file), previewKey(fromId, file)].map(
			(key) =>
				run([PHOTOS], "readonly", (t) =>
					t.objectStore(PHOTOS).get(key),
				) as Promise<Blob | undefined>,
		),
	);
	if (!blob) throw new Error(MISSING_IMAGE_MESSAGE);
	await run([PHOTOS], "readwrite", (t) => {
		const photos = t.objectStore(PHOTOS);
		if (preview) photos.put(preview, previewKey(toId, file));
		return photos.put(blob, imageKey(toId, file));
	});
}

async function readImageBytes(id: string, file: string): Promise<Uint8Array> {
	const blob: Blob | undefined = await run([PHOTOS], "readonly", (t) =>
		t.objectStore(PHOTOS).get(imageKey(id, file)),
	);
	if (!blob) throw new Error(MISSING_IMAGE_MESSAGE);
	return new Uint8Array(await blob.arrayBuffer());
}

async function writeImageBytes(id: string, file: string, bytes: Uint8Array) {
	const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], {
		type: file.endsWith(".png") ? "image/png" : "image/jpeg",
	});
	await run([PHOTOS], "readwrite", (t) =>
		t.objectStore(PHOTOS).put(blob, imageKey(id, file)),
	);
}

async function imageUrl(id: string, file: string): Promise<string> {
	const blob: Blob | undefined = await run([PHOTOS], "readonly", (t) =>
		t.objectStore(PHOTOS).get(imageKey(id, file)),
	);
	if (!blob) throw new Error(MISSING_IMAGE_MESSAGE);
	return URL.createObjectURL(blob);
}

async function previewUrl(id: string, file: string): Promise<string | null> {
	const blob: Blob | undefined = await run([PHOTOS], "readonly", (t) =>
		t.objectStore(PHOTOS).get(previewKey(id, file)),
	);
	return blob ? URL.createObjectURL(blob) : null;
}

function releaseImage(url: string) {
	URL.revokeObjectURL(url);
}

async function listImages(id: string): Promise<string[]> {
	const [photos, added] = await Promise.all([
		run([PHOTOS], "readonly", (t) => t.objectStore(PHOTOS).count(id)),
		run([PHOTOS], "readonly", (t) =>
			t.objectStore(PHOTOS).getAllKeys(addedImageKeys(id)),
		),
	]);
	return [
		...(photos > 0 ? [PHOTO_FILE] : []),
		...added.flatMap((key) =>
			Array.isArray(key) && key.length === 2 ? [String(key[1])] : [],
		),
	];
}

async function removeImage(id: string, file: string) {
	await run([PHOTOS], "readwrite", (t) => {
		t.objectStore(PHOTOS).delete(previewKey(id, file));
		return t.objectStore(PHOTOS).delete(imageKey(id, file));
	});
}

async function readProjectFile(id: string): Promise<string | null> {
	const json: string | undefined = await run([PROJECTS], "readonly", (t) =>
		t.objectStore(PROJECTS).get(id),
	);
	return json ?? null;
}

async function writeProjectFile(id: string, json: string, summary: string) {
	// Ask for persistent storage once a project is worth keeping.
	if (!askedToPersist) {
		askedToPersist = true;
		void navigator.storage?.persist?.();
	}
	try {
		await run([PROJECTS], "readwrite", (t) => {
			const projects = t.objectStore(PROJECTS);
			projects.put(summary, summaryKey(id));
			const written = projects.put(json, id);
			// Reloading the page drops a transaction that hasn't been committed.
			t.commit();
			return written;
		});
	} finally {
		// Also after a failed save, so a picture withheld for it comes back.
		announce("saved", id);
	}
}

async function readSummary(id: string): Promise<string | null> {
	let kept: IDBRequest<string | undefined> | undefined;
	const project = await run([PROJECTS], "readonly", (t) => {
		const projects = t.objectStore(PROJECTS);
		kept = projects.get(summaryKey(id));
		// An older build in another tab can delete a project and leave its summary.
		return projects.getKey(id);
	});
	return project === undefined ? null : (kept?.result ?? null);
}

async function remakeSummary(
	id: string,
	summarize: (json: string) => string | null,
): Promise<{ summary: string | null } | null> {
	const made: { summary: string | null }[] = [];
	try {
		await run([PROJECTS], "readwrite", (t) => {
			const projects = t.objectStore(PROJECTS);
			const request: IDBRequest<string | undefined> = projects.get(id);
			request.onsuccess = () => {
				if (request.result === undefined) return;
				const summary = summarize(request.result);
				made.push({ summary });
				if (summary !== null) projects.put(summary, summaryKey(id));
			};
			return request;
		});
	} catch (error) {
		// With no room to keep it, it can still be listed.
		if (made.length === 0) throw error;
		console.warn("Couldn't keep the project's summary", error);
	}
	return made[0] ?? null;
}

async function removeProject(id: string) {
	await deleteProject(id);
	announce("saved", id);
}

async function deleteProject(id: string) {
	await run([PROJECTS, PHOTOS], "readwrite", (t) => {
		t.objectStore(PROJECTS).delete(id);
		t.objectStore(PROJECTS).delete(summaryKey(id));
		t.objectStore(PHOTOS).delete(id);
		return t.objectStore(PHOTOS).delete(addedImageKeys(id));
	});
}

async function removeInactiveProject(
	id: string,
	shouldRemove: (json: string | null) => boolean,
) {
	// Without Web Locks, keeping an orphan is safer than deleting a live project.
	if (!navigator.locks) return;
	await navigator.locks.request(
		lockName(id),
		{ ifAvailable: true },
		async (lock) => {
			// Not announced: listing a project does this, so two tabs that list one
			// when told of it would never stop telling each other.
			if (lock && shouldRemove(await readProjectFile(id))) {
				await deleteProject(id);
			}
		},
	);
}

async function listProjectIds(): Promise<string[]> {
	const keys = await Promise.all(
		[PROJECTS, PHOTOS].map((store) =>
			run([store], "readonly", (t) => t.objectStore(store).getAllKeys()),
		),
	);
	// Older builds left [id, file] keys behind; listing PHOTOS finds them for cleanup.
	const ids = keys
		.flat()
		.map((key) => String(Array.isArray(key) ? key[0] : key));
	return [...new Set(ids)];
}

const storage: ProjectStorage = {
	claimProject,
	releaseProject,
	storeImage,
	storePreview,
	copyImage,
	readImageBytes,
	writeImageBytes,
	imageUrl,
	previewUrl,
	releaseImage,
	listImages,
	removeImage,
	readProjectFile,
	writeProjectFile,
	readSummary,
	remakeSummary,
	removeProject,
	removeInactiveProject,
	listProjectIds,
	announceSaving,
	subscribeElsewhere,
};

export default storage;
