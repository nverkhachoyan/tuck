import type { TextFont } from "../layers/text/text";

type FontText = { text: string; font: TextFont };

export type FallbackFonts = {
	families: readonly string[];
	// Done once more of them can be used, or have failed to load; null when the
	// text has all there are. Never rejects.
	loading: Promise<void> | null;
};

const NONE: FallbackFonts = { families: [], loading: null };

/** The fonts for the characters the text's own lacks, so far as they've loaded. */
export function fallbackFonts(_text: FontText): FallbackFonts {
	// iOS and Android fall back on the system's fonts by themselves.
	return NONE;
}

export async function loadFallbackFonts(
	_texts: readonly FontText[],
): Promise<void> {}

/** Goes up whenever fallback fonts load: text laid out without them is stale. */
export function fallbackFontsVersion(): number {
	return 0;
}

export function onFallbackFonts(_listener: () => void): () => void {
	return () => {};
}
