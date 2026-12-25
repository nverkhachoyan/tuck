import type { MenuEntry } from "@/ui/controls/Menu";
import { formatShortcut } from "@/ui/overlays/Tooltip";
import type { EditorDocument } from "../document/document";
import { framingAnchor } from "../document/framing";
import { assertNever } from "../document/values";
import { canCropImage } from "../layers/image/image";
import { isFlippableLayer, type Layer } from "../layers/layer";
import {
	type ArrangeMove,
	canArrangeLayers,
	groupOfLayers,
} from "../layers/layerEdits";
import { countLayoutItems, type TidyLayout } from "../layers/layerLayout";
import { isPhotoSlot, supportsShapeLabel } from "../layers/shape/shape";
import type { FlipAxis } from "../layers/strokes";
import { ZEN_SHORTCUT } from "../shortcuts";
import { layerBounds } from "./selection/layerBounds";
import type { ZoomTarget } from "./viewport/viewport";

type ContextMenuTarget = "layer" | "canvas";

type ContextMenuSaveAction = {
	label: string;
	disabled?: boolean;
	onPress: () => void;
};

export type CanvasContextMenuActions = {
	onEditText?: () => void;
	onEditShapeLabel?: () => void;
	onEditDrawing?: () => void;
	onCropImage?: () => void;
	onFillSlot?: () => void;
	onReplaceImage?: () => void;
	onCopy: () => void;
	onCut: () => void;
	onPaste: (() => void) | null;
	onDuplicate: () => void;
	onCopyStyle: () => void;
	onPasteStyle: (() => void) | null;
	onArrange: (action: ArrangeMove) => void;
	onTidy?: (layout: TidyLayout) => void;
	onFlip: (axis: FlipAxis) => void;
	onGroup: () => void;
	onUngroup: () => void;
	addToStickers: ContextMenuSaveAction | null;
	saveToKit: ContextMenuSaveAction | null;
	onLock: () => void;
	onHide: () => void;
	onDelete: () => void;
	onSelectAll: () => void;
	onFitCanvas?: () => void;
	onZoom: (to: ZoomTarget) => void;
	onToggleRulers: () => void;
	onToggleZen: () => void;
};

export type CanvasContextMenuConfig = {
	wide: boolean;
	rulersShown: boolean;
	zen: boolean;
	actions: CanvasContextMenuActions;
};

export type ContextMenuBuildInput = {
	target: ContextMenuTarget;
	document: EditorDocument;
	selectedLayers: readonly Layer[];
	wide: boolean;
	rulersShown: boolean;
	zen: boolean;
	actions: CanvasContextMenuActions;
};

function editEntriesForLayer(
	layer: Layer,
	actions: CanvasContextMenuActions,
): MenuEntry[] {
	if (layer.locked) return [];
	switch (layer.type) {
		case "text":
			return actions.onEditText
				? [
						{
							icon: "mci:cursor-text",
							label: "Edit text",
							shortcut: formatShortcut("Enter"),
							onPress: actions.onEditText,
						},
					]
				: [];
		case "shape":
			if (isPhotoSlot(layer)) {
				return actions.onFillSlot
					? [
							{
								icon: "mci:image-plus",
								label: "Add photo",
								onPress: actions.onFillSlot,
							},
						]
					: [];
			}
			return supportsShapeLabel(layer.shape) && actions.onEditShapeLabel
				? [
						{
							icon: "mci:cursor-text",
							label: "Edit label",
							shortcut: formatShortcut("Enter"),
							onPress: actions.onEditShapeLabel,
						},
					]
				: [];
		case "drawing":
			return actions.onEditDrawing
				? [
						{
							icon: "mci:draw",
							label: "Edit drawing",
							onPress: actions.onEditDrawing,
						},
					]
				: [];
		case "image": {
			if (!canCropImage(layer)) return [];
			const entries: MenuEntry[] = [];
			if (actions.onCropImage) {
				entries.push({
					icon: "crop",
					label: "Crop image",
					onPress: actions.onCropImage,
				});
			}
			if (actions.onReplaceImage) {
				entries.push({
					icon: "mci:image-refresh-outline",
					label: "Replace photo",
					onPress: actions.onReplaceImage,
				});
			}
			return entries;
		}
		case "redaction":
		case "spotlight":
		case "loupe":
			return [];
		default:
			return assertNever(layer);
	}
}

export function buildCanvasContextMenuEntries({
	target,
	document,
	selectedLayers,
	wide,
	rulersShown,
	zen,
	actions,
}: ContextMenuBuildInput): MenuEntry[] {
	if (target === "canvas" || selectedLayers.length === 0) {
		const hasUnlockedLayers = document.layers.some(
			(layer) => !layer.locked && !layer.hidden,
		);
		const entries: MenuEntry[] = [];
		if (actions.onPaste) {
			entries.push({
				icon: "clipboard-outline",
				label: "Paste",
				shortcut: formatShortcut("mod+V"),
				onPress: actions.onPaste,
			});
		}
		entries.push({
			icon: "mci:select-all",
			label: "Select all",
			shortcut: formatShortcut("mod+A"),
			disabled: !hasUnlockedLayers,
			onPress: actions.onSelectAll,
		});
		const hasAnchor = framingAnchor(document).layer !== null;
		const hasVisibleLayers = document.layers.some((layer) => !layer.hidden);
		if (!hasAnchor && actions.onFitCanvas) {
			entries.push({
				icon: "resize-outline",
				label: "Fit canvas to content",
				disabled: !hasVisibleLayers,
				onPress: actions.onFitCanvas,
			});
		}
		entries.push({ type: "divider" });
		entries.push(
			{
				icon: "mci:fit-to-screen-outline",
				label: "Zoom to fit",
				shortcut: formatShortcut("mod+0"),
				onPress: () => actions.onZoom("fit"),
			},
			{
				icon: "expand-outline",
				label: "Zoom to 100%",
				shortcut: formatShortcut("shift+0"),
				onPress: () => actions.onZoom("actual"),
			},
		);
		if (wide) {
			entries.push(
				{ type: "divider" },
				{
					icon: "mci:ruler-square",
					label: "Rulers",
					shortcut: formatShortcut("shift+R"),
					checked: rulersShown,
					onPress: actions.onToggleRulers,
				},
				{
					icon: "mci:fullscreen",
					label: "Zen mode",
					shortcut: formatShortcut(ZEN_SHORTCUT),
					checked: zen,
					onPress: actions.onToggleZen,
				},
			);
		}
		return entries;
	}

	const ids = selectedLayers.map((layer) => layer.id);
	const movable = selectedLayers.filter((layer) => !layer.locked).length;
	const single = selectedLayers.length === 1 ? selectedLayers[0] : undefined;
	const grouped = groupOfLayers(document, ids) !== undefined;
	const anchorId = framingAnchor(document).layer?.id;
	const canFlip =
		single !== undefined &&
		isFlippableLayer(single) &&
		(!single.locked || single.id === anchorId);
	const canMoveForward = canArrangeLayers(document.layers, ids, "forward");
	const canMoveBackward = canArrangeLayers(document.layers, ids, "backward");

	const entries: MenuEntry[] = [];

	if (single) {
		const primaryEntries = editEntriesForLayer(single, actions);
		if (primaryEntries.length > 0) {
			entries.push(...primaryEntries, { type: "divider" });
		}
	}

	entries.push(
		{
			icon: "mci:content-copy",
			label: "Copy",
			shortcut: formatShortcut("mod+C"),
			onPress: actions.onCopy,
		},
		{
			icon: "mci:content-cut",
			label: "Cut",
			shortcut: formatShortcut("mod+X"),
			disabled: movable === 0,
			onPress: actions.onCut,
		},
	);
	if (actions.onPaste) {
		entries.push({
			icon: "clipboard-outline",
			label: "Paste",
			shortcut: formatShortcut("mod+V"),
			onPress: actions.onPaste,
		});
	}
	entries.push({
		icon: "mci:content-duplicate",
		label: "Duplicate",
		shortcut: formatShortcut("mod+D"),
		onPress: actions.onDuplicate,
	});

	if (single || (actions.onPasteStyle && movable > 0)) {
		entries.push({ type: "divider" });
		if (single) {
			entries.push({
				icon: "mci:format-paint",
				label: "Copy style",
				shortcut: formatShortcut("alt+mod+C"),
				onPress: actions.onCopyStyle,
			});
		}
		if (actions.onPasteStyle && movable > 0) {
			entries.push({
				icon: "mci:content-paste",
				label: "Paste style",
				shortcut: formatShortcut("alt+mod+V"),
				onPress: actions.onPasteStyle,
			});
		}
	}

	const transformEntries: MenuEntry[] = [];
	if (movable > 0) {
		transformEntries.push({
			type: "submenu",
			icon: "mci:arrange-bring-forward",
			label: "Arrange",
			items: [
				{
					label: "To front",
					disabled: !canMoveForward,
					onPress: () => actions.onArrange("front"),
				},
				{
					label: "Forward",
					shortcut: formatShortcut("mod+]"),
					disabled: !canMoveForward,
					onPress: () => actions.onArrange("forward"),
				},
				{
					label: "Backward",
					shortcut: formatShortcut("mod+["),
					disabled: !canMoveBackward,
					onPress: () => actions.onArrange("backward"),
				},
				{
					label: "To back",
					disabled: !canMoveBackward,
					onPress: () => actions.onArrange("back"),
				},
			],
		});
	}
	if (
		movable >= 2 &&
		actions.onTidy &&
		countLayoutItems(document, ids, layerBounds) >= 2
	) {
		const tidy = actions.onTidy;
		transformEntries.push({
			type: "submenu",
			icon: "mci:view-grid-outline",
			label: "Tidy",
			items: [
				{ label: "Row", onPress: () => tidy("row") },
				{ label: "Column", onPress: () => tidy("column") },
				{ label: "Grid", onPress: () => tidy("grid") },
			],
		});
	}
	if (canFlip) {
		transformEntries.push(
			{
				icon: "mci:flip-horizontal",
				label: "Flip horizontal",
				shortcut: formatShortcut("shift+H"),
				onPress: () => actions.onFlip("horizontal"),
			},
			{
				icon: "mci:flip-vertical",
				label: "Flip vertical",
				shortcut: formatShortcut("shift+V"),
				onPress: () => actions.onFlip("vertical"),
			},
		);
	}
	if (movable >= 2 && !grouped) {
		transformEntries.push({
			icon: "mci:group",
			label: "Group",
			shortcut: formatShortcut("mod+G"),
			onPress: actions.onGroup,
		});
	} else if (grouped) {
		transformEntries.push({
			icon: "mci:ungroup",
			label: "Ungroup",
			shortcut: formatShortcut("mod+shift+G"),
			onPress: actions.onUngroup,
		});
	}
	if (actions.addToStickers) {
		transformEntries.push({
			icon: "mci:sticker-plus-outline",
			label: actions.addToStickers.label,
			disabled: actions.addToStickers.disabled,
			onPress: actions.addToStickers.onPress,
		});
	}
	if (actions.saveToKit) {
		transformEntries.push({
			icon: "mci:view-grid-plus-outline",
			label: actions.saveToKit.label,
			disabled: actions.saveToKit.disabled,
			onPress: actions.saveToKit.onPress,
		});
	}
	if (transformEntries.length > 0) {
		entries.push({ type: "divider" }, ...transformEntries);
	}

	if (movable > 0) {
		entries.push(
			{ type: "divider" },
			{
				icon: "lock-closed-outline",
				label: "Lock",
				onPress: actions.onLock,
			},
			{
				icon: "eye-off-outline",
				label: "Hide",
				onPress: actions.onHide,
			},
			{ type: "divider" },
			{
				icon: "trash-outline",
				label: "Delete",
				shortcut: formatShortcut("Delete"),
				danger: true,
				onPress: actions.onDelete,
			},
		);
	}

	return entries;
}
