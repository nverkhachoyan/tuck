import type { SkImage } from "react-native-skia";
import {
	deleteTemporaryFile,
	writeTemporaryPng,
} from "@/platform/temporaryFile";
import {
	findObjectMasks,
	type ObjectPrompt,
	promptCenter,
} from "../../detection/subjectDetection";
import type { ImageLayer } from "../../layers/image/image";
import { decodeImage } from "../../render/decodedImages";
import { combineMasks, withMask } from "./cutMask";
import {
	createPickSlots,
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

export async function newPick(
	image: ImageLayer,
	prompt: ObjectPrompt,
	add: boolean,
	replacesEmpty: boolean,
): Promise<CutPick | null> {
	const objects = await findObjectMasks(image.uri, prompt);
	if (objects.masks.length === 0) return null;
	return {
		layerId: image.id,
		at: promptCenter(prompt),
		mask: "",
		masks: createPickSlots(objects.masks.map(({ uri }) => uri)),
		index: objects.likeliest,
		base: image.mask,
		add,
		replacesEmpty,
	};
}

export function disposePick(pick: CutPick | null): void {
	if (!pick) return;
	disposePickSlots(pick.masks, deleteTemporaryFile, (image) => image.dispose());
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
