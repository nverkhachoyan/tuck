import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import {
	SAVED_STICKER_MAX_SIDE,
	type StickerImage,
} from "../../savedStickers/savedStickers";
import { saveSticker } from "../../savedStickers/saveSticker";
import {
	markStickerUsed,
	stickerImageCopy,
} from "../../savedStickers/stickerStorage";
import type { ToolEnv } from "../toolEnv";
import type { Sticker } from "./bundledStickers";
import { bundledStickerImage } from "./stickerFile";
import type { ShownSticker, useSavedStickers } from "./useSavedStickers";

export type UseStickerActionsInput = {
	savedStickers: ReturnType<typeof useSavedStickers>;
	addLayerImage: ToolEnv["addLayerImage"];
	pickPhoto: ToolEnv["pickPhoto"];
	close: () => void;
	scheduleAfterDismiss: (task: () => void) => void;
};

export type StickerActions = {
	savedStickers: ShownSticker[] | null;
	savedError: string | null;
	onAddSticker: (sticker: Sticker) => void;
	onAddSaved: (sticker: ShownSticker) => void;
	onSaveNew: () => void;
	onDeleteSaved: (sticker: ShownSticker) => void;
};

/**
 * Actions for the sticker sheet and popover: adding bundled or saved stickers,
 * picking a new photo to make into a saved sticker, and deleting saved ones.
 * Adding one closes Stickers first, so its layer is an undo step of its own.
 */
export function useStickerActions({
	savedStickers,
	addLayerImage,
	pickPhoto,
	close,
	scheduleAfterDismiss,
}: UseStickerActionsInput): StickerActions {
	const addStickerFrom = (load: () => Promise<StickerImage>) => {
		close();
		addLayerImage(load, "sticker");
	};

	const onAddSticker = (sticker: Sticker) =>
		addStickerFrom(() => bundledStickerImage(sticker));

	const onAddSaved = (sticker: ShownSticker) =>
		addStickerFrom(() => savedStickers.place(sticker));

	// The picked image is shrunk as saved stickers are, kept, and added after
	// the sheet/popover finishes closing (calling storage directly since the
	// sheet body unmounts on close).
	const onSaveNew = () => {
		scheduleAfterDismiss(() =>
			addLayerImage(async () => {
				const result = await pickPhoto({ maxLongSide: SAVED_STICKER_MAX_SIDE });
				if (result.status === "canceled") return null;
				const saved = await saveSticker(result.photo);
				const uri = await stickerImageCopy(saved);
				await markStickerUsed(saved.id, Date.now());
				return {
					uri,
					width: saved.width,
					height: saved.height,
					opaque: saved.opaque,
				};
			}, "sticker"),
		);
		close();
	};

	const onDeleteSaved = (sticker: ShownSticker) => {
		savedStickers.remove(sticker).catch((error: unknown) => {
			showAlert("Couldn't delete sticker", errorMessage(error));
		});
	};

	return {
		savedStickers: savedStickers.stickers,
		savedError: savedStickers.error,
		onAddSticker,
		onAddSaved,
		onSaveNew,
		onDeleteSaved,
	};
}
