import type { SkImage } from "react-native-skia";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { findSubjectMask } from "../../detection/subjectDetection";
import { decodedImages, decodeImage } from "../../render/decodedImages";
import { combineMasks } from "./cutMask";
import type { LastPick } from "./pickGrowth";

// The last pick, kept to grow or shrink it: `masks` are the sizes found there.
export type CutPick = LastPick & {
	masks: SkImage[];
	index: number;
	// The image's mask before the pick.
	base: string | undefined;
	add: boolean;
};

// Each image's subjects, which Cut and Remove BG share for the session: its
// project keeps the files until it closes.
let foundSubjects = {
	key: null as string | null,
	masks: new Map<string, string>(),
};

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

// Resolves to a grayscale PNG's bytes.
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
