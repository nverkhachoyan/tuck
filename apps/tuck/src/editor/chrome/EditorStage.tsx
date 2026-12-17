import type { ComponentProps, ReactNode } from "react";
import { CanvasStage } from "@/ui/controls/CanvasStage";
import { EditorCanvas } from "../canvas/EditorCanvas";
import type { ActiveTool } from "../tools/activeTool";
import { StageNotices } from "./StageNotices";
import type { EditorLayout } from "./useEditorLayout";

export type EditorStageContent = {
	canvas: Omit<ComponentProps<typeof EditorCanvas>, "insets" | "rightInset">;
	notices: Omit<ComponentProps<typeof StageNotices>, "saveErrorRightInset">;
};

/**
 * The canvas and what's pinned over it, in both layouts. `EditorCanvas` keeps its
 * place here whichever tool is open: a tool's `renderStage` (Crop's) covers it,
 * so its WebGL context and zoom survive.
 */
export function EditorStage({
	layout: { stageRef, coveredBottom, trayInset, coveredRight },
	activeTool,
	content: { canvas, notices },
	frameless = false,
	trays,
	children,
}: {
	layout: EditorLayout;
	activeTool: ActiveTool | null;
	content: EditorStageContent;
	frameless?: boolean;
	// Under the notices.
	trays?: ReactNode;
	children?: ReactNode;
}) {
	return (
		<CanvasStage ref={stageRef} toBottom frameless={frameless}>
			<EditorCanvas
				{...canvas}
				insets={{ bottom: coveredBottom, tray: trayInset }}
				rightInset={coveredRight}
			/>
			{activeTool?.renderStage?.(coveredBottom)}
			{trays}
			<StageNotices {...notices} saveErrorRightInset={coveredRight} />
			{children}
		</CanvasStage>
	);
}
