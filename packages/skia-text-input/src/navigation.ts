import type { CaretLayout } from "./caretLayout.ts";
import { nextGrapheme, prevGrapheme } from "./grapheme.ts";
import {
	type CaretAffinity,
	clampSelection,
	nextWordBoundary,
	paragraphLineRange,
	prevWordBoundary,
	selectionAnchor,
	selectionFocus,
	selectionFromAnchorFocus,
	type TextSelection,
} from "./selection.ts";

export type NavigationKeyEvent = {
	key: string;
	shiftKey?: boolean;
	altKey?: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
};

export type NavigationPlatform = "mac" | "other";

export type NavigationState = {
	selection: TextSelection;
	preferredX: number | null;
};

export type NavigationResult = {
	selection: TextSelection;
	preferredX: number | null;
	handled: boolean;
};

/**
 * Pure keyboard navigation reducer for text boxes backed by a `CaretLayout`.
 * Handles visual wrapped lines (Up/Down with sticky X-column), directional
 * Shift selection (anchor vs focus), word jumps, visual line boundaries,
 * document boundaries, and Select All.
 */
export function navigateSelection(
	text: string,
	state: NavigationState,
	event: NavigationKeyEvent,
	layout: CaretLayout | null,
	platform: NavigationPlatform = "mac",
): NavigationResult {
	const shift = Boolean(event.shiftKey);
	const alt = Boolean(event.altKey);
	const ctrl = Boolean(event.ctrlKey);
	const meta = Boolean(event.metaKey);
	const primary = platform === "mac" ? meta && !ctrl : ctrl && !meta;

	const key = event.key;
	if (
		key !== "ArrowLeft" &&
		key !== "ArrowRight" &&
		key !== "ArrowUp" &&
		key !== "ArrowDown" &&
		key !== "Home" &&
		key !== "End" &&
		!(primary && !alt && !shift && key.toLowerCase() === "a")
	) {
		return {
			selection: state.selection,
			preferredX: state.preferredX,
			handled: false,
		};
	}

	const current = clampSelection(state.selection, text);
	const untouched: NavigationResult = {
		selection: current,
		preferredX: state.preferredX,
		handled: false,
	};

	if (primary && !alt && !shift && event.key.toLowerCase() === "a") {
		return {
			selection: {
				start: 0,
				end: text.length,
				direction: text.length > 0 ? "forward" : "none",
			},
			preferredX: null,
			handled: true,
		};
	}

	const applyTarget = (
		target: number,
		affinity: CaretAffinity = "downstream",
		preferredX: number | null = null,
	): NavigationResult => {
		if (shift) {
			const anchor = selectionAnchor(current);
			return {
				selection: selectionFromAnchorFocus(anchor, target, affinity),
				preferredX,
				handled: true,
			};
		}
		return {
			selection: { start: target, end: target, direction: "none", affinity },
			preferredX,
			handled: true,
		};
	};

	const focus = selectionFocus(current);
	const collapsed = current.start === current.end;
	const focusAffinity: CaretAffinity = current.affinity ?? "downstream";

	switch (event.key) {
		case "ArrowLeft": {
			if (platform === "mac" && meta && !ctrl && !alt) {
				const range = layout
					? layout.visualLineRange(focus, focusAffinity)
					: paragraphLineRange(text, focus);
				return applyTarget(range.start, "downstream", null);
			}
			const wordMod =
				platform === "mac" ? alt && !meta && !ctrl : ctrl && !alt && !meta;
			if (wordMod) {
				return applyTarget(prevWordBoundary(text, focus), "downstream", null);
			}
			if (alt || ctrl || meta) return untouched;
			if (!shift && !collapsed) {
				return applyTarget(current.start, "downstream", null);
			}
			return applyTarget(prevGrapheme(text, focus), "downstream", null);
		}

		case "ArrowRight": {
			if (platform === "mac" && meta && !ctrl && !alt) {
				const line = layout?.lineAt(focus, focusAffinity);
				if (!line) {
					return applyTarget(
						paragraphLineRange(text, focus).end,
						"downstream",
						null,
					);
				}
				const next = layout?.lines()[line.lineNumber + 1];
				const affinity: CaretAffinity =
					!line.isHardBreak && next?.start === line.end
						? "upstream"
						: "downstream";
				return applyTarget(line.end, affinity, null);
			}
			const wordMod =
				platform === "mac" ? alt && !meta && !ctrl : ctrl && !alt && !meta;
			if (wordMod) {
				return applyTarget(nextWordBoundary(text, focus), "downstream", null);
			}
			if (alt || ctrl || meta) return untouched;
			if (!shift && !collapsed) {
				return applyTarget(current.end, "downstream", null);
			}
			return applyTarget(nextGrapheme(text, focus), "downstream", null);
		}

		case "ArrowUp": {
			if (platform === "mac" && meta && !ctrl && !alt) {
				return applyTarget(0, "downstream", null);
			}
			if (alt || ctrl || meta) return untouched;
			if (!layout) return untouched;
			const collapsing = !shift && !collapsed;
			const startFrom = collapsing ? current.start : focus;
			const fromAffinity: CaretAffinity = collapsing
				? current.direction === "backward"
					? focusAffinity
					: "downstream"
				: focusAffinity;
			const moved = layout.moveVertical(
				startFrom,
				-1,
				collapsing ? undefined : (state.preferredX ?? undefined),
				fromAffinity,
			);
			return applyTarget(moved.index, moved.affinity, moved.x);
		}

		case "ArrowDown": {
			if (platform === "mac" && meta && !ctrl && !alt) {
				return applyTarget(text.length, "downstream", null);
			}
			if (alt || ctrl || meta) return untouched;
			if (!layout) return untouched;
			const collapsing = !shift && !collapsed;
			const startFrom = collapsing ? current.end : focus;
			const fromAffinity: CaretAffinity = collapsing
				? current.direction === "backward"
					? "downstream"
					: focusAffinity
				: focusAffinity;
			const moved = layout.moveVertical(
				startFrom,
				1,
				collapsing ? undefined : (state.preferredX ?? undefined),
				fromAffinity,
			);
			return applyTarget(moved.index, moved.affinity, moved.x);
		}

		case "Home": {
			if (alt) return untouched;
			if (platform === "mac" || ctrl || meta) {
				return applyTarget(0, "downstream", null);
			}
			const range = layout
				? layout.visualLineRange(focus, focusAffinity)
				: paragraphLineRange(text, focus);
			return applyTarget(range.start, "downstream", null);
		}

		case "End": {
			if (alt) return untouched;
			if (platform === "mac" || ctrl || meta) {
				return applyTarget(text.length, "downstream", null);
			}
			const line = layout?.lineAt(focus, focusAffinity);
			if (!line) {
				return applyTarget(
					paragraphLineRange(text, focus).end,
					"downstream",
					null,
				);
			}
			const next = layout?.lines()[line.lineNumber + 1];
			const affinity: CaretAffinity =
				!line.isHardBreak && next?.start === line.end
					? "upstream"
					: "downstream";
			return applyTarget(line.end, affinity, null);
		}

		default:
			return untouched;
	}
}
