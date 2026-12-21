import { useRef, useState } from "react";
import { type DropClientPoint, usePhotoDrop } from "@/platform/usePhotoDrop";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import type { EditorHost, PickedImage } from "./editorHost";

const FAILURES = {
	image: "Couldn't add photo",
	sticker: "Couldn't add sticker",
	replace: "Couldn't replace photo",
};

export type AddImageTarget = {
	slotId?: string;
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
	resolveDropSlot,
	onImages,
	onReplaceImage,
}: {
	host: Pick<EditorHost, "pickPhoto" | "pickPhotos" | "importPhoto">;
	enabled: boolean;
	maxShortSide: number;
	resolveDropSlot?: (point: DropClientPoint) => string | null;
	onImages: (
		images: PickedImage[],
		kind: "image" | "sticker",
		target?: AddImageTarget,
	) => Promise<void>;
	onReplaceImage?: (layerId: string, image: PickedImage) => Promise<void>;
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

	const addPhotos = async (
		load: () => Promise<PickedImage[]>,
		target?: AddImageTarget,
	) => {
		if (adding.current) return;
		adding.current = true;
		setBusy(true);
		try {
			const photos = await load();
			if (photos.length > 0) {
				if (target?.slotId) await onImages(photos, "image", target);
				else await onImages(photos, "image");
			}
		} catch (error) {
			showAlert(FAILURES.image, errorMessage(error));
		} finally {
			adding.current = false;
			setBusy(false);
		}
	};

	const { dragging } = usePhotoDrop({
		enabled,
		onPhotos: (uris, point) => {
			const slotId = point
				? (resolveDropSlot?.(point) ?? undefined)
				: undefined;
			return addPhotos(
				async () => {
					const photos: PickedImage[] = [];
					for (const uri of uris) {
						try {
							photos.push(await host.importPhoto(uri, { maxShortSide }));
						} catch (error) {
							showAlert(FAILURES.image, errorMessage(error));
						}
					}
					return photos;
				},
				slotId ? { slotId } : undefined,
			);
		},
	});

	const pick = (target?: AddImageTarget) => {
		void addPhotos(async () => {
			const result = await host.pickPhotos({ maxShortSide });
			if (result.status === "canceled") return [];
			for (const error of result.failed ?? []) {
				showAlert(FAILURES.image, errorMessage(error));
			}
			return result.photos;
		}, target);
	};

	const replace = (layerId: string) => {
		if (adding.current || !onReplaceImage) return;
		adding.current = true;
		setBusy(true);
		void (async () => {
			try {
				const result = await host.pickPhoto({ maxShortSide });
				if (result.status === "picked") {
					await onReplaceImage(layerId, result.photo);
				}
			} catch (error) {
				showAlert(FAILURES.replace, errorMessage(error));
			} finally {
				adding.current = false;
				setBusy(false);
			}
		})();
	};

	return { busy, dragging, pick, replace, addLayerImage };
}
