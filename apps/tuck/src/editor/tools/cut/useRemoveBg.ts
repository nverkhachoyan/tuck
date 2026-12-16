import { useRef, useState } from "react";
import { showAlert } from "@/ui/overlays/showAlert";
import { isCutOutAvailable } from "../../detection/subjectDetection";
import type { ImageLayer } from "../../layers/image/image";
import { latestImage } from "../fill/useFillQueue";
import type { ToolEnv } from "../toolEnv";
import { REMOVING_BACKGROUND, removeBackground } from "./subjectMask";

/**
 * Always-available one-shot Remove BG action. Runs without opening a tool mode,
 * spinning Cut's toolbar button and showing a busy banner while in flight.
 */
export function useRemoveBg(
	env: Pick<ToolEnv, "addImage" | "notify" | "startToolOnImage">,
) {
	const [busy, setBusy] = useState(false);
	const running = useRef(false);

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
		await removeBackground(image, {
			...env,
			readyForMask: () => latestImage(image.id) !== undefined,
		});
		running.current = false;
		setBusy(false);
	};

	return { busy, busyNotice: busy ? REMOVING_BACKGROUND : null, run };
}
