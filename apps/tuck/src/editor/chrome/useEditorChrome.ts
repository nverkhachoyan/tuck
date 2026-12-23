import { useMemo } from "react";
import type { ToolEntry, ToolSection } from "../controls/toolList";
import type { EditorDocument } from "../document/document";
import type { Size } from "../document/geometry";
import { type EditorMode, toolIn } from "../editorMode";
import { type Layer, layerKindName } from "../layers/layer";
import { selectionTitle } from "../layers/layerEdits";
import { useStore } from "../store";
import type { ActiveTool } from "../tools/activeTool";
import {
	BUILT_IN_SPECS,
	BUILT_IN_TOOLBAR,
	stylingToolFor,
} from "../tools/toolSpecs";
import { type EditorTools, isToolAvailable } from "../tools/useEditorTools";
import {
	layerActionsFor,
	phoneChrome,
	toolbarEntries,
	wideChrome,
	wideLayerActionsFor,
} from "./editorChrome";
import type { PanelContext } from "./PanelViews";
import type { Toolbox } from "./ToolsPanel";

/**
 * What the dock, options bar, and rail show for the open tool and selection.
 * `deleteDrawn` deletes the selected layer the open tool drew. Delete then joins
 * the mode's actions, so touch has it without a keyboard.
 */
export function useEditorChrome({
	mode,
	activeTool,
	selectedLayer,
	selectedLayers,
	documentSize,
	wide,
	tools,
	entries: baseEntries,
	sections,
	addBusy,
	deleteDrawn,
	onRestylePreview,
}: {
	mode: EditorMode;
	activeTool: ActiveTool | null;
	selectedLayer: Layer | undefined;
	selectedLayers: readonly Layer[];
	documentSize: Size;
	wide: boolean;
	tools: EditorTools;
	entries: readonly ToolEntry[];
	sections: readonly ToolSection[];
	addBusy: boolean;
	deleteDrawn?: () => void;
	onRestylePreview?: (document: EditorDocument | null) => void;
}): { panel: PanelContext; toolbox: Toolbox } {
	const tool = toolIn(mode);
	const { variants, busyTools, putDownTool, startTool } = tools;
	const { selectLayer } = useStore((state) => state.actions);
	const doneMeta = activeTool?.doneMeta;
	const layerName = useStore(({ document }) =>
		document && selectedLayers.length > 0
			? selectionTitle(document, selectedLayers)
			: null,
	);
	const chrome = wide
		? wideChrome({
				tool,
				isDefaultSelectTool: mode.type === "tool" && mode.isDefaultTool,
				layerName,
				toolDoneLabel: doneMeta?.label,
				toolDoneVariant: doneMeta?.variant,
			})
		: phoneChrome({
				tool,
				stylingTool: stylingToolFor(selectedLayer),
				layerName,
				toolDoneLabel: doneMeta?.label,
				toolDoneVariant: doneMeta?.variant,
			});
	const onDone = { tool: tools.done, deselect: () => selectLayer(null) };
	const isDeselect = chrome.actions?.done === "deselect";
	const doneKey = tool === "text" ? "mod+Enter" : "Enter";
	const modeActions: PanelContext["modeActions"] = chrome.actions && {
		title: (wide ? null : activeTool?.phoneTitle) ?? chrome.actions.title,
		onReset: activeTool?.reset,
		onCancel: chrome.actions.cancel ? tools.cancel : undefined,
		cancelShortcut:
			chrome.actions.cancel && tool && BUILT_IN_SPECS[tool].escapeCancels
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
			if (
				entry.id !== "pen" &&
				entry.id !== "shape" &&
				entry.id !== "focus" &&
				entry.id !== "eraser"
			) {
				return entry;
			}
			const config = variants[entry.id];
			const id = entry.id;
			return {
				...entry,
				label: config.label,
				icon: config.icon,
				penGlyph: config.penGlyph,
				activeVariant: config.activeVariant,
				variants: config.variants,
				onSelectVariant: (variantId) => {
					if (tool && tool !== id) putDownTool();
					if ((id === "shape" || id === "focus") && tool === id) {
						selectLayer(null);
					}
					config.selectVariant(variantId);
					startTool[id]?.();
				},
			};
		});
	}, [baseEntries, variants, tool, putDownTool, selectLayer, startTool]);

	const busy = useMemo(() => {
		const ids: string[] = [...busyTools];
		if (addBusy) ids.push("photo");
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
				startTool: tools.layerStarters,
			}
		: undefined;
	const selectionAction = isDeselect
		? (tools.addToStickers(selectedLayers) ?? undefined)
		: undefined;

	return {
		panel: {
			activeChromePanel: chrome.activePanel,
			activeTool,
			modeActions,
			selectedLayer,
			documentSize,
			layerActions,
			selectionAction,
			onEditShapeLabel: tools.editShapeLabel,
			onRestylePreview,
		},
		toolbox: {
			entries: toolEntries,
			sections,
			busy,
			hasImage: tools.hasImage,
			startTool,
		},
	};
}
