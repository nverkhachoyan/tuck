import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
	Pressable,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { type MenuEntry, MenuTree } from "@/ui/controls/Menu";
import { colors, floatingShadow, radii, space } from "@/ui/theme";
import type { CanvasContextMenuProps } from "./CanvasContextMenu";

const MENU_MARGIN = 8;

function clampMenuPosition(
	pointer: { x: number; y: number },
	card: { width: number; height: number },
	viewport: { width: number; height: number },
): { left: number; top: number } {
	const maxLeft = Math.max(
		MENU_MARGIN,
		viewport.width - MENU_MARGIN - card.width,
	);
	const maxTop = Math.max(
		MENU_MARGIN,
		viewport.height - MENU_MARGIN - card.height,
	);
	const rawLeft =
		pointer.x + card.width <= viewport.width - MENU_MARGIN
			? pointer.x
			: pointer.x - card.width;
	const rawTop =
		pointer.y + card.height <= viewport.height - MENU_MARGIN
			? pointer.y
			: pointer.y - card.height;
	return {
		left: Math.min(Math.max(MENU_MARGIN, rawLeft), maxLeft),
		top: Math.min(Math.max(MENU_MARGIN, rawTop), maxTop),
	};
}

export function CanvasContextMenu({
	menu,
	items,
	onClose,
}: CanvasContextMenuProps) {
	if (!menu || items.length === 0) return null;
	return (
		<ContextMenuFrame
			x={menu.x}
			y={menu.y}
			target={menu.target}
			items={items}
			onClose={onClose}
		/>
	);
}

function ContextMenuFrame({
	x,
	y,
	target,
	items,
	onClose,
}: {
	x: number;
	y: number;
	target: "layer" | "canvas";
	items: readonly MenuEntry[];
	onClose: () => void;
}) {
	const layerRef = useRef<ViewInstance>(null);
	const cardRef = useRef<ViewInstance>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	const [position, setPosition] = useState<{ left: number; top: number }>();
	const [entered, setEntered] = useState(false);
	const placeRef = useRef<() => void>(() => {});

	useLayoutEffect(() => {
		const place = () => {
			const card = cardRef.current as unknown as HTMLElement | null;
			if (!card) return;
			// Layout sizes, as a card that's still scaling in has a smaller rect.
			const next = clampMenuPosition(
				{ x, y },
				{ width: card.offsetWidth, height: card.offsetHeight },
				{ width: window.innerWidth, height: window.innerHeight },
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
		return () => window.removeEventListener("resize", place);
	}, [x, y]);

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

	// Capture Escape before editor shortcuts so closing the menu never closes the tool.
	useEffect(() => {
		const card = cardRef.current as unknown as HTMLElement | null;
		if (!card) return;
		const first = card.querySelector<HTMLElement>(
			'[role="menuitem"]:not([aria-disabled="true"])',
		);
		(first ?? card).focus();

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				onCloseRef.current();
			}
		};
		window.addEventListener("keydown", handleKeyDown, true);
		return () => window.removeEventListener("keydown", handleKeyDown, true);
	}, []);

	// Stop keys from reaching window shortcuts at document.body (after React's
	// delegated listener) so arrow keys still navigate MenuTree (docs/GOTCHAS.md).
	useEffect(() => {
		const layer = layerRef.current as unknown as HTMLElement | null;
		if (!layer) return;
		const stop = (event: KeyboardEvent) => {
			if (layer.contains(event.target as Node)) event.stopPropagation();
		};
		const suppressBackdropContextMenu = (event: MouseEvent) => {
			if (layer.contains(event.target as Node)) {
				event.preventDefault();
				const card = cardRef.current as unknown as HTMLElement | null;
				if (!card?.contains(event.target as Node)) {
					onCloseRef.current();
				}
			}
		};
		document.body.addEventListener("keydown", stop);
		layer.addEventListener("contextmenu", suppressBackdropContextMenu);
		return () => {
			document.body.removeEventListener("keydown", stop);
			layer.removeEventListener("contextmenu", suppressBackdropContextMenu);
		};
	}, []);

	const prefersReduced =
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

	const animatedStyle = position
		? ({
				opacity: entered ? 1 : 0,
				transform:
					entered || prefersReduced ? [{ scale: 1 }] : [{ scale: 0.97 }],
				transformOrigin: "top left",
				transitionProperty: "opacity, transform",
				transitionDuration: prefersReduced ? "0ms" : "120ms",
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
				aria-label={
					target === "layer" ? "Layer context menu" : "Canvas context menu"
				}
				tabIndex={-1}
				onLayout={() => placeRef.current()}
				style={[styles.card, fixed, position, animatedStyle]}
			>
				<MenuTree
					items={items}
					onChoose={(action) => {
						onClose();
						action();
					}}
				/>
			</View>
		</View>,
		document.body,
	);
}

const fixed = { position: "fixed" } as unknown as ViewStyle;

const styles = StyleSheet.create({
	layer: {
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
		// Matches Popover: above the editor, below tooltips (1000) and alerts (2000).
		zIndex: 900,
	},
	card: {
		maxWidth: "100%",
		padding: space.xxs,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
		boxShadow: floatingShadow,
	},
	measuring: {
		top: 0,
		left: 0,
		opacity: 0,
		pointerEvents: "none",
	},
});
