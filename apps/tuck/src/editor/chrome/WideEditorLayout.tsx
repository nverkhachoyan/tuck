import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { type EditorMode, takesKeys, toolIn } from "../editorMode";
import { BUILT_IN_SPECS } from "../tools/toolSpecs";
import { EditorInspector } from "./EditorInspector";
import { EditorRail } from "./EditorRail";
import { EditorStage, type EditorStageContent } from "./EditorStage";
import { HeaderActions } from "./HeaderActions";
import type { layerListProps } from "./layersPanel/LayersPanel";
import { OptionsBar } from "./OptionsBar";
import { ContextBarContent, type PanelContext, ToolPanel } from "./PanelViews";
import { PropertiesPanel } from "./PropertiesPanel";
import type { EditorLayout } from "./useEditorLayout";
import { WideEditorHeader } from "./WideEditorHeader";

/**
 * Editor layout for wide windows (≥ 1024 pt): header with mark menu and
 * document title, persistent options bar, and a 3-column body with left tool
 * rail, frameless canvas stage with optional rulers, and right inspector.
 */
export function WideEditorLayout({
	layout,
	mode,
	header,
	headerActions,
	stage,
	panel,
	selectionActions,
	rail,
	properties,
	layerList,
}: {
	layout: EditorLayout;
	mode: EditorMode;
	header: Omit<ComponentProps<typeof WideEditorHeader>, "children">;
	headerActions: Omit<ComponentProps<typeof HeaderActions>, "compact">;
	stage: EditorStageContent;
	panel: PanelContext;
	selectionActions: ReactNode;
	rail: Omit<ComponentProps<typeof EditorRail>, "tool">;
	properties: ComponentProps<typeof PropertiesPanel>;
	layerList: ReturnType<typeof layerListProps>;
}) {
	const tool = toolIn(mode);
	const draftOpen = takesKeys(mode);
	// From the spec, so Properties doesn't show before the tool publishes.
	const hasToolPanel =
		tool !== null && BUILT_IN_SPECS[tool].rightPanel === true;

	return (
		<>
			<WideEditorHeader {...header}>
				<HeaderActions {...headerActions} compact />
			</WideEditorHeader>
			<OptionsBar>
				<ContextBarContent
					context={panel}
					keepFocus={tool === "text"}
					after={selectionActions}
				/>
			</OptionsBar>
			<View style={styles.body}>
				<EditorRail {...rail} tool={tool} />
				<EditorStage
					layout={layout}
					activeTool={panel.activeTool}
					content={stage}
					frameless
				/>
				<EditorInspector
					top={
						hasToolPanel ? (
							<ToolPanel activeTool={panel.activeTool} />
						) : (
							<PropertiesPanel {...properties} />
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
