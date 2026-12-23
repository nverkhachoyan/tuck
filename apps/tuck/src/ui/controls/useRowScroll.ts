import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	Platform,
	type ScrollViewInstance,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { type Edges, scrollTarget } from "./rowFade";

// Debounce scroll events so the row renders once scrolling settles.
const FADE_SETTLE_MS = 120;

export type RowLayout = {
	width: number;
	contentWidth: number;
	edges: ReadonlyMap<string, Edges>;
	leaves: readonly Edges[];
};

// The row's scroll position. It moves by itself only as the row appears, as the
// choice or the contents change, and to show what a keyboard focuses.
export function useRowScroll(
	layout: RowLayout,
	chosenId: string | null,
	contentKey: string | undefined,
) {
	const scrollRef = useRef<ScrollViewInstance>(null);
	const reduceMotion = useReducedMotion();
	const [offset, setOffset] = useState(0);
	const offsetRef = useRef(0);
	const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
	const appeared = useRef(false);
	const shownChoice = useRef<string | null>(null);
	const shownContent = useRef(contentKey);
	const stopSettling = () => {
		if (settle.current) clearTimeout(settle.current);
	};
	useEffect(
		() => () => {
			if (settle.current) clearTimeout(settle.current);
		},
		[],
	);

	const scrollTo = (x: number, animated: boolean) => {
		scrollRef.current?.scrollTo({ x, animated });
		// An animated scroll reports where it is as it goes.
		if (animated) return;
		stopSettling();
		offsetRef.current = x;
		setOffset(x);
	};

	const reveal = (id: string, animated: boolean) => {
		const { width, contentWidth, edges, leaves } = layout;
		const edge = edges.get(id);
		// The option and the row's sizes are reported one at a time, in any order.
		if (!edge || width <= 0 || edge.right > contentWidth + 1) return false;
		const view = { offset: offsetRef.current, width, contentWidth };
		const target = scrollTarget(edge, leaves, view);
		if (target != null) scrollTo(target, animated);
		return true;
	};

	useLayoutEffect(() => {
		if (shownContent.current !== contentKey) {
			shownContent.current = contentKey;
			shownChoice.current = null;
			appeared.current = false;
			scrollTo(0, false);
		}
		if (layout.width <= 0 || layout.contentWidth <= 0) return;
		if (chosenId != null && chosenId !== shownChoice.current) {
			if (!reveal(chosenId, appeared.current && !reduceMotion)) return;
		}
		shownChoice.current = chosenId;
		appeared.current = true;
	});

	return {
		scrollRef,
		offset,
		onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
			offsetRef.current = event.nativeEvent.contentOffset.x;
			stopSettling();
			settle.current = setTimeout(
				() => setOffset(offsetRef.current),
				FADE_SETTLE_MS,
			);
		},
		page(target: (offset: number) => number) {
			scrollTo(target(offsetRef.current), !reduceMotion);
		},
		showFocused(id: string) {
			if (Platform.OS !== "web") return;
			// The browser has just scrolled the option into view, perhaps under a
			// chevron, and hasn't reported it yet.
			const node = scrollRef.current?.getScrollableNode() as unknown;
			offsetRef.current = (node as { scrollLeft: number }).scrollLeft;
			reveal(id, false);
		},
	};
}
