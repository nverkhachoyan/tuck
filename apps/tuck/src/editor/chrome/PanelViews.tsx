import type { ComponentProps, ReactNode } from "react";
import { PanelSection } from "../controls/PropertyRow";
import type { LayerAction } from "../controls/toolList";
import type { EditorDocument } from "../document/document";
import type { Size } from "../document/geometry";
import { type EditorModeState, openTray } from "../editorMode";
import type { Layer } from "../layers/layer";
import type { ShapeLayer } from "../layers/shape/shape";
import type { ActiveTool } from "../tools/activeTool";
import { SpotlightStyleDock } from "../tools/focus/FocusPanel";
import { LoupeStyleDock } from "../tools/focus/LoupeControls";
import { RedactStyleDock } from "../tools/redact/RedactPanel";
import { ShapeStyleDock } from "../tools/shape/ShapePanel";
import { TextStyleDock } from "../tools/text/TextDockPanel";
import { BUILT_IN_SPECS } from "../tools/toolSpecs";
import { ContextBar } from "./ContextBar";
import type { ActiveChromePanel } from "./editorChrome";
import { LayerActionsPanel, LayerBar } from "./LayerActionsPanel";
import type { ModeActionProps } from "./modeActions";

/** What the phone's dock and the wide window's options bar have to show. */
export type PanelContext = {
	activeChromePanel: ActiveChromePanel;
	// Null until the open tool's session has published.
	activeTool: ActiveTool | null;
	modeActions: ({ title: string } & ModeActionProps) | null;
	selectedLayer: Layer | undefined;
	documentSize: Size;
	layerActions: ComponentProps<typeof LayerActionsPanel> | undefined;
	selectionAction: LayerAction | undefined;
	onEditShapeLabel?: (shape: ShapeLayer) => void;
	onRestylePreview?: (document: EditorDocument | null) => void;
};

/** The card over the phone's dock: the open tool's tray, or else its results. */
export function ToolTrays({
	context: { activeTool, activeChromePanel },
	modeState: { mode, eyedropper },
}: {
	context: PanelContext;
	modeState: EditorModeState;
}) {
	const tray = openTray(mode);
	return (
		<>
			{tray && activeTool?.id === tray && activeTool.renderTray?.()}
			{!tray &&
				!eyedropper &&
				activeTool?.id === activeChromePanel &&
				activeTool.renderResults?.()}
		</>
	);
}

/** The open tool's panel at the top of the wide editor's right inspector. */
export function ToolPanel({ activeTool }: { activeTool: ActiveTool | null }) {
	if (!activeTool?.renderRightPanel) return null;
	return (
		<PanelSection title={BUILT_IN_SPECS[activeTool.id].label}>
			{activeTool.renderRightPanel()}
		</PanelSection>
	);
}

// Keeps one `ContextBar` mounted across panel changes so scroll and fade state
// are preserved.
export function ContextBarContent({
	context: {
		activeChromePanel,
		activeTool,
		modeActions,
		layerActions,
		selectionAction,
	},
	keepFocus,
	after,
}: {
	context: PanelContext;
	keepFocus: boolean;
	after?: ReactNode;
}) {
	if (activeChromePanel === "idle" || !modeActions) return null;
	const content =
		activeChromePanel === "layer"
			? (layerActions?.tools.length || selectionAction) && (
					<LayerBar {...layerActions} action={selectionAction} />
				)
			: activeTool?.id === activeChromePanel && activeTool.renderBar?.();
	return (
		<ContextBar {...modeActions} keepFocus={keepFocus} after={after}>
			{content}
		</ContextBar>
	);
}

export function DockContent({
	context: {
		activeChromePanel,
		activeTool,
		selectedLayer,
		documentSize,
		layerActions,
		onEditShapeLabel,
		onRestylePreview,
	},
	idle,
}: {
	context: PanelContext;
	idle: ReactNode;
}) {
	if (activeChromePanel === "idle") return idle;
	if (activeChromePanel === "layer") {
		return layerActions ? (
			<LayerActionsPanel
				{...layerActions}
				imageFrame={selectedLayer?.type === "image" ? selectedLayer : undefined}
				onRestylePreview={onRestylePreview}
			/>
		) : null;
	}
	if (activeTool?.id === activeChromePanel) return activeTool.renderDock();
	// Closed-tool layer styling in the phone dock.
	if (activeChromePanel === "shape" && selectedLayer?.type === "shape") {
		return (
			<ShapeStyleDock
				layer={selectedLayer}
				documentSize={documentSize}
				onEditText={
					onEditShapeLabel ? () => onEditShapeLabel(selectedLayer) : undefined
				}
				onRestylePreview={onRestylePreview}
			/>
		);
	}
	if (activeChromePanel === "redact" && selectedLayer?.type === "redaction") {
		return (
			<RedactStyleDock layer={selectedLayer} documentSize={documentSize} />
		);
	}
	if (activeChromePanel === "text" && selectedLayer?.type === "text") {
		return (
			<TextStyleDock
				layer={selectedLayer}
				onRestylePreview={onRestylePreview}
			/>
		);
	}
	if (activeChromePanel === "focus" && selectedLayer?.type === "spotlight") {
		return (
			<SpotlightStyleDock
				layer={selectedLayer}
				documentSize={documentSize}
				onRestylePreview={onRestylePreview}
			/>
		);
	}
	if (activeChromePanel === "focus" && selectedLayer?.type === "loupe") {
		return (
			<LoupeStyleDock
				layer={selectedLayer}
				documentSize={documentSize}
				onRestylePreview={onRestylePreview}
			/>
		);
	}
	return null;
}
