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
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Popover } from "@/ui/overlays/Popover";
import { colors } from "@/ui/theme";
import { type EditorModeState, openTray } from "../editorMode";
import type { Layer } from "../layers/layer";
import { ContextBar } from "../shell/ContextBar";
import {
	type LayerAction,
	LayerActionsPanel,
	LayerBar,
} from "../shell/LayerActionsPanel";
import type { ModeActionProps } from "../shell/modeActions";
import type { OpenTool, ToolControllers } from "../tools/defineTool";
import { PanelSection } from "./Dock";
import type { ActivePanel } from "./editorChrome";
import { InertArea } from "./InertArea";

export type PanelContext = {
	controllers: ToolControllers;
	layerActions: ComponentProps<typeof LayerActionsPanel> | undefined;
	selectionAction: LayerAction | undefined;
};

// These are called as functions, so they can't use hooks. `phoneChrome` /
// `wideChrome` pick `"layer"` only with something selected; several layers
// have no `layerActions`.
const LAYER_PANEL: {
	dock: (context: PanelContext) => ReactNode;
	bar: (context: PanelContext) => ReactNode;
} = {
	dock: ({ layerActions }) =>
		layerActions && <LayerActionsPanel {...layerActions} />,
	bar: ({ layerActions, selectionAction }) =>
		(layerActions?.tools.length || selectionAction) && (
			<LayerBar {...layerActions} action={selectionAction} />
		),
};

function toolView(
	{ definition, controller }: OpenTool,
	slot: "Dock" | "Bar" | "Tray" | "Results" | "Stage" | "Controls" | "Sheet",
) {
	const View = definition.views[slot];
	return View ? <View controller={controller} /> : null;
}

function openToolIn(
	panel: ActivePanel,
	controllers: ToolControllers,
): OpenTool | undefined {
	return controllers[panel] as OpenTool | undefined;
}

export function ToolTrays({
	context,
	modeState,
	panel,
}: {
	context: PanelContext;
	modeState: EditorModeState;
	panel: ActivePanel;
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

// Stays mounted while closed so the bottom sheet can animate out, and notifies
// `sheetDismissed` once the popover or sheet has finished closing.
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
		<View style={styles.sheetArea} accessibilityViewIsModal={open}>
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

/** The open tool's `Panel`, at the top of the wide editor's right panel. */
export function ToolPanel({ tool }: { tool: OpenTool }) {
	const { definition, controller } = tool;
	const Panel = definition.views.Panel;
	if (!Panel) return null;
	return (
		<PanelSection title={definition.spec.label}>
			<Panel controller={controller} />
		</PanelSection>
	);
}

export function propertySections(controllers: ToolControllers, layer: Layer) {
	return Object.entries(controllers).flatMap(
		([id, { definition, controller }]) => {
			const { properties } = definition;
			if (!properties?.owns(layer)) return [];
			const { title, View: Section, reset } = properties;
			return [
				<PanelSection
					key={`${id} ${layer.id}`}
					title={title}
					onReset={reset?.(controller)}
				>
					{/* Photos are adjusted and cut while locked, as the base one starts. */}
					<InertArea inert={layer.locked && layer.type !== "image"}>
						<Section controller={controller} />
					</InertArea>
				</PanelSection>,
			];
		},
	);
}

// Keeps one `ContextBar` mounted across panel changes so scroll and fade state
// are preserved.
export function ContextBarContent({
	context,
	panel,
	chrome,
	keepFocus,
	after,
}: {
	context: PanelContext;
	panel: ActivePanel;
	chrome: { title: string } & ModeActionProps;
	keepFocus: boolean;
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

export function DockContent({
	context,
	panel,
	idle,
}: {
	context: PanelContext;
	panel: ActivePanel;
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
	sheetArea: {
		...StyleSheet.absoluteFill,
		justifyContent: "flex-end",
		alignItems: "center",
		pointerEvents: "box-none",
	},
	scrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "75%",
		pointerEvents: "box-none",
	},
});
