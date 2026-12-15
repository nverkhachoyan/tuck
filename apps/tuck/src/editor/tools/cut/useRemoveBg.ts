import { useRef, useState } from "react";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import {
	isCutOutAvailable,
	isSubjectModelDownloading,
} from "../../detection/subjectDetection";
import { visibleImageLayer } from "../../document/framing";
import type { ImageLayer } from "../../layers/image/image";
import { useStore } from "../../store";
import type { ToolBusy, ToolEnv } from "../toolEnv";
import { subjectMaskOf } from "./cutMaskOps";

/**
 * Always-available one-shot Remove BG action. Runs without opening a tool mode,
 * spinning Cut's toolbar button and showing a busy banner while in flight.
 */
export function useRemoveBg({
	addImage,
	notify,
	startToolOnImage,
}: Pick<ToolEnv, "addImage" | "notify" | "startToolOnImage">) {
	const key = useStore((state) => state.key);
	const { setMask } = useStore((state) => state.actions);
	const [busy, setBusy] = useState(false);
	const running = useRef(false);
	const getCurrentImage = (id: string) => {
		const current = useStore.getState().document;
		return current ? visibleImageLayer(current, id) : undefined;
	};

	const run = async (image: ImageLayer) => {
		if (running.current) return;
		if (!isCutOutAvailable()) {
			showAlert(
				"Can't remove the background",
				"This device can't find the subject of a photo.",
			);
			return;
		}
		running.current = true;
		setBusy(true);
		try {
			const mask = await subjectMaskOf(key, image.uri, (uri) =>
				addImage(uri, false),
			);
			if (mask === null) {
				showAlert(
					"Nothing to remove",
					"There's no clear subject in front of the background.",
				);
				return;
			}
			// Gone or hidden meanwhile, it has no background to remove.
			if (!getCurrentImage(image.id)) return;
			const documentBeforeSetMask = useStore.getState().document;
			setMask(image.id, mask);
			// Already cut this way, there's nothing for Undo to take back.
			if (useStore.getState().document === documentBeforeSetMask) return;
			notify("Background removed", {
				label: "Refine",
				onPress: () => {
					const current = getCurrentImage(image.id);
					if (current) startToolOnImage("cut", current);
				},
			});
		} catch (error) {
			showAlert(
				"Couldn't remove the background",
				isSubjectModelDownloading(error)
					? "Remove BG is still downloading. Try again in a moment."
					: errorMessage(error),
			);
		} finally {
			running.current = false;
			setBusy(false);
		}
	};

	const busyNotice: ToolBusy | null = busy
		? {
				message: "Removing background…",
				detail: "This can take a moment the first time.",
			}
		: null;

	return { busy, busyNotice, run };
}
