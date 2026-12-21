import { useRef, useState } from "react";
import { usePhotoDrop } from "@/platform/usePhotoDrop";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import type { EditorHost, PickedImage } from "./editorHost";

const FAILURES = {
	image: "Couldn't add photo",
	sticker: "Couldn't add sticker",
};

/**
 * Adds photos from the picker, or, on web while `enabled`, pasted or dropped
 * onto the page, each read by the `host` and shrunk to `maxShortSide`, and
 * whatever a tool loads (`addLayerImage`, as `ToolEnv` describes it). `onImages`
 * puts the images where they go, as photos or stickers; an alert shows if that
 * or loading an image fails. `busy` is set while an image is on its way,
 * and adding another meanwhile does nothing.
 */
export function useAddImage({
	host,
	enabled,
	maxShortSide,
	onImages,
}: {
	host: Pick<EditorHost, "pickPhotos" | "importPhoto">;
	enabled: boolean;
	maxShortSide: number;
	onImages: (images: PickedImage[], kind: "image" | "sticker") => Promise<void>;
}) {
	// Picking and re-encoding a large photo takes a few seconds. Set at once,
	// so a second tap meanwhile can't open another picker.
	const adding = useRef(false);
	const [busy, setBusy] = useState(false);

	// Null from `load` adds nothing, as when the picker is canceled.
	const addLayerImage = async (
		load: () => Promise<PickedImage | null>,
		kind: "image" | "sticker",
	) => {
		if (adding.current) return;
		adding.current = true;
		setBusy(true);
		try {
			const image = await load();
			if (image) await onImages([image], kind);
		} catch (error) {
			showAlert(FAILURES[kind], errorMessage(error));
		} finally {
			adding.current = false;
			setBusy(false);
		}
	};

	const addPhotos = async (load: () => Promise<PickedImage[]>) => {
		if (adding.current) return;
		adding.current = true;
		setBusy(true);
		try {
			const photos = await load();
			if (photos.length > 0) await onImages(photos, "image");
		} catch (error) {
			showAlert(FAILURES.image, errorMessage(error));
		} finally {
			adding.current = false;
			setBusy(false);
		}
	};

	const { dragging } = usePhotoDrop({
		enabled,
		onPhotos: (uris) =>
			addPhotos(async () => {
				const photos: PickedImage[] = [];
				for (const uri of uris) {
					try {
						photos.push(await host.importPhoto(uri, { maxShortSide }));
					} catch (error) {
						showAlert(FAILURES.image, errorMessage(error));
					}
				}
				return photos;
			}),
	});

	const pick = () => {
		void addPhotos(async () => {
			const result = await host.pickPhotos({ maxShortSide });
			if (result.status === "canceled") return [];
			for (const error of result.failed ?? []) {
				showAlert(FAILURES.image, errorMessage(error));
			}
			return result.photos;
		});
	};

	return { busy, dragging, pick, addLayerImage };
}
