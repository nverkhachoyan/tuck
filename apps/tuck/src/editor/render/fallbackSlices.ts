import { graphemeBoundaries } from "@tuck/skia-text-input/core";

// A fallback font comes in files of a few dozen kilobytes, each with some of
// its characters. `ranges` holds a first and last code point for each run.
export type FontSlice = { family: string; file: string; ranges: number[] };

// `public/fallback-fonts/index.json`: families in the order they're tried, and
// each file's characters as CSS writes them, without the `U+`.
export type FontIndex = Record<string, Record<string, string>>;

const HAN_FAMILIES = new Set(["jp", "kr", "sc", "tc"]);
// Nothing is drawn for these, so no font has to have them.
const UNDRAWN = /[\p{Cc}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u;

export function parseFontIndex(index: FontIndex): FontSlice[] {
	return Object.entries(index).flatMap(([family, files]) =>
		Object.entries(files).map(([file, characters]) => ({
			family,
			file,
			ranges: characters.split(",").flatMap((range) => {
				const [first, last = first] = range.split("-");
				return [Number.parseInt(first, 16), Number.parseInt(last, 16)];
			}),
		})),
	);
}

function claims({ ranges }: FontSlice, codePoint: number): boolean {
	for (let i = 0; i < ranges.length; i += 2) {
		if (codePoint >= ranges[i] && codePoint <= ranges[i + 1]) return true;
	}
	return false;
}

// Chinese, Japanese and Korean share characters but draw them differently. The
// text's own script says which it is, or else the browser's languages.
function hanFamily(text: string, languages: readonly string[]): string {
	if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return "jp";
	if (/\p{Script=Hangul}/u.test(text)) return "kr";
	if (/\p{Script=Bopomofo}/u.test(text)) return "tc";
	for (const language of languages) {
		if (/^ja\b/i.test(language)) return "jp";
		if (/^ko\b/i.test(language)) return "kr";
		if (/^zh\b.*\b(hant|tw|hk|mo)\b/i.test(language)) return "tc";
		if (/^zh\b/i.test(language)) return "sc";
	}
	return "sc";
}

/** The characters `draws` says a font can't draw, as the code points of each. */
export function undrawnClusters(
	text: string,
	draws: (codePoint: number) => boolean,
): number[][] {
	const clusters = new Map<string, number[]>();
	const boundaries = graphemeBoundaries(text);
	for (let i = 1; i < boundaries.length; i++) {
		const cluster = text.slice(boundaries[i - 1], boundaries[i]);
		if (clusters.has(cluster)) continue;
		const codePoints = Array.from(cluster)
			.filter((character) => !UNDRAWN.test(character))
			.map((character) => character.codePointAt(0) ?? 0);
		if (!codePoints.every(draws)) clusters.set(cluster, codePoints);
	}
	return [...clusters.values()];
}

/**
 * The slices that draw the `clusters` of `text`, in the order to try them.
 * `lacks` says a loaded slice doesn't have a character it claims.
 */
export function slicesFor(
	clusters: readonly number[][],
	slices: readonly FontSlice[],
	{
		text,
		languages,
		lacks,
	}: {
		text: string;
		languages: readonly string[];
		lacks: (slice: FontSlice, codePoint: number) => boolean;
	},
): FontSlice[] {
	const han = hanFamily(text, languages);
	const rank = ({ family }: FontSlice) =>
		HAN_FAMILIES.has(family) ? (family === han ? 1 : 2) : 0;
	const ordered = [...slices].sort((a, b) => rank(a) - rank(b));
	const has = (slice: FontSlice, codePoint: number) =>
		claims(slice, codePoint) && !lacks(slice, codePoint);
	const needed = new Set<FontSlice>();
	for (const codePoints of clusters) {
		// An emoji of several characters only joins up within one file.
		const whole = ordered.find((slice) =>
			codePoints.every((codePoint) => has(slice, codePoint)),
		);
		const parts = whole
			? [whole]
			: codePoints.map((codePoint) =>
					ordered.find((slice) => has(slice, codePoint)),
				);
		for (const part of parts) if (part) needed.add(part);
	}
	return ordered.filter((slice) => needed.has(slice));
}
