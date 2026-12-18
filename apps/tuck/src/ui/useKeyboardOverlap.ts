import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	Keyboard,
	type KeyboardMetrics,
	type LayoutChangeEvent,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	Platform,
	type ScrollViewInstance,
	TextInput,
	type ViewInstance,
} from "react-native";

// Measures the overlap rather than the keyboard's height, so it's 0 where the
// system already resized the window, and always on web.
export function useKeyboardOverlap(
	ref: RefObject<ViewInstance | null>,
	enabled: boolean,
): number {
	const [overlap, setOverlap] = useState(0);
	useEffect(() => {
		if (!enabled || Platform.OS === "web") return;
		const measure = (keyboard: KeyboardMetrics | null | undefined) => {
			if (!keyboard) {
				setOverlap(0);
				return;
			}
			ref.current?.measureInWindow((_x, y, _width, height) => {
				setOverlap(Math.max(0, y + height - keyboard.screenY));
			});
		};
		// iOS fires before the animation; Android only fires once shown.
		const ios = Platform.OS === "ios";
		const shown = Keyboard.addListener(
			ios ? "keyboardWillShow" : "keyboardDidShow",
			(event) => measure(event.endCoordinates),
		);
		// Switching keyboard type or docking/undocking on iPad changes height
		// without hiding first.
		const resized = ios
			? Keyboard.addListener("keyboardWillChangeFrame", (event) =>
					measure(event.endCoordinates),
				)
			: null;
		const hidden = Keyboard.addListener(
			ios ? "keyboardWillHide" : "keyboardDidHide",
			() => setOverlap(0),
		);
		measure(Keyboard.isVisible() ? Keyboard.metrics() : undefined);
		return () => {
			shown.remove();
			resized?.remove();
			hidden.remove();
			setOverlap(0);
		};
	}, [ref, enabled]);
	return overlap;
}

/**
 * Target vertical scroll offset to bring a focused field inside a `ScrollView`'s
 * visible band, or `null` when it is already clear of both edges.
 */
export function scrollOffsetForField({
	scrollY,
	viewportTop,
	viewportHeight,
	fieldTop,
	fieldHeight,
	padding = 16,
}: {
	scrollY: number;
	viewportTop: number;
	viewportHeight: number;
	fieldTop: number;
	fieldHeight: number;
	padding?: number;
}): number | null {
	if (viewportHeight <= 0) return null;
	const effectivePadding = Math.min(
		padding,
		Math.max(0, (viewportHeight - fieldHeight) / 2),
	);
	const visibleTop = viewportTop + effectivePadding;
	const visibleBottom = viewportTop + viewportHeight - effectivePadding;
	if (fieldTop + fieldHeight > visibleBottom) {
		return Math.max(0, scrollY + (fieldTop + fieldHeight - visibleBottom));
	}
	if (fieldTop < visibleTop) {
		return Math.max(0, scrollY + (fieldTop - visibleTop));
	}
	return null;
}

/**
 * Keeps the currently focused `TextInput` inside a `ScrollView` visible when
 * the soft keyboard shrinks the scroll viewport. No-op on web.
 */
export function useScrollFocusedIntoView(
	scrollRef: RefObject<ScrollViewInstance | null>,
	contentRef: RefObject<ViewInstance | null>,
	keyboardOverlap: number,
) {
	const scrollY = useRef(0);
	const lastHeight = useRef(0);

	const scrollFocusedIntoView = useCallback(() => {
		if (Platform.OS === "web" || keyboardOverlap <= 0) return;
		const input = TextInput.State.currentlyFocusedInput();
		const scrollView = scrollRef.current;
		const content = contentRef.current;
		if (!input || !scrollView || !content) return;
		if (typeof content.contains === "function" && !content.contains(input)) {
			return;
		}
		scrollView.measureInWindow((_sx, viewportTop, _sw, viewportHeight) => {
			input.measureInWindow((_fx, fieldTop, _fw, fieldHeight) => {
				const target = scrollOffsetForField({
					scrollY: scrollY.current,
					viewportTop,
					viewportHeight,
					fieldTop,
					fieldHeight,
				});
				if (target !== null) {
					scrollView.scrollTo({ y: target, animated: true });
				}
			});
		});
	}, [scrollRef, contentRef, keyboardOverlap]);

	useEffect(() => {
		if (Platform.OS === "web" || keyboardOverlap <= 0) return;
		const frame = requestAnimationFrame(scrollFocusedIntoView);
		return () => cancelAnimationFrame(frame);
	}, [keyboardOverlap, scrollFocusedIntoView]);

	const onScroll = useCallback(
		(event: NativeSyntheticEvent<NativeScrollEvent>) => {
			scrollY.current = event.nativeEvent.contentOffset.y;
		},
		[],
	);

	const onLayout = useCallback(
		(event: LayoutChangeEvent) => {
			const nextHeight = event.nativeEvent.layout.height;
			if (nextHeight === lastHeight.current) return;
			lastHeight.current = nextHeight;
			if (keyboardOverlap > 0) scrollFocusedIntoView();
		},
		[keyboardOverlap, scrollFocusedIntoView],
	);

	return { onScroll, onLayout };
}

// Always false on web, where the page isn't told about the keyboard.
export function useKeyboardShown(): boolean {
	const [shown, setShown] = useState(
		() => Platform.OS !== "web" && Keyboard.isVisible(),
	);
	useEffect(() => {
		if (Platform.OS === "web") return;
		const ios = Platform.OS === "ios";
		const show = Keyboard.addListener(
			ios ? "keyboardWillShow" : "keyboardDidShow",
			() => setShown(true),
		);
		const hide = Keyboard.addListener(
			ios ? "keyboardWillHide" : "keyboardDidHide",
			() => setShown(false),
		);
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);
	return shown;
}
