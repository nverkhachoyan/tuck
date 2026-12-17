import { type ComponentProps, useCallback } from "react";
import { Pressable, StyleSheet } from "react-native";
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
import { phoneDockEntries, phoneHeaderMeta } from "./editorChrome";
import { HeaderActions } from "./HeaderActions";
import { LayersPanel, type layerListProps } from "./layersPanel/LayersPanel";
import { DockContent, type PanelContext, ToolTrays } from "./PanelViews";
import { ToolSections } from "./ToolSections";
import { ToolsDock } from "./ToolsDock";
import { type Toolbox, ToolsPanel } from "./ToolsPanel";
import type { EditorLayout } from "./useEditorLayout";

/**
 * Editor layout for narrow windows (< 1024 pt): header, canvas stage with
 * floating trays and bottom dock (or pull-up ToolsDock at rest), and Layers as
 * a bottom sheet (< 900 pt) or right sidebar overlay (900–1023 pt).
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
	const { layersBeside, keyboardOverlap, coveredRight: rightInset } = layout;
	const { mode, sheet } = modeState;
	const { activeChromePanel, modeActions, selectionAction } = panel;
	const { sections, busy, hasImage, startTool } = toolbox;
	const tool = toolIn(mode);
	const draftOpen = takesKeys(mode);
	const atRest = activeChromePanel === "idle";
	const layersOpen = sheet === "layers";
	const toolsOpen = sheet === "tools" && atRest;

	// Stable, so the dock's swipes aren't rebuilt on every render.
	const setToolsOpen = useCallback(
		(open: boolean) =>
			dispatchMode({ type: open ? "openTools" : "closeTools" }),
		[dispatchMode],
	);

	const layers = (
		<LayersPanel
			{...layerList}
			layout={layersBeside ? "sidebar" : "sheet"}
			open={layersOpen}
			inert={draftOpen}
		/>
	);
	const dockTools = (
		<ToolsPanel
			tools={phoneDockEntries(toolbox.entries, sections.length > 0)}
			busy={busy}
			hasImage={hasImage}
			startTool={startTool}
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
						layers={{
							open: layersOpen,
							count: layerCount,
							disabled: draftOpen,
							onToggle: () => dispatchMode({ type: "toggleLayers" }),
						}}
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
							<DockFooter {...modeActions} selectionAction={selectionAction} />
						) : undefined
					}
					keyboardOverlap={keyboardOverlap}
					rightInset={rightInset}
					keepFocus={tool === "text"}
				>
					<DockContent
						context={panel}
						idle={sections.length === 0 && dockTools}
					/>
				</Dock>
				{toolsOpen && (
					<Pressable
						style={StyleSheet.absoluteFill}
						onPress={() => setToolsOpen(false)}
						accessible={false}
					/>
				)}
				{atRest && sections.length > 0 && (
					<ToolsDock
						open={toolsOpen}
						onOpenChange={setToolsOpen}
						onRise={layout.setToolsRise}
						rightInset={rightInset}
						sections={
							<ToolSections
								sections={sections}
								busy={busy}
								hasImage={hasImage}
								onPick={(id) => {
									setToolsOpen(false);
									startTool[id]?.();
								}}
							/>
						}
					>
						{dockTools}
					</ToolsDock>
				)}
			</EditorStage>
			{!layersBeside && layers}
		</>
	);
}
