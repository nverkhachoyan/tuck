import { snapToGrapheme } from "./grapheme.ts";
import { clampSelection, type TextSelection } from "./selection.ts";

export type PendingSelectionSync = {
	expectedValue: string;
	selection: TextSelection;
};

/**
 * Strips `\r?\n` line breaks for single-line inputs while keeping selection
 * offsets aligned with the stripped text.
 */
export function stripNewlinesWithSelection(
	rawText: string,
	selectionStart: number,
	selectionEnd: number,
): { text: string; start: number; end: number } {
	let text = "";
	let start = 0;
	let end = 0;
	const clampedStart = Math.max(0, Math.min(selectionStart, rawText.length));
	const clampedEnd = Math.max(0, Math.min(selectionEnd, rawText.length));
	for (let i = 0; i < rawText.length; i++) {
		if (i === clampedStart) start = text.length;
		if (i === clampedEnd) end = text.length;
		const ch = rawText[i];
		if (ch === "\n") continue;
		if (ch === "\r" && rawText[i + 1] === "\n") continue;
		text += ch;
	}
	if (clampedStart === rawText.length) start = text.length;
	if (clampedEnd === rawText.length) end = text.length;
	return { text, start, end };
}

/**
 * Resolves a deferred programmatic selection once React commits `committedValue`
 * to the underlying native/DOM input.
 */
export function resolvePendingSelectionSync(
	pending: PendingSelectionSync,
	committedValue: string,
): TextSelection {
	return clampSelection(pending.selection, committedValue);
}

/**
 * Where a selection that the native field moved itself belongs, or null if it's
 * fine. Android's arrow keys can stop inside a grapheme, so each edge there goes
 * on in the direction it was moving: the nearest edge could be the one it left.
 */
export function leaveGraphemes(
	text: string,
	from: TextSelection,
	to: TextSelection,
): TextSelection | null {
	const settle = (previous: number, index: number) =>
		snapToGrapheme(
			text,
			index,
			index > previous ? "forward" : index < previous ? "backward" : "nearest",
		);
	if (to.start === to.end) {
		const at = settle(
			from.start === from.end ? from.start : to.start,
			to.start,
		);
		return at === to.start ? null : { start: at, end: at };
	}
	const start = settle(from.start, to.start);
	const end = settle(from.end, to.end);
	if (start === to.start && end === to.end) return null;
	return {
		start,
		end,
		direction: from.end === to.end ? "backward" : "forward",
	};
}
