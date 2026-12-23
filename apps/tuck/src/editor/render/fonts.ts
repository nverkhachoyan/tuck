import { Anton_400Regular } from "@expo-google-fonts/anton/400Regular";
import { CourierPrime_700Bold } from "@expo-google-fonts/courier-prime/700Bold";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { JetBrainsMono_700Bold } from "@expo-google-fonts/jetbrains-mono/700Bold";
import { Montserrat_800ExtraBold } from "@expo-google-fonts/montserrat/800ExtraBold";
import { Nunito_400Regular } from "@expo-google-fonts/nunito/400Regular";
import { Nunito_700Bold } from "@expo-google-fonts/nunito/700Bold";
import { PermanentMarker_400Regular } from "@expo-google-fonts/permanent-marker/400Regular";
import { PlayfairDisplay_700Bold } from "@expo-google-fonts/playfair-display/700Bold";
import * as Font from "expo-font";
import { use, useMemo, useState, useSyncExternalStore } from "react";
import {
	Skia,
	type SkTypeface,
	type SkTypefaceFontProvider,
} from "react-native-skia";
import { bundledAsset } from "@/platform/bundledAsset";
import type { EditorDocument } from "../document/document";
import { imageChromeHeight } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import { shapeHasLabel, shapeLabelFont } from "../layers/shape/shape";
import {
	formatDisplayText,
	TEXT_FONT_FAMILIES,
	type TextFont,
	type TextFontWeight,
	textCaseOf,
	textFontFamily,
} from "../layers/text/text";
// That file imports this one back, so neither may use the other at its
// top level, only inside functions.
import {
	fallbackFontsVersion,
	loadFallbackFonts,
	onFallbackFonts,
} from "./fallbackFonts";

type BundledFontFace = { family: string; source: number };
type BundledTextFont = BundledFontFace & { bold?: BundledFontFace };

// Subset static Latin Inter faces (`hb-subset`, no `fvar`) to stay under the
// web/native font bundle budget; non-Latin scripts load via `fallbackFonts`.
const INTER_REGULAR_SOURCE =
	require("../../../assets/fonts/Inter-Regular.ttf") as number;
const INTER_BOLD_SOURCE =
	require("../../../assets/fonts/Inter-Bold.ttf") as number;

// Bundled so a document exports the same everywhere: system fonts differ, and
// CanvasKit on web has none. Skia and React Native both know each face by its
// own `family` so weights never fall back to faux bold.
const TEXT_FONTS: Record<TextFont, BundledTextFont> = {
	classic: { family: TEXT_FONT_FAMILIES.classic, source: Anton_400Regular },
	modern: {
		family: TEXT_FONT_FAMILIES.modern,
		source: Montserrat_800ExtraBold,
	},
	serif: {
		family: TEXT_FONT_FAMILIES.serif,
		source: PlayfairDisplay_700Bold,
	},
	// Apache 2.0, where the others are under the SIL Open Font License.
	marker: {
		family: TEXT_FONT_FAMILIES.marker,
		source: PermanentMarker_400Regular,
	},
	typewriter: {
		family: TEXT_FONT_FAMILIES.typewriter,
		source: CourierPrime_700Bold,
	},
	sans: {
		family: TEXT_FONT_FAMILIES.sans,
		source: INTER_REGULAR_SOURCE,
		bold: {
			family: textFontFamily("sans", "bold"),
			source: INTER_BOLD_SOURCE,
		},
	},
	rounded: {
		family: TEXT_FONT_FAMILIES.rounded,
		source: Nunito_400Regular,
		bold: { family: textFontFamily("rounded", "bold"), source: Nunito_700Bold },
	},
	mono: {
		family: TEXT_FONT_FAMILIES.mono,
		source: JetBrainsMono_500Medium,
		bold: {
			family: textFontFamily("mono", "bold"),
			source: JetBrainsMono_700Bold,
		},
	},
};

function bundledTextFaces(): BundledFontFace[] {
	const faces: BundledFontFace[] = [];
	for (const entry of Object.values(TEXT_FONTS)) {
		faces.push({ family: entry.family, source: entry.source });
		if (entry.bold) faces.push(entry.bold);
	}
	return faces;
}

// Basic Latin Archivo Narrow SemiBold, bundled for crisp step badge numerals.
const BADGE_FONT_SOURCE =
	require("../../../assets/fonts/ArchivoNarrow-SemiBold.ttf") as number;

let fontProvider: SkTypefaceFontProvider | null = null;
let badgeTypeface: SkTypeface | null = null;
let badgeFallbackTypeface: SkTypeface | null = null;
const textTypefaces = new Map<string, SkTypeface>();
let fontsPromise: Promise<void> | null = null;
let fontsFailed = false;

// Registers the text fonts with Skia and React Native. Safe to call repeatedly.
function loadFonts(): Promise<void> {
	const faces = bundledTextFaces();
	fontsPromise ??= Promise.all([
		loadSkiaFonts(faces),
		Font.loadAsync(
			Object.fromEntries(
				faces.map(({ family, source }) => [family, bundledAsset(source)]),
			),
		),
	])
		.then(() => undefined)
		.catch((error: unknown) => {
			fontsFailed = true;
			throw error;
		});
	return fontsPromise;
}

// Until then `loadFonts` keeps returning the failed promise, which `use` must
// see reject to reach an error boundary rather than suspend forever.
export function resetFailedFonts() {
	if (!fontsFailed) return;
	fontsFailed = false;
	fontsPromise = null;
}

async function loadSkiaFonts(faces: readonly BundledFontFace[]) {
	const provider = Skia.TypefaceFontProvider.Make();
	const loadedFaces = new Map<string, SkTypeface>();
	await Promise.all([
		...faces.map(async ({ family, source }) => {
			const asset = bundledAsset(source);
			await asset.downloadAsync();
			const data = await Skia.Data.fromURI(asset.localUri ?? asset.uri);
			let typeface: SkTypeface | null;
			try {
				typeface = Skia.Typeface.MakeFromData(data);
			} finally {
				data.dispose();
			}
			if (!typeface) {
				throw new Error(`Could not load the ${family} font`);
			}
			provider.registerFont(typeface, family);
			loadedFaces.set(family, typeface);
		}),
		(async () => {
			const asset = bundledAsset(BADGE_FONT_SOURCE);
			await asset.downloadAsync();
			const data = await Skia.Data.fromURI(asset.localUri ?? asset.uri);
			let typeface: SkTypeface | null;
			try {
				typeface = Skia.Typeface.MakeFromData(data);
			} finally {
				data.dispose();
			}
			if (typeface) {
				badgeTypeface = typeface;
			}
		})(),
	]);
	textTypefaces.clear();
	for (const [family, typeface] of loadedFaces) {
		textTypefaces.set(family, typeface);
	}
	badgeFallbackTypeface = loadedFaces.get(TEXT_FONT_FAMILIES.modern) ?? null;
	fontProvider = provider;
}

// A failure is left for `LoadFonts` or `loadFonts` to report.
export function preloadFonts() {
	if (typeof window === "undefined") return;
	loadFonts().catch(() => {});
}

// This needs `LoadFonts` above it, or an awaited `loadLayerFonts`.
export function getFontProvider(): SkTypefaceFontProvider {
	if (!fontProvider) {
		throw new Error("Text laid out before fonts loaded; mount <LoadFonts />");
	}
	return fontProvider;
}

export function getBadgeTypeface(): SkTypeface | null {
	return badgeTypeface ?? badgeFallbackTypeface;
}

export function getBadgeFallbackTypeface(): SkTypeface | null {
	return badgeFallbackTypeface;
}

export function getTextTypeface(
	font: TextFont,
	weight?: TextFontWeight,
): SkTypeface | null {
	return (
		textTypefaces.get(textFontFamily(font, weight)) ??
		textTypefaces.get(TEXT_FONT_FAMILIES[font]) ??
		badgeFallbackTypeface
	);
}

// Text layout is synchronous, so the fonts must exist before any editor UI
// mounts. Offscreen renders await `loadLayerFonts` instead.
export function LoadFonts() {
	// Expo renders routes in Node when exporting a static site; there's no
	// text to lay out there, and no Skia to load fonts into.
	if (typeof window === "undefined") return null;

	use(loadFonts());
	return null;
}

/**
 * Loads what the text in `layers` is drawn with. Without any text, fonts that
 * failed to load don't matter.
 */
export async function loadLayerFonts(layers: readonly Layer[]): Promise<void> {
	const texts = layers.filter((layer) => layer.type === "text");
	const labeledShapes = layers.filter(
		(layer): layer is Extract<Layer, { type: "shape" }> =>
			layer.type === "shape" && shapeHasLabel(layer),
	);
	const chromeTitles = layers.flatMap((layer) =>
		layer.type === "image" &&
		imageChromeHeight(layer) > 0 &&
		layer.chrome?.title
			? [layer.chrome.title]
			: [],
	);
	const hasBadge = layers.some(
		(layer) => layer.type === "shape" && layer.shape === "badge",
	);
	if (
		texts.length === 0 &&
		labeledShapes.length === 0 &&
		chromeTitles.length === 0 &&
		!hasBadge
	) {
		return;
	}
	await loadFonts();
	const fontTexts = [
		...texts.map((layer) => {
			const textCase = textCaseOf(layer);
			return textCase === "none"
				? layer
				: {
						text: formatDisplayText(layer.text, textCase),
						font: layer.font,
						fontWeight: layer.fontWeight,
					};
		}),
		...labeledShapes.map((shape) => ({
			text: shape.label ?? "",
			font: shapeLabelFont(shape),
		})),
		...chromeTitles.map((text) => ({
			text,
			font: "sans" as const,
		})),
	];
	if (fontTexts.length > 0) {
		await loadFallbackFonts(fontTexts);
	}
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

/**
 * A new copy of `value` each time fallback fonts load, so what's memoized from
 * it measures its text again. The store's document stays the same object, since
 * undo and saving would take a new one for an edit.
 */
export function useRedrawn<T extends object>(value: T): T {
	const version = useSyncExternalStore(
		onFallbackFonts,
		fallbackFontsVersion,
		fallbackFontsVersion,
	);
	return useMemo(() => {
		if (version === 0) return value;
		return (Array.isArray(value) ? [...value] : { ...value }) as T;
	}, [value, version]);
}
