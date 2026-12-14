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
