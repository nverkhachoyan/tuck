import { graphemeBoundaries } from "@tuck/skia-text-input/core";

export type EmojiRun = { text: string; emoji: boolean };

const TEXT_PRESENTATION = /\uFE0E/;
const EXPLICIT_EMOJI =
	/\uFE0F|\u200D|\u20E3|\p{Regional_Indicator}|\p{Emoji_Modifier}/u;
const EMOJI_PRESENTATION = /\p{Emoji_Presentation}/u;
const FORCED_EMOJI = /\p{Regional_Indicator}|\p{Emoji_Modifier}|\u20E3/u;
const EXTENDED_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const PICTOGRAPHIC_EMOJI_JOIN = /\uFE0F|\u200D/;
// Unicode reserves SMP pictograph blocks (`Extended_Pictographic` above BMP)
// for future emoji, so older JS Unicode tables still recognize new emoji like
// U+1FAEA (Unicode 17) and U+1FAEB (Unicode 18) without hijacking BMP text
// symbols like ©, ™, or ↔.
const SMP_PICTOGRAPHIC = /[\u{1F000}-\u{1FFFF}]/u;
const MAY_HAVE_EMOJI =
	/\p{Emoji_Presentation}|\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u20E3/u;

function isEmojiCluster(cluster: string): boolean {
	if (TEXT_PRESENTATION.test(cluster) && !EXPLICIT_EMOJI.test(cluster)) {
		return false;
	}
	if (EMOJI_PRESENTATION.test(cluster) || FORCED_EMOJI.test(cluster)) {
		return true;
	}
	if (!EXTENDED_PICTOGRAPHIC.test(cluster)) return false;
	return (
		PICTOGRAPHIC_EMOJI_JOIN.test(cluster) || SMP_PICTOGRAPHIC.test(cluster)
	);
}

/** Whether `text` has any grapheme cluster that should draw in an emoji font. */
export function hasEmojiRun(text: string): boolean {
	if (!MAY_HAVE_EMOJI.test(text)) return false;
	const boundaries = graphemeBoundaries(text);
	for (let i = 1; i < boundaries.length; i++) {
		if (isEmojiCluster(text.slice(boundaries[i - 1], boundaries[i]))) {
			return true;
		}
	}
	return false;
}

/** Splits `text` into alternating emoji-presentation and regular text runs. */
export function splitEmojiRuns(text: string): EmojiRun[] {
	if (text.length === 0) return [];
	if (!MAY_HAVE_EMOJI.test(text)) return [{ text, emoji: false }];
	const boundaries = graphemeBoundaries(text);
	const runs: EmojiRun[] = [];
	let start = 0;
	let current = isEmojiCluster(text.slice(0, boundaries[1]));
	for (let i = 2; i < boundaries.length; i++) {
		const emoji = isEmojiCluster(text.slice(boundaries[i - 1], boundaries[i]));
		if (emoji !== current) {
			runs.push({ text: text.slice(start, boundaries[i - 1]), emoji: current });
			start = boundaries[i - 1];
			current = emoji;
		}
	}
	runs.push({ text: text.slice(start), emoji: current });
	return runs;
}
