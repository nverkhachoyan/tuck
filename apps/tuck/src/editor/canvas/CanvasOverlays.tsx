import { EditMenu, type EditMenuTheme } from "@tuck/skia-text-input";
import { type ReactNode, useCallback, useEffect, useLayoutEffect } from "react";
import {
	type LayoutChangeEvent,
	Platform,
	StyleSheet,
	View,
} from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	withTiming,
} from "react-native-reanimated";
import type { MenuEntry } from "@/ui/controls/Menu";
import { colors, radii, space, typography } from "@/ui/theme";
import {
	type Point,
	type Rect,
	type Transform,
	toDocumentSpace,
} from "../document/geometry";
import type { BoxShape } from "../layers/shape/shape";
import { BrushSizeReadout } from "./BrushSizeReadout";
import {
	CanvasContextMenu,
	type CanvasContextMenuState,
} from "./CanvasContextMenu";
import type { BrushSizing } from "./input/brushSizing";
import type { CanvasInteraction } from "./input/useCanvasGestures";
import { PhotoSlotHints } from "./PhotoSlotHints";
import { phoneBottomOverlayLayout } from "./phoneBottomOverlays";
import { FitButton } from "./viewport/FitButton";
import { OriginalCompareButton } from "./viewport/OriginalCompareButton";
import type { CanvasInsets, CanvasView } from "./viewport/useCanvasViewport";
import {
	type DocumentViewport,
	documentPointToView,
} from "./viewport/viewport";

const EDIT_MENU_THEME: EditMenuTheme = {
	backgroundColor: colors.surface,
	borderColor: colors.borderStrong,
	textColor: colors.textPrimary,
	pressedColor: colors.surfacePressed,
	dividerColor: colors.border,
	radius: radii.medium,
};

/**
 * The native controls over the canvas. They go beside `<GestureDetector>`, not
 * inside it, so a press on one is its own.
 */
export function CanvasOverlays({
	view: { size, frame, viewport, shownViewport, zoom, zoomView },
	interaction: {
		editText,
		selection,
		liveBrushSize,
		sizesByAltDrag,
		interacting,
	},
	insets,
	rightInset = 0,
	brushSizing,
	showPhoneControls = false,
	selectionBar,
	pastePill,
	onPhoneBottomHeight,
	originalCompare,
	contextMenu,
	photoSlots,
	onFillSlot,
}: {
	view: CanvasView;
	interaction: CanvasInteraction;
	insets: CanvasInsets;
	rightInset?: number;
	brushSizing?: BrushSizing | null;
	showPhoneControls?: boolean;
	selectionBar?: ReactNode;
	pastePill?: ReactNode;
	onPhoneBottomHeight?: (height: number) => void;
	originalCompare?: { active: boolean; onChange: (active: boolean) => void };
	contextMenu?: {
		menu: CanvasContextMenuState | null;
		items: readonly MenuEntry[];
		onClose: () => void;
	};
	photoSlots?: readonly BoxShape[];
	onFillSlot?: (slotId: string) => void;
}) {
	const reduceMotion = useReducedMotion();
	const originalStyle = useAnimatedStyle(() => {
		const hidden = interacting.value;
		if (reduceMotion) return { opacity: hidden ? 0 : 1 };
		return {
			opacity: withTiming(hidden ? 0 : 1, {
				duration: hidden ? 120 : 180,
				easing: Easing.out(Easing.cubic),
			}),
		};
	}, [reduceMotion]);
	const { scale } = viewport;
	const uncovered = {
		width: size.width,
		height: size.height - insets.bottom,
	};
	const editMenu = scale > 0 ? editText?.editMenu : null;
	const showSelectionBar = Boolean(
		selectionBar && selection.transforms && selection.id !== null && scale > 0,
	);
	const showPastePill = !showSelectionBar && Boolean(pastePill && scale > 0);
	const anchoredBottomBar = showSelectionBar
		? selectionBar
		: showPastePill
			? pastePill
			: null;
	const hasBottomBar = Boolean(anchoredBottomBar);
	const effectiveRight = Math.max(space.sm, rightInset);
	const availableWidth = Math.max(0, size.width - space.sm - effectiveRight);
	const bottomLayout = phoneBottomOverlayLayout({
		availableWidth,
		hasSelectionBar: hasBottomBar,
		hasFit: zoom !== null,
		hasOriginal: Boolean(originalCompare),
	});
	const showPhoneBottom =
		showPhoneControls &&
		!editText &&
		(hasBottomBar || zoom !== null || Boolean(originalCompare));

	useLayoutEffect(() => {
		if (!showPhoneBottom) onPhoneBottomHeight?.(0);
	}, [showPhoneBottom, onPhoneBottomHeight]);

	useEffect(() => () => onPhoneBottomHeight?.(0), [onPhoneBottomHeight]);

	const handlePhoneBottomLayout = useCallback(
		(event: LayoutChangeEvent) => {
			const height = Math.ceil(event.nativeEvent.layout.height);
			onPhoneBottomHeight?.(height > 0 ? height + space.xs : 0);
		},
		[onPhoneBottomHeight],
	);

	const fit = zoom !== null && <FitButton onPress={() => zoomView("fit")} />;
	const original = originalCompare && (
		<Animated.View style={originalStyle}>
			<OriginalCompareButton
				active={originalCompare.active}
				onChange={originalCompare.onChange}
			/>
		</Animated.View>
	);

	return (
		<>
			{photoSlots && photoSlots.length > 0 && onFillSlot && !editText && (
				<PhotoSlotHints
					slots={photoSlots}
					viewport={viewport}
					shownViewport={shownViewport}
					interacting={interacting}
					onFillSlot={onFillSlot}
				/>
			)}
			{Platform.OS === "web" && contextMenu && (
				<CanvasContextMenu
					menu={contextMenu.menu}
					items={contextMenu.items}
					onClose={contextMenu.onClose}
				/>
			)}
			{editText && editMenu && (
				<EditMenu
					actions={editMenu.actions}
					{...editMenuAnchors(
						viewport,
						editText.textTransform,
						editMenu.localBounds,
					)}
					containerSize={uncovered}
					topInset={frame.area.y + space.xs}
					leftInset={frame.area.x + space.xs}
					theme={EDIT_MENU_THEME}
					labelStyle={typography.labelStrong}
				/>
			)}
			{brushSizing && sizesByAltDrag && (
				<BrushSizeReadout
					live={liveBrushSize}
					shortSide={brushSizing.shortSide}
					shown={shownViewport}
					area={uncovered}
				/>
			)}
			{/* The text being edited sits right above the panel, where Fit, the
			    selection strip, and Original sit. Keeping one constant `bottom`
			    offset ensures Original never jumps on select/deselect. */}
			{showPhoneBottom && (
				<View
					pointerEvents="box-none"
					onLayout={handlePhoneBottomLayout}
					style={[
						styles.phoneBottom,
						{
							left: space.sm,
							right: effectiveRight,
							bottom: insets.bottom + space.xs,
						},
					]}
				>
					{bottomLayout.fitPlacement === "above" && (
						<View pointerEvents="box-none" style={styles.fitAboveRow}>
							{fit}
						</View>
					)}
					{bottomLayout.rowMode === "three-slot" ? (
						<View pointerEvents="box-none" style={styles.bottomRow}>
							<View pointerEvents="box-none" style={styles.slotStart}>
								{fit}
							</View>
							<View pointerEvents="box-none" style={styles.slotCenter}>
								{anchoredBottomBar}
							</View>
							<View pointerEvents="box-none" style={styles.slotEnd}>
								{original}
							</View>
						</View>
					) : bottomLayout.rowMode === "centered" ? (
						<View pointerEvents="box-none" style={styles.bottomRowCentered}>
							{anchoredBottomBar}
						</View>
					) : bottomLayout.rowMode === "split" ? (
						<View pointerEvents="box-none" style={styles.bottomRowSplit}>
							{anchoredBottomBar}
							<View pointerEvents="box-none" style={styles.originalSlot}>
								{original}
							</View>
						</View>
					) : (
						<View pointerEvents="box-none" style={styles.bottomRowSplit}>
							<View pointerEvents="box-none">{fit}</View>
							<View pointerEvents="box-none" style={styles.originalSlot}>
								{original}
							</View>
						</View>
					)}
				</View>
			)}
		</>
	);
}

// Computes screen-top and screen-bottom anchors from all four rotated corners
// so rotated text layers never place the EditMenu over the selected text.
function editMenuAnchors(
	viewport: DocumentViewport,
	transform: Transform,
	bounds: Rect,
): { anchor: Point; belowAnchor: Point } {
	const corners: Point[] = [
		{ x: bounds.x, y: bounds.y },
		{ x: bounds.x + bounds.width, y: bounds.y },
		{ x: bounds.x + bounds.width, y: bounds.y + bounds.height },
		{ x: bounds.x, y: bounds.y + bounds.height },
	];
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const corner of corners) {
		const view = documentPointToView(
			viewport,
			toDocumentSpace(transform, corner),
		);
		minX = Math.min(minX, view.x);
		maxX = Math.max(maxX, view.x);
		minY = Math.min(minY, view.y);
		maxY = Math.max(maxY, view.y);
	}
	const midX = (minX + maxX) / 2;
	return {
		anchor: { x: midX, y: minY },
		belowAnchor: { x: midX, y: maxY },
	};
}

const styles = StyleSheet.create({
	phoneBottom: {
		position: "absolute",
		gap: space.xs,
	},
	fitAboveRow: {
		flexDirection: "row",
		justifyContent: "flex-start",
	},
	bottomRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	bottomRowCentered: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
	},
	bottomRowSplit: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.xs,
	},
	slotStart: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "flex-start",
	},
	slotCenter: {
		flexShrink: 0,
	},
	slotEnd: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "flex-end",
	},
	originalSlot: {
		flexShrink: 0,
	},
});
