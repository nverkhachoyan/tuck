import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, Platform } from "react-native";
import type { LiveAdjustment } from "../canvas/input/canvasInput";
import type { EditorDocument } from "../document/document";
import { visibleImageLayer } from "../document/framing";
import { type Point, type Size, toLayerSpace } from "../document/geometry";
import type { EditorHost } from "../editorHost";
import type { EditorMode, EditorModeAction } from "../editorMode";
import type { ImageLayer } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import type { ToolStarters } from "../shell/toolList";
import { useStore } from "../store";
import type { ToolSessionSteps } from "../store/history";
import { selectSelectedLayer } from "../store/selectors";
import {
	definitionOf,
	type NoticeAction,
	type ToolBusy,
	type ToolControllers,
	type ToolEnv,
	type ToolList,
} from "./defineTool";
import { dropsWork, type ToolId } from "./toolSpec";

export function useEditorTools({
	tools,
	wide,
	document,
	mode,
	dispatchMode,
	targetImage,
	documentSize,
	host,
	addLayerImage,
	addPhoto,
	view,
	notify,
}: {
	tools: ToolList;
	wide: boolean;
	document: EditorDocument;
	mode: EditorMode;
	dispatchMode: (action: EditorModeAction) => void;
	targetImage: ImageLayer | null;
	documentSize: Size;
	host: Pick<EditorHost, "addImage" | "pickPhoto" | "importPhoto">;
	addLayerImage: ToolEnv["addLayerImage"];
	addPhoto: () => void;
	view: ToolEnv["view"];
	notify: (message: string, action?: NoticeAction) => void;
}) {
	const { cancelToolSession, commitToolSession, selectLayer } = useStore(
		(state) => state.actions,
	);
	const selectedLayer = useStore(selectSelectedLayer);
	const tool = mode.type === "tool" ? mode.tool : null;
	const resting = mode.type === "tool" && mode.resting;
	// Counts the open tool being started again, as the rail does, which begins a
	// new session.
	const [reopened, setReopened] = useState(0);

	const openSpec = tool === null ? null : definitionOf(tools[tool]).spec;
	// Ahead of the tools' hooks and `started`, so what those change is in the
	// session, where Cancel can take it back.
	useToolSession(
		resting ? null : tool,
		reopened,
		openSpec?.previews === true,
		openSpec?.undoSteps ?? "one",
		mode.type === "tool" && mode.absorbs,
	);

	const closeTool = () => dispatchMode({ type: "endTool" });
	const openImageId = mode.type === "tool" ? mode.layerId : null;
	const openOnId = mode.type === "tool" ? mode.on : null;
	const openOn =
		openOnId === null
			? null
			: (document.layers.find((layer) => layer.id === openOnId) ?? null);
	const controllers: ToolControllers = {};
	for (const [id, listed] of Object.entries(tools)) {
		const definition = definitionOf(listed);
		const open = tool === id;
		const { target } = definition.spec;
		const image =
			target === "photo"
				? targetImage
				: target === "image" && open && openImageId !== null
					? (visibleImageLayer(document, openImageId) ?? null)
					: null;
		// biome-ignore lint/correctness/useHookAtTopLevel: the list is fixed for the editor's life, so each tool's hooks run in the same order every render.
		const controller = definition.useController({
			document,
			documentSize,
			open,
			resting: open && resting,
			image,
			on: open ? openOn : null,
			close: closeTool,
			notify,
			view,
			addImage: host.addImage,
			addLayerImage,
			pickPhoto: host.pickPhoto,
			importPhoto: host.importPhoto,
			startTool: (next, on, options) =>
				latestOpenOn.current(next, on, options?.absorbsLastStep ?? false),
			hasTool: (id) => id in tools,
		});
		controllers[id] = { definition, controller };
	}
	// The session ends at once rather than as the tool unmounts, so Back, which
	// saves before leaving, sees its changes.
	const finishTool = () => {
		if (!tool) return;
		const { definition, controller } = controllers[tool];
		definition.done?.(controller);
		commitToolSession();
		closeTool();
		if (definition.deselectOnDone && openOnId === null) selectLayer(null);
	};
	// What a tool picks was never in the document, so dropping it keeps the
	// session's other changes, such as a layer hidden meanwhile.
	const cancelTool = () => {
		if (!tool) return;
		if (definitionOf(tools[tool]).spec.picks) commitToolSession();
		else cancelToolSession();
		closeTool();
	};
	// A preview or a pick isn't an edit until the tool's own Done, so any other
	// close drops it.
	const putDownTool = () => {
		if (!tool) return;
		if (dropsWork(definitionOf(tools[tool]).spec)) cancelTool();
		else finishTool();
	};
	// Leaving the editor applies picks so no chosen face is left unredacted.
	const leaveTool = () => {
		if (tool && definitionOf(tools[tool]).spec.picks) finishTool();
		else putDownTool();
	};
	const previewChanged = useStore(
		(state) =>
			state.toolSession?.previews === true &&
			state.document !== state.toolSession.document,
	);
	const current = tool === null ? null : controllers[tool];
	const holding =
		current !== null &&
		(previewChanged || current.definition.holds?.(current.controller) === true);
	// A tap away mustn't drop what the tool holds.
	const tapAway = holding ? undefined : putDownTool;
	const selectedImage =
		selectedLayer?.type === "image" && !selectedLayer.hidden
			? selectedLayer
			: null;
	const pendingStart = useRef<{ tool: ToolId; image: ImageLayer } | null>(null);
	// `started` waits for the effect below, once the tool's session has begun.
	// `on` is the layer whose actions opened the tool, which stays selected.
	const startTool = (
		next: ToolId,
		image = definitionOf(tools[next]).spec.stickers && selectedImage
			? selectedImage
			: targetImage,
		on: string | null = null,
		absorbs = false,
	) => {
		const { definition, controller } = controllers[next];
		if (definition.spec.target !== "none" && !image) return;
		if (definition.run) {
			if (image) definition.run(controller, image);
			return;
		}
		if (wide && definition.properties?.reveal && image) {
			if (tool && !resting) putDownTool();
			selectLayer(image.id);
			definition.properties.reveal(controller);
			return;
		}
		if (
			(definition.startsUnselected && on === null) ||
			(!definition.spec.keepsSelectionKeys &&
				useStore.getState().selectedLayerIds.length > 1)
		) {
			selectLayer(null);
		}
		definition.prepare?.(controller);
		if (definition.started && image) {
			const openOnImage =
				mode.type === "tool" &&
				mode.tool === next &&
				(mode.layerId === null || mode.layerId === image.id);
			if (openOnImage) definition.started(controller, image);
			else pendingStart.current = { tool: next, image };
		}
		const start = { tool: next, layerId: image?.id ?? null, on, absorbs };
		if (next === tool) setReopened((count) => count + 1);
		dispatchMode({ type: "startTool", start });
	};
	// A ref, so a notice shown renders ago starts the tool from this render.
	const latestOpenOn = useRef<
		(next: ToolId, image: ImageLayer, absorbs: boolean) => void
	>(() => {});
	latestOpenOn.current = (next, image, absorbs) => {
		if (!controllers[next]) return;
		if (tool && tool !== next) putDownTool();
		startTool(next, image, null, absorbs);
	};
	const editorOf = (layer: Layer): ToolId | undefined =>
		Object.keys(tools).find((id) => definitionOf(tools[id]).edit?.owns(layer));
	const stylerOf = (layer: Layer): ToolId | undefined =>
		Object.keys(tools).find(
			(id) =>
				definitionOf(tools[id]).stylesLayer?.(layer) ??
				definitionOf(tools[id]).edit?.owns(layer),
		);
	const editLayer = (layer: Layer, point?: Point) => {
		const id = editorOf(layer);
		if (id === undefined) return;
		if (tool && tool !== id) putDownTool();
		const { definition, controller } = controllers[id];
		const at = point ? toLayerSpace(layer.transform, point) : null;
		definition.edit?.start(controller, layer, at);
		if (id === tool) setReopened((count) => count + 1);
		dispatchMode({
			type: "startTool",
			start: { tool: id, layerId: targetImage?.id ?? null },
		});
	};
	// After every render, so it runs once the tool is open on its photo.
	useEffect(() => {
		const pending = pendingStart.current;
		if (!pending || pending.tool !== tool) return;
		if (openImageId !== null && pending.image.id !== openImageId) return;
		pendingStart.current = null;
		const { definition, controller } = controllers[pending.tool];
		definition.started?.(controller, pending.image);
	});

	const onBack = useEffectEvent(putDownTool);
	useEffect(() => {
		if (!tool || resting || Platform.OS !== "android") return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				onBack();
				return true;
			},
		);
		return () => subscription.remove();
	}, [tool, resting]);

	const starters: ToolStarters = {
		...Object.fromEntries(
			Object.keys(tools).map((next) => [next, () => startTool(next)]),
		),
		photo: addPhoto,
	};
	const layerStarters: ToolStarters = Object.fromEntries(
		Object.keys(tools).map((next) => [
			next,
			() => startTool(next, undefined, selectedLayer?.id ?? null),
		]),
	);

	const busy = Object.keys(controllers).filter((id) => {
		const { definition, controller } = controllers[id];
		return definition.busy?.(controller) === true;
	});

	let busyNotice: ToolBusy | null = null;
	for (const { definition, controller } of Object.values(controllers)) {
		const notice = definition.busyNotice?.(controller) ?? null;
		if (notice) {
			busyNotice = notice;
			break;
		}
	}

	const stepToolSize = (step: 1 | -1) => {
		if (!tool) return;
		const { definition, controller } = controllers[tool];
		definition.stepSize?.(controller, step);
	};

	const stepToolVariant = () => {
		if (!tool) return;
		const { definition, controller } = controllers[tool];
		const kinds = definition.variants?.(controller);
		if (!kinds || kinds.length <= 1) return;
		const active = kinds.findIndex(
			(v) => v.id === definition.activeVariant?.(controller),
		);
		const next = kinds[(active + 1) % kinds.length];
		definition.selectVariant?.(controller, next.id);
	};

	const openTool = tool && controllers[tool];
	const resetEdit = openTool
		? openTool.definition.reset?.(openTool.controller)
		: undefined;
	const announcements = Object.entries(controllers).map(
		([id, { definition, controller }]) =>
			[id, definition.announcement?.(controller) ?? null] as const,
	);

	let adjusting: LiveAdjustment | null = null;
	let restyling: EditorDocument | null = null;
	for (const { definition, controller } of Object.values(controllers)) {
		adjusting ??= definition.adjusting?.(controller) ?? null;
		restyling ??= definition.restyling?.(controller) ?? null;
	}

	return {
		controllers,
		adjusting,
		restyling,
		startTool: starters,
		layerStarters,
		busy,
		busyNotice,
		editLayer,
		editorOf,
		stylerOf,
		done: finishTool,
		cancel: cancelTool,
		putDownTool,
		leaveTool,
		tapAway,
		stepToolSize,
		stepToolVariant,
		resetEdit,
		announcements,
	};
}

// Closing the tool any way keeps its changes, unless it only `previews` them.
// `absorbs` takes in the undo step made just before the tool opened.
function useToolSession(
	tool: ToolId | null,
	reopened: number,
	previews: boolean,
	steps: ToolSessionSteps,
	absorbs: boolean,
) {
	const { beginToolSession, commitToolSession, cancelToolSession } = useStore(
		(state) => state.actions,
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `reopened` ends the session and begins another.
	useEffect(() => {
		if (!tool) return;
		beginToolSession(previews, steps, absorbs);
		return previews ? cancelToolSession : commitToolSession;
	}, [
		tool,
		reopened,
		previews,
		steps,
		absorbs,
		beginToolSession,
		commitToolSession,
		cancelToolSession,
	]);
}
