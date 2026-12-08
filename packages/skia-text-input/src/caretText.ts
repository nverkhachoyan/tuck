// Measured, never drawn. It's narrow, so it sits about where an empty line's caret
// would, and not whitespace, which Skia gives no box on a line of its own.
const EMPTY_LINE_FILLER = ".";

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
	let caretText = "";
	const toCaret: number[] = [];
	const fromCaret: number[] = [];
	for (let i = 0; i <= text.length; i++) {
		toCaret.push(caretText.length);
		fromCaret.push(i);
		const lineStart = i === 0 || text[i - 1] === "\n";
		const lineEnd = i === text.length || text[i] === "\n";
		if (lineStart && lineEnd) {
			caretText += EMPTY_LINE_FILLER;
			fromCaret.push(i);
		}
		if (i < text.length) caretText += text[i];
	}
	return { caretText, toCaret, fromCaret };
}
