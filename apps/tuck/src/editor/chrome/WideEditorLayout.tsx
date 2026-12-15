import type { RefObject } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { CanvasStage } from "@/ui/controls/CanvasStage";
import { EditorCanvas } from "../canvas/EditorCanvas";
import type { LiveTransform } from "../canvas/selection/liveTransform";
import type { EditorRename } from "../editorHost";
import type { Layer } from "../layers/layer";
import type { ToolEntry } from "../shell/toolList";
import type { ToolControllers } from "../tools/defineTool";
import { EditorInspector } from "./EditorInspector";
import { EditorRail } from "./EditorRail";
import type { SharedEditorLayoutProps } from "./editorLayoutProps";
import { HeaderActions } from "./HeaderActions";
import { OptionsBar } from "./OptionsBar";
import { ContextBarContent, ToolPanel, ToolStage } from "./PanelViews";
import { PropertiesPanel } from "./PropertiesPanel";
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
	openTool,
	tool,
	draftOpen,
	typing,
	panel,
	panels,
	modeActions,
	selectionActions,
	toolEntries,
	toolSections,
	toolGroups,
	sheetAnchors,
	busy,
	hasImage,
	startTool,
	putDownTool,
	selectedLayers,
	live,
	controllers,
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
	toolGroups?: readonly string[];
	sheetAnchors: Readonly<Record<string, RefObject<ViewInstance | null>>>;
	putDownTool: () => void;
	selectedLayers: readonly Layer[];
	live: LiveTransform;
	controllers: ToolControllers;
}) {
	const hasToolPanel = Boolean(openTool?.definition.views.Panel);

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
				{panel !== "idle" && modeActions && (
					<ContextBarContent
						context={panels}
						panel={panel}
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
					sheetAnchors={sheetAnchors}
					groups={toolGroups}
				/>
				<CanvasStage ref={stageRef} toBottom frameless>
					<EditorCanvas
						{...canvasProps}
						rulers={rulersShown}
						onToggleRulers={onToggleRulers}
					/>
					{openTool?.definition.views.Stage && (
						<ToolStage tool={openTool} inset={canvasInset} />
					)}
					<StageNotices {...stageNotices} />
				</CanvasStage>
				<EditorInspector
					top={
						hasToolPanel && openTool ? (
							<ToolPanel tool={openTool} />
						) : (
							<PropertiesPanel
								layers={selectedLayers}
								live={live}
								controllers={controllers}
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
