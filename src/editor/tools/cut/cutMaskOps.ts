import type { SkImage } from "react-native-skia";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { findSubjectMask } from "../../detection/subjectDetection";
import { decodedImages, decodeImage } from "../../render/decodedImages";
import { combineMasks } from "./cutMask";
import type { LastPick } from "./pickGrowth";

/**
 * The last pick, kept to grow or shrink it: the masks found where it was
 * tapped, the one it took, the image's mask before it (`base`), and whether
 * it added to that or took out of it.
 */
export type CutPick = LastPick & {
	masks: SkImage[];
	index: number;
	base: string | undefined;
	add: boolean;
};

// The mask of every subject found in each image file, for the session whose
// key found them, since its project keeps the files until it closes.
let foundSubjects = {
	key: null as string | null,
	masks: new Map<string, string>(),
};

/**
 * The mask of every subject in the image at `uri`, kept with `keep`, or null
 * when there's none. Cut and Remove BG find each image's once while the
 * session's `key` stays the same.
 */
export async function subjectMaskOf(
	key: string | null,
	uri: string,
	keep: (uri: string) => Promise<string>,
): Promise<string | null> {
	if (foundSubjects.key !== key) {
		foundSubjects = { key, masks: new Map() };
	}
	const session = foundSubjects;
	const kept = session.masks.get(uri);
	if (kept !== undefined) return kept;
	const mask = await findSubjectMask(uri);
	if (!mask) return null;
	const subject = await keep(mask.uri);
	session.masks.set(uri, subject);
	return subject;
}

/** Decodes found masks' files, deleting each once it's read. */
export async function decodeMasks(uris: string[]): Promise<SkImage[]> {
	const masks: SkImage[] = [];
	try {
		for (const uri of uris) masks.push(await decodeImage(uri));
		return masks;
	} catch (error) {
		for (const mask of masks) mask.dispose();
		throw error;
	} finally {
		for (const uri of uris) deleteTemporaryFile(uri);
	}
}

/** Runs `use` with the mask at `uri`, decoded. */
export async function withMask<T>(
	uri: string,
	use: (mask: SkImage) => Promise<T>,
): Promise<T> {
	const held = decodedImages.acquire(uri);
	try {
		return await use(await held.decoded);
	} finally {
		held.release();
	}
}

/** The mask a pick leaves its image with, as a grayscale PNG's bytes. */
export function pickedMask({
	masks,
	index,
	base,
	add,
}: CutPick): Promise<Uint8Array> {
	const picked = masks[index];
	const mode = add ? "add" : "takeOut";
	if (base === undefined) return combineMasks(null, picked, mode);
	return withMask(base, (mask) => combineMasks(mask, picked, mode));
}
