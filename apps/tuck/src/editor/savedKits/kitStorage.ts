import { Directory, File, Paths } from "expo-file-system";
import {
	isSavedKitPayload,
	parseKitIndex,
	type SavedKit,
	type SavedKitAsset,
	type SavedKitPayload,
	serializeKitIndex,
	withKitRenamed,
	withKitUsed,
} from "./savedKits";

// `kitStorage.web.ts` implements the same API for browsers. Saved kits are
// folders under `kits/`, one per kit with its payload and assets, listed in an
// index beside them.

const INDEX = "kits.json";
const INDEX_DRAFT = "kits.json.tmp";
const PAYLOAD = "payload.json";
const PAYLOAD_DRAFT = "payload.json.tmp";

const kitsDirectory = () => new Directory(Paths.document, "kits");
const kitDirectory = (id: string) => new Directory(kitsDirectory(), id);

// Each change reads the index and writes it back, so they go one at a time.
let queue: Promise<unknown> = Promise.resolve();
function serially<T>(work: () => Promise<T>): Promise<T> {
	const next = queue.then(work, work);
	queue = next.catch(() => {});
	return next;
}

async function readIndex(): Promise<SavedKit[]> {
	const file = new File(kitsDirectory(), INDEX);
	return parseKitIndex(file.exists ? await file.text() : null);
}

/** Writes a draft first, so a save that's cut short can't leave half a file. */
function writeIndex(kits: SavedKit[]) {
	const directory = kitsDirectory();
	directory.create({ intermediates: true, idempotent: true });
	const draft = new File(directory, INDEX_DRAFT);
	draft.create({ overwrite: true });
	draft.writeSync(serializeKitIndex(kits));
	draft.moveSync(new File(directory, INDEX), { overwrite: true });
}

/** The saved kits, most recently used first. */
export function listKits(): Promise<SavedKit[]> {
	return serially(readIndex);
}

/**
 * Moves the assets at `assetUris` into a new kit folder as `asset.file`, then
 * writes its payload and adds `kit` to the index.
 */
export function addKit(
	kit: SavedKit,
	payload: SavedKitPayload,
	assetUris: ReadonlyMap<string, string>,
): Promise<void> {
	return serially(async () => {
		const moves = payload.assets.map((asset) => {
			const uri = assetUris.get(asset.file);
			if (uri === undefined) throw new Error("A kit image is missing.");
			return { asset, uri };
		});
		const directory = kitDirectory(kit.id);
		directory.create({ intermediates: true, idempotent: true });
		for (const { asset, uri } of moves) {
			await new File(uri).move(new File(directory, asset.file), {
				overwrite: true,
			});
		}
		const draft = new File(directory, PAYLOAD_DRAFT);
		draft.create({ overwrite: true });
		draft.writeSync(JSON.stringify(payload));
		draft.moveSync(new File(directory, PAYLOAD), { overwrite: true });
		writeIndex([kit, ...(await readIndex())]);
	});
}

export async function loadKitPayload(id: string): Promise<SavedKitPayload> {
	const file = new File(kitDirectory(id), PAYLOAD);
	if (!file.exists) throw new Error("This kit is missing.");
	let value: unknown;
	try {
		value = JSON.parse(await file.text());
	} catch {
		throw new Error("This kit's layers can't be read.");
	}
	if (!isSavedKitPayload(value)) {
		throw new Error("This kit's layers can't be read.");
	}
	return value;
}

/**
 * Copies each of a kit's assets into cache files a project can import, cleaning
 * up any copies already made if one fails.
 */
export async function copyKitAssetsToTemp(
	id: string,
	assets: readonly SavedKitAsset[],
): Promise<Map<string, string>> {
	const copied = new Map<string, string>();
	const created: string[] = [];
	try {
		for (const asset of assets) {
			const source = new File(kitDirectory(id), asset.file);
			if (!source.exists) throw new Error("This kit's image is missing.");
			const destination = new File(
				Paths.cache,
				`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${asset.file}`,
			);
			created.push(destination.uri);
			await source.copy(destination);
			copied.set(asset.file, destination.uri);
		}
		return copied;
	} catch (error) {
		for (const uri of created) {
			const file = new File(uri);
			if (file.exists) file.delete();
		}
		throw error;
	}
}

export function markKitUsed(id: string, usedAt: number): Promise<void> {
	return serially(async () => {
		writeIndex(withKitUsed(await readIndex(), id, usedAt));
	});
}

export function renameKit(id: string, name: string): Promise<void> {
	return serially(async () => {
		writeIndex(withKitRenamed(await readIndex(), id, name));
	});
}

export function removeKit(id: string): Promise<void> {
	return serially(async () => {
		writeIndex((await readIndex()).filter((kit) => kit.id !== id));
		const directory = kitDirectory(id);
		if (directory.exists) directory.delete();
	});
}
