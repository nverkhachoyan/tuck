import {
	type ComponentProps,
	type ReactNode,
	useCallback,
	useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { CanvasStage } from "@/ui/controls/CanvasStage";
import { EditorCanvas } from "../canvas/EditorCanvas";
import type { ActiveTool } from "../tools/activeTool";
import { StageNotices } from "./StageNotices";
import type { EditorLayout } from "./useEditorLayout";

export type EditorStageContent = {
	canvas: Omit<
		ComponentProps<typeof EditorCanvas>,
		"insets" | "rightInset" | "covered" | "onUncovered"
	>;
	notices: Omit<ComponentProps<typeof StageNotices>, "saveErrorRightInset">;
};

type Cover = {
	sessionId: number;
	renderStage: NonNullable<ActiveTool["renderStage"]>;
	coveredBottom: number;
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
	const [cover, setCover] = useState<Cover | null>(null);
	const covered = activeTool?.renderStage !== undefined;
	if (
		activeTool?.renderStage &&
		(cover?.renderStage !== activeTool.renderStage ||
			cover.coveredBottom !== coveredBottom)
	) {
		const { sessionId, renderStage } = activeTool;
		setCover({ sessionId, renderStage, coveredBottom });
	}
	// The canvas draws some frames after React has closed the tool, so the tool's
	// stage stays up, as it last was, until then.
	const handleUncovered = useCallback(() => setCover(null), []);

	return (
		<CanvasStage ref={stageRef} toBottom frameless={frameless}>
			<EditorCanvas
				{...canvas}
				covered={covered}
				onUncovered={cover && !covered ? handleUncovered : undefined}
				insets={{ bottom: coveredBottom, tray: trayInset }}
				rightInset={coveredRight}
			/>
			{cover && (
				<View
					key={cover.sessionId}
					// Flattened, it would become a view of its own as `closing` sets in, and
					// Android blanks a canvas that moves to a new parent.
					collapsable={false}
					style={[styles.cover, !covered && styles.closing]}
				>
					{cover.renderStage(cover.coveredBottom)}
				</View>
			)}
			{trays}
			<StageNotices {...notices} saveErrorRightInset={coveredRight} />
			{children}
		</CanvasStage>
	);
}

const styles = StyleSheet.create({
	cover: {
		...StyleSheet.absoluteFill,
	},
	closing: {
		pointerEvents: "none",
	},
});
