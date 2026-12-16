import { useMemo } from "react";
import type { Layer } from "../layers/layer";
import type { LayerAction } from "../shell/LayerActionsPanel";
import type { ModeActionProps } from "../shell/modeActions";
import type { ToolEntry, ToolStarters } from "../shell/toolList";
import { useStore } from "../store";
import {
	type ActiveTool,
	activeToolDoneMeta,
	activeToolTitle,
} from "../tools/activeTool";
import { BUILT_IN_TOOLBAR } from "../tools/builtInSpecs";
import { isToolAvailable } from "../tools/toolAvailability";
import { escapeCancels, type ToolId } from "../tools/toolSpec";
import type { ToolVariantConfig } from "../tools/useToolVariants";
import {
	layerActionsFor,
	phoneChrome,
	toolbarEntries,
	wideChrome,
	wideLayerActionsFor,
} from "./editorChrome";
import { layerKindName } from "./layersPanel/LayerThumbnail";

// `deleteDrawn` deletes the selected layer the open tool drew. Delete then joins
// the mode's actions, so touch has it without a keyboard.
export function useEditorChrome({
	tool,
	isDefaultSelectTool = false,
	activeTool,
	selectedLayer,
	selectedLayers,
	stylingTool,
	wide,
	done,
	cancel,
	onReset,
	baseEntries,
	variants,
	addToStickers,
	busyTools,
	addBusy,
	putDownTool,
	startTool,
	layerStarters,
	deleteDrawn,
}: {
	tool: ToolId | null;
	isDefaultSelectTool?: boolean;
	activeTool: ActiveTool | null;
	selectedLayer: Layer | undefined;
	selectedLayers: readonly Layer[];
	stylingTool: ToolId | null;
	wide: boolean;
	done: () => void;
	cancel: () => void;
	onReset?: () => void;
	baseEntries: readonly ToolEntry[];
	variants: Record<"pen" | "shape" | "eraser", ToolVariantConfig>;
	addToStickers: (layers: readonly Layer[]) => LayerAction | null;
	busyTools: readonly ToolId[];
	addBusy: boolean;
	putDownTool: () => void;
	startTool: ToolStarters;
	layerStarters: ToolStarters;
	deleteDrawn?: () => void;
}) {
	const { selectLayer } = useStore((state) => state.actions);
	const doneMeta = activeToolDoneMeta(activeTool);
	const layerName =
		selectedLayers.length > 1
			? `${selectedLayers.length} layers`
			: selectedLayer
				? layerKindName(selectedLayer)
				: null;
	const chrome = wide
		? wideChrome({
				tool,
				isDefaultSelectTool,
				layerName,
				toolDoneLabel: doneMeta.label,
				toolDoneVariant: doneMeta.variant,
			})
		: phoneChrome({
				tool,
				stylingTool,
				layerName,
				toolDoneLabel: doneMeta.label,
				toolDoneVariant: doneMeta.variant,
			});
	const onDone = { tool: done, deselect: () => selectLayer(null) };
	const isDeselect = chrome.actions?.done === "deselect";
	const doneKey = tool === "text" ? "mod+Enter" : "Enter";
	const modeActions: ({ title: string } & ModeActionProps) | null =
		chrome.actions && {
			title:
				(wide ? null : activeToolTitle(activeTool)) ?? chrome.actions.title,
			onReset,
			onCancel: chrome.actions.cancel ? cancel : undefined,
			cancelShortcut:
				chrome.actions.cancel && tool !== null && escapeCancels(tool)
					? "Escape"
					: undefined,
			onDone: chrome.actions.done ? onDone[chrome.actions.done] : undefined,
			doneLabel: isDeselect ? "Deselect" : chrome.actions.doneLabel,
			doneShortcut: !chrome.actions.done
				? undefined
				: isDeselect
					? "Escape"
					: doneKey,
			doneVariant: chrome.actions.doneVariant,
			doneIcon: isDeselect ? "close-outline" : undefined,
			onDelete: deleteDrawn,
			deleteLabel:
				deleteDrawn && selectedLayer
					? `Delete ${layerKindName(selectedLayer).toLowerCase()}`
					: undefined,
		};

	const toolEntries = useMemo(() => {
		return baseEntries.map((entry): ToolEntry => {
			if (entry.id !== "pen" && entry.id !== "shape" && entry.id !== "eraser") {
				return entry;
			}
			const config = variants[entry.id];
			const id = entry.id;
			return {
				...entry,
				label: config.label,
				icon: config.icon,
				activeVariant: config.activeVariant,
				variants: config.variants,
				onSelectVariant: (variantId) => {
					if (tool && tool !== id) putDownTool();
					if (id === "shape" && tool === "shape") selectLayer(null);
					config.selectVariant(variantId);
					startTool[id]?.();
				},
			};
		});
	}, [baseEntries, variants, tool, putDownTool, selectLayer, startTool]);

	const busy = useMemo(() => {
		const ids: string[] = [...busyTools];
		if (addBusy) ids.push("photo");
		// Remove BG has no toolbar button of its own; its work spins Cut's button.
		if (busyTools.includes("removeBg") && !ids.includes("cut")) {
			ids.push("cut");
		}
		return ids;
	}, [busyTools, addBusy]);

	const layerTools =
		selectedLayer &&
		(wide
			? wideLayerActionsFor(selectedLayer, BUILT_IN_TOOLBAR, isToolAvailable)
			: layerActionsFor(selectedLayer, BUILT_IN_TOOLBAR, isToolAvailable));
	const layerActions = layerTools
		? {
				tools: toolbarEntries(layerTools, isToolAvailable),
				busy: busyTools,
				// Opened from the layer, a tool keeps to it and keeps it selected.
				startTool: layerStarters,
			}
		: undefined;
	const selectionAction = isDeselect
		? (addToStickers(selectedLayers) ?? undefined)
		: undefined;

	return {
		activeChromePanel: chrome.activePanel,
		modeActions,
		toolEntries,
		busy,
		layerActions,
		selectionAction,
	};
}
