import {
	type ComponentProps,
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
} from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Surface } from "@/ui/controls/Surface";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Popover } from "@/ui/overlays/Popover";
import { colors } from "@/ui/theme";
import { type EditorModeState, openTray } from "../editorMode";
import { ContextBar } from "../shell/ContextBar";
import { LayerActionsPanel, LayerBar } from "../shell/LayerActionsPanel";
import type { ModeActionProps } from "../shell/modeActions";
import type { OpenTool, ToolControllers } from "../tools/defineTool";
import { CARD_HEIGHT, PANEL_GAP, PANEL_RADIUS, SIDE_CARD_WIDTH } from "./Dock";
import type { DockPanel } from "./editorChrome";

// The widest a tool's card gets, as wide as a tray.
const CARD_MAX_WIDTH = 520;

/**
 * What the panels read besides the editor's context (see
 * `editorContext.ts`): the tools' controllers, which their definitions'
 * views are given, and what a selected layer shows.
 */
export type PanelContext = {
	controllers: ToolControllers;
	layerActions: ComponentProps<typeof LayerActionsPanel> | undefined;
};

/**
 * The selected layer's actions, the one panel that isn't a tool's. Each
 * field renders elements and calls no hooks. `modeChrome` picks `"layer"`
 * only with a selected layer, so its checks below never fail.
 */
const LAYER_PANEL: {
	dock: (context: PanelContext) => ReactNode;
	bar: (context: PanelContext) => ReactNode;
} = {
	dock: ({ layerActions }) =>
		layerActions && <LayerActionsPanel {...layerActions} />,
	bar: ({ layerActions }) => layerActions && <LayerBar {...layerActions} />,
};

/** `tool`'s view in `slot`, given its controller, or null without one. */
function toolView(
	{ definition, controller }: OpenTool,
	slot: "Dock" | "Bar" | "Tray" | "Results" | "Stage" | "Controls" | "Sheet",
) {
	const View = definition.views[slot];
	return View ? <View controller={controller} /> : null;
}

/** The open tool `panel` is, or undefined for the editor's own panels. */
function openToolIn(
	panel: DockPanel,
	controllers: ToolControllers,
): OpenTool | undefined {
	return controllers[panel] as OpenTool | undefined;
}

/**
 * What opens over the canvas, above the dock: the tool's tray, or the
 * results of the tool whose panel shows.
 */
export function ToolTrays({
	context,
	modeState,
	panel,
}: {
	context: PanelContext;
	modeState: EditorModeState;
	panel: DockPanel;
}) {
	const { controllers } = context;
	const { mode, eyedropper } = modeState;
	const tray = openTray(mode);
	const open = openToolIn(panel, controllers);
	return (
		<>
			{tray && toolView(controllers[tray], "Tray")}
			{!tray && !eyedropper && open && toolView(open, "Results")}
		</>
	);
}

/**
 * The open tool's `Stage`, opaque over the canvas and clear of what covers
 * it (`inset`: the dock, the rail, the inspector), with its `Controls`
 * under it.
 */
export function ToolStage({
	tool,
	inset,
}: {
	tool: OpenTool;
	inset: { left: number; right: number; bottom: number };
}) {
	return (
		<View
			style={[
				styles.stage,
				{
					paddingLeft: inset.left,
					paddingRight: inset.right,
					paddingBottom: inset.bottom,
				},
			]}
		>
			<View style={styles.canvas}>{toolView(tool, "Stage")}</View>
			{toolView(tool, "Controls")}
		</View>
	);
}

/**
 * A tool's `Sheet` while it's `open`: in a popover beside its rail button
 * (`anchor`) on a wide window, or else in a bottom sheet over a scrim, which
 * stays mounted while closed so the sheet can animate out. A tap outside,
 * a swipe down, or Escape calls `onClose`. Once it has gone, the tool's
 * `sheetDismissed` runs.
 */
export function ToolSheet({
	tool,
	open,
	anchor,
	onClose,
}: {
	tool: OpenTool;
	open: boolean;
	anchor: RefObject<ViewInstance | null> | undefined;
	onClose: () => void;
}) {
	const { definition, controller } = tool;
	const title = definition.sheetTitle ?? definition.spec.label;
	// Stable, so the sheet's swipe isn't rebuilt on every render.
	const latestClose = useRef(onClose);
	latestClose.current = onClose;
	const close = useCallback(() => latestClose.current(), []);
	const dismissed = () => definition.sheetDismissed?.(controller);

	// A phone's sheet needs nothing to finish closing first.
	const wasOpen = useRef(open);
	const onDismiss = useRef(dismissed);
	onDismiss.current = dismissed;
	useEffect(() => {
		if (wasOpen.current && !open && !anchor) onDismiss.current();
		wasOpen.current = open;
	}, [open, anchor]);

	if (anchor) {
		return (
			<Popover
				anchor={anchor}
				label={title}
				open={open}
				placement="beside"
				onClose={close}
				onDismiss={dismissed}
			>
				{toolView(tool, "Sheet")}
			</Popover>
		);
	}
	return (
		<View style={styles.sheetArea}>
			{open && (
				<Animated.View
					entering={FadeIn.duration(200)}
					exiting={FadeOut.duration(150)}
					style={StyleSheet.absoluteFill}
				>
					{/* Behind the sheet, not around it: on web, a click on the
					    sheet would bubble up to it and close the sheet. */}
					<Pressable
						style={[StyleSheet.absoluteFill, styles.scrim]}
						onPress={close}
						accessibilityLabel="Close"
					/>
				</Animated.View>
			)}
			<View style={styles.sheetColumn}>
				{open && (
					<BottomSheet title={title} closeLabel="Close" onClose={close}>
						{toolView(tool, "Sheet")}
					</BottomSheet>
				)}
			</View>
		</View>
	);
}

/**
 * The open tool's `Card` on a wide window, centered between `inset.left` and
 * `inset.right` along the canvas's bottom, or `SIDE_CARD_WIDTH` wide from
 * `left` beside a tall photo (`cardBeside`). Uses `CARD_HEIGHT` as a minimum
 * height to match the space reserved by `useEditorLayout`.
 */
export function ToolCard({
	tool,
	inset,
	left,
}: {
	tool: OpenTool;
	inset: { left: number; right: number };
	left: number | null;
}) {
	const { definition, controller } = tool;
	const { bottom } = useSafeAreaInsets();
	const Card = definition.views.Card;
	if (!Card) return null;
	return (
		<View
			style={[
				styles.cardArea,
				{
					bottom: bottom + PANEL_GAP,
					paddingLeft: left ?? inset.left,
					paddingRight: left === null ? inset.right : 0,
				},
				left !== null && styles.cardAreaBeside,
			]}
		>
			<Animated.View
				entering={FadeIn.duration(160)}
				exiting={FadeOut.duration(100)}
				style={left === null ? styles.cardColumn : styles.cardColumnBeside}
			>
				<Surface style={styles.card} contentStyle={styles.cardContent}>
					<Card controller={controller} />
				</Surface>
			</Animated.View>
		</View>
	);
}

/**
 * What the wide editor's header holds instead of the project's title: the
 * open tool's options, or a selected layer's style or tools, then `after`.
 * Phones have no bar;
 * the dock shows the same tools. With nothing in context, the header keeps
 * the title. One `ContextBar` stays mounted as the panel changes, keeping
 * its scroll and fades. While `keepFocus`, a press in it keeps the focus
 * of the input taking the keyboard.
 */
export function ContextBarContent({
	context,
	panel,
	chrome,
	keepFocus,
	after,
}: {
	context: PanelContext;
	panel: DockPanel;
	// The bar's title, Cancel, and Done, which `modeChrome` chose.
	chrome: { title: string } & ModeActionProps;
	keepFocus: boolean;
	// The selected layer's shared actions, after the panel's.
	after?: ReactNode;
}) {
	if (panel === "idle") return null;
	const open = openToolIn(panel, context.controllers);
	return (
		<ContextBar {...chrome} keepFocus={keepFocus} after={after}>
			{open ? toolView(open, "Bar") : LAYER_PANEL.bar(context)}
		</ContextBar>
	);
}

/**
 * What the dock holds: the panel of the open tool or of the tool styling
 * the selection, the selected layer's actions, or else `idle`.
 */
export function DockContent({
	context,
	panel,
	idle,
}: {
	context: PanelContext;
	panel: DockPanel;
	idle: ReactNode;
}) {
	if (panel === "idle") return idle;
	const open = openToolIn(panel, context.controllers);
	return open ? toolView(open, "Dock") : LAYER_PANEL.dock(context);
}

const styles = StyleSheet.create({
	stage: {
		...StyleSheet.absoluteFill,
		backgroundColor: colors.canvasWell,
	},
	canvas: {
		flex: 1,
	},
	cardArea: {
		position: "absolute",
		left: 0,
		right: 0,
		alignItems: "center",
		pointerEvents: "box-none",
	},
	cardAreaBeside: {
		alignItems: "flex-start",
	},
	cardColumn: {
		width: "100%",
		maxWidth: CARD_MAX_WIDTH,
	},
	cardColumnBeside: {
		width: SIDE_CARD_WIDTH,
	},
	card: {
		borderRadius: PANEL_RADIUS,
	},
	cardContent: {
		minHeight: CARD_HEIGHT,
		justifyContent: "center",
	},
	// Over the whole screen, dock and all.
	sheetArea: {
		...StyleSheet.absoluteFill,
		justifyContent: "flex-end",
		alignItems: "center",
		pointerEvents: "box-none",
	},
	scrim: {
		backgroundColor: colors.sheetScrim,
	},
	// A phone's width, and no wider on a large screen.
	sheetColumn: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "75%",
		pointerEvents: "box-none",
	},
});
