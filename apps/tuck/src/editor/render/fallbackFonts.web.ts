import { Skia, type SkTypeface } from "react-native-skia";
import {
	type TextFont,
	type TextFontWeight,
	textFontFamily,
} from "../layers/text/text";
import type { FallbackFonts, FontText } from "./fallbackFonts";
import {
	type FontIndex,
	type FontSlice,
	parseFontIndex,
	slicesFor,
	undrawnClusters,
} from "./fallbackSlices";
import { getFontProvider, getTextTypeface } from "./fonts";

type Draws = (codePoint: number) => boolean;

// Cut by `subset-fallback-fonts.mjs`. The service worker keeps what's used.
const FOLDER = "/fallback-fonts";

let slices: FontSlice[] | null = null;
let loadingIndex: Promise<void> | null = null;
const textFonts = new Map<string, Draws>();
const loaded = new Map<FontSlice, Draws>();
const loading = new Map<FontSlice, Promise<void>>();
let version = 0;
// Laying a text out asks about it several times over.
let last: {
	text: string;
	family: string;
	version: number;
	families: string[];
} | null = null;
const listeners = new Set<() => void>();

export function fallbackFonts({
	text,
	font,
	fontWeight,
}: FontText): FallbackFonts {
	const family = textFontFamily(font, fontWeight);
	if (
		last?.text === text &&
		last.family === family &&
		last.version === version
	) {
		return { families: last.families, emojiFamily: null, loading: null };
	}
	const clusters = undrawnClusters(text, textFontDraws(font, fontWeight));
	if (clusters.length === 0) {
		return { families: [], emojiFamily: null, loading: null };
	}
	if (!slices) return { families: [], emojiFamily: null, loading: loadIndex() };
	const needed = slicesFor(clusters, slices, {
		text,
		languages: navigator.languages,
		lacks: (slice, codePoint) => loaded.get(slice)?.(codePoint) === false,
	});
	const missing = needed.filter((slice) => !loaded.has(slice));
	const families = needed
		.filter((slice) => loaded.has(slice))
		.map(({ file }) => file);
	if (missing.length > 0) {
		return { families, emojiFamily: null, loading: loadSlices(missing) };
	}
	last = { text, family, version, families };
	return { families, emojiFamily: null, loading: null };
}

export async function loadFallbackFonts(
	texts: readonly FontText[],
): Promise<void> {
	await Promise.all(
		texts.map(async (text) => {
			// The index comes before the fonts, and a font can turn out to lack a
			// character it claims. Nothing new means they failed to load.
			let before: number;
			do {
				before = version;
				await fallbackFonts(text).loading;
			} while (version !== before);
		}),
	);
}

export function fallbackFontsVersion(): number {
	return version;
}

export function onFallbackFonts(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function changed() {
	version++;
	for (const listener of listeners) listener();
}

function loadIndex(): Promise<void> {
	loadingIndex ??= (async () => {
		try {
			const response = await fetch(`${FOLDER}/index.json`);
			if (!response.ok) throw new Error(`${response.status}`);
			slices = parseFontIndex((await response.json()) as FontIndex);
			changed();
		} catch (error) {
			console.warn("Couldn't load the list of fallback fonts", error);
		} finally {
			loadingIndex = null;
		}
	})();
	return loadingIndex;
}

// One change for all that load together, however many ask for them.
async function loadSlices(needed: FontSlice[]): Promise<void> {
	const fresh = needed.filter((slice) => !loading.has(slice));
	if (fresh.length > 0) {
		const batch = Promise.all(fresh.map(loadSlice)).then((results) => {
			for (const slice of fresh) loading.delete(slice);
			if (results.includes(true)) changed();
		});
		for (const slice of fresh) loading.set(slice, batch);
	}
	await Promise.all(needed.map((slice) => loading.get(slice)));
}

async function loadSlice(slice: FontSlice): Promise<boolean> {
	try {
		const data = await Skia.Data.fromURI(`${FOLDER}/${slice.file}`);
		let typeface: SkTypeface | null;
		try {
			typeface = Skia.Typeface.MakeFromData(data);
		} finally {
			data.dispose();
		}
		if (!typeface) throw new Error("Not a font");
		// Each is a family of its own, for a paragraph to try them in turn.
		getFontProvider().registerFont(typeface, slice.file);
		loaded.set(slice, drawsWith(typeface));
		return true;
	} catch (error) {
		console.warn(`Couldn't load the font ${slice.file}`, error);
		return false;
	}
}

function textFontDraws(font: TextFont, fontWeight?: TextFontWeight): Draws {
	const family = textFontFamily(font, fontWeight);
	let draws = textFonts.get(family);
	if (!draws) {
		const typeface =
			getTextTypeface(font, fontWeight) ??
			getFontProvider().matchFamilyStyle(family, {});
		draws = drawsWith(typeface);
		textFonts.set(family, draws);
	}
	return draws;
}

function drawsWith(typeface: SkTypeface): Draws {
	const known = new Map<number, boolean>();
	return (codePoint) => {
		let draws = known.get(codePoint);
		if (draws === undefined) {
			const [glyph] = typeface.getGlyphIDs(String.fromCodePoint(codePoint));
			draws = glyph !== 0;
			known.set(codePoint, draws);
		}
		return draws;
	};
}
