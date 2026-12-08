import { Anton_400Regular } from "@expo-google-fonts/anton/400Regular";
import { CourierPrime_700Bold } from "@expo-google-fonts/courier-prime/700Bold";
import { Montserrat_800ExtraBold } from "@expo-google-fonts/montserrat/800ExtraBold";
import { PermanentMarker_400Regular } from "@expo-google-fonts/permanent-marker/400Regular";
import { PlayfairDisplay_700Bold } from "@expo-google-fonts/playfair-display/700Bold";
import { Asset } from "expo-asset";
import * as Font from "expo-font";
import { use } from "react";
import { Skia, type SkTypefaceFontProvider } from "react-native-skia";
import type { TextFont } from "../layers/text/text";

// Bundled because system fonts differ per platform and CanvasKit on web has
// none, so exports match everywhere. Each `family` registers with Skia and RN.
export const TEXT_FONTS: Record<TextFont, { family: string; source: number }> =
	{
		classic: { family: "Anton", source: Anton_400Regular },
		modern: { family: "Montserrat-ExtraBold", source: Montserrat_800ExtraBold },
		serif: { family: "PlayfairDisplay-Bold", source: PlayfairDisplay_700Bold },
		// All text fonts use the SIL OFL except Permanent Marker (Apache 2.0).
		marker: { family: "PermanentMarker", source: PermanentMarker_400Regular },
		typewriter: { family: "CourierPrime-Bold", source: CourierPrime_700Bold },
	};

let fontProvider: SkTypefaceFontProvider | null = null;
let fontsPromise: Promise<void> | null = null;
let fontsFailed = false;

// Registers the text fonts with Skia and React Native. Safe to call repeatedly.
export function loadFonts(): Promise<void> {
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

// Until reset, `loadFonts` keeps returning the failed promise so `use` sees
// it reject into an error boundary instead of suspending forever.
export function resetFailedFonts() {
	if (!fontsFailed) return;
	fontsFailed = false;
	fontsPromise = null;
}

async function loadSkiaFonts() {
	const provider = Skia.TypefaceFontProvider.Make();
	await Promise.all(
		Object.values(TEXT_FONTS).map(async ({ family, source }) => {
			const asset = Asset.fromModule(source);
			await asset.downloadAsync();
			const data = await Skia.Data.fromURI(asset.localUri ?? asset.uri);
			const typeface = Skia.Typeface.MakeFromData(data);
			if (!typeface) {
				throw new Error(`Could not load the ${family} font`);
			}
			provider.registerFont(typeface, family);
		}),
	);
	fontProvider = provider;
}

// Starts loading without waiting and leaves failures for `LoadFonts`/`loadFonts`.
export function preloadFonts() {
	if (typeof window === "undefined") return;
	loadFonts().catch(() => {});
}

// Requires `LoadFonts` above or an awaited `loadFonts`.
export function getFontProvider(): SkTypefaceFontProvider {
	if (!fontProvider) {
		throw new Error("Text laid out before fonts loaded; mount <LoadFonts />");
	}
	return fontProvider;
}

// Text layout is synchronous, so the fonts must exist before any editor UI
// mounts. Offscreen renders await `loadFonts` instead.
export function LoadFonts() {
	// Expo renders routes in Node when exporting a static site; there's no
	// text to lay out there, and no Skia to load fonts into.
	if (typeof window === "undefined") return null;

	use(loadFonts());
	return null;
}
