import type { ReactNode, RefObject } from "react";
import type { ViewInstance } from "react-native";
import { DEBUG_INFO_PREFERENCE, parseDebugInfo } from "@/platform/perf";
import { usePreference } from "@/platform/usePreference";
import { Announcement } from "@/ui/overlays/Announcement";
import { BusyBanner } from "@/ui/overlays/BusyBanner";
import { DropOverlay } from "@/ui/overlays/DropOverlay";
import { Toast } from "@/ui/overlays/Toast";
import { space } from "@/ui/theme";
import { imageMemorySnapshot } from "../render/photoCaches";
import type { ShortcutGroup } from "../shortcuts";
import { StickerSheetOverlay } from "../tools/stickers/StickerSheet";
import type { ToolBusy, ToolEnv } from "../tools/toolEnv";
import type { ToolId } from "../tools/toolSpecs";
import { DevHud } from "./DevHud";
import { ShortcutsOverlay } from "./ShortcutsOverlay";

type NoticeToast = {
	id: number;
	message: string | null;
	undo?: () => void;
	action?: { label: string; onPress: () => void };
	dismiss: () => void;
};

export function EditorOverlays({
	busyNotice,
	editNotice,
	bannerInset,
	stickerAnchor,
	tool,
	wide,
	putDownTool,
	addLayerImage,
	pickPhoto,
	dragging,
	shortcutsOpen,
	shortcutGroups,
	onCloseShortcuts,
	children,
}: {
	busyNotice: ToolBusy | null;
	editNotice: NoticeToast;
	bannerInset: { left: number; right: number; bottom: number };
	stickerAnchor: RefObject<ViewInstance | null>;
	tool: ToolId | null;
	wide: boolean;
	putDownTool: () => void;
	addLayerImage: ToolEnv["addLayerImage"];
	pickPhoto: ToolEnv["pickPhoto"];
	dragging: boolean;
	shortcutsOpen: boolean;
	shortcutGroups: ShortcutGroup[];
	onCloseShortcuts: () => void;
	children?: ReactNode;
}) {
	const [debugInfo] = usePreference(DEBUG_INFO_PREFERENCE, parseDebugInfo);
	const inset = {
		left: bannerInset.left,
		right: bannerInset.right,
		bottom: bannerInset.bottom + space.md,
	};
	return (
		<>
			{busyNotice && (
				<BusyBanner
					message={busyNotice.message}
					detail={busyNotice.detail}
					delayMs={busyNotice.delayMs}
					inset={inset}
				/>
			)}
			<Announcement
				message={busyNotice ? null : editNotice.message}
				id={editNotice.id}
				urgent
			/>
			{!busyNotice && editNotice.message && (
				<Toast
					message={editNotice.message}
					action={
						editNotice.undo && { label: "Undo", onPress: editNotice.undo }
					}
					secondAction={editNotice.action}
					onDismiss={editNotice.dismiss}
					inset={inset}
				/>
			)}
			<StickerSheetOverlay
				open={tool === "sticker"}
				anchor={wide ? stickerAnchor : undefined}
				onClose={putDownTool}
				addLayerImage={addLayerImage}
				pickPhoto={pickPhoto}
			/>
			{dragging && <DropOverlay label="Drop to add to the canvas" />}
			{children}
			<ShortcutsOverlay
				open={shortcutsOpen}
				groups={shortcutGroups}
				onClose={onCloseShortcuts}
			/>
			{__DEV__ && debugInfo && <DevHud getSnapshot={imageMemorySnapshot} />}
		</>
	);
}
