import {
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import {
	Pressable,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { isComposingKey } from "../interaction";
import { colors, floatingShadow, radii, space } from "../theme";
import type { PopoverPadding, PopoverProps } from "./Popover";
import { type PopoverPlacement, placePopover } from "./popoverPlacement";

// React Native Web pressables render as `role="button"` rather than `<button>`.
const FOCUSABLE = [
	'button:not([disabled]):not([aria-disabled="true"])',
	"a[href]",
	"input:not([disabled])",
	"select:not([disabled])",
	"textarea:not([disabled])",
	'[role="button"]:not([aria-disabled="true"])',
	'[role="radio"]:not([aria-disabled="true"])',
	'[role="menuitem"]:not([aria-disabled="true"])',
	'[role="slider"]:not([tabindex="-1"])',
	'[role="switch"]:not([aria-disabled="true"])',
].join(", ");

// Open popovers in mount order so nested popovers handle keys topmost-first.
const openPopovers: HTMLElement[] = [];

// RNW's `Modal` closes on Escape's `keyup`; when a popover consumes Escape on
// `keydown`, swallow that key's `keyup` so an underlying dialog stays open.
let swallowEscapeUp: (() => void) | null = null;
function swallowNextEscapeKeyUp() {
	swallowEscapeUp?.();
	const targetWindow = window;
	const clear = () => {
		if (swallowEscapeUp !== clear) return;
		targetWindow.removeEventListener("keyup", onKeyUp, true);
		targetWindow.removeEventListener("keydown", onNextKeyDown, true);
		targetWindow.removeEventListener("blur", clear);
		swallowEscapeUp = null;
	};
	const onKeyUp = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return;
		event.stopPropagation();
		clear();
	};
	const onNextKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape" && !event.repeat) clear();
	};
	swallowEscapeUp = clear;
	targetWindow.addEventListener("keyup", onKeyUp, true);
	targetWindow.addEventListener("keydown", onNextKeyDown, true);
	targetWindow.addEventListener("blur", clear);
}

// Portaled to the body, as a transformed ancestor would move a fixed position.
export function Popover({
	anchor,
	open,
	onClose,
	label,
	placement = "below",
	padding = "default",
	restoreFocus,
	onDismiss,
	children,
}: PopoverProps) {
	const wasOpen = useRef(open);
	useEffect(() => {
		if (wasOpen.current && !open) onDismiss?.();
		wasOpen.current = open;
	}, [open, onDismiss]);
	if (!open) return null;
	return (
		<PopoverFrame
			anchor={anchor}
			label={label}
			onClose={onClose}
			placement={placement}
			padding={padding}
			restoreFocus={restoreFocus}
		>
			{children}
		</PopoverFrame>
	);
}

function PopoverFrame({
	anchor,
	label,
	onClose,
	placement,
	padding,
	restoreFocus,
	children,
}: {
	anchor: RefObject<ViewInstance | null>;
	label: string;
	onClose: () => void;
	placement: PopoverPlacement;
	padding: PopoverPadding;
	restoreFocus?: () => void;
	children: ReactNode;
}) {
	const layerRef = useRef<ViewInstance>(null);
	const cardRef = useRef<ViewInstance>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	const restoreRef = useRef(restoreFocus);
	restoreRef.current = restoreFocus;
	const [position, setPosition] = useState<{ left: number; top: number }>();
	const [anchorBox, setAnchorBox] = useState<{
		x: number;
		y: number;
	} | null>(null);
	const [entered, setEntered] = useState(false);
	const placeRef = useRef<() => void>(() => {});

	useLayoutEffect(() => {
		const place = () => {
			const target = anchor.current as unknown as HTMLElement | null;
			const card = cardRef.current as unknown as HTMLElement | null;
			if (!target || !card) return;
			const box = target.getBoundingClientRect();
			const size = card.getBoundingClientRect();
			setAnchorBox({ x: box.left, y: box.top });
			const next = placePopover(
				{ x: box.left, y: box.top, width: box.width, height: box.height },
				size,
				{ width: window.innerWidth, height: window.innerHeight },
				placement,
			);
			setPosition((current) =>
				current?.left === next.left && current.top === next.top
					? current
					: next,
			);
		};
		placeRef.current = place;
		place();
		window.addEventListener("resize", place);
		window.addEventListener("scroll", place, true);
		return () => {
			window.removeEventListener("resize", place);
			window.removeEventListener("scroll", place, true);
		};
	}, [anchor, placement]);

	useEffect(() => {
		if (position && !entered) {
			const prefersReduced =
				typeof window !== "undefined" &&
				window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
			if (prefersReduced) {
				setEntered(true);
			} else {
				const frame = requestAnimationFrame(() => setEntered(true));
				return () => cancelAnimationFrame(frame);
			}
		}
	}, [position, entered]);

	useEffect(() => {
		const card = cardRef.current as unknown as HTMLElement | null;
		const layer = layerRef.current as unknown as HTMLElement | null;
		const returnTo = anchor.current as unknown as HTMLElement | null;
		if (!card || !layer) return;
		openPopovers.push(card);
		const isTopmost = () => openPopovers[openPopovers.length - 1] === card;

		const items = focusableIn(card);
		(items[0] ?? card).focus();

		const handleCaptureKeyDown = (event: KeyboardEvent) => {
			if (!isTopmost()) return;
			// When focus returned outside the popover (for example to a hidden
			// text input after a mouse drag inside a text popover), close the
			// popover before underlying Escape handlers finish text editing.
			if (
				event.key === "Escape" &&
				!isComposingKey(event) &&
				!layer.contains(event.target as Node) &&
				!isInsideModal(event.target)
			) {
				swallowNextEscapeKeyUp();
				event.preventDefault();
				event.stopPropagation();
				onCloseRef.current();
				return;
			}
			if (event.key !== "Tab") return;
			const all = focusableIn(card);
			if (all.length === 0) {
				card.focus();
			} else {
				const at = all.indexOf(document.activeElement as HTMLElement);
				const step = event.shiftKey ? -1 : 1;
				const next =
					at === -1
						? event.shiftKey
							? all.length - 1
							: 0
						: (at + step + all.length) % all.length;
				all[next]?.focus();
			}
			event.preventDefault();
			event.stopPropagation();
		};

		let focusFrame: number | null = null;
		const keepFocusInside = () => {
			if (!card.isConnected) return;
			if (!card.contains(document.activeElement)) card.focus();
		};

		// Bubble phase on `document.body` runs after React's delegated listeners
		// there (even when RNW's `TextInput` calls `e.stopPropagation()`, which
		// stops native bubbling above `document.body`), and before `window`
		// shortcuts. The `document` listener catches Escape if `event.target` is
		// outside `document.body` (e.g. `<html>` or `document`).
		const handleKeyDown = (event: KeyboardEvent) => {
			if (!isTopmost()) return;
			if (event.key === "Escape") {
				event.stopPropagation();
				if (isComposingKey(event)) return;
				swallowNextEscapeKeyUp();
				if (event.defaultPrevented) {
					keepFocusInside();
					if (focusFrame !== null) cancelAnimationFrame(focusFrame);
					focusFrame = requestAnimationFrame(() => {
						focusFrame = null;
						keepFocusInside();
					});
					return;
				}
				event.preventDefault();
				onCloseRef.current();
				return;
			}
			if (layer.contains(event.target as Node)) event.stopPropagation();
		};

		window.addEventListener("keydown", handleCaptureKeyDown, true);
		document.body.addEventListener("keydown", handleKeyDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			if (focusFrame !== null) cancelAnimationFrame(focusFrame);
			const index = openPopovers.lastIndexOf(card);
			if (index !== -1) openPopovers.splice(index, 1);
			window.removeEventListener("keydown", handleCaptureKeyDown, true);
			document.body.removeEventListener("keydown", handleKeyDown);
			document.removeEventListener("keydown", handleKeyDown);
			const restore = restoreRef.current;
			if (restore) restore();
			else returnTo?.focus();
		};
	}, [anchor]);

	const isAbove =
		anchorBox && position ? position.top < anchorBox.y : placement === "above";
	const isBeside = placement === "beside";
	const motionOffset = isBeside
		? [{ translateX: -4 }]
		: [{ translateY: isAbove ? 4 : -4 }];

	const prefersReduced =
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

	const animatedStyle = position
		? ({
				opacity: entered ? 1 : 0,
				transform:
					entered || prefersReduced
						? [{ translateY: 0 }, { translateX: 0 }]
						: motionOffset,
				transitionProperty: "opacity, transform",
				transitionDuration: prefersReduced ? "0ms" : "160ms",
				transitionTimingFunction: "cubic-bezier(0.2, 0, 0, 1)",
			} as unknown as ViewStyle)
		: styles.measuring;

	return createPortal(
		<View ref={layerRef} style={[styles.layer, fixed]}>
			<Pressable
				style={StyleSheet.absoluteFill}
				focusable={false}
				accessible={false}
				onPress={() => onCloseRef.current()}
			/>
			<View
				ref={cardRef}
				role="dialog"
				aria-modal
				aria-label={label}
				tabIndex={-1}
				onLayout={() => placeRef.current()}
				style={[
					styles.card,
					padding === "compact" && styles.cardCompact,
					padding === "none" && styles.cardFlush,
					fixed,
					position,
					animatedStyle,
				]}
			>
				{children}
			</View>
		</View>,
		document.body,
	);
}

function focusableIn(card: HTMLElement) {
	return [...card.querySelectorAll<HTMLElement>(FOCUSABLE)];
}

function isInsideModal(target: EventTarget | null) {
	return Boolean(
		target &&
			typeof (target as { closest?: unknown }).closest === "function" &&
			(target as Element).closest('[aria-modal="true"], [role="alertdialog"]'),
	);
}

// React Native's style types omit web-only `position: "fixed"`.
const fixed = { position: "fixed" } as unknown as ViewStyle;

const styles = StyleSheet.create({
	layer: {
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
		// Above the editor, below tooltips (1000) and alerts (2000).
		zIndex: 900,
	},
	card: {
		maxWidth: "100%",
		padding: space.sm,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
		boxShadow: floatingShadow,
	},
	cardCompact: {
		padding: space.xxs,
	},
	cardFlush: {
		padding: 0,
	},
	measuring: {
		top: 0,
		left: 0,
		opacity: 0,
		pointerEvents: "none",
	},
});
