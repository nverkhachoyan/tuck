import type { TextPoint } from "./caretLayout.ts";
import { snapToGrapheme } from "./grapheme.ts";
import { clampSelection, type TextSelection } from "./selection.ts";

export type ClipboardAdapter = {
	readText: () => Promise<string | null> | string | null;
	writeText: (
		text: string,
	) => Promise<boolean> | Promise<void> | boolean | void;
};

export type EditMenuActionId = "cut" | "copy" | "paste" | "selectAll";

export type EditMenuStateSnapshot = {
	value: string;
	selection: TextSelection;
	editable: boolean;
	multiline: boolean;
	maxLength?: number;
};

export type TextEditResult = {
	nextText: string;
	nextSelection: TextSelection;
};

export function computeCutEdit(
	value: string,
	selection: TextSelection,
): (TextEditResult & { selectedText: string }) | null {
	const range = clampSelection(selection, value);
	if (range.start === range.end) return null;
	return {
		selectedText: value.slice(range.start, range.end),
		nextText: value.slice(0, range.start) + value.slice(range.end),
		nextSelection: { start: range.start, end: range.start, direction: "none" },
	};
}

export function computePasteEdit(
	value: string,
	selection: TextSelection,
	rawClipboard: string,
	options: { multiline: boolean; maxLength?: number },
): TextEditResult | null {
	if (!rawClipboard) return null;
	const inserted = options.multiline
		? rawClipboard
		: rawClipboard.replace(/\r?\n/g, "");
	if (inserted.length === 0) return null;

	const range = clampSelection(selection, value);
	let toInsert = inserted;
	if (
		options.maxLength !== undefined &&
		value.length - (range.end - range.start) + inserted.length >
			options.maxLength
	) {
		const available = Math.max(
			0,
			options.maxLength - (value.length - (range.end - range.start)),
		);
		// Snap backward to a grapheme boundary so maxLength never splits surrogates or ZWJ clusters.
		const cutAt = snapToGrapheme(inserted, available, "backward");
		toInsert = inserted.slice(0, cutAt);
	}
	const nextText =
		value.slice(0, range.start) + toInsert + value.slice(range.end);
	const nextCaret = range.start + toInsert.length;
	return {
		nextText,
		nextSelection: { start: nextCaret, end: nextCaret, direction: "none" },
	};
}

export async function runClipboardCopy(
	getState: () => EditMenuStateSnapshot,
	clipboard: ClipboardAdapter | undefined,
	onAction?: (action: EditMenuActionId) => void,
): Promise<boolean> {
	if (!clipboard) return false;
	const { value, selection } = getState();
	const range = clampSelection(selection, value);
	if (range.start === range.end) return false;
	const selectedText = value.slice(range.start, range.end);
	try {
		const ok = await clipboard.writeText(selectedText);
		if (ok === false) return false;
	} catch {
		return false;
	}
	onAction?.("copy");
	return true;
}

export async function runClipboardCut(
	getState: () => EditMenuStateSnapshot,
	clipboard: ClipboardAdapter | undefined,
	applyEdit: (nextText: string, nextSelection: TextSelection) => void,
	onAction?: (action: EditMenuActionId) => void,
): Promise<boolean> {
	if (!clipboard) return false;
	const before = getState();
	if (!before.editable) return false;
	const beforeCut = computeCutEdit(before.value, before.selection);
	if (!beforeCut) return false;

	try {
		const ok = await clipboard.writeText(beforeCut.selectedText);
		if (ok === false) return false;
	} catch {
		return false;
	}

	// Re-read state after awaiting clipboard permission so concurrent edits aren't clobbered.
	const after = getState();
	if (!after.editable || after.value !== before.value) return false;
	const afterCut = computeCutEdit(after.value, after.selection);
	if (!afterCut || afterCut.selectedText !== beforeCut.selectedText) {
		return false;
	}

	applyEdit(afterCut.nextText, afterCut.nextSelection);
	onAction?.("cut");
	return true;
}

export async function runClipboardPaste(
	getState: () => EditMenuStateSnapshot,
	clipboard: ClipboardAdapter | undefined,
	applyEdit: (nextText: string, nextSelection: TextSelection) => void,
	onAction?: (action: EditMenuActionId) => void,
): Promise<boolean> {
	if (!clipboard) return false;
	const before = getState();
	if (!before.editable) return false;

	let raw: string | null;
	try {
		raw = await clipboard.readText();
	} catch {
		return false;
	}
	if (!raw) return false;

	// Re-read state after awaiting clipboard permission so paste lands in the latest text/selection.
	const after = getState();
	if (!after.editable) return false;
	const edit = computePasteEdit(after.value, after.selection, raw, {
		multiline: after.multiline,
		maxLength: after.maxLength,
	});
	if (!edit) return false;

	applyEdit(edit.nextText, edit.nextSelection);
	onAction?.("paste");
	return true;
}

export const EDIT_MENU_HEIGHT = 38;
export const EDIT_MENU_EDGE_MARGIN = 8;

export function computeEditMenuPosition({
	anchor,
	belowAnchor,
	menuWidth,
	containerSize,
	topInset = EDIT_MENU_EDGE_MARGIN,
	leftInset = EDIT_MENU_EDGE_MARGIN,
	offset = 12,
}: {
	anchor: TextPoint;
	belowAnchor?: TextPoint;
	menuWidth: number;
	containerSize?: { width: number; height: number };
	topInset?: number;
	leftInset?: number;
	offset?: number;
}): { top: number; left: number; placeBelow: boolean } {
	const aboveTop = anchor.y - EDIT_MENU_HEIGHT - offset;
	const placeBelow = aboveTop < topInset && belowAnchor !== undefined;
	const rawTop = placeBelow ? belowAnchor.y + offset : aboveTop;
	const maxTop = containerSize
		? Math.max(
				topInset,
				containerSize.height - EDIT_MENU_HEIGHT - EDIT_MENU_EDGE_MARGIN,
			)
		: rawTop;
	const top = Math.max(topInset, Math.min(rawTop, maxTop));

	const anchorX = placeBelow ? belowAnchor.x : anchor.x;
	const minLeft = Math.max(EDIT_MENU_EDGE_MARGIN, leftInset);
	const rawLeft = anchorX - menuWidth / 2;
	const maxLeft = containerSize
		? Math.max(minLeft, containerSize.width - menuWidth - EDIT_MENU_EDGE_MARGIN)
		: rawLeft;
	const left =
		menuWidth > 0 ? Math.max(minLeft, Math.min(rawLeft, maxLeft)) : anchorX;

	return { top, left, placeBelow };
}
