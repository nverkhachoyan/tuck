import { useCallback, useMemo } from "react";
import type { Layer } from "../layers/layer";
import type { ModeActionProps } from "../shell/modeActions";
import type { ToolEntry, ToolStarters } from "../shell/toolList";
import { useStore } from "../store";
import type { ToolControllers } from "../tools/defineTool";
import { escapeCancels, type ToolId, type ToolSpecs } from "../tools/toolSpec";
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
	specs,
	tool,
	isDefaultSelectTool = false,
	controllers,
	selectedLayer,
	selectedLayers,
	stylingTool,
	wide,
	done,
	cancel,
	onReset,
	toolbox,
	busyTools,
	addBusy,
	putDownTool,
	startTool,
	layerStarters,
	isToolAvailable: isAvailableProp,
	deleteDrawn,
}: {
	specs: ToolSpecs;
	tool: ToolId | null;
	isDefaultSelectTool?: boolean;
	controllers: ToolControllers;
	selectedLayer: Layer | undefined;
	selectedLayers: readonly Layer[];
	stylingTool: ToolId | null;
	wide: boolean;
	done: () => void;
	cancel: () => void;
	onReset?: () => void;
	toolbox: { entries: ToolEntry[]; toolbar: readonly string[] };
	busyTools: readonly string[];
	addBusy: boolean;
	putDownTool: () => void;
	startTool: ToolStarters;
	layerStarters: ToolStarters;
	isToolAvailable?: (id: string) => boolean;
	deleteDrawn?: () => void;
}) {
	const { selectLayer } = useStore((state) => state.actions);
	const open = tool && controllers[tool];
	const toolDoneLabel = open
		? open.definition.doneLabel
			? open.definition.doneLabel(open.controller)
			: undefined
		: undefined;
	const toolDoneVariant = open
		? open.definition.doneVariant?.(open.controller)
		: undefined;
	const layerName =
		selectedLayers.length > 1
			? `${selectedLayers.length} layers`
			: selectedLayer
				? layerKindName(selectedLayer)
				: null;
	const chrome = wide
		? wideChrome({
				specs,
				tool,
				isDefaultSelectTool,
				layerName,
				toolDoneLabel,
				toolDoneVariant,
			})
		: phoneChrome({
				specs,
				tool,
				stylingTool,
				layerName,
				toolDoneLabel,
				toolDoneVariant,
			});
	const onDone = { tool: done, deselect: () => selectLayer(null) };
	const isDeselect = chrome.actions?.done === "deselect";
	const doneKey =
		tool && specs[tool]?.takesKeys === "typing" ? "mod+Enter" : "Enter";
	const modeActions: ({ title: string } & ModeActionProps) | null =
		chrome.actions && {
			title: chrome.actions.title,
			onReset,
			onCancel: chrome.actions.cancel ? cancel : undefined,
			cancelShortcut:
				chrome.actions.cancel && tool !== null && escapeCancels(specs[tool])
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

	const defaultIsToolAvailable = useCallback(
		(id: string) => {
			const openTool = controllers[id];
			return openTool?.definition.available?.(openTool.controller) ?? true;
		},
		[controllers],
	);
	const isToolAvailable = isAvailableProp ?? defaultIsToolAvailable;

	const toolEntries = useMemo(() => {
		return toolbox.entries.map((entry): ToolEntry => {
			const openTool = controllers[entry.id];
			const toolDef = openTool?.definition;
			if (!toolDef?.variants) return entry;
			const variants = toolDef.variants(openTool.controller);
			if (!variants || variants.length <= 1) return entry;
			const activeId = toolDef.activeVariant?.(openTool.controller);
			const active = variants.find((v) => v.id === activeId) ?? variants[0];
			const custom = toolDef.variantEntry?.(openTool.controller);
			return {
				...entry,
				label: custom?.label ?? entry.label,
				icon: custom?.icon ?? entry.icon,
				activeVariant: active.id,
				variants,
				onSelectVariant: (variantId) => {
					if (tool && tool !== entry.id) putDownTool();
					toolDef.selectVariant?.(openTool.controller, variantId);
					startTool[entry.id]?.();
				},
			};
		});
	}, [toolbox.entries, controllers, tool, putDownTool, startTool]);

	const busy = useMemo(() => {
		const ids = [...busyTools];
		if (addBusy) ids.push("photo");
		for (const entry of toolEntries) {
			if (
				!ids.includes(entry.id) &&
				specs[entry.id]?.grouped?.some((id) => busyTools.includes(id))
			) {
				ids.push(entry.id);
			}
		}
		return ids;
	}, [busyTools, addBusy, toolEntries, specs]);

	const layerTools =
		selectedLayer &&
		(wide
			? wideLayerActionsFor(
					selectedLayer,
					specs,
					toolbox.toolbar,
					isToolAvailable,
				)
			: layerActionsFor(
					selectedLayer,
					specs,
					toolbox.toolbar,
					isToolAvailable,
				));
	const layerActions = layerTools
		? {
				tools: toolbarEntries(specs, layerTools, isToolAvailable),
				busy: busyTools,
				// Opened from the layer, a tool keeps to it and keeps it selected.
				startTool: layerStarters,
			}
		: undefined;
	const selectionAction = isDeselect
		? toolbox.toolbar
				.map((id) => controllers[id])
				.map((listed) =>
					listed?.definition.selectionAction?.(
						listed.controller,
						selectedLayers,
					),
				)
				.find((action) => action)
		: undefined;

	return {
		panel: chrome.panel,
		modeActions,
		toolEntries,
		busy,
		layerActions,
		selectionAction: selectionAction ?? undefined,
	};
}
