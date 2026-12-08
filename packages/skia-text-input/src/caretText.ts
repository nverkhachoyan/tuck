// Measured, never drawn: narrow for caret alignment and not whitespace, which
// Skia gives no box on an empty line.
const EMPTY_LINE_FILLER = ".";

// Adds a filler on each empty line so Skia can measure it without changing
// wrapping or line heights.
export type CaretText = {
	caretText: string;
	// Where text index `i` falls in `caretText`, before any empty-line filler.
	toCaret: number[];
	// The text index for `caretText` index `j`, on either side of a filler.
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
