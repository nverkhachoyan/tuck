import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { colors } from "@/ui/theme";
import { assertNever } from "../document/assertNever";
import type { Size } from "../document/geometry";
import { type EditorModeState, openTray } from "../editorMode";
import type { Layer } from "../layers/layer";
import { ContextBar } from "../shell/ContextBar";
import {
	type LayerAction,
	LayerActionsPanel,
	LayerBar,
} from "../shell/LayerActionsPanel";
import type { ModeActionProps } from "../shell/modeActions";
import type { ActiveTool } from "../tools/activeTool";
import { AdjustPanel, AdjustSliders } from "../tools/adjust/AdjustPanel";
import { BUILT_IN_SPECS } from "../tools/builtInSpecs";
import { CropCanvas } from "../tools/crop/CropCanvas";
import { CropControls, CropDock } from "../tools/crop/CropDock";
import { CropPanel } from "../tools/crop/CropPanel";
import type { CropController } from "../tools/crop/useCropTool";
import { CutBar } from "../tools/cut/CutBar";
import { CutOptions, CutPanel, TapModifierPill } from "../tools/cut/CutPanel";
import { CutResults } from "../tools/cut/CutProperties";
import { FillBar, FillPanel } from "../tools/cut/FillPanel";
import {
	EraserBar,
	EraserPanel,
	EraserTray,
} from "../tools/eraser/EraserPanel";
import {
	FindBar,
	FindOptions,
	FindPanel,
	FindPanelView,
	FindTray,
} from "../tools/find/FindPanel";
import { PenBar } from "../tools/pen/PenBar";
import { PenPanel, PenTray } from "../tools/pen/PenPanel";
import {
	RedactBar,
	RedactOptions,
	RedactPanel,
	RedactStyleDock,
} from "../tools/redact/RedactPanel";
import { SelectBar, SelectPanel } from "../tools/select/SelectPanel";
import {
	ShapeBar,
	ShapePanel,
	ShapeStyleDock,
	ShapeTray,
} from "../tools/shape/ShapePanel";
import { TextDock, TextStyleDock } from "../tools/text/TextDockPanel";
import { TextToolBar } from "../tools/text/TextToolBar";
import { PanelSection } from "./Dock";
import type { ActiveChromePanel } from "./editorChrome";

export type PanelContext = {
	activeTool: ActiveTool | null;
	selectedLayer: Layer | undefined;
	documentSize: Size;
	layerActions: ComponentProps<typeof LayerActionsPanel> | undefined;
	selectionAction: LayerAction | undefined;
};

export function ToolTrays({
	activeTool,
	modeState,
	activeChromePanel,
}: {
	activeTool: ActiveTool | null;
	modeState: EditorModeState;
	activeChromePanel: ActiveChromePanel;
}) {
	const { mode, eyedropper } = modeState;
	const tray = openTray(mode);
	return (
		<>
			{tray && activeTool?.id === tray && renderTray(activeTool)}
			{!tray &&
				!eyedropper &&
				activeTool?.id === activeChromePanel &&
				renderResults(activeTool)}
		</>
	);
}

function renderTray(active: ActiveTool): ReactNode {
	switch (active.id) {
		case "pen":
			return <PenTray controller={active.controller} />;
		case "shape":
			return <ShapeTray controller={active.controller} />;
		case "eraser":
			return <EraserTray controller={active.controller} />;
		case "redact":
			return <RedactOptions controller={active.controller} />;
		case "find":
			return <FindOptions />;
		case "cut":
			return <CutOptions controller={active.controller} />;
		case "select":
		case "fill":
		case "adjust":
		case "crop":
		case "text":
			return null;
		default:
			return assertNever(active);
	}
}

function renderResults(active: ActiveTool): ReactNode {
	switch (active.id) {
		case "find":
			return <FindTray controller={active.controller} />;
		case "cut":
			return <TapModifierPill controller={active.controller} />;
		default:
			return null;
	}
}

/** Opaque canvas replacement and phone controls while Crop is open. */
export function CropStage({
	controller,
	inset,
}: {
	controller: CropController;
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
			<View style={styles.canvas}>
				<CropCanvas controller={controller} />
			</View>
			<CropControls controller={controller} />
		</View>
	);
}

/** The open tool's panel at the top of the wide editor's right inspector. */
export function ToolPanel({ activeTool }: { activeTool: ActiveTool | null }) {
	if (!activeTool) return null;
	switch (activeTool.id) {
		case "find":
			return (
				<PanelSection title={BUILT_IN_SPECS.find.label}>
					<FindPanelView controller={activeTool.controller} />
				</PanelSection>
			);
		case "cut":
			return (
				<PanelSection title={BUILT_IN_SPECS.cut.label}>
					<CutResults controller={activeTool.controller} />
				</PanelSection>
			);
		case "adjust":
			return (
				<PanelSection title={BUILT_IN_SPECS.adjust.label}>
					<AdjustSliders controller={activeTool.controller} />
				</PanelSection>
			);
		case "crop":
			return (
				<PanelSection title={BUILT_IN_SPECS.crop.label}>
					<CropPanel controller={activeTool.controller} />
				</PanelSection>
			);
		case "select":
		case "pen":
		case "shape":
		case "eraser":
		case "redact":
		case "fill":
		case "text":
			return null;
		default:
			return assertNever(activeTool);
	}
}

function renderBar(active: ActiveTool): ReactNode {
	switch (active.id) {
		case "select":
			return <SelectBar controller={active.controller} />;
		case "pen":
			return <PenBar controller={active.controller} />;
		case "shape":
			return <ShapeBar controller={active.controller} />;
		case "eraser":
			return <EraserBar controller={active.controller} />;
		case "redact":
			return <RedactBar controller={active.controller} />;
		case "find":
			return <FindBar />;
		case "cut":
			return <CutBar controller={active.controller} />;
		case "fill":
			return <FillBar controller={active.controller} />;
		case "text":
			return <TextToolBar controller={active.controller} />;
		case "adjust":
		case "crop":
			return null;
		default:
			return assertNever(active);
	}
}

function renderDock(active: ActiveTool): ReactNode {
	switch (active.id) {
		case "select":
			return <SelectPanel controller={active.controller} />;
		case "pen":
			return <PenPanel controller={active.controller} />;
		case "shape":
			return <ShapePanel controller={active.controller} />;
		case "eraser":
			return <EraserPanel controller={active.controller} />;
		case "redact":
			return <RedactPanel controller={active.controller} />;
		case "find":
			return <FindPanel controller={active.controller} />;
		case "cut":
			return <CutPanel controller={active.controller} />;
		case "fill":
			return <FillPanel controller={active.controller} />;
		case "adjust":
			return <AdjustPanel controller={active.controller} />;
		case "crop":
			return <CropDock controller={active.controller} />;
		case "text":
			return <TextDock controller={active.controller} />;
		default:
			return assertNever(active);
	}
}

// Keeps one `ContextBar` mounted across panel changes so scroll and fade state
// are preserved.
export function ContextBarContent({
	context,
	activeChromePanel,
	chrome,
	keepFocus,
	after,
}: {
	context: PanelContext;
	activeChromePanel: ActiveChromePanel;
	chrome: { title: string } & ModeActionProps;
	keepFocus: boolean;
	after?: ReactNode;
}) {
	if (activeChromePanel === "idle") return null;
	const { activeTool, layerActions, selectionAction } = context;
	const content =
		activeChromePanel === "layer"
			? (layerActions?.tools.length || selectionAction) && (
					<LayerBar {...layerActions} action={selectionAction} />
				)
			: activeTool?.id === activeChromePanel
				? renderBar(activeTool)
				: null;
	return (
		<ContextBar {...chrome} keepFocus={keepFocus} after={after}>
			{content}
		</ContextBar>
	);
}

export function DockContent({
	context,
	activeChromePanel,
	idle,
}: {
	context: PanelContext;
	activeChromePanel: ActiveChromePanel;
	idle: ReactNode;
}) {
	if (activeChromePanel === "idle") return idle;
	const { activeTool, selectedLayer, documentSize, layerActions } = context;
	if (activeChromePanel === "layer") {
		return layerActions ? <LayerActionsPanel {...layerActions} /> : null;
	}
	if (activeTool?.id === activeChromePanel) {
		return renderDock(activeTool);
	}
	// Closed-tool layer styling in the phone dock.
	if (activeChromePanel === "shape" && selectedLayer?.type === "shape") {
		return <ShapeStyleDock layer={selectedLayer} documentSize={documentSize} />;
	}
	if (activeChromePanel === "redact" && selectedLayer?.type === "redaction") {
		return (
			<RedactStyleDock layer={selectedLayer} documentSize={documentSize} />
		);
	}
	if (activeChromePanel === "text" && selectedLayer?.type === "text") {
		return <TextStyleDock layer={selectedLayer} />;
	}
	return null;
}

const styles = StyleSheet.create({
	stage: {
		...StyleSheet.absoluteFill,
		backgroundColor: colors.canvasWell,
	},
	canvas: {
		flex: 1,
	},
});
