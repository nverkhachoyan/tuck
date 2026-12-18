import { type ComponentProps, type ReactNode, useRef } from "react";
import {
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, OPTIONS_BAR_HEIGHT, space } from "@/ui/theme";
import { useScrollFocusedIntoView } from "@/ui/useKeyboardOverlap";
import { type EditorMode, takesKeys, toolIn } from "../editorMode";
import { BUILT_IN_SPECS } from "../tools/toolSpecs";
import { EditorRail } from "./EditorRail";
import { EditorStage, type EditorStageContent } from "./EditorStage";
import { HeaderActions } from "./HeaderActions";
import { InertArea } from "./InertArea";
import { LayersPanel, type layerListProps } from "./layersPanel/LayersPanel";
import { ContextBarContent, type PanelContext, ToolPanel } from "./PanelViews";
import { PropertiesPanel } from "./PropertiesPanel";
import { type EditorLayout, INSPECTOR_WIDTH } from "./useEditorLayout";
import { WideEditorHeader } from "./WideEditorHeader";

// Two rows and the heading, however tall Properties is. Shrinks while the soft
// keyboard is up so Properties keeps enough room to show the focused field.
const LAYERS_MIN_HEIGHT = 200;
const LAYERS_KEYBOARD_MIN_HEIGHT = 110;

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
	const { bottom } = useSafeAreaInsets();
	const { keyboardOverlap } = layout;
	const inspectorScrollRef = useRef<ScrollViewInstance>(null);
	const inspectorContentRef = useRef<ViewInstance>(null);
	const inspectorScroll = useScrollFocusedIntoView(
		inspectorScrollRef,
		inspectorContentRef,
		keyboardOverlap,
	);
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
			{/* Mounted with nothing in it too, so the canvas below holds still as
			    tools open and close. */}
			<View style={styles.optionsBar}>
				<ContextBarContent
					context={panel}
					keepFocus={tool === "text"}
					after={selectionActions}
				/>
			</View>
			<View style={styles.body}>
				<EditorRail {...rail} tool={tool} />
				<EditorStage
					layout={layout}
					activeTool={panel.activeTool}
					content={stage}
					frameless
				/>
				<View
					style={[
						styles.inspector,
						{ paddingBottom: Math.max(bottom, keyboardOverlap) },
					]}
				>
					<ScrollView
						ref={inspectorScrollRef}
						style={styles.inspectorTop}
						keyboardShouldPersistTaps="handled"
						onScroll={inspectorScroll.onScroll}
						scrollEventThrottle={16}
						onLayout={inspectorScroll.onLayout}
					>
						<View ref={inspectorContentRef}>
							<InertArea inert={draftOpen && !hasToolPanel}>
								{hasToolPanel ? (
									<ToolPanel activeTool={panel.activeTool} />
								) : (
									<PropertiesPanel {...properties} />
								)}
							</InertArea>
						</View>
					</ScrollView>
					<View
						style={[
							styles.inspectorLayers,
							keyboardOverlap > 0 && styles.inspectorLayersCompact,
						]}
					>
						<InertArea inert={draftOpen} style={styles.layers}>
							<LayersPanel {...layerList} layout="inspector" open />
						</InertArea>
					</View>
				</View>
			</View>
		</>
	);
}

const styles = StyleSheet.create({
	optionsBar: {
		height: OPTIONS_BAR_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: space.md,
		backgroundColor: colors.chrome2,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	body: {
		flex: 1,
		flexDirection: "row",
	},
	inspector: {
		width: INSPECTOR_WIDTH,
		backgroundColor: colors.background,
		borderLeftWidth: StyleSheet.hairlineWidth,
		borderLeftColor: colors.border,
	},
	inspectorTop: {
		flexGrow: 0,
		flexShrink: 1,
	},
	inspectorLayers: {
		flexGrow: 1,
		flexShrink: 0,
		flexBasis: LAYERS_MIN_HEIGHT,
		// Over the last section's own seam, so one shows however far it's scrolled.
		marginTop: -StyleSheet.hairlineWidth,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
	},
	inspectorLayersCompact: {
		flexBasis: LAYERS_KEYBOARD_MIN_HEIGHT,
	},
	layers: {
		flex: 1,
	},
});
