import { defineTool } from "../defineTool";
import { StickerSheet } from "./StickerSheet";
import { stickersSpec } from "./stickersSpec";
import { type StickersController, useStickersTool } from "./useStickersTool";

export const stickersTool = defineTool<StickersController>({
	spec: stickersSpec,
	useController: useStickersTool,
	views: { Sheet: StickerSheet },
	sheetTitle: "Stickers",
	sheetDismissed: (stickers) => stickers.onDismiss(),
	selectionAction: (stickers, layers) => stickers.selectionAction(layers),
});
