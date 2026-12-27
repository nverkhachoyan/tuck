import {
	type ComponentProps,
	type ReactNode,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
	Easing,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { Surface } from "@/ui/controls/Surface";
import { interaction } from "@/ui/interaction";
import { FadePresence } from "@/ui/overlays/FadePresence";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	numerals,
	OPTIONS_BAR_HEIGHT,
	radii,
	space,
	thumbShadow,
	typography,
	webTransition,
} from "@/ui/theme";
import {
	useKeyboardOverlap,
	useScrollFocusedIntoView,
} from "@/ui/useKeyboardOverlap";
import { type EditorMode, takesKeys, toolIn } from "../editorMode";
import { BUILT_IN_SPECS } from "../tools/toolSpecs";
import { EditorRail } from "./EditorRail";
import { EditorStage, type EditorStageContent } from "./EditorStage";
import { HeaderActions } from "./HeaderActions";
import { InertArea } from "./InertArea";
import {
	clampInspectorSplitRatio,
	type InspectorTab,
	inspectorSplitHeights,
} from "./inspectorLayout";
import { LayersPanel, type layerListProps } from "./layersPanel/LayersPanel";
import { ContextBarContent, type PanelContext, ToolPanel } from "./PanelViews";
import { PropertiesPanel } from "./PropertiesPanel";
import {
	type EditorLayout,
	FLOATING_INSPECTOR_MARGIN,
	INSPECTOR_WIDTH,
} from "./useEditorLayout";
import { WideEditorHeader } from "./WideEditorHeader";
import { WideStatusBar } from "./WideStatusBar";

const SPLITTER_HEIGHT = compactControls ? 10 : 14;

const splitterCursor =
	Platform.OS === "web"
		? ({ cursor: "row-resize" } as unknown as ViewStyle)
		: null;

const oneLineTab =
	Platform.OS === "web"
		? undefined
		: ({
				adjustsFontSizeToFit: true,
				minimumFontScale: 0.85,
			} as const);

// `webTransition`'s curve for arriving, and its mirror for leaving.
const DECELERATE = Easing.bezier(0.2, 0, 0, 1);
const ACCELERATE = Easing.bezier(0.3, 0, 1, 1);
const INSPECTOR_ENTER_MS = 200;
const INSPECTOR_EXIT_MS = 150;
const FLOATING_INSPECTOR_SLIDE = 25;

const INSPECTOR_TABS: readonly { id: InspectorTab; label: string }[] = [
	{ id: "split", label: "Split" },
	{ id: "props", label: "Props" },
	{ id: "layers", label: "Layers" },
];

/**
 * Editor layout for wide windows (≥ 744 pt): header with mark menu, document
 * title and dimensions pill, collapsible options bar, left tool rail, frameless
 * canvas stage with optional rulers, and right inspector (`Split | Props |
 * Layers (N)` tabs, docked ≥ 1024 pt or slide-over floating card 744–1023 pt).
 * Toggling Zen or the inspector keeps `EditorStage` at a fixed child index so
 * `EditorCanvas` never remounts.
 */
export function WideEditorLayout({
	layout,
	mode,
	zen,
	inspectorOpen,
	inspectorTab,
	onSelectInspectorTab,
	inspectorSplitRatio,
	onChangeInspectorSplitRatio,
	header,
	headerActions,
	stage,
	statusBar,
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
	inspectorTab: InspectorTab;
	onSelectInspectorTab: (tab: InspectorTab) => void;
	inspectorSplitRatio: number;
	onChangeInspectorSplitRatio: (ratio: number) => void;
	header: Omit<ComponentProps<typeof WideEditorHeader>, "children">;
	headerActions: Omit<ComponentProps<typeof HeaderActions>, "compact">;
	stage: EditorStageContent;
	statusBar: Omit<ComponentProps<typeof WideStatusBar>, "zoomDisabled">;
	panel: PanelContext;
	selectionActions: ReactNode;
	rail: Omit<ComponentProps<typeof EditorRail>, "tool">;
	properties: ComponentProps<typeof PropertiesPanel>;
	layerList: ReturnType<typeof layerListProps>;
}) {
	const { bottom } = useSafeAreaInsets();
	const { inspectorDocked } = layout;
	// Docked, it reaches past the stage to the bottom of the window.
	const bodyRef = useRef<ViewInstance>(null);
	const bodyKeyboardOverlap = useKeyboardOverlap(bodyRef, inspectorDocked);
	const keyboardOverlap = inspectorDocked
		? bodyKeyboardOverlap
		: layout.keyboardOverlap;
	const inspectorScrollRef = useRef<ScrollViewInstance>(null);
	const inspectorContentRef = useRef<ViewInstance>(null);
	const inspectorScroll = useScrollFocusedIntoView(
		inspectorScrollRef,
		inspectorContentRef,
		keyboardOverlap,
	);
	const [bodyHeight, setBodyHeight] = useState(0);
	const [splitterHovered, setSplitterHovered] = useState(false);
	const [splitterActive, setSplitterActive] = useState(false);

	const tool = toolIn(mode);
	const draftOpen = takesKeys(mode);
	// From the spec, so Properties doesn't show before the tool publishes.
	const hasToolPanel =
		tool !== null && BUILT_IN_SPECS[tool].rightPanel === true;
	const showDockedInspector = !zen && inspectorDocked && inspectorOpen;
	const showFloatingInspector = !zen && !inspectorDocked && inspectorOpen;
	const inspectorBottomInset = Math.max(bottom, keyboardOverlap);

	const split = inspectorSplitHeights({
		bodyHeight,
		splitterHeight: SPLITTER_HEIGHT,
		ratio: inspectorSplitRatio,
		keyboardOverlap,
	});
	const dragging = useSharedValue(false);
	const startTop = useSharedValue(split.topHeight);
	const liveTop = useSharedValue(split.topHeight);
	const settledTop = useSharedValue(split.topHeight);
	const minTop = useSharedValue(split.minTop);
	const maxTop = useSharedValue(split.maxTop);
	const usableHeight = useSharedValue(split.usableHeight);

	useLayoutEffect(() => {
		minTop.value = split.minTop;
		maxTop.value = split.maxTop;
		usableHeight.value = split.usableHeight;
		settledTop.value = split.topHeight;
		if (!dragging.value) {
			liveTop.value = split.topHeight;
		}
	}, [
		split.minTop,
		split.maxTop,
		split.usableHeight,
		split.topHeight,
		minTop,
		maxTop,
		usableHeight,
		settledTop,
		liveTop,
		dragging,
	]);

	const splitterPan = usePanGesture({
		minDistance: 0,
		onActivate: () => {
			dragging.value = true;
			startTop.value = settledTop.value;
			liveTop.value = settledTop.value;
			scheduleOnRN(setSplitterActive, true);
		},
		onUpdate: (event) => {
			if (!dragging.value || event.numberOfPointers > 1) return;
			liveTop.value = Math.min(
				maxTop.value,
				Math.max(minTop.value, startTop.value + event.translationY),
			);
		},
		onFinalize: () => {
			if (!dragging.value) return;
			const finalTop = liveTop.value;
			const usable = usableHeight.value;
			const moved = Math.abs(finalTop - startTop.value) >= 1;
			settledTop.value = finalTop;
			dragging.value = false;
			scheduleOnRN(setSplitterActive, false);
			if (usable > 0 && moved) {
				scheduleOnRN(
					onChangeInspectorSplitRatio,
					clampInspectorSplitRatio(finalTop / usable),
				);
			}
		},
	});

	const animatedTopPane = useAnimatedStyle(() => ({
		height: dragging.value ? liveTop.value : settledTop.value,
	}));

	const propsScroll = (
		<ScrollView
			ref={inspectorScrollRef}
			style={styles.scrollPane}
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
	);

	const layerCount = layerList.layers.length;
	const inspectorContent = (
		<>
			<View style={styles.tabsBar}>
				<View
					style={styles.tabsTrack}
					accessibilityRole="tablist"
					accessibilityLabel="Inspector view"
				>
					{INSPECTOR_TABS.map(({ id, label }) => {
						const selected = inspectorTab === id;
						const isLayers = id === "layers";
						return (
							<Pressable
								key={id}
								hitSlop={{ top: 6, bottom: 6 }}
								onPress={() => onSelectInspectorTab(id)}
								accessibilityRole="tab"
								accessibilityLabel={
									isLayers ? `${label}, ${layerCount}` : label
								}
								accessibilityState={{ selected }}
								aria-selected={selected}
								style={(state) => {
									const { hovered, pressed } = interaction(state);
									return [
										styles.tab,
										isLayers && styles.tabLayers,
										webTransition,
										selected
											? styles.tabActive
											: [
													hovered && styles.tabHovered,
													pressed && styles.tabPressed,
												],
									];
								}}
							>
								<Text
									numberOfLines={1}
									{...oneLineTab}
									style={[styles.tabLabel, selected && styles.tabLabelActive]}
								>
									{label}
									{isLayers && (
										<Text
											style={[
												styles.tabCount,
												selected && styles.tabLabelActive,
											]}
										>
											{" "}
											({layerCount})
										</Text>
									)}
								</Text>
							</Pressable>
						);
					})}
				</View>
			</View>
			<View
				style={styles.inspectorBody}
				onLayout={(event) => {
					const next = Math.round(event.nativeEvent.layout.height);
					setBodyHeight((prev) => (prev === next ? prev : next));
				}}
			>
				{inspectorTab === "props" && propsScroll}
				{inspectorTab === "layers" && (
					<InertArea inert={draftOpen} style={styles.layers}>
						<LayersPanel
							{...layerList}
							layout="inspector"
							open
							showTitle={false}
							keyboardOverlap={keyboardOverlap}
						/>
					</InertArea>
				)}
				{inspectorTab === "split" && (
					<>
						<Animated.View
							style={[
								styles.splitTop,
								bodyHeight <= 0
									? { flex: inspectorSplitRatio, flexBasis: 0 }
									: animatedTopPane,
							]}
						>
							{propsScroll}
						</Animated.View>
						<GestureDetector gesture={splitterPan}>
							<View
								style={[
									styles.splitter,
									splitterCursor,
									webTransition,
									(splitterHovered || splitterActive) && styles.splitterActive,
								]}
								onPointerEnter={(event) => {
									if (event.nativeEvent.pointerType === "mouse") {
										setSplitterHovered(true);
									}
								}}
								onPointerLeave={() => setSplitterHovered(false)}
								accessibilityLabel="Resize properties and layers"
								accessibilityHint="Drag up or down to resize"
							>
								<View
									style={[
										styles.splitterGrip,
										(splitterHovered || splitterActive) &&
											styles.splitterGripActive,
									]}
								/>
							</View>
						</GestureDetector>
						<View
							style={[
								styles.splitBottom,
								bodyHeight <= 0 && {
									flex: 1 - inspectorSplitRatio,
									flexBasis: 0,
								},
							]}
						>
							<InertArea inert={draftOpen} style={styles.layers}>
								<LayersPanel
									{...layerList}
									layout="inspector"
									open
									keyboardOverlap={keyboardOverlap}
								/>
							</InertArea>
						</View>
					</>
				)}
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
			<View ref={bodyRef} style={styles.body}>
				{!zen && <EditorRail {...rail} tool={tool} />}
				<View style={styles.stageColumn}>
					<EditorStage
						layout={layout}
						activeTool={panel.activeTool}
						content={stage}
						frameless
					>
						{/* Plain outer wrapper because Reanimated's inline styles drop
						    `box-none`/`none` on web; unmounts immediately when docking so
						    docked and exiting inspectors never share refs. */}
						{!inspectorDocked && (
							<View
								collapsable={false}
								pointerEvents={showFloatingInspector ? "box-none" : "none"}
								style={[
									styles.floatingArea,
									{ bottom: keyboardOverlap + FLOATING_INSPECTOR_MARGIN },
								]}
							>
								<FadePresence
									open={showFloatingInspector}
									slideX={FLOATING_INSPECTOR_SLIDE}
									enterDuration={INSPECTOR_ENTER_MS}
									exitDuration={INSPECTOR_EXIT_MS}
									enterEasing={DECELERATE}
									exitEasing={ACCELERATE}
									style={styles.floatingFrame}
								>
									<Surface
										style={styles.floatingCard}
										contentStyle={styles.floatingCardContent}
									>
										{inspectorContent}
									</Surface>
								</FadePresence>
							</View>
						)}
					</EditorStage>
					{!zen && (
						<WideStatusBar
							{...statusBar}
							zoomDisabled={Boolean(panel.activeTool?.renderStage)}
						/>
					)}
				</View>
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
	stageColumn: {
		flex: 1,
		minWidth: 0,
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
	tabsBar: {
		paddingHorizontal: space.sm,
		paddingVertical: compactControls ? space.xs : 10,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	tabsTrack: {
		flexDirection: "row",
		gap: 2,
		padding: 2,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.segmentTrack,
	},
	tab: {
		flex: 1,
		minWidth: 0,
		height: compactControls ? 26 : 32,
		paddingHorizontal: 6,
		borderRadius: 6,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	tabLayers: {
		flex: 1.35,
	},
	tabActive: {
		backgroundColor: colors.segmentThumb,
		boxShadow: thumbShadow,
	},
	tabHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	tabPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	tabLabel: {
		...typography.caption,
		color: colors.textSecondary,
		textAlign: "center",
	},
	tabLabelActive: {
		fontWeight: "600",
		color: colors.textPrimary,
	},
	tabCount: {
		...typography.caption,
		...numerals,
		color: colors.textSecondary,
	},
	inspectorBody: {
		flex: 1,
		minHeight: 0,
	},
	scrollPane: {
		flex: 1,
		minHeight: 0,
	},
	splitTop: {
		minHeight: 0,
		overflow: "hidden",
	},
	splitter: {
		height: SPLITTER_HEIGHT,
		alignItems: "center",
		justifyContent: "center",
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
		userSelect: "none",
	},
	splitterActive: {
		backgroundColor: colors.hoverOverlay,
	},
	splitterGrip: {
		width: 28,
		height: 3,
		borderRadius: 1.5,
		backgroundColor: colors.borderStrong,
	},
	splitterGripActive: {
		backgroundColor: colors.textSecondary,
	},
	splitBottom: {
		flex: 1,
		minHeight: 0,
		overflow: "hidden",
	},
	layers: {
		flex: 1,
		minHeight: 0,
	},
});
