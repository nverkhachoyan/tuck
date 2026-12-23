import { useEffect, useRef, useState } from "react";

export type DropClientPoint = {
	clientX: number;
	clientY: number;
};

// Stays in sync with MAX_PICKED_PHOTOS in photos/photoImport.ts.
const MAX_DROPPED_PHOTOS = 12;

/**
 * Listens on the window for images pasted (a screenshot on the clipboard,
 * say) or dropped, and hands `onPhotos` blob URLs that are revoked once the
 * promise it returns settles. A paste into a text field is left alone.
 */
export function usePhotoDrop({
	enabled,
	onPhotos,
	onTuckFile,
}: {
	enabled: boolean;
	onPhotos: (uris: string[], point?: DropClientPoint) => void | Promise<void>;
	onTuckFile?: (bytes: Uint8Array) => Promise<void>;
}): { dragging: boolean } {
	const [dragging, setDragging] = useState(false);
	// The latest callbacks, so new ones each render don't re-add listeners.
	const photosHandler = useRef(onPhotos);
	const tuckHandler = useRef(onTuckFile);
	useEffect(() => {
		photosHandler.current = onPhotos;
		tuckHandler.current = onTuckFile;
	});

	useEffect(() => {
		if (!enabled) return;
		// Enter and leave fire for every element crossed; the drag has left
		// the page once they balance.
		let depth = 0;
		const hand = (images: File[], point?: DropClientPoint) => {
			if (images.length === 0) return;
			const uris = images.map((file) => URL.createObjectURL(file));
			const photos = photosHandler.current;
			const delivered =
				point === undefined ? photos(uris) : photos(uris, point);
			void Promise.resolve(delivered).finally(() => {
				for (const uri of uris) URL.revokeObjectURL(uri);
			});
		};
		const endDrag = () => {
			depth = 0;
			setDragging(false);
		};

		const handlePaste = (event: ClipboardEvent) => {
			if (isTextField(event.target)) return;
			const images = imagesOf(event.clipboardData?.files);
			if (images.length === 0) return;
			event.preventDefault();
			hand(images);
		};
		const handleDragEnter = (event: DragEvent) => {
			if (!carriesFiles(event)) return;
			event.preventDefault();
			depth++;
			setDragging(true);
		};
		// Without this, the browser opens the dropped file itself.
		const handleDragOver = (event: DragEvent) => {
			if (!carriesFiles(event)) return;
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
		};
		const handleDragLeave = (event: DragEvent) => {
			if (!carriesFiles(event)) return;
			depth = Math.max(0, depth - 1);
			if (depth === 0) setDragging(false);
		};
		const handleDrop = (event: DragEvent) => {
			if (!carriesFiles(event)) return;
			event.preventDefault();
			endDrag();
			const files = event.dataTransfer?.files;
			const tuckHandlerNow = tuckHandler.current;
			if (tuckHandlerNow) {
				const tuckFile = Array.from(files ?? []).find((file) =>
					file.name.toLowerCase().endsWith(".tuck"),
				);
				if (tuckFile) {
					void tuckFile
						.arrayBuffer()
						.then(
							(buffer) => tuckHandlerNow(new Uint8Array(buffer)),
							() => {},
						)
						.catch(() => {});
					return;
				}
			}
			const point =
				typeof event.clientX === "number" &&
				typeof event.clientY === "number" &&
				Number.isFinite(event.clientX) &&
				Number.isFinite(event.clientY)
					? { clientX: event.clientX, clientY: event.clientY }
					: undefined;
			hand(imagesOf(files), point);
		};

		window.addEventListener("paste", handlePaste);
		window.addEventListener("dragenter", handleDragEnter);
		window.addEventListener("dragover", handleDragOver);
		window.addEventListener("dragleave", handleDragLeave);
		window.addEventListener("drop", handleDrop);
		return () => {
			window.removeEventListener("paste", handlePaste);
			window.removeEventListener("dragenter", handleDragEnter);
			window.removeEventListener("dragover", handleDragOver);
			window.removeEventListener("dragleave", handleDragLeave);
			window.removeEventListener("drop", handleDrop);
			endDrag();
		};
	}, [enabled]);

	return { dragging };
}

function imagesOf(files: FileList | undefined) {
	return Array.from(files ?? [])
		.filter((file) => file.type.startsWith("image/"))
		.slice(0, MAX_DROPPED_PHOTOS);
}

function carriesFiles(event: DragEvent) {
	return event.dataTransfer?.types.includes("Files") ?? false;
}

function isTextField(target: EventTarget | null) {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target instanceof HTMLInputElement ||
			target instanceof HTMLTextAreaElement)
	);
}
