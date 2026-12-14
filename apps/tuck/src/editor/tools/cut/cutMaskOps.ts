import type { SkImage } from "react-native-skia";
import {
	deleteTemporaryFile,
	writeTemporaryPng,
} from "@/platform/temporaryFile";
import { findSubjectMask } from "../../detection/subjectDetection";
import { decodedImages, decodeImage } from "../../render/decodedImages";
import { combineMasks } from "./cutMask";
import {
	disposePickSlots,
	type LastPick,
	type PickMaskSlot,
	resolvePickSlot,
} from "./pickGrowth";

// The last pick, kept to grow or shrink it: `masks` are the sizes found there.
export type CutPick = LastPick & {
	masks: PickMaskSlot<SkImage>[];
	index: number;
	// The image's mask before the pick.
	base: string | undefined;
	add: boolean;
	// True when adding to an empty selection, so each size's PNG can be kept directly.
	replacesEmpty: boolean;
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

export function disposePick(pick: CutPick | null): void {
	if (!pick) return;
	disposePickSlots(pick.masks, deleteTemporaryFile, (image) => image.dispose());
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

// Keeps the picked size directly when adding to an empty selection; otherwise
// decodes that size on demand, combines it with `base`, and stores the PNG.
export function keepPickedMask(
	pick: CutPick,
	keep: (uri: string) => Promise<string>,
): Promise<string> {
	const { masks, index, base, add, replacesEmpty } = pick;
	const mode = add ? "add" : "takeOut";
	return resolvePickSlot(masks, index, {
		replacesEmpty,
		keep,
		decode: decodeImage,
		deleteTemp: deleteTemporaryFile,
		combine: async (picked) => {
			const bytes =
				base === undefined
					? await combineMasks(null, picked, mode)
					: await withMask(base, (mask) => combineMasks(mask, picked, mode));
			return keep(writeTemporaryPng(bytes));
		},
	});
}
