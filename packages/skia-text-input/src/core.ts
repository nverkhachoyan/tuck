export {
	type CaretLayout,
	type CaretLayoutOptions,
	createCaretLayout,
	type HitTestResult,
	type TextDirection,
	type TextLine,
	type TextPoint,
	type TextRect,
	type VerticalMoveResult,
} from "./caretLayout.ts";
export {
	type CaretText,
	caretText,
	EMPTY_LINE_FILLER,
} from "./caretText.ts";
export { createDoubleTap } from "./doubleTap.ts";
export {
	graphemeAt,
	graphemeBoundaries,
	nextGrapheme,
	prevGrapheme,
	snapToGrapheme,
	strongDirection,
} from "./grapheme.ts";
export {
	createMultiTap,
	extendUnitRange,
	type MultiTapOptions,
	type TapCount,
} from "./multiTap.ts";
export {
	type NavigationKeyEvent,
	type NavigationPlatform,
	type NavigationResult,
	type NavigationState,
	navigateSelection,
} from "./navigation.ts";
export {
	type CaretAffinity,
	clampSelection,
	nextWordBoundary,
	paragraphLineRange,
	prevWordBoundary,
	type SelectionDirection,
	selectionAnchor,
	selectionFocus,
	selectionFromAnchorFocus,
	selectionsEqual,
	type TextSelection,
	wordRange,
} from "./selection.ts";
