import {
	type ComponentProps,
	type ReactNode,
	useCallback,
	useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { CanvasStage } from "@/ui/controls/CanvasStage";
import { EditorCanvas } from "../canvas/EditorCanvas";
import type { EditorDocument } from "../document/document";
import type { ActiveTool } from "../tools/activeTool";
import { StageNotices } from "./StageNotices";
import type { EditorLayout } from "./useEditorLayout";

export type EditorStageContent = {
	canvas: Omit<
		ComponentProps<typeof EditorCanvas>,
		"insets" | "rightInset" | "covered" | "onCovered" | "onUncovered"
	>;
	notices: Omit<ComponentProps<typeof StageNotices>, "saveErrorRightInset">;
};

// A tool's stage over the canvas. One that's closing goes before the open one.
type Cover = {
	sessionId: number;
	renderStage: NonNullable<ActiveTool["renderStage"]>;
	coveredBottom: number;
	openedOn: EditorDocument;
	// Surely on screen, or closing with the canvas covered beneath it.
	shown: boolean;
	onShown: () => void;
	closing: boolean;
};

function coversFor(
	covers: readonly Cover[],
	activeTool: ActiveTool | null,
	coveredBottom: number,
	document: EditorDocument,
	onShown: (sessionId: number) => void,
): readonly Cover[] {
	const { sessionId, renderStage } = activeTool ?? {};
	const open = covers.find((cover) => !cover.closing);
	if (sessionId !== undefined && renderStage) {
		if (open?.sessionId === sessionId) {
			if (
				open.renderStage === renderStage &&
				open.coveredBottom === coveredBottom
			) {
				return covers;
			}
			return covers.map((cover) =>
				cover === open ? { ...open, renderStage, coveredBottom } : cover,
			);
		}
	} else if (!open) {
		return covers;
	}
	const closing = covers.flatMap((cover) => {
		if (cover.closing) return cover;
		// Not hidden yet, the canvas has nothing to draw again.
		const stillThere = !cover.shown && cover.openedOn === document;
		return stillThere ? [] : { ...cover, closing: true };
	});
	if (sessionId === undefined || !renderStage) return closing;
	return [
		...closing,
		{
			sessionId,
			renderStage,
			coveredBottom,
			openedOn: document,
			shown: false,
			onShown: () => onShown(sessionId),
			closing: false,
		},
	];
}

/**
 * The canvas and what's pinned over it, in both layouts. `EditorCanvas` keeps its
 * place here whichever tool is open: a tool's `renderStage` (Crop's) covers it,
 * so its WebGL context and zoom survive.
 */
export function EditorStage({
	layout: { stageRef, coveredBottom, trayInset, coveredRight, setStageHeight },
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
	const [shownCovers, setCovers] = useState<readonly Cover[]>([]);
	const handleShown = useCallback(
		(sessionId: number) =>
			setCovers((current) => {
				const at = current.findIndex((cover) => cover.sessionId === sessionId);
				if (at < 0) return current;
				// It hides those before it.
				const [cover, ...later] = current.slice(at);
				return [{ ...cover, shown: true }, ...later];
			}),
		[],
	);
	const covers = coversFor(
		shownCovers,
		activeTool,
		coveredBottom,
		canvas.document,
		handleShown,
	);
	if (covers !== shownCovers) setCovers(covers);
	// The canvas stays in sight until a stage has been drawn over it. One that closes
	// before then has the canvas covered first, as its picture is from before the tool.
	const top = covers.at(-1);
	const covered = top !== undefined && top.shown !== top.closing;
	// The canvas draws some frames after React has closed the tool, so the tool's
	// stage stays up, as it last was, until then.
	const handleUncovered = useCallback(
		() => setCovers((current) => current.filter((cover) => !cover.closing)),
		[],
	);
	const handleStageLayout = useCallback(
		(event: { nativeEvent: { layout: { height: number } } }) => {
			setStageHeight?.(event.nativeEvent.layout.height);
		},
		[setStageHeight],
	);

	return (
		<CanvasStage
			ref={stageRef}
			toBottom
			frameless={frameless}
			onLayout={handleStageLayout}
		>
			<View
				collapsable={false}
				// A stage that isn't drawn yet has the touches already.
				style={[styles.canvas, top && !top.closing && styles.inert]}
			>
				<EditorCanvas
					{...canvas}
					covered={covered}
					onCovered={covered && top?.closing ? top.onShown : undefined}
					onUncovered={
						!covered && covers.some((cover) => cover.closing)
							? handleUncovered
							: undefined
					}
					insets={{ bottom: coveredBottom, tray: trayInset }}
					rightInset={coveredRight}
				/>
			</View>
			{covers.map((cover) => (
				<View
					key={cover.sessionId}
					// Flattened, it would become a view of its own as `closing` sets in, and
					// Android blanks a canvas that moves to a new parent.
					collapsable={false}
					style={[styles.cover, cover.closing && styles.inert]}
				>
					{cover.renderStage(cover.coveredBottom, cover.onShown)}
				</View>
			))}
			{trays}
			<StageNotices {...notices} saveErrorRightInset={coveredRight} />
			{children}
		</CanvasStage>
	);
}

const styles = StyleSheet.create({
	canvas: {
		flex: 1,
	},
	cover: {
		...StyleSheet.absoluteFill,
	},
	inert: {
		pointerEvents: "none",
	},
});
