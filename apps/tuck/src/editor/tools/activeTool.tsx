import { useEffect, useLayoutEffect } from "react";
import type { BrushSizing } from "../canvas/input/brushSizing";
import type { CanvasInput } from "../canvas/input/canvasInput";
import type { ToolStroke } from "../canvas/input/canvasTool";
import { assertNever } from "../document/assertNever";
import type { EditorMode, ToolMode } from "../editorMode";
import { shapeKinds } from "../layers/shape/shape";
import { useStore } from "../store";
import type { ToolSessionSteps } from "../store/history";
import { type AdjustController, useAdjustTool } from "./adjust/useAdjustTool";
import { BUILT_IN_SPECS } from "./builtInSpecs";
import { type CropController, useCropTool } from "./crop/useCropTool";
import { type CutController, useCutTool } from "./cut/useCutTool";
import type { FillQueue } from "./cut/useFillQueue";
import { type FillController, useFillTool } from "./cut/useFillTool";
import { ERASER_MODES, eraserModeOf } from "./eraser/EraserPanel";
import { type EraserController, useEraserTool } from "./eraser/useEraserTool";
import { findDoneLabel } from "./find/findResults";
import { type FindController, useFindTool } from "./find/useFindTool";
import { metaOf, TIPS } from "./pen/PenPanel";
import { type PenController, usePenTool } from "./pen/usePenTool";
import { type RedactController, useRedactTool } from "./redact/useRedactTool";
import { type SelectController, useSelectTool } from "./select/useSelectTool";
import { type ShapeController, useShapeTool } from "./shape/useShapeTool";
import { type TextController, useTextTool } from "./text/useTextTool";
import type { ToolBusy, ToolEnv } from "./toolEnv";
import type { ToolId } from "./toolSpec";

export type ActiveTool =
	| { id: "select"; sessionId: number; controller: SelectController }
	| { id: "pen"; sessionId: number; controller: PenController }
	| { id: "shape"; sessionId: number; controller: ShapeController }
	| { id: "eraser"; sessionId: number; controller: EraserController }
	| { id: "redact"; sessionId: number; controller: RedactController }
	| { id: "find"; sessionId: number; controller: FindController }
	| { id: "cut"; sessionId: number; controller: CutController }
	| { id: "fill"; sessionId: number; controller: FillController }
	| { id: "adjust"; sessionId: number; controller: AdjustController }
	| { id: "crop"; sessionId: number; controller: CropController }
	| { id: "text"; sessionId: number; controller: TextController };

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
			if (
				current &&
				current.id === next.id &&
				current.sessionId === next.sessionId &&
				current.controller === next.controller
			) {
				return;
			}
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
	const key = `${mode.tool}-${mode.sessionId}`;
	switch (mode.tool) {
		case "select":
			return <SelectSession key={key} mode={mode} env={env} store={store} />;
		case "pen":
			return <PenSession key={key} mode={mode} env={env} store={store} />;
		case "shape":
			return <ShapeSession key={key} mode={mode} env={env} store={store} />;
		case "eraser":
			return <EraserSession key={key} mode={mode} env={env} store={store} />;
		case "redact":
			return <RedactSession key={key} mode={mode} env={env} store={store} />;
		case "find":
			return <FindSession key={key} mode={mode} env={env} store={store} />;
		case "cut":
			return <CutSession key={key} mode={mode} env={env} store={store} />;
		case "fill":
			return (
				<FillSession
					key={key}
					mode={mode}
					env={env}
					fillQueue={fillQueue}
					store={store}
				/>
			);
		case "adjust":
			return <AdjustSession key={key} mode={mode} env={env} store={store} />;
		case "crop":
			return <CropSession key={key} mode={mode} env={env} store={store} />;
		case "text":
			return <TextSession key={key} mode={mode} env={env} store={store} />;
		case "sticker":
		case "removeBg":
			return null;
		default:
			return assertNever(mode.tool);
	}
}

type SessionProps = {
	mode: ToolMode;
	env: ToolEnv;
	store: ActiveToolStore;
};

// Closing a tool any way keeps its changes, unless it is Cut (which previews
// until Done). `absorbsLastStep` takes in the undo step made just before opening.
function useToolSession(mode: ToolMode) {
	const { beginToolSession, commitToolSession, cancelToolSession } = useStore(
		(state) => state.actions,
	);
	const active = !mode.isDefaultTool;
	const previews = mode.tool === "cut";
	const steps: ToolSessionSteps = BUILT_IN_SPECS[mode.tool].undoSteps ?? "one";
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

function usePublishTool(store: ActiveToolStore, active: ActiveTool) {
	const { sessionId } = active;
	useLayoutEffect(() => {
		store.publish(active);
	});
	useLayoutEffect(() => () => store.clear(sessionId), [store, sessionId]);
}

function SelectSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = useSelectTool(env);
	usePublishTool(store, {
		id: "select",
		sessionId: mode.sessionId,
		controller,
	});
	return null;
}

function PenSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = usePenTool(env);
	usePublishTool(store, { id: "pen", sessionId: mode.sessionId, controller });
	return null;
}

function ShapeSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = useShapeTool(env);
	usePublishTool(store, { id: "shape", sessionId: mode.sessionId, controller });
	return null;
}

function EraserSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = useEraserTool(env);
	usePublishTool(store, {
		id: "eraser",
		sessionId: mode.sessionId,
		controller,
	});
	return null;
}

function RedactSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = useRedactTool(env);
	usePublishTool(store, {
		id: "redact",
		sessionId: mode.sessionId,
		controller,
	});
	return null;
}

function FindSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = useFindTool(env);
	usePublishTool(store, { id: "find", sessionId: mode.sessionId, controller });
	return null;
}

function CutSession({ mode, env, store }: SessionProps) {
	// `useToolSession` MUST run before `useCutTool` so `beginToolSession` runs
	// ahead of Cut's mount effect clearing an uncut photo to an empty mask.
	useToolSession(mode);
	const controller = useCutTool(env);
	usePublishTool(store, { id: "cut", sessionId: mode.sessionId, controller });
	return null;
}

function FillSession({
	mode,
	env,
	fillQueue,
	store,
}: SessionProps & { fillQueue: FillQueue }) {
	useToolSession(mode);
	const controller = useFillTool({ ...env, fillQueue });
	usePublishTool(store, { id: "fill", sessionId: mode.sessionId, controller });
	return null;
}

function AdjustSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = useAdjustTool(env);
	usePublishTool(store, {
		id: "adjust",
		sessionId: mode.sessionId,
		controller,
	});
	return null;
}

function CropSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = useCropTool(env);
	usePublishTool(store, { id: "crop", sessionId: mode.sessionId, controller });
	return null;
}

function TextSession({ mode, env, store }: SessionProps) {
	useToolSession(mode);
	const controller = useTextTool({
		...env,
		initialEdit: mode.initialTextEdit,
	});
	usePublishTool(store, { id: "text", sessionId: mode.sessionId, controller });
	return null;
}

export function activeCanvasInput(
	active: ActiveTool | null,
): CanvasInput | null {
	if (!active) return null;
	switch (active.id) {
		case "select":
		case "pen":
		case "shape":
		case "eraser":
		case "redact":
		case "find":
		case "cut":
		case "fill":
		case "adjust":
		case "text":
			return active.controller.canvasInput;
		case "crop":
			return null;
		default:
			return assertNever(active);
	}
}

// Null for a tool whose brush isn't sized by dragging on the canvas.
export function activeBrushSizing(
	active: ActiveTool | null,
): BrushSizing | null {
	switch (active?.id) {
		case "pen":
		case "eraser":
			return active.controller.brushSizing;
		default:
			return null;
	}
}

export function finishActiveStroke(
	active: ActiveTool | null,
	stroke: ToolStroke,
) {
	if (!active) return;
	switch (active.id) {
		case "pen":
		case "shape":
		case "eraser":
		case "redact":
		case "cut":
		case "fill":
			active.controller.finishStroke(stroke);
			break;
		case "select":
		case "find":
		case "adjust":
		case "crop":
		case "text":
			break;
		default:
			assertNever(active);
	}
}

export function commitActiveTool(active: ActiveTool | null) {
	if (!active) return;
	switch (active.id) {
		case "find":
			active.controller.redact();
			break;
		case "cut":
			active.controller.commit();
			break;
		case "crop":
			active.controller.done();
			break;
		case "text":
			active.controller.commit();
			break;
		case "select":
		case "pen":
		case "shape":
		case "eraser":
		case "redact":
		case "fill":
		case "adjust":
			break;
		default:
			assertNever(active);
	}
}

export function stepActiveToolSize(active: ActiveTool | null, step: 1 | -1) {
	if (!active) return;
	switch (active.id) {
		case "pen":
		case "shape":
		case "eraser":
		case "redact":
		case "cut":
		case "fill":
			active.controller.stepSize(step);
			break;
		case "select":
		case "find":
		case "adjust":
		case "crop":
		case "text":
			break;
		default:
			assertNever(active);
	}
}

export function stepActiveToolVariant(active: ActiveTool | null) {
	if (!active) return;
	switch (active.id) {
		case "pen": {
			const { settings, change } = active.controller;
			const index = TIPS.findIndex((item) => item.tip === settings.tip);
			const next = TIPS[(index + 1) % TIPS.length];
			change({ ...settings, tip: next.tip });
			break;
		}
		case "shape": {
			const { settings, change } = active.controller;
			const index = shapeKinds.indexOf(settings.shape);
			const next = shapeKinds[(index + 1) % shapeKinds.length];
			change({ ...settings, shape: next });
			break;
		}
		case "eraser": {
			const { settings, setMode } = active.controller;
			const index = ERASER_MODES.findIndex(
				(item) => item.mode === settings.mode,
			);
			const next = ERASER_MODES[(index + 1) % ERASER_MODES.length];
			setMode(next.mode);
			break;
		}
		case "select":
		case "redact":
		case "find":
		case "cut":
		case "fill":
		case "adjust":
		case "crop":
		case "text":
			break;
		default:
			assertNever(active);
	}
}

export function activeToolReset(
	active: ActiveTool | null,
): (() => void) | undefined {
	if (!active) return undefined;
	switch (active.id) {
		case "cut":
		case "adjust":
			return active.controller.reset;
		case "crop":
			return active.controller.changed ? active.controller.reset : undefined;
		case "select":
		case "pen":
		case "shape":
		case "eraser":
		case "redact":
		case "find":
		case "fill":
		case "text":
			return undefined;
		default:
			return assertNever(active);
	}
}

export function activeToolDoneMeta(active: ActiveTool | null): {
	label?: string | null;
	variant?: "primary" | "secondary";
} {
	if (!active) return {};
	switch (active.id) {
		case "find":
			return {
				label: findDoneLabel(active.controller.selectedCount),
				variant: active.controller.selectedCount > 0 ? "primary" : undefined,
			};
		case "cut":
			return {
				label: active.controller.doneLabel,
				variant: active.controller.canCommit
					? active.controller.doneVariant
					: undefined,
			};
		default:
			return {};
	}
}

// The chosen pen's or eraser's name, as their tiles on the phone have no labels.
export function activeToolTitle(active: ActiveTool | null): string | null {
	if (active?.id === "pen") return metaOf(active.controller.settings.tip).title;
	if (active?.id === "eraser") {
		return eraserModeOf(active.controller.settings.mode).title;
	}
	return null;
}

export function activeToolHasUnappliedWork(active: ActiveTool | null): boolean {
	return active?.id === "find" && active.controller.selectedCount > 0;
}

export function activeToolAnnouncement(
	active: ActiveTool | null,
): string | null {
	if (!active) return null;
	switch (active.id) {
		case "eraser":
		case "cut":
			return active.controller.announcement;
		default:
			return null;
	}
}

export function activeToolBusyNotice(
	active: ActiveTool | null,
): ToolBusy | null {
	return active?.id === "cut" ? active.controller.busyNotice : null;
}

export function toolHasRightPanel(tool: ToolId | null): boolean {
	return (
		tool === "find" || tool === "cut" || tool === "adjust" || tool === "crop"
	);
}
