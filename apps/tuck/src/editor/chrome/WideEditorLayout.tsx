import { type ComponentProps, type ReactNode, useRef } from "react";
import {
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import Animated, {
	Easing,
	FadeInRight,
	FadeOutRight,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Surface } from "@/ui/controls/Surface";
import { colors, OPTIONS_BAR_HEIGHT, radii, space } from "@/ui/theme";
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
import {
	type EditorLayout,
	FLOATING_INSPECTOR_MARGIN,
	INSPECTOR_WIDTH,
} from "./useEditorLayout";
import { WideEditorHeader } from "./WideEditorHeader";

// Two rows and the heading, however tall Properties is. Shrinks while the soft
// keyboard is up so Properties keeps enough room to show the focused field.
const LAYERS_MIN_HEIGHT = 200;
const LAYERS_KEYBOARD_MIN_HEIGHT = 110;

// `webTransition`'s curve for arriving, and its mirror for leaving.
const DECELERATE = Easing.bezier(0.2, 0, 0, 1);
const ACCELERATE = Easing.bezier(0.3, 0, 1, 1);
const INSPECTOR_IN = FadeInRight.duration(200).easing(DECELERATE);
const INSPECTOR_OUT = FadeOutRight.duration(150).easing(ACCELERATE);

/**
 * Editor layout for wide windows (≥ 744 pt): header with mark menu, document
 * title and dimensions pill, collapsible options bar, left tool rail, frameless
 * canvas stage with optional rulers, and right inspector (docked ≥ 1024 pt,
 * slide-over floating card at 744–1023 pt). Toggling Zen or the inspector keeps
 * `EditorStage` at a fixed child index so `EditorCanvas` never remounts.
 */
export function WideEditorLayout({
	layout,
	mode,
	zen,
	inspectorOpen,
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
	zen: boolean;
	inspectorOpen: boolean;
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
	const { inspectorDocked, keyboardOverlap } = layout;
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
	const showDockedInspector = !zen && inspectorDocked && inspectorOpen;
	const showFloatingInspector = !zen && !inspectorDocked && inspectorOpen;
	const inspectorBottomInset = Math.max(bottom, keyboardOverlap);

	const inspectorContent = (
		<>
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
		</>
	);

	return (
		<>
			<WideEditorHeader {...header}>
				<HeaderActions {...headerActions} compact />
			</WideEditorHeader>
			{/* Mounted with nothing in it when not in Zen, so the canvas below holds
			    still as tools open and close. */}
			{!zen && (
				<View style={styles.optionsBar}>
					<ContextBarContent
						context={panel}
						keepFocus={tool === "text"}
						after={selectionActions}
					/>
				</View>
			)}
			<View style={styles.body}>
				{!zen && <EditorRail {...rail} tool={tool} />}
				<EditorStage
					layout={layout}
					activeTool={panel.activeTool}
					content={stage}
					frameless
				>
					{/* Plain outer wrapper because Reanimated's inline styles drop
					    `box-none` on web; stays mounted so exit animations finish. */}
					<View
						pointerEvents="box-none"
						style={[
							styles.floatingArea,
							{ bottom: inspectorBottomInset + FLOATING_INSPECTOR_MARGIN },
						]}
					>
						{showFloatingInspector && (
							<Animated.View
								entering={INSPECTOR_IN}
								exiting={INSPECTOR_OUT}
								style={styles.floatingFrame}
							>
								<Surface
									style={styles.floatingCard}
									contentStyle={styles.floatingCardContent}
								>
									{inspectorContent}
								</Surface>
							</Animated.View>
						)}
					</View>
				</EditorStage>
				{showDockedInspector && (
					<View
						style={[styles.inspector, { paddingBottom: inspectorBottomInset }]}
					>
						{inspectorContent}
					</View>
				)}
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
	floatingArea: {
		position: "absolute",
		top: FLOATING_INSPECTOR_MARGIN,
		right: FLOATING_INSPECTOR_MARGIN,
		width: INSPECTOR_WIDTH,
		pointerEvents: "box-none",
	},
	floatingFrame: {
		flex: 1,
	},
	floatingCard: {
		flex: 1,
		borderRadius: radii.medium,
	},
	floatingCardContent: {
		flex: 1,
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
