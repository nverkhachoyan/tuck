import {
	graphemeBoundaries,
	isSimpleGraphemes,
	snapToGrapheme,
} from "./grapheme.ts";

export type SelectionDirection = "forward" | "backward" | "none";
export type CaretAffinity = "upstream" | "downstream";

/** A range of a text, in UTF-16 code units, `start <= end`. */
export type TextSelection = {
	start: number;
	end: number;
	direction?: SelectionDirection;
	affinity?: CaretAffinity;
};

// Letters, digits, and combining marks join words, and so do apostrophes within them.
const WORD_CHAR = /[\p{L}\p{N}\p{M}_'’]/u;
const HORIZONTAL_SPACE = /[^\S\r\n]/;

type ClusterKind = "word" | "space" | "other" | null;

function clusterKind(cluster: string | undefined): ClusterKind {
	if (!cluster || cluster === "\n" || cluster === "\r" || cluster === "\r\n") {
		return null;
	}
	if (WORD_CHAR.test(cluster)) return "word";
	if (HORIZONTAL_SPACE.test(cluster)) return "space";
	return "other";
}

export function selectionAnchor(selection: TextSelection): number {
	return selection.direction === "backward" ? selection.end : selection.start;
}

export function selectionFocus(selection: TextSelection): number {
	return selection.direction === "backward" ? selection.start : selection.end;
}

export function selectionFromAnchorFocus(
	anchor: number,
	focus: number,
	affinity?: CaretAffinity,
): TextSelection {
	if (anchor === focus) {
		return affinity
			? { start: anchor, end: anchor, direction: "none", affinity }
			: { start: anchor, end: anchor, direction: "none" };
	}
	const direction: SelectionDirection = focus > anchor ? "forward" : "backward";
	const start = Math.min(anchor, focus);
	const end = Math.max(anchor, focus);
	return affinity === "upstream"
		? { start, end, direction, affinity }
		: { start, end, direction };
}

export function selectionsEqual(a: TextSelection, b: TextSelection): boolean {
	return (
		a.start === b.start &&
		a.end === b.end &&
		(a.direction ?? "none") === (b.direction ?? "none") &&
		(a.affinity ?? "downstream") === (b.affinity ?? "downstream")
	);
}

/**
 * The word around `index`, as a double tap selects it: the run of word
 * clusters it touches, or of spaces, or else the single grapheme cluster after it.
 */
export function wordRange(text: string, index: number): TextSelection {
	if (text.length === 0) return { start: 0, end: 0 };
	const bounds = graphemeBoundaries(text);
	const at = snapToGrapheme(text, index, "nearest", bounds);

	let pos = 0;
	while (pos < bounds.length - 1 && bounds[pos] < at) pos++;

	const clusterAt = (k: number) =>
		k >= 0 && k < bounds.length - 1
			? text.slice(bounds[k], bounds[k + 1])
			: undefined;

	const after = clusterKind(clusterAt(pos));
	const before = clusterKind(clusterAt(pos - 1));
	// Prefer what follows the index, as a caret before a word selects it.
	const target = after === "word" || before !== "word" ? after : before;
	if (target === null) {
		if (before === null) return { start: at, end: at };
		if (before === "space") {
			let startIdx = pos - 1;
			while (startIdx > 0 && clusterKind(clusterAt(startIdx - 1)) === "space") {
				startIdx--;
			}
			return { start: bounds[startIdx], end: at };
		}
		return { start: bounds[pos - 1], end: at };
	}
	if (target === "other") {
		return { start: bounds[pos], end: bounds[pos + 1] };
	}

	let startIdx = pos;
	let endIdx = pos;
	while (startIdx > 0 && clusterKind(clusterAt(startIdx - 1)) === target) {
		startIdx--;
	}
	while (
		endIdx < bounds.length - 1 &&
		clusterKind(clusterAt(endIdx)) === target
	) {
		endIdx++;
	}
	return { start: bounds[startIdx], end: bounds[endIdx] };
}

/** The hard-line (`\n`-delimited) range containing `index`, excluding line breaks. */
export function paragraphLineRange(text: string, index: number): TextSelection {
	const at = snapToGrapheme(text, index);
	let start = at;
	while (start > 0 && text[start - 1] !== "\n") start--;
	let end = at;
	while (end < text.length && text[end] !== "\n") end++;
	if (end > start && text[end - 1] === "\r") end--;
	return { start, end };
}

/** Word-jump left boundary (Option+Left on macOS / Ctrl+Left elsewhere). */
export function prevWordBoundary(text: string, index: number): number {
	if (index <= 0 || text.length === 0) return 0;
	const bounds = graphemeBoundaries(text);
	const at = snapToGrapheme(text, index, "backward", bounds);
	let k = 0;
	while (k < bounds.length - 1 && bounds[k] < at) k++;
	if (k === 0) return 0;

	const kindOf = (idx: number) =>
		clusterKind(text.slice(bounds[idx], bounds[idx + 1]));

	// Step over a single newline if directly preceded by one.
	if (kindOf(k - 1) === null) return bounds[k - 1];

	// Skip spaces/other until reaching word chars, or step across one punctuation run.
	while (k > 0 && kindOf(k - 1) === "space") k--;
	if (k === 0 || kindOf(k - 1) === null) return bounds[k];
	const target = kindOf(k - 1);
	while (k > 0 && kindOf(k - 1) === target) k--;
	return bounds[k];
}

/** Word-jump right boundary (Option+Right on macOS / Ctrl+Right elsewhere). */
export function nextWordBoundary(text: string, index: number): number {
	if (index >= text.length || text.length === 0) return text.length;
	const bounds = graphemeBoundaries(text);
	const at = snapToGrapheme(text, index, "forward", bounds);
	let k = 0;
	while (k < bounds.length - 1 && bounds[k] < at) k++;
	const last = bounds.length - 1;
	if (k >= last) return text.length;

	const kindOf = (idx: number) =>
		clusterKind(text.slice(bounds[idx], bounds[idx + 1]));

	if (kindOf(k) === null) return bounds[k + 1];

	while (k < last && kindOf(k) === "space") k++;
	if (k >= last || kindOf(k) === null) return bounds[k];
	const target = kindOf(k);
	while (k < last && kindOf(k) === target) k++;
	return bounds[k];
}

/** `selection` within a text `length` (or `text`, snapping to grapheme clusters), in order. */
export function clampSelection(
	selection: TextSelection,
	textOrLength: string | number,
): TextSelection {
	const length =
		typeof textOrLength === "string" ? textOrLength.length : textOrLength;
	const bounds =
		typeof textOrLength === "string" && !isSimpleGraphemes(textOrLength)
			? graphemeBoundaries(textOrLength)
			: undefined;
	const clamp = (index: number) => {
		const bounded = Math.max(0, Math.min(index, length));
		return typeof textOrLength === "string"
			? snapToGrapheme(textOrLength, bounded, "nearest", bounds)
			: bounded;
	};
	const rawStart = clamp(selection.start);
	const rawEnd = clamp(selection.end);
	const start = Math.min(rawStart, rawEnd);
	const end = Math.max(rawStart, rawEnd);
	const result: TextSelection = { start, end };
	if (selection.direction !== undefined) {
		result.direction = start === end ? "none" : selection.direction;
	}
	if (selection.affinity !== undefined) {
		result.affinity = selection.affinity;
	}
	return result;
}
