import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import { isDetectionModelDownloading } from "../../detection/imageDetection";
import { findSubjectMask } from "../../detection/subjectDetection";
import { visibleImageLayer } from "../../document/framing";
import type { ImageLayer } from "../../layers/image/image";
import { useStore } from "../../store";
import type { ToolBusy, ToolEnv } from "../toolEnv";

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

export const REMOVING_BACKGROUND: ToolBusy = {
	message: "Removing background…",
	detail: "This can take a moment the first time.",
};

/**
 * Cuts `image` down to its subjects in one undo step, with a notice whose
 * Refine opens Cut on it. Never rejects: what goes wrong is shown in an alert.
 * `readyForMask` runs just before the image changes, and returns false to leave
 * it as it is.
 */
export async function removeBackground(
	image: ImageLayer,
	{
		addImage,
		notify,
		startToolOnImage,
		readyForMask,
	}: Pick<ToolEnv, "addImage" | "notify" | "startToolOnImage"> & {
		readyForMask: () => boolean;
	},
): Promise<void> {
	const { key, actions } = useStore.getState();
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
		if (!readyForMask()) return;
		const documentBeforeSetMask = useStore.getState().document;
		actions.setMask(image.id, mask);
		// Already cut this way, there's nothing for Undo to take back.
		if (useStore.getState().document === documentBeforeSetMask) return;
		notify("Background removed", {
			label: "Refine",
			onPress: () => {
				const current = currentImage(image.id);
				if (current) startToolOnImage("cut", current);
			},
		});
	} catch (error) {
		showAlert(
			"Couldn't remove the background",
			isDetectionModelDownloading(error)
				? "Remove BG is still downloading. Try again in a moment."
				: errorMessage(error),
		);
	}
}

/** The image layer `id` as it is by now, or undefined once deleted or hidden. */
export function currentImage(id: string): ImageLayer | undefined {
	const { document } = useStore.getState();
	return document ? visibleImageLayer(document, id) : undefined;
}
