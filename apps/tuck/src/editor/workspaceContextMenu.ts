import type { RefObject } from "react";
import { Platform } from "react-native";
import type { CanvasContextMenuConfig } from "./canvas/canvasContextMenuActions";
import type { EditorCanvasHandle } from "./canvas/EditorCanvas";
import { layerBounds } from "./canvas/selection/layerBounds";
import type { EditorDocument } from "./document/document";
import type { useLayerClipboard } from "./layerClipboard";
import { canCropImage } from "./layers/image/image";
import type { Layer } from "./layers/layer";
import { groupOfLayers } from "./layers/layerEdits";
import { defaultTidyGap } from "./layers/layerLayout";
import { isPhotoSlot, type ShapeLayer } from "./layers/shape/shape";
import type { FlipAxis } from "./layers/strokes";
import type { TextLayer } from "./layers/text/text";
import type { EditorStoreActions } from "./store/editorSlice";
import type { useStyleClipboard } from "./styleClipboard";
import type { ToolId } from "./tools/toolSpecs";
import type { EditorTools } from "./tools/useEditorTools";

const CONTEXT_MENU_BLOCKED_TOOLS: ReadonlySet<ToolId> = new Set([
	"cut",
	"fill",
	"crop",
	"find",
]);

export function isContextMenuEligible({
	draftOpen,
	showingOriginal,
	eyedropperOpen,
	tool,
}: {
	draftOpen: boolean;
	showingOriginal: boolean;
	eyedropperOpen: boolean;
	tool: ToolId | null;
}): boolean {
	return (
		!draftOpen &&
		!showingOriginal &&
		!eyedropperOpen &&
		(tool === null || !CONTEXT_MENU_BLOCKED_TOOLS.has(tool))
	);
}

export function buildWorkspaceContextMenu({
	document,
	selectedLayer,
	selectedLayers,
	selectedLayerIds,
	editableText,
	editableShape,
	draftOpen,
	showingOriginal,
	eyedropperOpen,
	tool,
	wide,
	rulersShown,
	zen,
	actions,
	tools,
	clipboard,
	styleClipboard,
	canvasRef,
	flipSelected,
	deleteSelected,
	duplicateSelected,
	onFillSlot,
	onReplaceImage,
	toggleRulers,
	toggleZen,
}: {
	document: EditorDocument;
	selectedLayer: Layer | undefined;
	selectedLayers: readonly Layer[];
	selectedLayerIds: readonly string[];
	editableText: TextLayer | null;
	editableShape: ShapeLayer | null;
	draftOpen: boolean;
	showingOriginal: boolean;
	eyedropperOpen: boolean;
	tool: ToolId | null;
	wide: boolean;
	rulersShown: boolean;
	zen: boolean;
	actions: EditorStoreActions;
	tools: EditorTools;
	clipboard: ReturnType<typeof useLayerClipboard>;
	styleClipboard: ReturnType<typeof useStyleClipboard>;
	canvasRef: RefObject<EditorCanvasHandle | null>;
	flipSelected: (axis: FlipAxis) => void;
	deleteSelected: () => void;
	duplicateSelected?: () => void;
	onFillSlot?: (slotId: string) => void;
	onReplaceImage?: (layerId: string) => void;
	toggleRulers: () => void;
	toggleZen: () => void;
}): CanvasContextMenuConfig | undefined {
	if (
		Platform.OS !== "web" ||
		!isContextMenuEligible({ draftOpen, showingOriginal, eyedropperOpen, tool })
	) {
		return undefined;
	}

	const stickerAction = tools.addToStickers(selectedLayers);
	const kitAction = tools.saveToKit(selectedLayers);
	const selectedGroup = groupOfLayers(document, selectedLayerIds);

	const lockSelected = () => {
		if (selectedLayers.length === 1 && selectedLayer) {
			actions.setLayerLocked(selectedLayer.id, true);
		} else if (selectedGroup) {
			actions.setLayerGroupLocked(selectedGroup.id, true);
		} else if (selectedLayers.length > 0) {
			actions.lockSelectedLayers();
		}
	};

	const hideSelected = () => {
		if (selectedLayers.length === 1 && selectedLayer) {
			actions.setLayerHidden(selectedLayer.id, true);
		} else if (selectedGroup) {
			actions.setLayerGroupHidden(selectedGroup.id, true);
		} else if (selectedLayers.length > 0) {
			actions.hideSelectedLayers();
		}
	};

	return {
		wide,
		rulersShown,
		zen,
		actions: {
			onEditText: editableText
				? () => tools.editTextLayer(editableText)
				: undefined,
			onEditShapeLabel: editableShape
				? () => tools.editShapeLabel(editableShape)
				: undefined,
			onEditDrawing:
				selectedLayer?.type === "drawing" && !selectedLayer.locked
					? tools.layerStarters.pen
					: undefined,
			onCropImage:
				selectedLayer?.type === "image" &&
				!selectedLayer.hidden &&
				canCropImage(selectedLayer)
					? () => tools.cropImage(selectedLayer)
					: undefined,
			onFillSlot:
				onFillSlot &&
				selectedLayer &&
				isPhotoSlot(selectedLayer) &&
				!selectedLayer.locked &&
				!selectedLayer.hidden
					? () => onFillSlot(selectedLayer.id)
					: undefined,
			onReplaceImage:
				onReplaceImage &&
				selectedLayer?.type === "image" &&
				!selectedLayer.hidden &&
				canCropImage(selectedLayer)
					? () => onReplaceImage(selectedLayer.id)
					: undefined,
			onCopy: clipboard.copy,
			onCut: clipboard.cut,
			onPaste: clipboard.paste ? () => void clipboard.paste?.() : null,
			onDuplicate: duplicateSelected ?? actions.duplicateSelectedLayers,
			onCopyStyle: styleClipboard.copyStyle,
			onPasteStyle: styleClipboard.canPasteStyle
				? styleClipboard.pasteStyle
				: null,
			onArrange: actions.arrangeSelectedLayers,
			onTidy: (layout) =>
				actions.tidySelectedLayers(
					{ layout, gap: defaultTidyGap(document), columns: null },
					layerBounds,
				),
			onFlip: flipSelected,
			onGroup: actions.groupSelectedLayers,
			onUngroup: actions.ungroupSelection,
			addToStickers: stickerAction
				? {
						label: stickerAction.label,
						disabled: stickerAction.disabled,
						onPress: stickerAction.onPress,
					}
				: null,
			saveToKit: kitAction
				? {
						label: kitAction.label,
						disabled: kitAction.disabled,
						onPress: kitAction.onPress,
					}
				: null,
			onLock: lockSelected,
			onHide: hideSelected,
			onDelete: deleteSelected,
			onSelectAll: actions.selectAll,
			onFitCanvas: () =>
				actions.fitCanvasToContent(defaultTidyGap(document), layerBounds),
			onZoom: (target) => canvasRef.current?.zoom(target),
			onToggleRulers: toggleRulers,
			onToggleZen: toggleZen,
		},
	};
}
