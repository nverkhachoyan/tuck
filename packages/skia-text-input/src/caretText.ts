// Zero-width space: gives empty lines exact font height and zero horizontal
// width across Left, Center, and Right alignment without shifting the caret.
export const EMPTY_LINE_FILLER = "\u200B";

// Skia gives an empty line nothing to measure, so each gets a filler, which can't
// change how the text wraps or how tall its lines are.
export type CaretText = {
	caretText: string;
	// `toCaret[i]` is where the text's index `i` falls, before its line's filler.
	toCaret: number[];
	// `fromCaret[j]` is the text's index for `j`, on either side of a filler.
	fromCaret: number[];
};

export function caretText(text: string): CaretText {
	let measured = "";
	const toCaret: number[] = [];
	const fromCaret: number[] = [];
	for (let i = 0; i <= text.length; i++) {
		toCaret.push(measured.length);
		fromCaret.push(i);
		const lineStart =
			i === 0 ||
			text[i - 1] === "\n" ||
			(text[i - 1] === "\r" && text[i] !== "\n");
		const lineEnd = i === text.length || text[i] === "\n" || text[i] === "\r";
		if (lineStart && lineEnd) {
			measured += EMPTY_LINE_FILLER;
			fromCaret.push(i);
		}
		if (i < text.length) measured += text[i];
	}
	return { caretText: measured, toCaret, fromCaret };
}
