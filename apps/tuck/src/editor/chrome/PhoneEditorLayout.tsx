import {
	type ComponentProps,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { ScreenHeader } from "@/ui/controls/ScreenHeader";
import type { Size } from "../document/geometry";
import {
	type EditorModeAction,
	type EditorModeState,
	takesKeys,
	toolIn,
} from "../editorMode";
import { Dock, DockFooter } from "./Dock";
import { EditorStage, type EditorStageContent } from "./EditorStage";
import {
	phoneDockSections,
	phoneHeaderMeta,
	resolvePhoneDockTab,
} from "./editorChrome";
import { HeaderActions, type LayersToggle } from "./HeaderActions";
import { LayersPanel, type layerListProps } from "./layersPanel/LayersPanel";
import { DockContent, type PanelContext, ToolTrays } from "./PanelViews";
import { AllToolsSheet, ToolsDock } from "./ToolsDock";
import type { Toolbox } from "./ToolsPanel";
import type { EditorLayout } from "./useEditorLayout";

/**
 * Editor layout for narrow windows (< 1024 pt): header, canvas stage with
 * floating trays and fixed-height bottom dock (tabbed hybrid `ToolsDock` at
 * rest), and Layers as a bottom sheet accessed from the dock's right thumb-arc
 * (< 900 pt) or a right sidebar toggled from the header (900–1023 pt).
 */
export function PhoneEditorLayout({
	layout,
	modeState,
	dispatchMode,
	title,
	documentSize,
	zoomPercent,
	layerCount,
	onBack,
	headerActions,
	stage,
	panel,
	toolbox,
	layerList,
}: {
	layout: EditorLayout;
	modeState: EditorModeState;
	dispatchMode: (action: EditorModeAction) => void;
	title: string;
	documentSize: Size;
	zoomPercent: number | null;
	layerCount: number;
	onBack: () => void;
	headerActions: Omit<ComponentProps<typeof HeaderActions>, "layers">;
	stage: EditorStageContent;
	panel: PanelContext;
	toolbox: Toolbox;
	layerList: ReturnType<typeof layerListProps>;
}) {
	const {
		layersBeside,
		dockKeyboardOverlap,
		coveredRight: rightInset,
	} = layout;
	const { mode, sheet } = modeState;
	const { activeChromePanel, modeActions, selectionAction } = panel;
	const { entries, sections, busy, hasImage, startTool } = toolbox;
	const tool = toolIn(mode);
	const draftOpen = takesKeys(mode);
	const atRest = activeChromePanel === "idle";
	const layersOpen = sheet === "layers";
	const toolsOpen = sheet === "tools" && atRest;

	const [preferredTab, setPreferredTab] = useState<string | null>(null);
	const entriesById = useMemo(
		() => new Map(entries.map((entry) => [entry.id, entry])),
		[entries],
	);
	const dockSections = useMemo(
		() => phoneDockSections(sections, hasImage, entriesById),
		[sections, hasImage, entriesById],
	);
	const activeTab = resolvePhoneDockTab(dockSections, preferredTab);

	// Reset the session's remembered tab to Mark up if its category became empty
	// (for example Cut & Fill after removing the last photo).
	useEffect(() => {
		if (preferredTab !== null && activeTab !== preferredTab) {
			setPreferredTab(activeTab);
		}
	}, [preferredTab, activeTab]);

	const openAllTools = useCallback(
		() => dispatchMode({ type: "openTools" }),
		[dispatchMode],
	);
	const closeAllTools = useCallback(
		() => dispatchMode({ type: "closeTools" }),
		[dispatchMode],
	);

	const layersToggle: LayersToggle = {
		open: layersOpen,
		count: layerCount,
		disabled: draftOpen,
		onToggle: () => dispatchMode({ type: "toggleLayers" }),
	};

	const layers = (
		<LayersPanel
			{...layerList}
			layout={layersBeside ? "sidebar" : "sheet"}
			open={layersOpen}
			inert={draftOpen}
		/>
	);

	return (
		<>
			<ScreenHeader
				title={title}
				subtitle={phoneHeaderMeta(documentSize, zoomPercent)}
				titleAlign="leading"
				subtitleNumerals
				backLabel="Back to projects"
				onBack={onBack}
				action={
					<HeaderActions
						{...headerActions}
						layers={layersBeside ? layersToggle : undefined}
					/>
				}
			/>
			<EditorStage
				layout={layout}
				activeTool={panel.activeTool}
				content={stage}
				trays={<ToolTrays context={panel} modeState={modeState} />}
			>
				{layersBeside && layers}

				{/* Rendered after the trays so taps on the dock reach it rather
				    than dismissing an open tray. */}
				<Dock
					activeChromePanel={activeChromePanel}
					footer={
						modeActions ? (
							<DockFooter
								{...modeActions}
								selectionAction={selectionAction}
								layers={layersBeside ? undefined : layersToggle}
							/>
						) : undefined
					}
					keyboardOverlap={dockKeyboardOverlap}
					rightInset={rightInset}
					keepFocus={tool === "text"}
				>
					<DockContent
						context={panel}
						idle={
							<ToolsDock
								sections={dockSections}
								activeTab={activeTab}
								onSelectTab={setPreferredTab}
								busy={busy}
								startTool={startTool}
								layers={layersBeside ? undefined : layersToggle}
								onOpenAllTools={openAllTools}
							/>
						}
					/>
				</Dock>
			</EditorStage>
			{!layersBeside && layers}
			<AllToolsSheet
				open={toolsOpen}
				sections={dockSections}
				busy={busy}
				hasImage={hasImage}
				onPick={(id) => {
					closeAllTools();
					startTool[id]?.();
				}}
				onClose={closeAllTools}
			/>
		</>
	);
}
