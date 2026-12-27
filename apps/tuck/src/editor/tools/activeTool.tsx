import { type ReactNode, useEffect, useLayoutEffect, useMemo } from "react";
import type { CanvasZoomState } from "../canvas/EditorCanvas";
import type { SceneDraft } from "../canvas/EditorScene";
import type { BrushSizing } from "../canvas/input/brushSizing";
import type { CanvasInput, LiveAdjustment } from "../canvas/input/canvasInput";
import type { ToolStroke } from "../canvas/input/canvasTool";
import type { EditorDocument } from "../document/document";
import type { EditorMode, InitialTextEdit, ToolMode } from "../editorMode";
import { shapeKinds } from "../layers/shape/shape";
import { useStore } from "../store";
import { AdjustPanel, AdjustSliders } from "./adjust/AdjustPanel";
import { useAdjustTool } from "./adjust/useAdjustTool";
import { CanvasDock } from "./canvas/CanvasDock";
import { useCanvasTool } from "./canvas/useCanvasTool";
import { CropStage } from "./crop/CropCanvas";
import { CropDock } from "./crop/CropDock";
import { CropPanel } from "./crop/CropPanel";
import { ImageCropDock } from "./crop/ImageCropDock";
import { ImageCropDraftView, ImageCropOverlay } from "./crop/ImageCropOverlay";
import { ImageCropPanel } from "./crop/ImageCropPanel";
import { useCropTool } from "./crop/useCropTool";
import { useImageCropTool } from "./crop/useImageCropTool";
import { CutBar } from "./cut/CutBar";
import { CutOptions, CutPanel, TapModifierPill } from "./cut/CutPanel";
import { CutResults } from "./cut/CutProperties";
import { useCutTool } from "./cut/useCutTool";
import { DrawingDock } from "./DrawingDock";
import {
	ERASER_MODES,
	EraserBar,
	EraserCard,
	eraserModeOf,
} from "./eraser/EraserPanel";
import { useEraserTool } from "./eraser/useEraserTool";
import { FillBar, FillPanel } from "./fill/FillPanel";
import type { FillQueue } from "./fill/useFillQueue";
import { useFillTool } from "./fill/useFillTool";
import {
	FindBar,
	FindOptions,
	FindPanel,
	FindPanelView,
	FindTray,
} from "./find/FindPanel";
import { findDoneLabel } from "./find/findResults";
import { useFindTool } from "./find/useFindTool";
import { FocusBar, FocusPanel, FocusTray } from "./focus/FocusPanel";
import { FOCUS_MODES } from "./focus/focusSettings";
import { useFocusTool } from "./focus/useFocusTool";
import { PenBar } from "./pen/PenBar";
import { metaOf, PenCard, TIPS } from "./pen/PenPanel";
import { usePenTool } from "./pen/usePenTool";
import { RedactBar, RedactOptions, RedactPanel } from "./redact/RedactPanel";
import { useRedactTool } from "./redact/useRedactTool";
import { SelectBar, SelectPanel } from "./select/SelectPanel";
import { useSelectTool } from "./select/useSelectTool";
import { ShapePanel, ShapeTray } from "./shape/ShapeDock";
import { ShapeBar } from "./shape/ShapeToolBar";
import { useShapeTool } from "./shape/useShapeTool";
import { ShapeLabelDock } from "./text/ShapeLabelDock";
import { TextDock } from "./text/TextDockPanel";
import { TextDraft, TextKeyboardInput } from "./text/TextEditing";
import { TextToolBar } from "./text/TextToolBar";
import { useTextTool } from "./text/useTextTool";
import type { ToolBusy, ToolEnv } from "./toolEnv";
import { BUILT_IN_SPECS, type ToolId } from "./toolSpecs";

/**
 * What an open tool hands the editor around it. A tool leaves out what it has
 * no use for, so callers never ask which tool is open.
 */
type ActiveToolController = {
	canvasInput?: CanvasInput | null;
	// Null or left out when its brush isn't sized by dragging on the canvas.
	brushSizing?: BrushSizing | null;
	finishStroke?: (stroke: ToolStroke) => void;
	// Writes what's only in the tool to the document, as Done does.
	commit?: () => void;
	stepSize?: (step: 1 | -1) => void;
	// The next kind, for the tool's own key.
	stepVariant?: () => void;
	reset?: () => void;
	// A null label leaves Done out; undefined keeps its usual one.
	doneMeta?: { label?: string | null; variant?: "primary" | "secondary" };
	// Names the chosen kind in the phone's dock, whose tiles have no labels.
	phoneTitle?: string;
	// A tap away mustn't drop this work.
	hasUnappliedWork?: boolean;
	announcement?: string | null;
	busyNotice?: ToolBusy | null;

	// Drawn on the canvas before it's in the document.
	adjusting?: LiveAdjustment | null;
	restyling?: EditorDocument | null;
	draft?: SceneDraft;

	// The phone's dock, and the card its tray opens over it.
	renderDock: () => ReactNode;
	renderTray?: () => ReactNode;
	// Over the phone's dock while the tray is closed.
	renderResults?: () => ReactNode;
	// The wide window's options bar and right panel (`rightPanel` in its spec).
	renderBar?: () => ReactNode;
	renderRightPanel?: () => ReactNode;
	// Covers the canvas, which stays mounted underneath.
	// `coveredBottom` is how much of the stage's bottom the dock covers. It draws
	// nothing until its first frame, which must hide all of the stage at once, and
	// runs `onShown`, which is stable, when that has surely been on screen.
	renderStage?: (coveredBottom: number, onShown: () => void) => ReactNode;
	// Zoom readout for `renderStage` while it covers `EditorCanvas` (whose own
	// zoom stays untouched underneath). Omitted by tools on `EditorCanvas`.
	stageZoom?: CanvasZoomState;
	renderOverlay?: () => ReactNode;
};

export type ActiveTool = ActiveToolController & {
	id: ToolId;
	sessionId: number;
};

export type ActiveToolStore = {
	getSnapshot: () => ActiveTool | null;
	publish: (next: ActiveTool) => void;
	clear: (sessionId: number) => void;
	subscribe: (listener: () => void) => () => void;
};

/**
 * Tiny external store bridging `<ActiveToolSession>` (sibling 1) and
 * `<EditorWorkspace>` (sibling 2). Updating it re-renders the workspace
 * synchronously before paint without re-rendering `Editor` or remounting
 * `EditorCanvas`.
 */
export function createActiveToolStore(): ActiveToolStore {
	let current: ActiveTool | null = null;
	const listeners = new Set<() => void>();
	const emit = () => {
		for (const listener of listeners) listener();
	};
	return {
		getSnapshot: () => current,
		publish: (next) => {
			if (current === next) return;
			current = next;
			emit();
		},
		clear: (sessionId) => {
			if (current?.sessionId !== sessionId) return;
			current = null;
			emit();
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}

// Closing a tool any way keeps its changes, unless it is Cut (which previews
// until Done). `absorbsLastStep` takes in the undo step made just before opening.
function useToolSession(mode: ToolMode) {
	const { beginToolSession, commitToolSession, cancelToolSession } = useStore(
		(state) => state.actions,
	);
	const active = !mode.isDefaultTool;
	const previews = mode.tool === "cut";
	const steps = BUILT_IN_SPECS[mode.tool].undoSteps ?? "one";
	const { absorbsLastStep } = mode;

	useEffect(() => {
		if (!active) return;
		beginToolSession(previews, steps, absorbsLastStep);
		return previews ? cancelToolSession : commitToolSession;
	}, [
		active,
		previews,
		steps,
		absorbsLastStep,
		beginToolSession,
		commitToolSession,
		cancelToolSession,
	]);
}

type SessionEnv = ToolEnv & {
	fillQueue: FillQueue;
	initialTextEdit?: InitialTextEdit;
};

type SessionProps = {
	mode: ToolMode;
	env: SessionEnv;
	store: ActiveToolStore;
};

/**
 * Runs one tool's hook while it's open and publishes what `describe` makes of it.
 * Both come from `TOOL_SESSIONS` and stay the same for as long as it's mounted.
 */
function ToolSession<Controller>({
	mode,
	env,
	store,
	useController,
	describe,
}: SessionProps & {
	useController: (env: SessionEnv) => Controller;
	describe: (controller: Controller, env: SessionEnv) => ActiveToolController;
}) {
	const { tool: id, sessionId } = mode;
	// MUST run before `useController`, so `beginToolSession` runs ahead of Cut's
	// mount effect clearing an uncut photo to an empty mask.
	useToolSession(mode);
	const controller = useController(env);
	// Kept while the hook returns the same controller, which publishes nothing new.
	const active = useMemo<ActiveTool>(
		() => ({ ...describe(controller, env), id, sessionId }),
		[describe, controller, env, id, sessionId],
	);
	useLayoutEffect(() => store.publish(active), [store, active]);
	// Not a layout effect: the editor, unmounting, still commits this tool.
	useEffect(() => () => store.clear(sessionId), [store, sessionId]);
	return null;
}

// `Controller` is inferred from the hook, so `describe` is checked against its
// own tool's controller.
function session<Controller>(
	useController: (env: SessionEnv) => Controller,
	describe: (controller: Controller, env: SessionEnv) => ActiveToolController,
) {
	return (props: SessionProps) => (
		<ToolSession
			key={`${props.mode.tool}-${props.mode.sessionId}`}
			{...props}
			useController={useController}
			describe={describe}
		/>
	);
}

function nextOf<Item>(
	items: readonly Item[],
	isCurrent: (item: Item) => boolean,
): Item {
	return items[(items.findIndex(isCurrent) + 1) % items.length];
}

const canvasCropSession = session(useCropTool, (controller) => ({
	commit: controller.done,
	reset: controller.changed ? controller.reset : undefined,
	stageZoom: { percent: controller.zoomPercent, zoomed: false },
	renderDock: () => <CropDock controller={controller} />,
	renderRightPanel: () => <CropPanel controller={controller} />,
	renderStage: (coveredBottom, onShown) => (
		<CropStage
			controller={controller}
			coveredBottom={coveredBottom}
			onShown={onShown}
		/>
	),
}));

const imageCropSession = session(useImageCropTool, (controller) => ({
	canvasInput: controller.canvasInput,
	commit: controller.done,
	draft: controller.layer
		? {
				layer: controller.layer,
				isNew: false,
				render: (_viewScale, uri) => (
					<ImageCropDraftView controller={controller} uri={uri} />
				),
				renderOverlay: (viewScale) => (
					<ImageCropOverlay controller={controller} viewScale={viewScale} />
				),
			}
		: undefined,
	renderDock: () => <ImageCropDock controller={controller} />,
	renderRightPanel: () => <ImageCropPanel controller={controller} />,
}));

// Null for an action that never opens, and for Stickers, whose sheet is the
// editor's own (`EditorOverlays`).
const TOOL_SESSIONS: Readonly<
	Record<ToolId, ((props: SessionProps) => ReactNode) | null>
> = {
	sticker: null,
	removeBg: null,

	select: session(useSelectTool, (controller) => ({
		canvasInput: controller.canvasInput,
		renderDock: () => <SelectPanel controller={controller} />,
		renderBar: () => <SelectBar controller={controller} />,
	})),

	pen: session(usePenTool, (controller, env) => {
		const { settings, change } = controller;
		return {
			canvasInput: controller.canvasInput,
			brushSizing: controller.brushSizing,
			finishStroke: controller.finishStroke,
			stepSize: controller.stepSize,
			stepVariant: () => {
				change((current) => ({
					...current,
					tip: nextOf(TIPS, (item) => item.tip === current.tip).tip,
				}));
			},
			phoneTitle: metaOf(settings.tip).title,
			restyling: controller.restyling,
			renderDock: () => (
				<DrawingDock
					active="pen"
					pen={controller}
					onSwitchToEraser={() => env.switchTool("eraser")}
				/>
			),
			renderTray: () => <PenCard controller={controller} />,
			renderBar: () => <PenBar controller={controller} />,
		};
	}),

	shape: session(useShapeTool, (controller) => {
		const { change } = controller;
		return {
			canvasInput: controller.canvasInput,
			finishStroke: controller.finishStroke,
			stepSize: controller.stepSize,
			stepVariant: () => {
				change((current) => ({
					...current,
					shape: nextOf(shapeKinds, (kind) => kind === current.shape),
				}));
			},
			restyling: controller.restyling,
			renderDock: () => <ShapePanel controller={controller} />,
			renderTray: () => <ShapeTray controller={controller} />,
			renderBar: () => <ShapeBar controller={controller} />,
		};
	}),

	focus: session(useFocusTool, (controller) => {
		const { mode, setMode } = controller;
		return {
			canvasInput: controller.canvasInput,
			finishStroke: controller.finishStroke,
			stepVariant: () => {
				setMode(nextOf(FOCUS_MODES, (item) => item === mode));
			},
			phoneTitle: mode === "loupe" ? "Loupe" : "Spotlight",
			restyling: controller.restyling,
			renderDock: () => <FocusPanel controller={controller} />,
			renderTray: () => <FocusTray controller={controller} />,
			renderBar: () => <FocusBar controller={controller} />,
		};
	}),

	eraser: session(useEraserTool, (controller, env) => {
		const { settings, setMode } = controller;
		return {
			canvasInput: controller.canvasInput,
			brushSizing: controller.brushSizing,
			finishStroke: controller.finishStroke,
			stepSize: controller.stepSize,
			stepVariant: () =>
				setMode(
					nextOf(ERASER_MODES, (item) => item.mode === settings.mode).mode,
				),
			phoneTitle: eraserModeOf(settings.mode).title,
			announcement: controller.announcement,
			renderDock: () => (
				<DrawingDock
					active="eraser"
					onSwitchToPen={() => env.switchTool("pen", null)}
				/>
			),
			renderTray: () => <EraserCard controller={controller} />,
			renderBar: () => <EraserBar controller={controller} />,
		};
	}),

	redact: session(useRedactTool, (controller) => ({
		canvasInput: controller.canvasInput,
		finishStroke: controller.finishStroke,
		stepSize: controller.stepSize,
		renderDock: () => <RedactPanel controller={controller} />,
		renderTray: () => <RedactOptions controller={controller} />,
		renderBar: () => <RedactBar controller={controller} />,
	})),

	find: session(useFindTool, (controller) => {
		const { selectedCount } = controller;
		return {
			canvasInput: controller.canvasInput,
			commit: controller.redact,
			doneMeta: {
				label: findDoneLabel(selectedCount),
				variant: selectedCount > 0 ? "primary" : undefined,
			},
			hasUnappliedWork: selectedCount > 0,
			renderDock: () => <FindPanel controller={controller} />,
			renderTray: () => <FindOptions />,
			renderResults: () => <FindTray controller={controller} />,
			renderBar: () => <FindBar />,
			renderRightPanel: () => <FindPanelView controller={controller} />,
		};
	}),

	cut: session(useCutTool, (controller) => ({
		canvasInput: controller.canvasInput,
		finishStroke: controller.finishStroke,
		commit: controller.commit,
		stepSize: controller.stepSize,
		reset: controller.reset,
		doneMeta: {
			label: controller.doneLabel,
			variant: controller.canCommit ? controller.doneVariant : undefined,
		},
		announcement: controller.announcement,
		busyNotice: controller.busyNotice,
		renderDock: () => <CutPanel controller={controller} />,
		renderTray: () => <CutOptions controller={controller} />,
		renderResults: () => <TapModifierPill controller={controller} />,
		renderBar: () => <CutBar controller={controller} />,
		renderRightPanel: () => <CutResults controller={controller} />,
	})),

	fill: session(useFillTool, (controller) => ({
		canvasInput: controller.canvasInput,
		finishStroke: controller.finishStroke,
		stepSize: controller.stepSize,
		renderDock: () => <FillPanel controller={controller} />,
		renderBar: () => <FillBar controller={controller} />,
	})),

	adjust: session(useAdjustTool, (controller) => ({
		canvasInput: controller.canvasInput,
		reset: controller.reset,
		adjusting: controller.adjusting,
		renderDock: () => <AdjustPanel controller={controller} />,
		renderRightPanel: () => <AdjustSliders controller={controller} />,
	})),

	crop: (props) =>
		props.mode.openedFromLayerId !== null
			? imageCropSession(props)
			: canvasCropSession(props),

	canvas: session(useCanvasTool, (controller) => ({
		canvasInput: controller.canvasInput,
		restyling: controller.restyling,
		renderDock: () => <CanvasDock controls={controller.controls} />,
	})),

	text: session(useTextTool, (controller) => ({
		canvasInput: controller.canvasInput,
		commit: controller.commit,
		draft: {
			layer: controller.displayLayer,
			isNew: controller.isNew,
			render: (viewScale) => (
				<TextDraft controller={controller} viewScale={viewScale} />
			),
		},
		renderDock: () =>
			controller.edit.target.kind === "shape" ? (
				<ShapeLabelDock
					layer={controller.edit.target.layer}
					onChange={controller.styleShapeLabel}
					onPreview={controller.previewShapeLabel}
					pickerOpen={controller.picker === "color"}
					onOpenPicker={() => controller.openPicker("color")}
					onClosePicker={controller.closePicker}
				/>
			) : (
				<TextDock
					layer={controller.edit.target.layer}
					onChange={controller.style}
					onPreview={controller.preview}
					pickerKey={controller.picker}
					onOpenPicker={controller.openPicker}
					onClosePicker={controller.closePicker}
				/>
			),
		renderBar: () => <TextToolBar controller={controller} />,
		renderOverlay: () => <TextKeyboardInput controller={controller} />,
	})),
};

/**
 * Mounts ONLY the currently active tool's session hooks, keyed by `sessionId`
 * so switching or reopening a tool cleanly resets state and undo sessions.
 */
export function ActiveToolSession({
	mode,
	env,
	fillQueue,
	store,
}: {
	mode: EditorMode;
	env: ToolEnv;
	fillQueue: FillQueue;
	store: ActiveToolStore;
}) {
	if (mode.type !== "tool") return null;
	return TOOL_SESSIONS[mode.tool]?.({
		mode,
		env: { ...env, fillQueue, initialTextEdit: mode.initialTextEdit },
		store,
	});
}
