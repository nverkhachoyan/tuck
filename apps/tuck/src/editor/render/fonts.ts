import { Anton_400Regular } from "@expo-google-fonts/anton/400Regular";
import { CourierPrime_700Bold } from "@expo-google-fonts/courier-prime/700Bold";
import { Montserrat_800ExtraBold } from "@expo-google-fonts/montserrat/800ExtraBold";
import { PermanentMarker_400Regular } from "@expo-google-fonts/permanent-marker/400Regular";
import { PlayfairDisplay_700Bold } from "@expo-google-fonts/playfair-display/700Bold";
import { Asset } from "expo-asset";
import * as Font from "expo-font";
import { use, useMemo, useState, useSyncExternalStore } from "react";
import {
	Skia,
	type SkTypeface,
	type SkTypefaceFontProvider,
} from "react-native-skia";
import type { EditorDocument } from "../document/document";
import type { Layer } from "../layers/layer";
import { shapeHasLabel, shapeLabelFont } from "../layers/shape/shape";
import { TEXT_FONT_FAMILIES, type TextFont } from "../layers/text/text";
// That file imports this one back, so neither may use the other at its
// top level, only inside functions.
import {
	fallbackFontsVersion,
	loadFallbackFonts,
	onFallbackFonts,
} from "./fallbackFonts";

// Bundled so a document exports the same everywhere: system fonts differ, and
// CanvasKit on web has none. Skia and React Native both know it as `family`.
export const TEXT_FONTS: Record<TextFont, { family: string; source: number }> =
	{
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
	};

// Basic Latin Archivo Narrow SemiBold, bundled for crisp step badge numerals.
const BADGE_FONT_SOURCE =
	require("../../../assets/fonts/ArchivoNarrow-SemiBold.ttf") as number;

let fontProvider: SkTypefaceFontProvider | null = null;
let badgeTypeface: SkTypeface | null = null;
let badgeFallbackTypeface: SkTypeface | null = null;
const textTypefaces: Partial<Record<TextFont, SkTypeface>> = {};
let fontsPromise: Promise<void> | null = null;
let fontsFailed = false;

// Registers the text fonts with Skia and React Native. Safe to call repeatedly.
function loadFonts(): Promise<void> {
	const fonts = Object.values(TEXT_FONTS);
	fontsPromise ??= Promise.all([
		loadSkiaFonts(),
		Font.loadAsync(
			Object.fromEntries(fonts.map(({ family, source }) => [family, source])),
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

async function loadSkiaFonts() {
	const provider = Skia.TypefaceFontProvider.Make();
	let modernFace: SkTypeface | null = null;
	await Promise.all([
		...Object.entries(TEXT_FONTS).map(async ([key, { family, source }]) => {
			const asset = Asset.fromModule(source);
			await asset.downloadAsync();
			const data = await Skia.Data.fromURI(asset.localUri ?? asset.uri);
			const typeface = Skia.Typeface.MakeFromData(data);
			if (!typeface) {
				throw new Error(`Could not load the ${family} font`);
			}
			provider.registerFont(typeface, family);
			textTypefaces[key as TextFont] = typeface;
			if (key === "modern") modernFace = typeface;
		}),
		(async () => {
			const asset = Asset.fromModule(BADGE_FONT_SOURCE);
			await asset.downloadAsync();
			const data = await Skia.Data.fromURI(asset.localUri ?? asset.uri);
			const typeface = Skia.Typeface.MakeFromData(data);
			if (typeface) {
				badgeTypeface = typeface;
			}
		})(),
	]);
	badgeFallbackTypeface = modernFace;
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

export function getTextTypeface(font: TextFont): SkTypeface | null {
	return textTypefaces[font] ?? badgeFallbackTypeface;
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
	const hasBadge = layers.some(
		(layer) => layer.type === "shape" && layer.shape === "badge",
	);
	if (texts.length === 0 && labeledShapes.length === 0 && !hasBadge) return;
	await loadFonts();
	const fontTexts = [
		...texts,
		...labeledShapes.map((shape) => ({
			text: shape.label ?? "",
			font: shapeLabelFont(shape),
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
