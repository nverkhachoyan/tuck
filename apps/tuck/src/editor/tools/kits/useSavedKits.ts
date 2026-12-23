import { useEffect, useState } from "react";
import { errorMessage } from "@/ui/errorMessage";
import type { Rect } from "../../document/geometry";
import type { EditorHost } from "../../editorHost";
import type { CopiedLayers } from "../../layers/layerEdits";
import {
	isThumbnailSafe,
	THUMBNAIL_DRAWING_VERSION,
} from "../../layers/redaction/redaction";
import {
	listKits,
	loadKitPayload,
	removeKit,
	renameKit,
} from "../../savedKits/kitStorage";
import {
	type SavedKit,
	withKitRenamed,
	withKitUsed,
} from "../../savedKits/savedKits";
import { insertSavedKit, onKitSaved } from "../../savedKits/saveKit";

/**
 * The saved kits, most recently used first, loaded when mounted: null until
 * then, and empty with an `error` if they couldn't be read. A kit saved
 * anywhere joins the list first, once it's loaded. Each action throws if it
 * fails, leaving the list as it was. A thumbnail that may show what its kit
 * redacts is left out of the list.
 */
export function useSavedKits() {
	const [kits, setKits] = useState<SavedKit[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let mounted = true;
		const restoreThumbnail = async ({ id, thumbnail }: SavedKit) => {
			try {
				const { layers } = await loadKitPayload(id);
				if (!mounted || !isThumbnailSafe(layers, undefined)) return;
				setKits(
					(list) =>
						list?.map((kit) => (kit.id === id ? { ...kit, thumbnail } : kit)) ??
						null,
				);
			} catch (error) {
				console.warn("Couldn't check the kit's thumbnail", error);
			}
		};
		void listKits().then(
			(loaded) => {
				if (!mounted) return;
				// An older drawing version is only safe for a kit with no redaction,
				// which takes reading it to know.
				const unchecked = loaded.filter(
					(kit) =>
						kit.thumbnail !== undefined &&
						kit.drawingVersion !== THUMBNAIL_DRAWING_VERSION,
				);
				setKits(
					loaded.map((kit) => {
						if (!unchecked.includes(kit)) return kit;
						const { thumbnail: _, ...rest } = kit;
						return rest;
					}),
				);
				for (const kit of unchecked) void restoreThumbnail(kit);
			},
			(cause: unknown) => {
				if (!mounted) return;
				setError(errorMessage(cause));
				setKits([]);
			},
		);
		const unsubscribe = onKitSaved((kit) => {
			if (!mounted) return;
			// Saved while the list was loading, it's in what loads.
			setKits((list) =>
				list && !list.some(({ id }) => id === kit.id) ? [kit, ...list] : list,
			);
		});
		return () => {
			mounted = false;
			unsubscribe();
		};
	}, []);

	const insert = async (
		kit: SavedKit,
		addImage: EditorHost["addImage"],
		area: Rect,
	): Promise<CopiedLayers> => {
		const copied = await insertSavedKit(kit, addImage, area);
		const now = Date.now();
		setKits((list) => list && withKitUsed(list, kit.id, now));
		return copied;
	};

	const rename = async (id: string, name: string) => {
		await renameKit(id, name);
		setKits((list) => list && withKitRenamed(list, id, name));
	};

	const remove = async (id: string) => {
		await removeKit(id);
		setKits((list) => list?.filter(({ id: kitId }) => kitId !== id) ?? null);
	};

	return { kits, error, insert, rename, remove };
}
