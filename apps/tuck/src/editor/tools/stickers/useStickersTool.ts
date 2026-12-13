import { useEffect } from "react";
import { usePreference } from "@/platform/usePreference";
import { onStickerSaved } from "../../savedStickers/saveSticker";
import type { ToolEnv } from "../defineTool";
import { type StickerCategory, stickerCategories } from "./bundledStickers";
import { useAddToStickers } from "./useAddToStickers";
import { useSavedStickers } from "./useSavedStickers";
import { useStickerActions } from "./useStickerActions";

export type StickersController = ReturnType<typeof useStickersTool>;

export type StickerTab = "yours" | StickerCategory;
export const stickerTabs: StickerTab[] = ["yours", ...stickerCategories];

const parseTab = (saved: unknown): StickerTab =>
	stickerTabs.find((tab) => tab === saved) ?? "faces";

export function useStickersTool({
	close,
	addLayerImage,
	pickPhoto,
	importPhoto,
}: ToolEnv) {
	const [tab, setTab] = usePreference("stickerCategory", parseTab);
	// Stickers next opens on the one just added.
	useEffect(() => onStickerSaved(() => setTab("yours")), [setTab]);
	const savedStickers = useSavedStickers();
	const actions = useStickerActions({
		savedStickers,
		addLayerImage,
		pickPhoto,
		close,
	});
	const selectionAction = useAddToStickers(importPhoto);

	return { ...actions, tab, setTab, selectionAction };
}
