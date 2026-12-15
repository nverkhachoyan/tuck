import type { ComponentProps, ReactNode, RefObject } from "react";
import type { ViewInstance } from "react-native";
import type { EditorCanvas } from "../canvas/EditorCanvas";
import type { ModeActionProps } from "../shell/modeActions";
import type { ToolSection, ToolStarters } from "../shell/toolList";
import type { ActiveTool } from "../tools/activeTool";
import type { ToolId } from "../tools/toolSpec";
import type { ActiveChromePanel } from "./editorChrome";
import type { layerListProps } from "./layersPanel/LayersPanel";
import type { PanelContext } from "./PanelViews";
import type { StageNotices } from "./StageNotices";

export type SharedCanvasProps = Omit<
	ComponentProps<typeof EditorCanvas>,
	"trayInset" | "selectionBar" | "behindPanel" | "rulers" | "onToggleRulers"
>;

export type SharedHeaderActions = {
	canUndo: boolean;
	canRedo: boolean;
	onUndo: () => void;
	onRedo: () => void;
	onExport?: () => void;
};

export type StageNoticeProps = Omit<
	ComponentProps<typeof StageNotices>,
	"saveErrorRightInset"
>;

/** Props shared by both `PhoneEditorLayout` and `WideEditorLayout`. */
export type SharedEditorLayoutProps = {
	onBack: () => void;
	headerActions: SharedHeaderActions;
	onShortcuts?: () => void;
	stageRef: RefObject<ViewInstance | null>;
	canvasProps: SharedCanvasProps;
	canvasInset: { left: number; right: number; bottom: number };
	stageNotices: StageNoticeProps;
	activeTool: ActiveTool | null;
	tool: ToolId | null;
	draftOpen: boolean;
	typing: boolean;
	activeChromePanel: ActiveChromePanel;
	panelContext: PanelContext;
	modeActions: ({ title: string } & ModeActionProps) | null;
	selectionActions: ReactNode;
	toolSections: readonly ToolSection[];
	busy: readonly string[];
	hasImage: boolean;
	startTool: ToolStarters;
	layerList: ReturnType<typeof layerListProps>;
};
