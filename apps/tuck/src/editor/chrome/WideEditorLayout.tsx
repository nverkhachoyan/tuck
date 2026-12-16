import type { RefObject } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { CanvasStage } from "@/ui/controls/CanvasStage";
import { EditorCanvas } from "../canvas/EditorCanvas";
import type { LiveTransform } from "../canvas/selection/liveTransform";
import type { EditorRename } from "../editorHost";
import type { Layer } from "../layers/layer";
import type { ToolEntry } from "../shell/toolList";
import { toolHasRightPanel } from "../tools/activeTool";
import { BUILT_IN_TOOL_GROUPS } from "../tools/builtInSpecs";
import { EditorInspector } from "./EditorInspector";
import { EditorRail } from "./EditorRail";
import type { SharedEditorLayoutProps } from "./editorLayoutProps";
import { HeaderActions } from "./HeaderActions";
import { OptionsBar } from "./OptionsBar";
import { ContextBarContent, CropStage, ToolPanel } from "./PanelViews";
import {
	PropertiesPanel,
	type PropertiesPanelCallbacks,
} from "./PropertiesPanel";
import { StageNotices } from "./StageNotices";
import { WideEditorHeader } from "./WideEditorHeader";

/**
 * Editor layout for wide windows (≥ 1024 pt): header with mark menu and
 * document title, persistent options bar, and a 3-column body with left tool
 * rail, frameless canvas stage with optional rulers, and right inspector.
 */
export function WideEditorLayout({
	title,
	saved,
	rename,
	onBack,
	onNewProject,
	onShortcuts,
	onSettings,
	headerActions,
	rulersShown,
	onToggleRulers,
	stageRef,
	canvasProps,
	canvasInset,
	stageNotices,
	activeTool,
	tool,
	draftOpen,
	typing,
	activeChromePanel,
	panelContext,
	modeActions,
	selectionActions,
	toolEntries,
	toolSections,
	stickerAnchor,
	busy,
	hasImage,
	startTool,
	putDownTool,
	selectedLayers,
	live,
	propertiesCallbacks,
	layerList,
}: SharedEditorLayoutProps & {
	title: string;
	saved: boolean;
	rename?: EditorRename;
	onNewProject?: () => void;
	onSettings?: () => void;
	rulersShown: boolean;
	onToggleRulers: () => void;
	toolEntries: readonly ToolEntry[];
	stickerAnchor: RefObject<ViewInstance | null>;
	putDownTool: () => void;
	selectedLayers: readonly Layer[];
	live: LiveTransform;
	propertiesCallbacks: PropertiesPanelCallbacks;
}) {
	const hasToolPanel = toolHasRightPanel(tool);

	return (
		<>
			<WideEditorHeader
				title={title}
				saved={saved}
				rename={rename}
				onBack={onBack}
				onNewProject={onNewProject}
				onShortcuts={onShortcuts}
				onSettings={onSettings}
				rulers={{ shown: rulersShown, toggle: onToggleRulers }}
			>
				<HeaderActions {...headerActions} compact />
			</WideEditorHeader>
			<OptionsBar>
				{activeChromePanel !== "idle" && modeActions && (
					<ContextBarContent
						context={panelContext}
						activeChromePanel={activeChromePanel}
						chrome={modeActions}
						keepFocus={typing}
						after={selectionActions}
					/>
				)}
			</OptionsBar>
			<View style={styles.body}>
				<EditorRail
					tools={toolEntries}
					sections={toolSections}
					chosen={tool}
					busy={busy}
					hasImage={hasImage}
					startTool={startTool}
					tool={tool}
					putDownTool={putDownTool}
					sheetAnchors={{ sticker: stickerAnchor }}
					groups={BUILT_IN_TOOL_GROUPS}
				/>
				<CanvasStage ref={stageRef} toBottom frameless>
					<EditorCanvas
						{...canvasProps}
						rulers={rulersShown}
						onToggleRulers={onToggleRulers}
					/>
					{activeTool?.id === "crop" && (
						<CropStage controller={activeTool.controller} inset={canvasInset} />
					)}
					<StageNotices {...stageNotices} />
				</CanvasStage>
				<EditorInspector
					top={
						hasToolPanel ? (
							<ToolPanel activeTool={activeTool} />
						) : (
							<PropertiesPanel
								layers={selectedLayers}
								live={live}
								callbacks={propertiesCallbacks}
							/>
						)
					}
					layerList={layerList}
					topInert={draftOpen && !hasToolPanel}
					layersInert={draftOpen}
				/>
			</View>
		</>
	);
}

const styles = StyleSheet.create({
	body: {
		flex: 1,
		flexDirection: "row",
	},
});
