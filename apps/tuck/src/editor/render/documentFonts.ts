import { use, useState } from "react";
import type { EditorDocument } from "../document/document";
import type { Layer } from "../layers/layer";
import { loadFallbackFonts } from "./fallbackFonts";
import { loadFonts } from "./fonts";

/**
 * Loads what the text in `layers` is drawn with. Without any text, fonts that
 * failed to load don't matter.
 */
export async function loadLayerFonts(layers: readonly Layer[]): Promise<void> {
	const texts = layers.filter((layer) => layer.type === "text");
	if (texts.length === 0) return;
	await loadFonts();
	await loadFallbackFonts(texts);
}

// How long a document waits to open, in milliseconds. On a slow connection it
// opens without some fonts, which are drawn once they load.
const OPEN_TIMEOUT = 3000;

const opening = new WeakMap<EditorDocument, Promise<void>>();

// Beside `LoadFonts`, so a document opens with its text as it was left.
export function LoadDocumentFonts({ document }: { document: EditorDocument }) {
	const [opened] = useState(document);
	if (typeof window === "undefined") return null;

	let fonts = opening.get(opened);
	if (!fonts) {
		fonts = Promise.race([
			// `LoadFonts` reports the failure.
			loadLayerFonts(opened.layers).catch(() => {}),
			new Promise<void>((resolve) => setTimeout(resolve, OPEN_TIMEOUT)),
		]);
		opening.set(opened, fonts);
	}
	use(fonts);
	return null;
}
