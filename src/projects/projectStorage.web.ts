import {
	MISSING_IMAGE_MESSAGE,
	type ProjectStorage,
} from "./projectContract.ts";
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

// Arrays sort after strings in IDB, so [id, []] bounds all [id, ...] keys.
function addedImageKeys(id: string): IDBKeyRange {
	return IDBKeyRange.bound([id], [id, []]);
}

let database: Promise<IDBDatabase> | null = null;
let askedToPersist = false;
const heldLocks = new Map<
	string,
	{ release: () => void; finished: Promise<void> }
>();
const lockName = (id: string) => `tuck-project-${id}`;

export async function claimProject(id: string): Promise<boolean> {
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

export async function releaseProject(id: string) {
	const held = heldLocks.get(id);
	if (!held) return;
	heldLocks.delete(id);
	held.release();
	await held.finished;
}

function openDatabase(): Promise<IDBDatabase> {
	if (!database) {
		const opening = new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open(DATABASE, 1);
			request.onupgradeneeded = () => {
				request.result.createObjectStore(PROJECTS);
				request.result.createObjectStore(PHOTOS);
			};
			request.onsuccess = () => {
				const opened = request.result;
				// Drop legacy separate previews DB from older builds; missing previews rebuild on open.
				indexedDB.deleteDatabase("tuck-previews");
				// Close so another tab running a newer version can upgrade the DB.
				opened.onversionchange = () => {
					opened.close();
					if (database === opening) database = null;
				};
				resolve(opened);
			};
			request.onerror = () => reject(request.error);
			request.onblocked = () =>
				reject(new Error("Close this app's other tabs, then try again."));
		});
		opening.catch(() => {
			if (database === opening) database = null;
		});
		database = opening;
	}
	return database;
}

async function run<T>(
	stores: string[],
	mode: IDBTransactionMode,
	work: (transaction: IDBTransaction) => IDBRequest<T>,
): Promise<T> {
	const transaction = (await openDatabase()).transaction(stores, mode);
	const request = work(transaction);
	return new Promise((resolve, reject) => {
		transaction.oncomplete = () => resolve(request.result);
		// A failed request aborts the transaction, which then holds the error.
		transaction.onabort = () => reject(transaction.error);
	});
}

export async function storeImage(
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

export async function storePreview(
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

export async function copyImage(fromId: string, file: string, toId: string) {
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

export async function imageUrl(id: string, file: string): Promise<string> {
	const blob: Blob | undefined = await run([PHOTOS], "readonly", (t) =>
		t.objectStore(PHOTOS).get(imageKey(id, file)),
	);
	if (!blob) throw new Error(MISSING_IMAGE_MESSAGE);
	return URL.createObjectURL(blob);
}

export async function previewUrl(
	id: string,
	file: string,
): Promise<string | null> {
	const blob: Blob | undefined = await run([PHOTOS], "readonly", (t) =>
		t.objectStore(PHOTOS).get(previewKey(id, file)),
	);
	return blob ? URL.createObjectURL(blob) : null;
}

export function releaseImage(url: string) {
	URL.revokeObjectURL(url);
}

export async function listImages(id: string): Promise<string[]> {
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

export async function removeImage(id: string, file: string) {
	await run([PHOTOS], "readwrite", (t) => {
		t.objectStore(PHOTOS).delete(previewKey(id, file));
		return t.objectStore(PHOTOS).delete(imageKey(id, file));
	});
}

export async function readProjectFile(id: string): Promise<string | null> {
	const json: string | undefined = await run([PROJECTS], "readonly", (t) =>
		t.objectStore(PROJECTS).get(id),
	);
	return json ?? null;
}

export async function writeProjectFile(id: string, json: string) {
	// Ask for persistent storage once a project is worth keeping.
	if (!askedToPersist) {
		askedToPersist = true;
		void navigator.storage?.persist?.();
	}
	await run([PROJECTS], "readwrite", (t) =>
		t.objectStore(PROJECTS).put(json, id),
	);
}

export async function removeProject(id: string) {
	await run([PROJECTS, PHOTOS], "readwrite", (t) => {
		t.objectStore(PROJECTS).delete(id);
		t.objectStore(PHOTOS).delete(id);
		return t.objectStore(PHOTOS).delete(addedImageKeys(id));
	});
}

export async function removeInactiveProject(
	id: string,
	shouldRemove: (json: string | null) => boolean,
) {
	// Without Web Locks, keeping an orphan is safer than deleting a live project.
	if (!navigator.locks) return;
	await navigator.locks.request(
		lockName(id),
		{ ifAvailable: true },
		async (lock) => {
			if (lock && shouldRemove(await readProjectFile(id))) {
				await removeProject(id);
			}
		},
	);
}

export async function listProjectIds(): Promise<string[]> {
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
	imageUrl,
	previewUrl,
	releaseImage,
	listImages,
	removeImage,
	readProjectFile,
	writeProjectFile,
	removeProject,
	removeInactiveProject,
	listProjectIds,
};

export default storage;
