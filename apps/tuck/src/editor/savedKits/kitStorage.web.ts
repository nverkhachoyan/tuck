import {
	isSavedKit,
	isSavedKitPayload,
	kitName,
	recentKitsFirst,
	type SavedKit,
	type SavedKitAsset,
	type SavedKitPayload,
} from "./savedKits";

// Browsers give the app no file system, so saved kits live in IndexedDB, each
// as one record holding its details, payload, and asset bytes. They're in a
// database of their own, so adding them didn't mean upgrading the projects' or
// stickers' database under another open tab.

const DATABASE = "tuck-kits";
const KITS = "kits";

type KitRecord = {
	kit: SavedKit;
	payload: SavedKitPayload;
	assets: Record<string, Blob>;
};

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
	if (!database) {
		const opening = new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open(DATABASE, 1);
			request.onupgradeneeded = () => {
				request.result.createObjectStore(KITS);
			};
			request.onsuccess = () => {
				const opened = request.result;
				// Let a newer version of the app, open in another tab, upgrade it.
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
		// A failed open is tried again next time.
		opening.catch(() => {
			if (database === opening) database = null;
		});
		database = opening;
	}
	return database;
}

/** Runs `work` in a transaction, and resolves with its request's result once committed. */
async function run<T>(
	mode: IDBTransactionMode,
	work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	const transaction = (await openDatabase()).transaction([KITS], mode);
	const request = work(transaction.objectStore(KITS));
	return new Promise((resolve, reject) => {
		transaction.oncomplete = () => resolve(request.result);
		// A failed request aborts the transaction, which by then holds the error.
		transaction.onabort = () => reject(transaction.error);
	});
}

function isStoredAssets(value: unknown): value is Record<string, Blob> {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		Object.values(value).every((blob) => blob instanceof Blob)
	);
}

function isRecord(value: unknown): value is KitRecord {
	if (typeof value !== "object" || value === null) return false;
	const { kit, payload, assets } = value as Record<string, unknown>;
	if (!isSavedKit(kit) || !isSavedKitPayload(payload)) return false;
	if (!isStoredAssets(assets)) return false;
	return payload.assets.every(({ file }) => assets[file] instanceof Blob);
}

async function readRecord(id: string): Promise<KitRecord> {
	const record: unknown = await run("readonly", (store) => store.get(id));
	if (!isRecord(record)) throw new Error("This kit is missing.");
	return record;
}

/** The saved kits, most recently used first. */
export async function listKits(): Promise<SavedKit[]> {
	const records: unknown[] = await run("readonly", (store) => store.getAll());
	return recentKitsFirst(records.filter(isRecord).map(({ kit }) => kit));
}

/** Copies the assets at `assetUris` into the kits as `kit`. */
export async function addKit(
	kit: SavedKit,
	payload: SavedKitPayload,
	assetUris: ReadonlyMap<string, string>,
): Promise<void> {
	const revocable = new Set(
		[...assetUris.values()].filter((uri) => uri.startsWith("blob:")),
	);
	try {
		const assets: Record<string, Blob> = {};
		for (const asset of payload.assets) {
			const uri = assetUris.get(asset.file);
			if (uri === undefined) throw new Error("A kit image is missing.");
			assets[asset.file] = await (await fetch(uri)).blob();
		}
		await run("readwrite", (store) =>
			store.put({ kit, payload, assets } satisfies KitRecord, kit.id),
		);
	} finally {
		// Handed over, like a picked photo's: its URL keeps a copy alive until
		// revoked.
		for (const uri of revocable) URL.revokeObjectURL(uri);
	}
}

export async function loadKitPayload(id: string): Promise<SavedKitPayload> {
	return (await readRecord(id)).payload;
}

/** A fresh blob URL for each of a kit's assets, for a project to import. */
export async function copyKitAssetsToTemp(
	id: string,
	assets: readonly SavedKitAsset[],
): Promise<Map<string, string>> {
	const record = await readRecord(id);
	const urls = new Map<string, string>();
	try {
		for (const asset of assets) {
			const blob = record.assets[asset.file];
			if (!(blob instanceof Blob)) {
				throw new Error("This kit's image is missing.");
			}
			urls.set(asset.file, URL.createObjectURL(blob));
		}
		return urls;
	} catch (error) {
		for (const url of urls.values()) URL.revokeObjectURL(url);
		throw error;
	}
}

export async function markKitUsed(id: string, usedAt: number) {
	const record = await readRecord(id);
	await run("readwrite", (store) =>
		store.put({ ...record, kit: { ...record.kit, usedAt } }, id),
	);
}

export async function renameKit(id: string, name: string) {
	const record = await readRecord(id);
	await run("readwrite", (store) =>
		store.put({ ...record, kit: { ...record.kit, name: kitName(name) } }, id),
	);
}

export async function removeKit(id: string) {
	await run("readwrite", (store) => store.delete(id));
}
