import { loadAndroidEmojiFont } from "emoji-font";
import { Platform } from "react-native";
import { Skia } from "react-native-skia";
import type { TextFont, TextFontWeight } from "../layers/text/text";
import { hasEmojiRun } from "./emojiRuns";
// `fonts.ts` imports this file back, so call `getFontProvider` only inside functions.
import { getFontProvider } from "./fonts";

export type FontText = {
	text: string;
	font: TextFont;
	fontWeight?: TextFontWeight;
};

export type FallbackFonts = {
	families: readonly string[];
	// Android-only: applied only to emoji-presentation runs so monochrome symbols
	// missing from the chosen text font still fall back to Android text fonts.
	emojiFamily: string | null;
	// Done once more of them can be used, or have failed to load; null when the
	// text has all there are. Never rejects.
	loading: Promise<void> | null;
};

const NONE: FallbackFonts = { families: [], emojiFamily: null, loading: null };
const EMOJI_FAMILY = "AndroidEmojiCompat";

type EmojiFontState = "idle" | "loading" | "loaded" | "unavailable";

let state: EmojiFontState = "idle";
let loading: Promise<void> | null = null;
let version = 0;
const listeners = new Set<() => void>();

function ensureAndroidEmojiFont(): Promise<void> {
	if (loading) return loading;
	state = "loading";
	loading = (async () => {
		try {
			const bytes = await loadAndroidEmojiFont();
			if (!bytes || bytes.byteLength === 0) {
				state = "unavailable";
				return;
			}
			const data = Skia.Data.fromBytes(bytes);
			const typeface = Skia.Typeface.MakeFromData(data);
			data.dispose();
			if (!typeface) {
				state = "unavailable";
				return;
			}
			getFontProvider().registerFont(typeface, EMOJI_FAMILY);
			state = "loaded";
			version++;
			for (const listener of listeners) listener();
		} catch (error) {
			state = "unavailable";
			console.warn("Couldn't load the Android emoji font", error);
		} finally {
			loading = null;
		}
	})();
	return loading;
}

/** The fonts for the characters the text's own lacks, so far as they've loaded. */
export function fallbackFonts({ text }: FontText): FallbackFonts {
	// iOS uses CoreText directly; Android Skia only sees `/system/fonts/` and
	// misses newer emoji that Google Play services downloads for EmojiCompat.
	if (Platform.OS !== "android" || !hasEmojiRun(text)) return NONE;
	if (state === "loaded") {
		return { families: [], emojiFamily: EMOJI_FAMILY, loading: null };
	}
	if (state === "unavailable") return NONE;
	return { families: [], emojiFamily: null, loading: ensureAndroidEmojiFont() };
}

export async function loadFallbackFonts(
	texts: readonly FontText[],
): Promise<void> {
	await Promise.all(texts.map((text) => fallbackFonts(text).loading));
}

/** Goes up whenever fallback fonts load: text laid out without them is stale. */
export function fallbackFontsVersion(): number {
	return version;
}

export function onFallbackFonts(listener: () => void): () => void {
	if (Platform.OS !== "android") return () => {};
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
