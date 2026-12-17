import { EditMenu, type EditMenuTheme } from "@tuck/skia-text-input";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { colors, radii, space, typography } from "@/ui/theme";
import {
	type Point,
	type Rect,
	type Transform,
	toDocumentSpace,
} from "../document/geometry";
import { BrushSizeReadout } from "./BrushSizeReadout";
import type { BrushSizing } from "./input/brushSizing";
import type { CanvasInteraction } from "./input/useCanvasGestures";
import {
	type LiveTransform,
	SELECTION_GROUP_ID,
} from "./selection/liveTransform";
import { SelectionBarFrame } from "./selection/SelectionBarFrame";
import { FitButton } from "./viewport/FitButton";
import { OriginalCompareButton } from "./viewport/OriginalCompareButton";
import type { CanvasInsets, CanvasView } from "./viewport/useCanvasViewport";
import {
	type DocumentViewport,
	documentPointToView,
} from "./viewport/viewport";
import { ZoomPill } from "./viewport/ZoomPill";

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
	live,
	view: { size, documentSize, frame, viewport, shownViewport, zoom, zoomView },
	interaction: { editText, selection, liveBrushSize, sizesByAltDrag },
	insets,
	rightInset = 0,
	brushSizing,
	selectionBar,
	originalCompare,
	rulers,
	onToggleRulers,
}: {
	live: LiveTransform;
	view: CanvasView;
	interaction: CanvasInteraction;
	insets: CanvasInsets;
	rightInset?: number;
	brushSizing?: BrushSizing | null;
	selectionBar?: ReactNode;
	originalCompare?: { active: boolean; onChange: (active: boolean) => void };
	rulers: boolean;
	onToggleRulers?: () => void;
}) {
	const { scale } = viewport;
	const uncovered = {
		width: size.width,
		height: size.height - insets.bottom,
	};
	const editMenu = scale > 0 ? editText?.editMenu : null;
	return (
		<>
			{editText && editMenu && (
				<EditMenu
					actions={editMenu.actions}
					{...editMenuAnchors(
						viewport,
						editText.layer.transform,
						editMenu.localBounds,
					)}
					containerSize={uncovered}
					topInset={frame.area.y + space.xs}
					leftInset={frame.area.x + space.xs}
					theme={EDIT_MENU_THEME}
					labelStyle={typography.labelStrong}
				/>
			)}
			{selectionBar &&
				selection.transforms &&
				selection.id !== null &&
				scale > 0 && (
					<SelectionBarFrame
						key={
							selection.id === SELECTION_GROUP_ID
								? selection.layerIds.join(",")
								: selection.id
						}
						live={live}
						shown={shownViewport}
						documentSize={documentSize}
						{...uncovered}
					>
						{selectionBar}
					</SelectionBarFrame>
				)}
			{brushSizing && sizesByAltDrag && (
				<BrushSizeReadout
					live={liveBrushSize}
					shortSide={brushSizing.shortSide}
					shown={shownViewport}
					area={uncovered}
				/>
			)}
			{onToggleRulers ? (
				<View
					style={[
						styles.zoom,
						{
							right: space.sm,
							bottom: insets.bottom + space.sm,
						},
					]}
				>
					<ZoomPill
						scale={scale}
						zoomed={zoom !== null}
						onZoom={zoomView}
						rulers={rulers}
						onToggleRulers={onToggleRulers}
					/>
				</View>
			) : (
				// The text being edited sits right above the panel, where Fit and Original sit.
				!editText && (
					<>
						{zoom && (
							<View
								style={[
									styles.zoom,
									{
										left: space.sm,
										bottom: insets.bottom + space.sm,
									},
								]}
							>
								<FitButton onPress={() => zoomView("fit")} />
							</View>
						)}
						{originalCompare && (
							<View
								style={[
									styles.zoom,
									{
										right: Math.max(space.sm, rightInset),
										bottom: insets.bottom + space.sm,
									},
								]}
							>
								<OriginalCompareButton
									active={originalCompare.active}
									onChange={originalCompare.onChange}
								/>
							</View>
						)}
					</>
				)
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
	zoom: {
		position: "absolute",
	},
});
