import { Pressable, StyleSheet } from "react-native";
import { CanvasStage } from "@/ui/controls/CanvasStage";
import { ScreenHeader } from "@/ui/controls/ScreenHeader";
import { EditorCanvas } from "../canvas/EditorCanvas";
import type { EditorModeState } from "../editorMode";
import type { LayerAction } from "../shell/LayerActionsPanel";
import type { ToolEntry } from "../shell/toolList";
import { Dock, DockFooter } from "./Dock";
import type { SharedEditorLayoutProps } from "./editorLayoutProps";
import { HeaderActions } from "./HeaderActions";
import { LayersPanel } from "./layersPanel/LayersPanel";
import { CropStage, DockContent, ToolTrays } from "./PanelViews";
import { StageNotices } from "./StageNotices";
import { ToolSections } from "./ToolSections";
import { ToolsDock } from "./ToolsDock";
import { ToolsPanel } from "./ToolsPanel";

/**
 * Editor layout for narrow windows (< 1024 pt): header, canvas stage with
 * floating trays and bottom dock (or pull-up ToolsDock at rest), and Layers as
 * a bottom sheet (< 900 pt) or right sidebar overlay (900–1023 pt).
 */
export function PhoneEditorLayout({
	onBack,
	headerActions,
	onShortcuts,
	stageRef,
	canvasProps,
	canvasInset,
	trayInset,
	keyboardOverlap,
	rightInset,
	stageNotices,
	activeTool,
	modeState,
	tool,
	draftOpen,
	typing,
	idleUnselected,
	layersBeside,
	layersOpen,
	onToggleLayers,
	layerList,
	toolsOpen,
	onToolsOpenChange,
	onToolsRise,
	activeChromePanel,
	panelContext,
	modeActions,
	selectionAction,
	selectionActions,
	dockToolEntries,
	toolSections,
	busy,
	hasImage,
	startTool,
}: SharedEditorLayoutProps & {
	trayInset: number;
	keyboardOverlap: number;
	rightInset: number;
	modeState: EditorModeState;
	idleUnselected: boolean;
	layersBeside: boolean;
	layersOpen: boolean;
	onToggleLayers: () => void;
	toolsOpen: boolean;
	onToolsOpenChange: (open: boolean) => void;
	onToolsRise: (rise: number) => void;
	selectionAction: LayerAction | undefined;
	dockToolEntries: readonly ToolEntry[];
}) {
	const dockTools = (
		<ToolsPanel
			tools={dockToolEntries}
			busy={busy}
			hasImage={hasImage}
			startTool={startTool}
		/>
	);

	return (
		<>
			<ScreenHeader
				backLabel="Back to projects"
				onBack={onBack}
				action={
					<HeaderActions
						{...headerActions}
						layers={
							!tool || layersBeside
								? { open: layersOpen, onToggle: onToggleLayers }
								: undefined
						}
						onShortcuts={onShortcuts}
					/>
				}
			/>
			<CanvasStage ref={stageRef} toBottom>
				<EditorCanvas
					{...canvasProps}
					trayInset={trayInset}
					selectionBar={selectionActions}
					behindPanel={layersOpen || toolsOpen}
				/>
				{activeTool?.id === "crop" && (
					<CropStage controller={activeTool.controller} inset={canvasInset} />
				)}
				<ToolTrays
					activeTool={activeTool}
					modeState={modeState}
					activeChromePanel={activeChromePanel}
				/>
				<StageNotices {...stageNotices} saveErrorRightInset={rightInset} />
				{layersBeside && (
					<LayersPanel
						{...layerList}
						layout="sidebar"
						open={layersOpen}
						inert={draftOpen}
					/>
				)}

				{/* Rendered after ToolTrays so taps on the dock reach it rather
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
					keepFocus={typing}
				>
					<DockContent
						context={panelContext}
						activeChromePanel={activeChromePanel}
						idle={toolSections.length === 0 && dockTools}
					/>
				</Dock>
				{toolsOpen && (
					<Pressable
						style={StyleSheet.absoluteFill}
						onPress={() => onToolsOpenChange(false)}
						accessible={false}
					/>
				)}
				{idleUnselected && toolSections.length > 0 && (
					<ToolsDock
						open={toolsOpen}
						onOpenChange={onToolsOpenChange}
						onRise={onToolsRise}
						rightInset={rightInset}
						sections={
							<ToolSections
								sections={toolSections}
								busy={busy}
								hasImage={hasImage}
								onPick={(id) => {
									onToolsOpenChange(false);
									startTool[id]?.();
								}}
							/>
						}
					>
						{dockTools}
					</ToolsDock>
				)}
			</CanvasStage>
			{!layersBeside && (
				<LayersPanel
					{...layerList}
					layout="sheet"
					open={layersOpen}
					inert={draftOpen}
				/>
			)}
		</>
	);
}
